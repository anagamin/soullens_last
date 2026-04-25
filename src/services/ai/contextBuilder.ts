import { GAME_FOUNDATION } from '@/core/foundation'
import type { ChatMessage, Quest } from '@/core/gameTypes'
import { MAX_RECENT_CHAT_CHARS } from '@/core/constants'
import type { ChatTurn } from '@/services/ai/gptunnelClient'
import { gameSystemBlock } from '@/services/ai/prompts'

function questsSummary(quests: Quest[], activeIndex: number): string {
  return quests
    .map((q, i) => {
      const mark = q.completed ? '[выполнено]' : i === activeIndex ? '[активно]' : '[ожидает]'
      return `${i + 1}. ${mark} ${q.title}: ${q.description}`
    })
    .join('\n')
}

function trimRecentMessages(messages: ChatMessage[]): ChatMessage[] {
  const visible = messages.filter(
    (m) => !m.hidden && m.role !== 'system' && m.role !== 'debug',
  )
  let total = 0
  const out: ChatMessage[] = []
  for (let i = visible.length - 1; i >= 0; i--) {
    const m = visible[i]!
    const len = m.content.length + 40
    if (total + len > MAX_RECENT_CHAT_CHARS && out.length > 0) break
    out.push(m)
    total += len
  }
  return out.reverse()
}

export function buildDialogMessages(params: {
  lore: string
  quests: Quest[]
  activeQuestIndex: number
  messages: ChatMessage[]
  extraUser?: string
}): ChatTurn[] {
  const active = params.quests[params.activeQuestIndex]
  const activeQuestText = active
    ? `${active.title}\n${active.description}`
    : 'Все задания завершены.'
  const system = gameSystemBlock(
    params.lore,
    questsSummary(params.quests, params.activeQuestIndex),
    activeQuestText,
  )
  const recent = trimRecentMessages(params.messages)
  const turns: ChatTurn[] = [{ role: 'system', content: system }]
  for (const m of recent) {
    if (m.role === 'user') turns.push({ role: 'user', content: m.content })
    else if (m.role === 'spirit') turns.push({ role: 'assistant', content: m.content })
  }
  if (params.extraUser) turns.push({ role: 'user', content: params.extraUser })
  return turns
}

/** Минимальный системный контекст для вызовов без полного чата (лор/квесты) */
export function buildBootstrapMessages(systemExtra: string, user: string): ChatTurn[] {
  return [
    { role: 'system', content: `${GAME_FOUNDATION}\n\n${systemExtra}` },
    { role: 'user', content: user },
  ]
}
