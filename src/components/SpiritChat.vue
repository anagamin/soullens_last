<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import type { ChatMessage } from '@/core/gameTypes'

const props = defineProps<{
  messages: ChatMessage[]
}>()

const emit = defineEmits<{
  send: [text: string]
  read: []
}>()

const input = ref('')
const listEl = ref<HTMLElement | null>(null)

watch(
  () => props.messages.length,
  async () => {
    await nextTick()
    listEl.value?.scrollTo({ top: listEl.value.scrollHeight, behavior: 'smooth' })
  },
)

function onSend(): void {
  const t = input.value.trim()
  if (!t) return
  emit('send', t)
  input.value = ''
}

function onFocus(): void {
  emit('read')
}
</script>

<template>
  <section class="chat" @pointerdown="onFocus">
    <div ref="listEl" class="messages">
      <div
        v-for="m in messages.filter((x) => !x.hidden)"
        :key="m.id"
        class="bubble"
        :class="m.role"
      >
        <span v-if="m.role === 'spirit'" class="who">Дух</span>
        <span v-else-if="m.role === 'user'" class="who">Ты</span>
        <span v-else-if="m.role === 'debug'" class="who">Отладка</span>
        <p class="text">{{ m.content }}</p>
      </div>
    </div>
    <form class="composer" @submit.prevent="onSend">
      <input
        v-model="input"
        type="text"
        autocomplete="off"
        placeholder="Слово игрока…"
        @focus="onFocus"
      />
      <button type="submit">Отправить</button>
    </form>
  </section>
</template>

<style scoped>
.chat {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.messages {
  flex: 1;
  overflow-y: auto;
  padding: 0.5rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}
.bubble {
  border-radius: 12px;
  padding: 0.55rem 0.75rem;
  max-width: 92%;
}
.bubble.spirit {
  align-self: flex-start;
  background: #242230;
  border: 1px solid #3d3555;
}
.bubble.user {
  align-self: flex-end;
  background: #1a2e28;
  border: 1px solid #2a4d42;
}
.bubble.debug {
  align-self: stretch;
  max-width: 100%;
  background: #141820;
  border: 1px dashed #3d4a5c;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 0.78rem;
}
.bubble.debug .text {
  font-size: 0.78rem;
  color: #a8b4c4;
}
.who {
  display: block;
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--muted);
  margin-bottom: 0.25rem;
}
.text {
  margin: 0;
  white-space: pre-wrap;
  line-height: 1.45;
  font-size: 0.92rem;
}
.composer {
  display: flex;
  gap: 0.5rem;
  padding: 0.5rem 0.75rem 0.75rem;
  border-top: 1px solid #2a2a32;
}
.composer input {
  flex: 1;
  border-radius: 8px;
  border: 1px solid #3a3a44;
  background: #12141a;
  color: #eee;
  padding: 0.55rem 0.75rem;
  font-size: 0.95rem;
}
.composer button {
  border-radius: 8px;
  border: 1px solid #4a3f62;
  background: #352a4a;
  color: #f0ebe3;
  padding: 0 1rem;
  cursor: pointer;
  font-size: 0.9rem;
}
</style>
