import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, padding: 0.3, resizeOptions: { background: '#12432c' } },
    apple: { ...minimal2023Preset.apple, padding: 0.3, resizeOptions: { background: '#12432c' } },
  },
  images: ['public/favicon.svg'],
})
