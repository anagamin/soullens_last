import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import type { GameSnapshot, VisionFrameSample } from '@/core/gameTypes'
import {
  createEmptySnapshot,
  randomProactiveDelay,
} from '@/core/gameTypes'
import {
  IDLE_SCENE_PROMPT_MS,
  LFM2_VL_SCENE_INTERVAL_MS,
  MEDIAPIPE_INTERVAL_MS,
  SPIRIT_VISION_CHAT_COOLDOWN_MS,
} from '@/core/constants'
import { saveGameSnapshot, loadGameSnapshot, clearGameSnapshot, ensureSnapshot } from '@/services/persistence/localGameStore'
import { chatCompletions } from '@/services/ai/gptunnelClient'
import { buildBootstrapMessages, buildDialogMessages } from '@/services/ai/contextBuilder'
import {
  idleSceneUserPrompt,
  loreSystemPrompt,
  loreUserPrompt,
  openingUserPrompt,
  proactiveLoreUserPrompt,
  questsSystemPrompt,
  questsUserPrompt,
  questEvalUserPrompt,
  visionContextUserPrompt,
  VISION_REPLY_IGNORE_TOKEN,
} from '@/services/ai/prompts'
import { parseQuestsJson, parseQuestVerdictJson } from '@/services/ai/parseJson'
import { MediapipeObjectService } from '@/services/vision/mediapipeObjects'
import { describeSceneWithLfm2Vl, lfm2VlTrace } from '@/services/vision/lfm2VlScene'
import { isVisionSignificantlyChanged, visionFingerprint } from '@/services/vision/visionDiff'

function uid(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `m-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

export function useGameSession() {
  const snapshot = ref<GameSnapshot>(ensureSnapshot(loadGameSnapshot()))
  const errorMessage = ref<string | null>(null)
  const isBootstrapping = ref(false)
  const videoEl = shallowRef<HTMLVideoElement | null>(null)
  const visionDebugOn = import.meta.env.VISION_DEBUG === 'true'

  const mp = new MediapipeObjectService()
  let intervalMp: ReturnType<typeof setInterval> | null = null
  let intervalMoon: ReturnType<typeof setInterval> | null = null
  let intervalMeta: ReturnType<typeof setInterval> | null = null
  let visionGate = false
  /** Не запускать новый LFM2-VL тик, пока предыдущий не завершён (иначе очередь из setInterval). */
  let lfm2VlTickBusy = false

  const lastMediapipeLabels = ref<string[]>([])
  const lastSceneText = ref<string>('')
  const visionHistory = ref<VisionFrameSample[]>([])
  const prevVisionCompare = ref<{ labels: string[]; scene: string }>({ labels: [], scene: '' })
  /** Не повторять оценку квеста для того же снимка взора (шум MediaPipe). */
  const lastQuestEvalVisionKey = ref<string | null>(null)
  /** То же для второго запроса цепочки (комментарий по виду). */
  const lastVisionCommentVisionKey = ref<string | null>(null)
  /** Для авто-запросов от взора: предыдущие данные за окно LFM2-VL (≈5с). */
  const prevAutoGazeWindow = ref<{ labelsTimeline: { at: number; labels: string[] }[]; sceneText: string } | null>(
    null,
  )

  function persist(): void {
    saveGameSnapshot(snapshot.value)
  }

  const showGameView = computed(
    () => snapshot.value.phase === 'playing' || snapshot.value.phase === 'ended',
  )

  const canContinue = computed(() => {
    const s = snapshot.value
    return s.lore.length > 0 && s.quests.length === 9 && (s.phase === 'playing' || s.phase === 'menu')
  })

  const unreadCount = computed(
    () => snapshot.value.messages.filter((m) => m.role === 'spirit' && m.read === false).length,
  )

  function pushSpirit(content: string, read = false): void {
    snapshot.value.messages.push({
      id: uid(),
      role: 'spirit',
      content,
      createdAt: Date.now(),
      read,
    })
    snapshot.value.lastAnyMessageAt = Date.now()
    persist()
  }

  function pushUser(content: string): void {
    snapshot.value.messages.push({
      id: uid(),
      role: 'user',
      content,
      createdAt: Date.now(),
      read: true,
    })
    snapshot.value.lastAnyMessageAt = Date.now()
    persist()
  }

  function markChatRead(): void {
    let changed = false
    for (const m of snapshot.value.messages) {
      if (m.role === 'spirit' && m.read === false) {
        m.read = true
        changed = true
      }
    }
    if (changed) persist()
  }

  function stopVisionLoops(): void {
    if (intervalMp) clearInterval(intervalMp)
    if (intervalMoon) clearInterval(intervalMoon)
    if (intervalMeta) clearInterval(intervalMeta)
    intervalMp = intervalMoon = intervalMeta = null
    lfm2VlTickBusy = false
    mp.dispose()
    visionGate = false
  }

  function recordVisionSample(): void {
    const sample: VisionFrameSample = {
      at: Date.now(),
      objectLabels: [...lastMediapipeLabels.value],
      sceneText: lastSceneText.value,
    }
    const h = [...visionHistory.value, sample]
    visionHistory.value = h.slice(-12)
  }

  function lastFiveChatMessagesText(): string {
    const visible = snapshot.value.messages.filter(
      (m) => !m.hidden && m.role !== 'system' && m.role !== 'debug',
    )
    const last = visible.slice(-5)
    return last
      .map((m) => {
        const who = m.role === 'user' ? 'user' : 'spirit'
        return `${who}: ${m.content}`
      })
      .join('\n')
  }

  async function maybeAutoGazeOnLfmTick(nowSceneText: string): Promise<void> {
    const s = snapshot.value
    if (s.phase !== 'playing') return
    const active = s.quests[s.activeQuestIndex]
    if (!active) return

    const now = Date.now()
    const since = now - LFM2_VL_SCENE_INTERVAL_MS
    const window = visionHistory.value.filter((v) => v.at >= since && v.at <= now)
    const labelsTimeline = window.map((v) => ({ at: v.at, labels: v.objectLabels }))
    const mergedNow = mergedVisionLabels()
    const prev = prevAutoGazeWindow.value

    const debugPayload = {
      windowMs: LFM2_VL_SCENE_INTERVAL_MS,
      current: {
        mergedLabels: mergedNow,
        labelsTimeline,
        sceneText: nowSceneText,
      },
      previous: prev,
    }

    const userPrompt = [
      'Автоматические запросы от взора.',
      '',
      '=== Текущие данные (за последние ~5 секунд) ===',
      `Объекты (динамика): ${JSON.stringify(labelsTimeline)}`,
      `Объекты (накопленно): ${mergedNow.join(', ') || '—'}`,
      `Сцена: ${nowSceneText || '—'}`,
      '',
      '=== Предыдущие данные (предыдущее окно ~5 секунд) ===',
      prev
        ? `Объекты (динамика): ${JSON.stringify(prev.labelsTimeline)}\nСцена: ${prev.sceneText || '—'}`
        : '(нет предыдущего окна)',
      '',
      '=== Последние 5 сообщений чата ===',
      lastFiveChatMessagesText() || '(пусто)',
      '',
      'Вопрос/инструкция:',
      `Если между текущими данными об объектах и сцене есть заметная разница с предыдущими, и если это имеет отношение к текущему заданию или тексту чата, и тебе есть, что сказать по этому поводу такого, чего уже нет в чате, то скажи.`,
      `Иначе, ответь ровно одним словом: ${VISION_REPLY_IGNORE_TOKEN}.`,
    ].join('\n')

    try {
      const raw = await chatCompletions(
        buildDialogMessages({
          lore: s.lore,
          quests: s.quests,
          activeQuestIndex: s.activeQuestIndex,
          messages: s.messages,
          extraUser: userPrompt,
        }),
        { model: 'gpt-5.4-nano' },
      )
      const t = raw.trim()
      if (t && t !== VISION_REPLY_IGNORE_TOKEN) {
        pushSpirit(visionDebugOn ? `${t}\n\ndebug: ${JSON.stringify(debugPayload)}` : t)
        s.lastSpiritVisionChatAt = Date.now()
        persist()
      }
    } catch {
      /* тишина */
    } finally {
      prevAutoGazeWindow.value = { labelsTimeline, sceneText: nowSceneText }
    }
  }

  function mergedVisionLabels(): string[] {
    const u = new Set<string>()
    for (const v of visionHistory.value.slice(-4)) {
      for (const l of v.objectLabels) u.add(l)
    }
    return [...u]
  }

  async function tryEvaluateQuest(triggerSignature: string): Promise<boolean> {
    const s = snapshot.value
    if (s.phase !== 'playing') return false
    const q = s.quests[s.activeQuestIndex]
    if (!q || q.completed) return false
    const labels = mergedVisionLabels()
    const scene = lastSceneText.value || visionHistory.value.at(-1)?.sceneText || ''
    const visionBlock = `Объекты (накопленно): ${labels.join(', ') || '—'}\nСцена: ${scene || '—'}`
    const questEvalKey = `${s.activeQuestIndex}:${triggerSignature}`
    if (questEvalKey === lastQuestEvalVisionKey.value) {
      return false
    }
    try {
      const extra = questEvalUserPrompt(`${q.title}\n${q.description}`, visionBlock)
      const turns = buildDialogMessages({
        lore: s.lore,
        quests: s.quests,
        activeQuestIndex: s.activeQuestIndex,
        messages: s.messages,
        extraUser: extra,
      })
      const raw = await chatCompletions(turns)
      lastQuestEvalVisionKey.value = questEvalKey
      let verdict: 'complete' | 'partial' | 'none'
      let message: string
      try {
        const p = parseQuestVerdictJson(raw)
        verdict = p.verdict
        message = p.message
      } catch {
        return false
      }
      if (verdict === 'complete' && message) {
        pushSpirit(message)
        q.completed = true
        s.lastSpiritVisionChatAt = Date.now()
        s.activeQuestIndex += 1
        if (s.activeQuestIndex >= s.quests.length) {
          s.phase = 'ended'
          await sendFarewell()
        } else {
          const nq = s.quests[s.activeQuestIndex]
          if (nq) {
            try {
              const intro = await chatCompletions(
                buildDialogMessages({
                  lore: s.lore,
                  quests: s.quests,
                  activeQuestIndex: s.activeQuestIndex,
                  messages: s.messages,
                  extraUser: `Предыдущее задание завершено. Кратко (3-6 предложений) свяжи это с сюжетом и подведи к новому заданию: «${nq.title}». Суть задания: ${nq.description}`,
                }),
              )
              pushSpirit(intro)
            } catch {
              /* тишина */
            }
          }
        }
        persist()
        return true
      }
      if (verdict === 'partial' && message) {
        pushSpirit(message)
      }
      persist()
    } catch {
      /* тишина */
    }
    return false
  }

  async function sendFarewell(): Promise<void> {
    try {
      const text = await chatCompletions(
        buildDialogMessages({
          lore: snapshot.value.lore,
          quests: snapshot.value.quests,
          activeQuestIndex: snapshot.value.activeQuestIndex,
          messages: snapshot.value.messages,
          extraUser:
            'Все девять испытаний позади. Напиши прощальное слово духа — торжественно, по-человечески тепло, с намёком на будущее.',
        }),
      )
      pushSpirit(text)
    } catch {
      pushSpirit('Путь замкнулся. Я ухожу в тишину — до нового круга звёзд. Благодарю тебя, спутник.')
    }
    persist()
  }

  async function handleSignificantVision(triggerSignature: string): Promise<void> {
    const s = snapshot.value
    if (s.phase !== 'playing') {
      return
    }
    if (visionGate) {
      return
    }
    visionGate = true
    try {
      const progressed = await tryEvaluateQuest(triggerSignature)
      if (progressed) {
        return
      }
      const now = Date.now()
      if (now - s.lastSpiritVisionChatAt < SPIRIT_VISION_CHAT_COOLDOWN_MS) {
        return
      }
      const labels = mergedVisionLabels()
      const scene = lastSceneText.value
      const active = s.quests[s.activeQuestIndex]
      if (!active) {
        return
      }
      const instruction = `Если эти данные с камеры как-то соответствуют активному заданию, ответь игроку и направь его к действию с реальными объектами. Если не соответствуют — ответь ровно одним словом: ${VISION_REPLY_IGNORE_TOKEN}.`
      const user = visionContextUserPrompt({
        mediapipeLabels: labels,
        sceneDescription: scene,
        activeQuest: `${active.title}: ${active.description}`,
        instruction,
      })
      const commentKey = `${s.activeQuestIndex}:${triggerSignature}`
      if (commentKey === lastVisionCommentVisionKey.value) {
        return
      }
      const raw = await chatCompletions(
        buildDialogMessages({
          lore: s.lore,
          quests: s.quests,
          activeQuestIndex: s.activeQuestIndex,
          messages: s.messages,
          extraUser: user,
        }),
      )
      lastVisionCommentVisionKey.value = commentKey
      const t = raw.trim()
      if (t === VISION_REPLY_IGNORE_TOKEN || t.length < 3) {
        return
      }
      pushSpirit(t)
      s.lastSpiritVisionChatAt = Date.now()
      persist()
    } finally {
      visionGate = false
    }
  }

  async function maybeIdleSpirit(): Promise<void> {
    const s = snapshot.value
    if (s.phase !== 'playing') return
    if (Date.now() - s.lastAnyMessageAt < IDLE_SCENE_PROMPT_MS) return
    if (Date.now() - s.lastSpiritVisionChatAt < SPIRIT_VISION_CHAT_COOLDOWN_MS) return
    try {
      const raw = await chatCompletions(
        buildDialogMessages({
          lore: s.lore,
          quests: s.quests,
          activeQuestIndex: s.activeQuestIndex,
          messages: s.messages,
          extraUser: idleSceneUserPrompt({
            mediapipeLabels: mergedVisionLabels(),
            sceneDescription: lastSceneText.value,
          }),
        }),
      )
      if (raw.trim()) {
        pushSpirit(raw.trim())
        s.lastSpiritVisionChatAt = Date.now()
        persist()
      }
    } catch {
      /* тишина */
    }
  }

  async function maybeProactiveSpirit(): Promise<void> {
    const s = snapshot.value
    if (s.phase !== 'playing') return
    if (Date.now() < s.nextProactiveAt) return
    if (Date.now() - s.lastSpiritVisionChatAt < SPIRIT_VISION_CHAT_COOLDOWN_MS) return
    try {
      const raw = await chatCompletions(
        buildDialogMessages({
          lore: s.lore,
          quests: s.quests,
          activeQuestIndex: s.activeQuestIndex,
          messages: s.messages,
          extraUser: proactiveLoreUserPrompt(),
        }),
      )
      if (raw.trim()) pushSpirit(raw.trim())
      s.nextProactiveAt = Date.now() + randomProactiveDelay()
      s.lastSpiritVisionChatAt = Date.now()
      persist()
    } catch {
      s.nextProactiveAt = Date.now() + 120_000
      persist()
    }
  }

  function startVisionLoops(): void {
    stopVisionLoops()
    void mp.init().catch(() => {
      errorMessage.value = 'Не удалось инициализировать MediaPipe'
    })
    intervalMp = setInterval(() => {
      const v = videoEl.value
      if (!v || snapshot.value.phase !== 'playing') return
      const labels = mp.detectLabels(v)
      if (labels.length) lastMediapipeLabels.value = labels
      recordVisionSample()
      const next = { labels: lastMediapipeLabels.value, scene: lastSceneText.value }
      if (!isVisionSignificantlyChanged(prevVisionCompare.value, next)) {
        return
      }
      const triggerSignature = visionFingerprint(next.labels, next.scene)
      void handleSignificantVision(triggerSignature)
      prevVisionCompare.value = { ...next }
      snapshot.value.lastVisionSignature = triggerSignature
      persist()
    }, MEDIAPIPE_INTERVAL_MS)

    intervalMoon = setInterval(() => {
      const v = videoEl.value
      if (!v || snapshot.value.phase !== 'playing') return
      if (lfm2VlTickBusy) return
      lfm2VlTickBusy = true
      void (async () => {
        try {
          lfm2VlTrace('useGameSession: LFM2-VL interval tick', {
            phase: snapshot.value.phase,
            video: { w: v.videoWidth, h: v.videoHeight, readyState: v.readyState },
            labels: lastMediapipeLabels.value,
          })
          const scene = await describeSceneWithLfm2Vl(v, lastMediapipeLabels.value)
          lfm2VlTrace('useGameSession: LFM2-VL tick done', {
            sceneLen: scene.length,
            looksLikeFallback: scene.includes('вещественные якоря'),
          })
          lastSceneText.value = scene
          recordVisionSample()
          await maybeAutoGazeOnLfmTick(scene)
          const next = { labels: lastMediapipeLabels.value, scene: lastSceneText.value }
          if (!isVisionSignificantlyChanged(prevVisionCompare.value, next)) {
            return
          }
          const triggerSignature = visionFingerprint(next.labels, next.scene)
          void handleSignificantVision(triggerSignature)
          prevVisionCompare.value = { ...next }
          snapshot.value.lastVisionSignature = triggerSignature
          persist()
        } finally {
          lfm2VlTickBusy = false
        }
      })()
    }, LFM2_VL_SCENE_INTERVAL_MS)

    intervalMeta = setInterval(() => {
      void maybeIdleSpirit()
      void maybeProactiveSpirit()
    }, 10_000)
  }

  watch(
    () => snapshot.value.phase,
    (ph) => {
      if (ph === 'playing') startVisionLoops()
      else stopVisionLoops()
    },
    { immediate: true },
  )

  onUnmounted(() => stopVisionLoops())

  function attachVideo(el: HTMLVideoElement | null): void {
    videoEl.value = el
  }

  async function startNewGame(): Promise<void> {
    errorMessage.value = null
    isBootstrapping.value = true
    stopVisionLoops()
    snapshot.value = {
      ...createEmptySnapshot(),
      phase: 'generating_lore',
    }
    persist()
    try {
      const loreText = await chatCompletions(
        buildBootstrapMessages(loreSystemPrompt(), loreUserPrompt()),
      )
      snapshot.value.lore = loreText
      snapshot.value.phase = 'generating_quests'
      persist()

      const questsRaw = await chatCompletions(
        buildBootstrapMessages(questsSystemPrompt(loreText), questsUserPrompt()),
      )
      snapshot.value.quests = parseQuestsJson(questsRaw)
      snapshot.value.activeQuestIndex = 0
      snapshot.value.phase = 'playing'
      persist()

      const first = snapshot.value.quests[0]
      if (!first) throw new Error('Нет первого задания')
      const opening = await chatCompletions(
        buildDialogMessages({
          lore: snapshot.value.lore,
          quests: snapshot.value.quests,
          activeQuestIndex: 0,
          messages: [],
          extraUser: openingUserPrompt(first.description),
        }),
      )
      pushSpirit(opening)
      snapshot.value.lastSpiritVisionChatAt = 0
      snapshot.value.nextProactiveAt = Date.now() + randomProactiveDelay()
      prevVisionCompare.value = { labels: [], scene: '' }
      visionHistory.value = []
      lastQuestEvalVisionKey.value = null
      lastVisionCommentVisionKey.value = null
      persist()
    } catch (e) {
      errorMessage.value = e instanceof Error ? e.message : String(e)
      snapshot.value = createEmptySnapshot()
      persist()
    } finally {
      isBootstrapping.value = false
    }
  }

  function continueGame(): void {
    if (!canContinue.value) return
    snapshot.value.phase = 'playing'
    prevVisionCompare.value = { labels: [], scene: '' }
    lastQuestEvalVisionKey.value = null
    lastVisionCommentVisionKey.value = null
    persist()
  }

  function resetGame(): void {
    stopVisionLoops()
    clearGameSnapshot()
    snapshot.value = createEmptySnapshot()
    lastQuestEvalVisionKey.value = null
    lastVisionCommentVisionKey.value = null
    persist()
    errorMessage.value = null
  }

  function exitToMenu(): void {
    stopVisionLoops()
    snapshot.value.phase = 'menu'
    persist()
    errorMessage.value = null
  }

  async function sendUserMessage(text: string): Promise<void> {
    const t = text.trim()
    if (!t || snapshot.value.phase !== 'playing') return
    if (t.toLowerCase() === 'выход') {
      exitToMenu()
      return
    }
    pushUser(t)
    try {
      const reply = await chatCompletions(
        buildDialogMessages({
          lore: snapshot.value.lore,
          quests: snapshot.value.quests,
          activeQuestIndex: snapshot.value.activeQuestIndex,
          messages: snapshot.value.messages,
        }),
      )
      pushSpirit(reply)
    } catch (e) {
      errorMessage.value = e instanceof Error ? e.message : String(e)
    }
  }

  return {
    snapshot,
    errorMessage,
    isBootstrapping,
    showGameView,
    canContinue,
    unreadCount,
    attachVideo,
    startNewGame,
    continueGame,
    resetGame,
    exitToMenu,
    sendUserMessage,
    markChatRead,
  }
}
