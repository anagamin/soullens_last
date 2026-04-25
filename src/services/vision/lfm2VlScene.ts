/**
 * Локальное описание сцены через LFM2-VL (ONNX + @huggingface/transformers).
 *
 * По умолчанию: `onnx-community/LFM2-VL-450M-ONNX` — ONNX под Transformers.js (`vision_encoder` и т.д.).
 * Опционально: `LiquidAI/LFM2.5-VL-1.6B-ONNX` ([HF](https://huggingface.co/LiquidAI/LFM2.5-VL-1.6B-ONNX)) —
 * другие имена сессий (`embed_images` / `decoder`), `from_pretrained` с текущей библиотекой обычно не взлетает;
 * тогда остаётся fallback на 450M (см. `VITE_LFM2_VL_MODEL`).
 */
import { shallowRef } from 'vue'
import ortWasmAsyncifyUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'
import ortMjsAsyncifyUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'

const FALLBACK_VL_MODEL = 'onnx-community/LFM2-VL-450M-ONNX'

function lfm2TraceOn(): boolean {
  return import.meta.env.DEV || import.meta.env.VITE_LFM2_VL_DEBUG === 'true'
}

/** Логи этапов: в `npm run dev` или при `VITE_LFM2_VL_DEBUG=true`. */
export function lfm2VlTrace(...args: unknown[]): void {
  if (lfm2TraceOn()) console.log('[LFM2-VL]', ...args)
}

if (lfm2TraceOn()) {
  console.log('[LFM2-VL] Logging on — filter console by "[LFM2-VL]"; prod: VITE_LFM2_VL_DEBUG=true')
}

function lfm2Warn(...args: unknown[]): void {
  if (lfm2TraceOn()) console.warn('[LFM2-VL]', ...args)
}

function lfm2Err(...args: unknown[]): void {
  if (lfm2TraceOn()) console.error('[LFM2-VL]', ...args)
}

export function buildFallbackSceneDescription(labels: string[]): string {
  if (!labels.length) return 'Пространство пустое или неразличимо; туман сгущается у границ кадра.'
  const u = [...new Set(labels)]
  return `В поле внимания оказываются вещественные якоря: ${u.join(', ')}. Их сочетание складывается в узор, который можно прочесть как знак.`
}

let pipelinePromise: Promise<(img: HTMLCanvasElement, mediapipeLabels: string[]) => Promise<string>> | null = null
let loadedModelId: string | null = null

/**
 * Один общий пайплайн VLM: параллельные `describeSceneWithLfm2Vl` (каждые 5 с из `setInterval`)
 * раньше вызывали несколько `run(canvas)` одновременно → зависание до `generate` без ошибки в UI.
 */
let vlDescribeChain: Promise<unknown> = Promise.resolve()

function vlEnabled(): boolean {
  return import.meta.env.VITE_LFM2_VL_ENABLED !== 'false'
}

function primaryModelId(): string {
  return import.meta.env.VITE_LFM2_VL_MODEL || FALLBACK_VL_MODEL
}

function vlDevice(): 'wasm' | 'webgpu' {
  return import.meta.env.VITE_LFM2_VL_DEVICE === 'webgpu' ? 'webgpu' : 'wasm'
}

/** Пресеты квантизации ONNX (ключи = имена файлов сессий у onnx-community). */
function getLfm2VlOnnxDtype(): import('@huggingface/transformers').PretrainedModelOptions['dtype'] {
  const p = (import.meta.env.VITE_LFM2_VL_WEIGHTS_PRESET || 'balanced').toLowerCase()
  if (p === 'quality') {
    return {
      embed_tokens: 'fp16',
      vision_encoder: 'fp16',
      decoder_model_merged: 'q4f16',
    }
  }
  return {
    embed_tokens: 'fp16',
    vision_encoder: 'q4',
    decoder_model_merged: 'q4',
  }
}

function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string }
  }).Capacitor
  const plat = typeof cap?.getPlatform === 'function' ? cap.getPlatform() : 'web'
  return (
    (typeof cap?.isNativePlatform === 'function' && cap.isNativePlatform()) ||
    (plat !== 'web' && plat !== '')
  )
}

type TransformersEnv = typeof import('@huggingface/transformers').env

/** UI: первый запуск качает веса с HF и поднимает ORT — см. `CameraVisionPanel`. */
export type Lfm2VlLoadUi =
  | { phase: 'idle' }
  | { phase: 'loading'; message: string; percent: number }
  | { phase: 'ready' }

export const lfm2VlLoadUi = shallowRef<Lfm2VlLoadUi>({ phase: 'idle' })

function configureTransformersEnv(env: TransformersEnv): void {
  if (typeof window === 'undefined') return
  const onnx = env.backends.onnx as
    | {
        wasm?: {
          numThreads?: number
          wasmPaths?: { wasm: string; mjs: string }
          wasmBinary?: Uint8Array
          proxy?: boolean
        }
      }
    | undefined

  const native = isCapacitorNative()
  lfm2VlTrace('configureTransformersEnv', {
    PROD: import.meta.env.PROD,
    isCapacitorNative: native,
    crossOriginIsolated: typeof crossOriginIsolated !== 'undefined' ? crossOriginIsolated : '(undefined)',
  })

  if (native) {
    env.useWasmCache = false
  }
  /** В dev и в prod — иначе ORT часто не находит `.wasm`/`.mjs` и зависает без явной ошибки. */
  if (onnx?.wasm) {
    onnx.wasm.wasmPaths = {
      wasm: ortWasmAsyncifyUrl,
      mjs: ortMjsAsyncifyUrl,
    }
  }
  if (onnx?.wasm && typeof crossOriginIsolated !== 'undefined' && !crossOriginIsolated) {
    onnx.wasm.numThreads = 1
  }
  /**
   * ORT `wasm.proxy=true` уводит WASM в worker — UI при загрузке живее, но у LFM2-VL на практике
   * `model.generate` часто замирает после первого шага (цикл декодера + proxy). Поэтому по умолчанию
   * proxy выключен; включение только явно: `VITE_LFM2_VL_WASM_PROXY=true`. Capacitor — не включаем.
   */
  const ortWasmProxy =
    vlDevice() === 'wasm' &&
    !native &&
    typeof document !== 'undefined' &&
    import.meta.env.VITE_LFM2_VL_WASM_PROXY === 'true'
  if (onnx?.wasm && ortWasmProxy) {
    onnx.wasm.proxy = true
    env.useWasmCache = false
    lfm2VlTrace('configureTransformersEnv: onnx.wasm.proxy=true, useWasmCache=false (ORT в воркере)')
  }
}

function maxNewTokensForVl(): number {
  const raw = String(import.meta.env.VITE_LFM2_VL_MAX_NEW_TOKENS ?? '').trim()
  const n = parseInt(raw, 10)
  if (Number.isFinite(n) && n >= 8 && n <= 256) return n
  return 48
}

/** Меньше сторона кадра → быстрее vision на WASM (224–512). */
function maxFrameSidePx(): number {
  const n = parseInt(String(import.meta.env.VITE_LFM2_VL_MAX_FRAME_SIDE ?? '').trim(), 10)
  if (Number.isFinite(n) && n >= 224 && n <= 512) return n
  return 384
}

/** Ускоряет создание сессий ONNX; см. onnxruntime-common InferenceSession.SessionOptions. */
function ortSessionOptionsForVlLoad(): { graphOptimizationLevel: 'disabled' | 'basic' | 'extended' | 'layout' | 'all' } {
  const raw = (import.meta.env.VITE_LFM2_VL_ONNX_GRAPH_OPT || 'basic').toLowerCase()
  const allowed = new Set(['disabled', 'basic', 'extended', 'layout', 'all'])
  const level = (allowed.has(raw) ? raw : 'basic') as 'disabled' | 'basic' | 'extended' | 'layout' | 'all'
  return { graphOptimizationLevel: level }
}

function generateTimeoutMs(): number {
  const raw = String(import.meta.env.VITE_LFM2_VL_GENERATE_TIMEOUT_MS ?? '').trim()
  const n = parseInt(raw, 10)
  if (Number.isFinite(n) && n >= 10_000) return n
  return 240_000
}

async function generateWithOptionalTimeout(
  model: { generate: (opts: object) => Promise<unknown> },
  genArgs: object,
): Promise<unknown> {
  const ms = generateTimeoutMs()
  const gen = model.generate(genArgs)
  let to: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, rej) => {
    to = setTimeout(() => rej(new Error(`LFM2-VL: generate превысил ${ms} ms (wasm без proxy может быть долгим)`)), ms)
  })
  try {
    return await Promise.race([gen, timeout])
  } finally {
    if (to !== undefined) clearTimeout(to)
  }
}

/** Предзагрузка бинарника WASM в память (ускоряет первый inference; кэш браузера помогает). */
async function primeOrtWasmBinary(env: TransformersEnv): Promise<void> {
  const wasm = env.backends.onnx?.wasm as { wasmBinary?: Uint8Array } | undefined
  if (!wasm || wasm.wasmBinary?.byteLength) return
  const res = await fetch(ortWasmAsyncifyUrl, { credentials: 'same-origin' })
  if (!res.ok) throw new Error(`ORT wasm fetch ${res.status} ${res.statusText}`)
  wasm.wasmBinary = new Uint8Array(await res.arrayBuffer())
}

type HubProgressPayload = { status?: string; progress?: number }

/**
 * Раньше три `from_pretrained` шли параллельно: лёгкий компонент давал 100% в progress_total,
 * хотя у тяжёлой модели ещё шло скачивание и затем долгое `constructSessions` без колбэков —
 * UI «зависал» на 100%. Загружаем по цепочке и отдельно показываем фазу сборки ONNX.
 */
async function loadVlStack(modelId: string) {
  const hf = await import('@huggingface/transformers')
  const { AutoProcessor, AutoTokenizer, Lfm2VlForConditionalGeneration } = hf
  const device = vlDevice()
  const dtype = getLfm2VlOnnxDtype()
  type Opts = import('@huggingface/transformers').PretrainedModelOptions
  const loadBase = { device, subfolder: 'onnx' as const } as Opts

  lfm2VlLoadUi.value = {
    phase: 'loading',
    message: 'Загрузка процессора и токенизатора…',
    percent: 3,
  }
  const [processor, tokenizer] = await Promise.all([
    AutoProcessor.from_pretrained(modelId, loadBase),
    AutoTokenizer.from_pretrained(modelId, loadBase),
  ])

  let lastFilePercent = 0
  let sessionWaitStarted: number | null = null
  let hb: ReturnType<typeof setInterval> | null = null
  const clearHb = (): void => {
    if (hb !== null) {
      clearInterval(hb)
      hb = null
    }
  }

  const modelProgress = (data: HubProgressPayload): void => {
    if (data.status !== 'progress_total' || typeof data.progress !== 'number') return
    lastFilePercent = Math.min(100, data.progress)
    /** После 100% по файлам ещё идёт создание InferenceSession — прогресс HF не обновляется. */
    const filesDone = lastFilePercent >= 99
    if (filesDone) {
      if (sessionWaitStarted === null) {
        sessionWaitStarted = Date.now()
        lfm2VlTrace('loadVlStack: файлы модели в кэше, создаём ONNX InferenceSession (без прогресса от HF)')
        lfm2VlLoadUi.value = {
          phase: 'loading',
          message: 'Создание сессий ONNX (на WASM часто 1–5 мин, дождитесь)… 0 с',
          percent: 100,
        }
        hb = setInterval(() => {
          const s = Math.floor((Date.now() - (sessionWaitStarted as number)) / 1000)
          lfm2VlLoadUi.value = {
            phase: 'loading',
            message: `Создание сессий ONNX (на WASM часто 1–5 мин, дождитесь)… ${s} с`,
            percent: 100,
          }
        }, 1000)
      }
      return
    }
    const mapped = 5 + Math.round(lastFilePercent * 0.93)
    lfm2VlLoadUi.value = {
      phase: 'loading',
      message: 'Скачивание весов модели (Hugging Face)…',
      percent: Math.min(98, mapped),
    }
  }

  lfm2VlLoadUi.value = { phase: 'loading', message: 'Загрузка ONNX-модели (самый тяжёлый шаг)…', percent: 6 }
  try {
    const model = await Lfm2VlForConditionalGeneration.from_pretrained(modelId, {
      ...loadBase,
      dtype,
      progress_callback: modelProgress,
      session_options: ortSessionOptionsForVlLoad(),
    })
    return { processor, tokenizer, model, modelId }
  } finally {
    clearHb()
  }
}

async function getCaptioner(): Promise<(img: HTMLCanvasElement, mediapipeLabels: string[]) => Promise<string>> {
  const primary = primaryModelId()
  const device = vlDevice()
  lfm2VlTrace('getCaptioner: start', { primary, device })

  lfm2VlLoadUi.value = {
    phase: 'loading',
    message: 'Запуск ONNX Runtime и Transformers.js',
    percent: 0,
  }

  const hf = await import('@huggingface/transformers')
  const { env, RawImage } = hf
  configureTransformersEnv(env)
  const ortProxy =
    ((env.backends.onnx as { wasm?: { proxy?: boolean } }).wasm?.proxy) === true
  if (!ortProxy) {
    await primeOrtWasmBinary(env)
  } else {
    lfm2VlTrace('getCaptioner: ORT proxy — без primeOrtWasmBinary на главном потоке')
  }

  let stack: Awaited<ReturnType<typeof loadVlStack>>
  try {
    stack = await loadVlStack(primary)
    loadedModelId = primary
    lfm2VlTrace('getCaptioner: loaded primary', { modelId: primary })
  } catch (e) {
    if (primary === FALLBACK_VL_MODEL) throw e
    lfm2Warn('primary VL model failed; пробуем fallback onnx-community/LFM2-VL-450M-ONNX', e)
    lfm2VlLoadUi.value = {
      phase: 'loading',
      message: 'Резервная модель 450M…',
      percent: 0,
    }
    stack = await loadVlStack(FALLBACK_VL_MODEL)
    loadedModelId = FALLBACK_VL_MODEL
    lfm2VlTrace('getCaptioner: loaded fallback', { modelId: FALLBACK_VL_MODEL })
  }

  lfm2VlLoadUi.value = { phase: 'ready' }

  const { processor, tokenizer, model } = stack

  lfm2VlTrace('getCaptioner: tokenizer stop ids', {
    eos_token_id: tokenizer.eos_token_id,
    pad_token_id: tokenizer.pad_token_id,
    device: vlDevice(),
    maxFrameSide: maxFrameSidePx(),
  })
  if (vlDevice() === 'wasm' && typeof sessionStorage !== 'undefined' && !sessionStorage.getItem('lfm2vl-wasm-slow-hint')) {
    sessionStorage.setItem('lfm2vl-wasm-slow-hint', '1')
    console.warn(
      '[LFM2-VL] Режим wasm: первый encode+generate часто занимает много минут и блокирует вкладку (таймеры не тикают). В Chrome задайте в .env VITE_LFM2_VL_DEVICE=webgpu и перезапустите dev — см. .env.example.',
    )
  }

  function buildQuestion(mediapipeLabels: string[]): string {
    const custom = import.meta.env.VITE_LFM2_VL_PROMPT && String(import.meta.env.VITE_LFM2_VL_PROMPT).trim()
    if (custom) return custom
    const labels = mediapipeLabels.length ? mediapipeLabels.join(', ') : '(none)'
    return [
      'You are a vision-language model. Extract as much information as you reliably can from the image.',
      'Do NOT be brief. If uncertain, say so explicitly and offer 1–3 plausible alternatives.',
      '',
      'Return a structured answer in English with these sections (use headings):',
      '1) Scene overview (setting, time of day, mood, lighting, weather)',
      '2) Objects and entities (list; include approximate position/size/color/material; notable attributes)',
      '3) Actions / interactions / events (what seems to be happening right now)',
      '4) Spatial layout (foreground/mid/background; left/center/right; depth cues)',
      '5) Text and symbols (any readable text; signage; logos; numbers; UI)',
      '6) Human-related details if present (people count, pose, clothing, emotion; do not guess identity)',
      '7) Notable anomalies or risks (unexpected elements, motion blur, occlusions, reflections)',
      '8) High-confidence facts vs low-confidence guesses (separate lists)',
      '',
      `Extra hint from a separate detector (may be noisy): ${labels}`,
    ].join('\n')
  }

  return async (img: HTMLCanvasElement, mediapipeLabels: string[]) => {
    lfm2VlTrace('captioner run: canvas', { w: img.width, h: img.height })
    const tRun = performance.now()
    const image = await RawImage.read(img)
    lfm2VlTrace('captioner run: RawImage.read ok', { w: image.width, h: image.height })
    const chatMessages = [
      {
        role: 'user' as const,
        content: [{ type: 'image' as const }, { type: 'text' as const, text: buildQuestion(mediapipeLabels) }],
      },
    ]
    const promptText = processor.apply_chat_template(chatMessages, {
      add_generation_prompt: true,
      tokenize: false,
    }) as string
    lfm2VlTrace('captioner run: chat_template', { promptLen: promptText.length })

    const inputs = await processor(image, promptText)
    const inputLen = Number(inputs.input_ids.dims.at(-1) ?? 0)
    const maxNew = maxNewTokensForVl()
    const eosId = tokenizer.eos_token_id
    const padId = tokenizer.pad_token_id ?? eosId
    const genArgs = {
      ...inputs,
      do_sample: false,
      max_new_tokens: maxNew,
      ...(eosId != null ? { eos_token_id: eosId } : {}),
      ...(padId != null ? { pad_token_id: padId } : {}),
    }
    lfm2VlTrace('captioner run: processor ok → generate', {
      inputLen,
      max_new_tokens: maxNew,
      timeoutMs: generateTimeoutMs(),
      eos_token_id: eosId,
      pad_token_id: padId,
    })

    const output = await generateWithOptionalTimeout(
      model as { generate: (opts: object) => Promise<unknown> },
      genArgs,
    )
    const sequences =
      output && typeof output === 'object' && 'sequences' in output
        ? (output as { sequences: import('@huggingface/transformers').Tensor }).sequences
        : (output as import('@huggingface/transformers').Tensor)

    const row = sequences.tolist()[0] as bigint[]
    const newToks = row.slice(inputLen)
    if (newToks.length === 0) {
      lfm2Warn('captioner run: модель не добавила новых токенов после промпта')
    }
    const answer = tokenizer.decode(newToks, { skip_special_tokens: true })

    lfm2VlTrace('captioner run: done', {
      ms: Math.round(performance.now() - tRun),
      answerLen: answer.length,
      preview: answer.slice(0, 160),
    })
    return answer.trim()
  }
}

async function describeSceneWithLfm2VlImpl(
  source: HTMLVideoElement | HTMLCanvasElement,
  mediapipeLabels: string[],
): Promise<string> {
  lfm2VlTrace('describeSceneWithLfm2Vl: enter', {
    enabled: vlEnabled(),
    requestedModel: primaryModelId(),
    loadedModelId,
    sourceType: source instanceof HTMLVideoElement ? 'HTMLVideoElement' : 'HTMLCanvasElement',
    labels: mediapipeLabels,
  })

  if (!vlEnabled()) {
    lfm2VlLoadUi.value = { phase: 'idle' }
    return buildFallbackSceneDescription(mediapipeLabels)
  }
  try {
    if (!pipelinePromise) {
      pipelinePromise = getCaptioner()
    }
    const run = await pipelinePromise
    let canvas: HTMLCanvasElement
    if (source instanceof HTMLVideoElement) {
      if (
        source.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
        source.videoWidth < 2 ||
        source.videoHeight < 2
      ) {
        lfm2VlTrace('describeSceneWithLfm2Vl: видео ещё без кадра, пропуск VLM', {
          readyState: source.readyState,
          videoWidth: source.videoWidth,
          videoHeight: source.videoHeight,
        })
        return buildFallbackSceneDescription(mediapipeLabels)
      }
      const vw = source.videoWidth
      const vh = source.videoHeight
      const w = Math.min(maxFrameSidePx(), vw || 640)
      const h = Math.round((w * (vh || 480)) / Math.max(1, vw || 640))
      const c = document.createElement('canvas')
      c.width = Math.max(1, w)
      c.height = Math.max(1, h || 288)
      const ctx = c.getContext('2d')
      if (ctx) ctx.drawImage(source, 0, 0, c.width, c.height)
      else lfm2Warn('describeSceneWithLfm2Vl: no 2d context')
      canvas = c
    } else {
      canvas = source
    }
    const text = await run(canvas, mediapipeLabels)
    if (!text) {
      return buildFallbackSceneDescription(mediapipeLabels)
    }
    return text
  } catch (e) {
    pipelinePromise = null
    loadedModelId = null
    lfm2VlLoadUi.value = { phase: 'idle' }
    lfm2Err('describeSceneWithLfm2Vl: ERROR → fallback', e)
    if (e instanceof Error) lfm2Err('stack', e.stack)
    return buildFallbackSceneDescription(mediapipeLabels)
  }
}

export function describeSceneWithLfm2Vl(
  source: HTMLVideoElement | HTMLCanvasElement,
  mediapipeLabels: string[],
): Promise<string> {
  const p = vlDescribeChain.then(() => describeSceneWithLfm2VlImpl(source, mediapipeLabels))
  vlDescribeChain = p.then(
    () => undefined,
    () => undefined,
  )
  return p
}
