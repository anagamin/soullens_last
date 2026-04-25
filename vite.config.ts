import path from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const alias: { find: string; replacement: string }[] = [
    { find: '@', replacement: path.resolve(__dirname, './src') },
  ]
  /**
   * При `VITE_LFM2_VL_DEVICE=webgpu` оставляем родной `onnxruntime-web/webgpu` (иначе EP WebGPU
   * в ort.wasm.bundle недоступен). Для wasm (по умолчанию) — подмена на `onnxruntime-web/wasm`,
   * иначе внешние `.onnx_data` часто ломаются с «Module.MountedFiles is not available».
   */
  if (env.VITE_LFM2_VL_DEVICE !== 'webgpu') {
    alias.push({ find: 'onnxruntime-web/webgpu', replacement: 'onnxruntime-web/wasm' })
  }

  return {
    plugins: [vue()],
    /**
     * Помимо стандартных `VITE_*` переменных, сознательно экспонируем `VISION_*` в клиент,
     * чтобы можно было включать/выключать вывод отладочных данных без переименования.
     */
    envPrefix: ['VITE_', 'VISION_'],
    resolve: {
      alias,
    },
    optimizeDeps: {
      exclude: ['@huggingface/transformers'],
    },
    worker: {
      format: 'es',
    },
  }
})
