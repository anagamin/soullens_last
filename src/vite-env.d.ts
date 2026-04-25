/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 'true' — отправлять debug-пейлоад «взора» в чат (по умолчанию выключено) */
  readonly VISION_DEBUG?: string
  readonly VITE_GPTUNNEL_API_KEY?: string
  readonly VITE_GPTUNNEL_BASE_URL?: string
  readonly VITE_GPTUNNEL_MODEL?: string
  /** 'true' | 'false' — локальное описание сцены через LFM2-VL (ONNX) */
  readonly VITE_LFM2_VL_ENABLED?: string
  /**
   * Hugging Face id. По умолчанию `onnx-community/LFM2-VL-450M-ONNX`; при ошибке с другим id
   * подставляется тот же 450M как резерв.
   */
  readonly VITE_LFM2_VL_MODEL?: string
  /** 'true' — логи [LFM2-VL] в консоли вне dev */
  readonly VITE_LFM2_VL_DEBUG?: string
  /** `wasm` | `webgpu` */
  readonly VITE_LFM2_VL_DEVICE?: string
  /**
   * `true` — ORT WASM в worker (UI при загрузке отзывчивее; у LFM2-VL `generate` может зависнуть).
   * По умолчанию proxy выключен.
   */
  readonly VITE_LFM2_VL_WASM_PROXY?: string
  /** Макс. новых токенов при описании сцены (8–256), по умолчанию 48 */
  readonly VITE_LFM2_VL_MAX_NEW_TOKENS?: string
  /** Таймаут `model.generate`, мс (≥10000), по умолчанию 240000 */
  readonly VITE_LFM2_VL_GENERATE_TIMEOUT_MS?: string
  /** Макс. ширина кадра для VLM, 224–512, по умолчанию 384 */
  readonly VITE_LFM2_VL_MAX_FRAME_SIDE?: string
  /** ONNX graphOptimizationLevel: disabled|basic|extended|layout|all */
  readonly VITE_LFM2_VL_ONNX_GRAPH_OPT?: string
  /** Текст вопроса к VLM (в шаблоне чата user) */
  readonly VITE_LFM2_VL_PROMPT?: string
  /** `balanced` | `quality` — пресет квантизации ONNX (onnx-community) */
  readonly VITE_LFM2_VL_WEIGHTS_PRESET?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
