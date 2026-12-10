/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Rutas relativas para que funcione en cualquier hosting (también en subcarpetas).
export default defineConfig({
  base: './',
  // Compatibilidad con versiones de iOS algo antiguas.
  build: {
    target: ['es2020', 'safari14', 'chrome90'],
    // Todo en un solo archivo: si la app se actualiza mientras está abierta, no puede faltar un trozo
    // («Importing a module script failed»). Para uso personal y precargada sin conexión, no penaliza.
    rollupOptions: { output: { inlineDynamicImports: true } },
    chunkSizeWarningLimit: 1200,
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Flashcards',
        short_name: 'Flashcards',
        description: 'Flashcards con repetición espaciada',
        lang: 'es',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#F2F2F7',
        theme_color: '#F2F2F7',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: 'index.html',
      },
    }),
  ],
  test: {
    environment: 'node',
    setupFiles: ['fake-indexeddb/auto'],
  },
})
