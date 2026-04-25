import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.soullens.game',
  appName: 'SoulLens',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
}

export default config
