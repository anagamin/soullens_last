import type { Quest } from '@/core/gameTypes'

function stripCodeFence(text: string): string {
  const m = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  return m?.[1]?.trim() ?? text
}

function extractJsonArray(text: string): string | null {
  const cleaned = stripCodeFence(text)
  const start = cleaned.indexOf('[')
  const end = cleaned.lastIndexOf(']')
  if (start === -1 || end === -1 || end <= start) return null
  return cleaned.slice(start, end + 1)
}

export function parseQuestsJson(text: string): Quest[] {
  const slice = extractJsonArray(text) ?? text
  const raw = JSON.parse(slice) as unknown
  if (!Array.isArray(raw)) throw new Error('Ожидался JSON-массив заданий')
  const quests: Quest[] = []
  let i = 0
  for (const item of raw) {
    if (quests.length >= 9) break
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const title = String(o.title ?? `Задание ${i + 1}`).trim()
    const description = String(o.description ?? '').trim()
    if (!description) continue
    quests.push({
      id: `q-${i}`,
      title: title || `Задание ${i + 1}`,
      description,
      completed: false,
    })
    i++
  }
  if (quests.length !== 9) {
    throw new Error(`Ожидалось 9 заданий, получено ${quests.length}`)
  }
  return quests
}

export type QuestVerdict = 'complete' | 'partial' | 'none'

export function parseQuestVerdictJson(text: string): { verdict: QuestVerdict; message: string } {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  const slice = start >= 0 && end > start ? text.slice(start, end + 1) : text
  const o = JSON.parse(slice) as Record<string, unknown>
  const v = String(o.verdict ?? 'none').toLowerCase()
  const verdict: QuestVerdict =
    v === 'complete' || v === 'partial' || v === 'none' ? (v as QuestVerdict) : 'none'
  const message = String(o.message ?? '').trim()
  return { verdict, message }
}
