import {
  FilesetResolver,
  ObjectDetector,
  type ObjectDetectorOptions,
} from '@mediapipe/tasks-vision'

const WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
const MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite'

export class MediapipeObjectService {
  private detector: ObjectDetector | null = null
  private readonly scoreBarrier: number

  constructor() {
    const raw = String(import.meta.env.VITE_MEDIAPIPE_SCORE_BARRIER ?? '').trim()
    const n = Number(raw)
    this.scoreBarrier = Number.isFinite(n) && n > 0 && n <= 1 ? n : 0.75
  }

  async init(): Promise<void> {
    if (this.detector) return
    const vision = await FilesetResolver.forVisionTasks(WASM_PATH)
    const options: ObjectDetectorOptions = {
      baseOptions: {
        modelAssetPath: MODEL_PATH,
        delegate: 'CPU',
      },
      scoreThreshold: this.scoreBarrier,
      maxResults: 12,
      runningMode: 'VIDEO',
    }
    this.detector = await ObjectDetector.createFromOptions(vision, options)
  }

  dispose(): void {
    this.detector?.close()
    this.detector = null
  }

  /**
   * Возвращает уникальные названия классов COCO (на русском не переводит — как в датасете).
   */
  detectLabels(video: HTMLVideoElement): string[] {
    if (!this.detector || video.readyState < 2) return []
    const res = this.detector.detectForVideo(video, performance.now())
    const names: string[] = []
    for (const d of res.detections) {
      const c = d.categories?.[0]
      const score = typeof c?.score === 'number' ? c.score : 0
      if (c?.categoryName && score >= this.scoreBarrier) names.push(c.categoryName)
    }
    return [...new Set(names)]
  }
}
