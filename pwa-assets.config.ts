import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, padding: 0.3, resizeOptions: { background: '#1b5e3f' } },
    apple: { ...minimal2023Preset.apple, padding: 0.3, resizeOptions: { background: '#1b5e3f' } },
  },
  images: ['public/favicon.svg'],
})
