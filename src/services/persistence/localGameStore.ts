import type { GameSnapshot } from '@/core/gameTypes'
import { createEmptySnapshot } from '@/core/gameTypes'

const STORAGE_KEY = 'soullens_game_v1'

export function loadGameSnapshot(): GameSnapshot | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as GameSnapshot
    if (data?.version !== 1) return null
    return data
  } catch {
    return null
  }
}

export function saveGameSnapshot(snapshot: GameSnapshot): void {
  snapshot.updatedAt = Date.now()
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
  } catch {
    // квота / приватный режим
  }
}

export function clearGameSnapshot(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* noop */
  }
}

export function ensureSnapshot(raw: GameSnapshot | null): GameSnapshot {
  if (!raw) return createEmptySnapshot()
  return raw
}
