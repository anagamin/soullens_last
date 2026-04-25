<script setup lang="ts">
defineProps<{
  canContinue: boolean
  isBootstrapping: boolean
  errorMessage: string | null
}>()
const emit = defineEmits<{
  start: []
  continue: []
  reset: []
}>()
</script>

<template>
  <div class="start-menu">
    <header class="brand">
      <h1>SoulLens</h1>
      <p class="tagline">AR / RPG о духе и реальном мире</p>
    </header>

    <div v-if="errorMessage" class="alert">{{ errorMessage }}</div>

    <div class="actions">
      <button type="button" class="primary" :disabled="isBootstrapping" @click="emit('start')">
        {{ isBootstrapping ? 'Сотворение мира…' : 'Начать игру' }}
      </button>
      <button
        v-if="canContinue"
        type="button"
        class="secondary"
        :disabled="isBootstrapping"
        @click="emit('continue')"
      >
        Продолжить
      </button>
      <button type="button" class="ghost" :disabled="isBootstrapping" @click="emit('reset')">
        Сбросить сохранение
      </button>
    </div>

    <p class="hint">
      Нужен ключ API в <code>.env</code> → <code>VITE_GPTUNNEL_API_KEY</code>. Локальное описание сцены
      <a href="https://huggingface.co/LiquidAI/LFM2.5-VL-1.6B" rel="noopener noreferrer" target="_blank"
        >LFM2.5-VL</a
      >
      (ONNX + Transformers.js; при несовместимости 1.6B подставляется 450M) —
      <code>VITE_LFM2_VL_ENABLED=false</code>.
    </p>
  </div>
</template>

<style scoped>
.start-menu {
  max-width: 420px;
  margin: 0 auto;
  padding: 2rem 1.25rem;
  text-align: center;
}
.brand h1 {
  font-family: 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif;
  font-weight: 400;
  letter-spacing: 0.2em;
  font-size: 2rem;
  margin: 0 0 0.5rem;
}
.tagline {
  color: var(--muted);
  margin: 0 0 2rem;
  font-size: 0.95rem;
}
.actions {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
button {
  border-radius: 10px;
  padding: 0.85rem 1rem;
  font-size: 1rem;
  border: 1px solid transparent;
  cursor: pointer;
}
button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.primary {
  background: linear-gradient(145deg, #3d2f5c, #251a38);
  color: #f4efe6;
  border-color: #5c4a7a;
}
.secondary {
  background: #1e2430;
  color: #e8e4dc;
  border-color: #3a4558;
}
.ghost {
  background: transparent;
  color: var(--muted);
  border-color: #333;
}
.alert {
  background: #3a1e1e;
  color: #f0c0c0;
  padding: 0.75rem;
  border-radius: 8px;
  margin-bottom: 1rem;
  font-size: 0.9rem;
}
.hint {
  margin-top: 2rem;
  font-size: 0.78rem;
  color: var(--muted);
  line-height: 1.5;
}
code {
  font-size: 0.75em;
  color: #c9b8e8;
}
</style>
