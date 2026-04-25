<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { lfm2VlLoadUi } from '@/services/vision/lfm2VlScene'

const props = defineProps<{
  active: boolean
}>()

const emit = defineEmits<{
  attach: [el: HTMLVideoElement | null]
}>()

const videoRef = ref<HTMLVideoElement | null>(null)
let stream: MediaStream | null = null

const lfm2VlEnabled = import.meta.env.VITE_LFM2_VL_ENABLED !== 'false'
/** Оверлей только при phase === 'loading' — для узкого типа в шаблоне. */
const vlLoadBanner = computed(() => {
  if (!lfm2VlEnabled || !props.active) return null
  const u = lfm2VlLoadUi.value
  if (u.phase !== 'loading') return null
  return { message: u.message, percent: u.percent }
})

async function startCamera(): Promise<void> {
  stopCamera()
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    })
    if (videoRef.value) {
      videoRef.value.srcObject = stream
      await videoRef.value.play().catch(() => {})
    }
  } catch {
    /* камера недоступна в браузере без HTTPS и т.п. */
  }
}

function stopCamera(): void {
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
  if (videoRef.value) videoRef.value.srcObject = null
}

watch(
  () => props.active,
  async (a) => {
    if (a) await startCamera()
    else stopCamera()
  },
  { immediate: true },
)

watch(videoRef, (v) => {
  emit('attach', v)
})

onMounted(() => {
  emit('attach', videoRef.value)
  if (props.active) void startCamera()
})

onUnmounted(() => {
  stopCamera()
  emit('attach', null)
})
</script>

<template>
  <section class="vision">
    <div class="label-row">
      <span class="title">Взор</span>
      <span class="badge">MediaPipe 1 c · LFM2-VL 5 c</span>
    </div>
    <div class="frame">
      <video ref="videoRef" playsinline muted autoplay class="video" />
      <div v-if="!active" class="veil">Пауза</div>
      <div v-else-if="vlLoadBanner" class="veil vl-load">
        <div class="vl-load-inner">
          <p class="vl-load-title">{{ vlLoadBanner.message }}</p>
          <p class="vl-load-pct">{{ vlLoadBanner.percent }}%</p>
          <p class="vl-load-hint">
            Скачивание с HF, затем сборка ONNX. ORT по умолчанию в worker — вкладка не должна «мертво» висеть.
          </p>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.vision {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  border-left: 1px solid #2a2a32;
  background: #0a0a0e;
}
.label-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.4rem 0.5rem;
  font-size: 0.75rem;
  color: var(--muted);
}
.title {
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: #c4b8dc;
}
.badge {
  font-size: 0.65rem;
  opacity: 0.85;
}
.frame {
  position: relative;
  flex: 1;
  min-height: 120px;
}
.video {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.veil {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.55);
  color: #aaa;
  font-size: 0.85rem;
}
.veil.vl-load {
  background: rgba(10, 10, 14, 0.88);
  padding: 0.5rem;
  text-align: center;
}
.vl-load-inner {
  max-width: 16rem;
}
.vl-load-title {
  margin: 0 0 0.25rem;
  font-size: 0.78rem;
  color: #c4b8dc;
  line-height: 1.35;
}
.vl-load-pct {
  margin: 0 0 0.35rem;
  font-size: 1.1rem;
  font-variant-numeric: tabular-nums;
  color: #e8e0f4;
}
.vl-load-hint {
  margin: 0;
  font-size: 0.65rem;
  line-height: 1.35;
  color: #888;
}
</style>
