/** Нормализованный набор меток */
export function labelSet(labels: string[]): Set<string> {
  return new Set(labels.map((l) => l.toLowerCase().trim()).filter(Boolean))
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1
  let inter = 0
  for (const x of a) {
    if (b.has(x)) inter++
  }
  const union = a.size + b.size - inter
  return union === 0 ? 0 : inter / union
}

export function visionFingerprint(labels: string[], sceneText: string): string {
  const sorted = [...labelSet(labels)].sort().join('|')
  const scene = sceneText
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^a-zа-яё0-9\s,.-]/gi, '')
    .slice(0, 200)
  return `${sorted}@@${scene}`
}

/**
 * Заметное изменение: сильно различается набор объектов и/или описание сцены.
 */
export function isVisionSignificantlyChanged(prev: {
  labels: string[]
  scene: string
}, next: { labels: string[]; scene: string }): boolean {
  const a = labelSet(prev.labels)
  const b = labelSet(next.labels)
  const jac = jaccard(a, b)
  const sceneChanged =
    prev.scene.trim().slice(0, 80) !== next.scene.trim().slice(0, 80) &&
    Math.abs(prev.scene.length - next.scene.length) > 12
  const labelsChanged = jac < 0.45 && (a.size > 0 || b.size > 0)
  const newObjects = [...b].filter((x) => !a.has(x)).length >= 2
  return labelsChanged || newObjects || sceneChanged
}
