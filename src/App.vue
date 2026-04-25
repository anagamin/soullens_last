<script setup lang="ts">
import { reactive } from 'vue'
import { useGameSession } from '@/composables/useGameSession'
import StartMenu from '@/components/StartMenu.vue'
import GameView from '@/components/GameView.vue'

const session = reactive(useGameSession())
</script>

<template>
  <div class="app-root">
    <StartMenu
      v-if="!session.showGameView"
      :can-continue="session.canContinue"
      :is-bootstrapping="session.isBootstrapping"
      :error-message="session.errorMessage"
      @start="session.startNewGame"
      @continue="session.continueGame"
      @reset="session.resetGame"
    />
    <GameView
      v-else
      :snapshot="session.snapshot"
      :unread-count="session.unreadCount"
      @send="session.sendUserMessage"
      @read="session.markChatRead"
      @attach-video="session.attachVideo"
    />
  </div>
</template>

<style scoped>
.app-root {
  min-height: 100vh;
  min-height: 100dvh;
  background: var(--bg);
  color: var(--fg);
}
</style>
