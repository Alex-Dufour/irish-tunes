import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  build: { target: 'safari18' },
  plugins: [VitePWA({
    // La mise à jour s'applique au prochain lancement : elle n'interrompt jamais une analyse.
    registerType: 'prompt',
    injectRegister: 'script-defer',
    manifest: {
      name: 'Mes tunes', short_name: 'Mes tunes', lang: 'fr', display: 'standalone',
      description: 'Ma bibliothèque de musique irlandaise', start_url: './', scope: './',
      background_color: '#eef2ee', theme_color: '#eef2ee',
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    },
    workbox: {
      globPatterns: ['**/*.{html,js,mjs,css,svg,png,wasm,pfb,ttf}'],
      globIgnores: ['**/*_nowasm_fallback.js', '**/quickjs-eval.*'],
      maximumFileSizeToCacheInBytes: 5e6,
    },
  })],
})
