/** MediaPipe: интервал опроса кадра, мс */
export const MEDIAPIPE_INTERVAL_MS = 1000

/** Локальная VLM (LFM2-VL) / описание сцены: интервал, мс */
export const LFM2_VL_SCENE_INTERVAL_MS = 5000

/** Минимум между автосообщениями духа по данным «взора», мс */
export const SPIRIT_VISION_CHAT_COOLDOWN_MS = 30_000

/** Тишина в чате → комментарий сцены, мс */
export const IDLE_SCENE_PROMPT_MS = 60_000

/** Макс. символов недавней переписки в запрос (после системных блоков) */
export const MAX_RECENT_CHAT_CHARS = 12_000
