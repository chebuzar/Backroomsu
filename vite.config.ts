import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

// BASE_PATH lets the same build be served from a sub-folder (GitHub Pages: /<repo>/).
// A relative base also works for most static hosts.
const base = process.env.BASE_PATH ?? './';

export default defineConfig({
  base,
  resolve: {
    // Any addon that imports plain "three" must get the same instance as "three/webgpu",
    // otherwise two copies of Three.js would be bundled.
    alias: [{ find: /^three$/, replacement: 'three/webgpu' }],
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4500,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three/ },
            { name: 'rapier', test: /node_modules[\\/]@dimforge/ },
          ],
        },
      },
    },
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/*.png', 'icons/*.svg', 'og-image.png', 'robots.txt', 'sitemap.xml'],
      manifest: {
        name: 'Зоряний стрибун — Star Hopper',
        short_name: 'Зоряний стрибун',
        description: 'Безкоштовний 3D-платформер у браузері: 12 рівнів, 3 боси, скіни.',
        lang: 'uk',
        categories: ['games', 'entertainment'],
        theme_color: '#0b0820',
        background_color: '#0b0820',
        display: 'fullscreen',
        orientation: 'landscape',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2,json}'],
        // The Rapier chunk embeds its WASM, so it is larger than the default 2 MB limit.
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
  },
});
