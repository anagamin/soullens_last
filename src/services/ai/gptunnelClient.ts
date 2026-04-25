export type ChatTurn = { role: 'system' | 'user' | 'assistant'; content: string }

function chatCompletionsUrl(): string {
  const base = (import.meta.env.VITE_GPTUNNEL_BASE_URL || 'https://gptunnel.ru/v1').replace(/\/$/, '')
  return `${base}/chat/completions`
}

export function getGptunnelModel(): string {
  return import.meta.env.VITE_GPTUNNEL_MODEL || 'gpt-4o-mini'
}

export async function chatCompletions(
  messages: ChatTurn[],
  opts?: { model?: string; temperature?: number },
): Promise<string> {
  const key = import.meta.env.VITE_GPTUNNEL_API_KEY
  if (!key) {
    throw new Error('Не задан VITE_GPTUNNEL_API_KEY в .env')
  }
  const res = await fetch(chatCompletionsUrl(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: opts?.model || getGptunnelModel(),
      messages,
      temperature: opts?.temperature ?? 0.85,
    }),
  })
  if (!res.ok) {
    const t = await res.text()
    throw new Error(`GPTunnel ${res.status}: ${t.slice(0, 500)}`)
  }
  const json = (await res.json()) as {
    choices?: { message?: { content?: string } }[]
  }
  const text = json.choices?.[0]?.message?.content
  if (!text) throw new Error('Пустой ответ модели')
  return text.trim()
}
