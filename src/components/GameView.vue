<script setup lang="ts">
import { computed } from 'vue'
import type { GameSnapshot } from '@/core/gameTypes'
import SpiritChat from '@/components/SpiritChat.vue'
import CameraVisionPanel from '@/components/CameraVisionPanel.vue'

const props = defineProps<{
  snapshot: GameSnapshot
  unreadCount: number
}>()

const emit = defineEmits<{
  send: [text: string]
  read: []
  attachVideo: [el: HTMLVideoElement | null]
}>()

const activeQuest = computed(() => {
  const s = props.snapshot
  if (s.phase === 'ended') return null
  return s.quests[s.activeQuestIndex] ?? null
})
</script>

<template>
  <div class="game">
    <header class="top">
      <div class="title-block">
        <h2>SoulLens</h2>
        <span v-if="unreadCount > 0" class="dot" :title="`${unreadCount} непрочитанных`" />
      </div>
      <div v-if="activeQuest" class="quest">
        <span class="qlabel">Испытание</span>
        <strong>{{ activeQuest.title }}</strong>
      </div>
    </header>

    <div class="split">
      <SpiritChat
        class="chat-pane"
        :messages="snapshot.messages"
        @send="emit('send', $event)"
        @read="emit('read')"
      />
      <CameraVisionPanel
        class="vision-pane"
        :active="snapshot.phase === 'playing'"
        @attach="emit('attachVideo', $event)"
      />
    </div>

    <div v-if="snapshot.phase === 'ended'" class="end-banner">
      <p>Конец игры</p>
    </div>
  </div>
</template>

<style scoped>
.game {
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  max-width: 900px;
  margin: 0 auto;
  background: #0e0e12;
}
.top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.5rem 0.75rem;
  border-bottom: 1px solid #2a2a32;
  gap: 0.75rem;
}
.title-block {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}
.top h2 {
  margin: 0;
  font-size: 1rem;
  font-weight: 500;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  color: #d8cce8;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #c44;
  box-shadow: 0 0 8px #f44;
}
.quest {
  text-align: right;
  font-size: 0.72rem;
  color: var(--muted);
  max-width: 55%;
}
.quest strong {
  display: block;
  color: #e4dccf;
  font-size: 0.8rem;
  margin-top: 0.15rem;
}
.qlabel {
  text-transform: uppercase;
  letter-spacing: 0.1em;
  font-size: 0.65rem;
}
.split {
  flex: 1;
  display: flex;
  flex-direction: row;
  min-height: 0;
}
.chat-pane {
  flex: 2;
  min-width: 0;
}
.vision-pane {
  flex: 1;
  min-width: 110px;
  max-width: 38%;
}
@media (max-width: 640px) {
  .split {
    flex-direction: column;
  }
  .vision-pane {
    max-width: none;
    flex: 0 0 32vh;
    border-left: none;
    border-top: 1px solid #2a2a32;
  }
}
.end-banner {
  text-align: center;
  padding: 0.75rem;
  font-size: 1.1rem;
  letter-spacing: 0.25em;
  text-transform: uppercase;
  color: #b8a8d8;
  border-top: 1px solid #3a3048;
  background: linear-gradient(0deg, #1a1524, transparent);
}
.end-banner p {
  margin: 0;
}
</style>
