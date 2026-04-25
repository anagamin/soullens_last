export type GamePhase =
  | 'menu'
  | 'generating_lore'
  | 'generating_quests'
  | 'playing'
  | 'ended'

export type ChatRole = 'user' | 'spirit' | 'system' | 'debug'

export interface ChatMessage {
  id: string
  role: ChatRole
  content: string
  createdAt: number
  /** Для сообщений духа: прочитано ли игроком */
  read?: boolean
  /** Служебные (не показывать в UI) */
  hidden?: boolean
}

export interface Quest {
  id: string
  title: string
  description: string
  completed: boolean
}

export interface VisionFrameSample {
  at: number
  objectLabels: string[]
  sceneText: string
}

export interface GameSnapshot {
  version: 1
  phase: GamePhase
  lore: string
  quests: Quest[]
  activeQuestIndex: number
  messages: ChatMessage[]
  /** Последняя сигнатура «заметно изменившегося» вида */
  lastVisionSignature: string
  lastSpiritVisionChatAt: number
  lastAnyMessageAt: number
  nextProactiveAt: number
  updatedAt: number
}

export function randomProactiveDelay(): number {
  const min = 60_000
  const max = 600_000
  return min + Math.floor(Math.random() * (max - min))
}

export function createEmptySnapshot(): GameSnapshot {
  const now = Date.now()
  return {
    version: 1,
    phase: 'menu',
    lore: '',
    quests: [],
    activeQuestIndex: 0,
    messages: [],
    lastVisionSignature: '',
    lastSpiritVisionChatAt: 0,
    lastAnyMessageAt: now,
    nextProactiveAt: now + randomProactiveDelay(),
    updatedAt: now,
  }
}
