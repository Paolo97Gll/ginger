import { cloudflare } from '@cloudflare/vite-plugin';
import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => ({
  // The generated city dataset is a binary asset (also imported as an inline asset by the tests).
  assetsInclude: ['**/*.bin'],
  // MapLibre alone is about 1 MB, in a chunk loaded only with the map.
  build: { chunkSizeWarningLimit: 1100 },
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Ginger',
        short_name: 'Ginger',
        description: 'Offline-first solar calculations for outdoor photography',
        display: 'standalone',
        start_url: '/',
        theme_color: '#ffffff',
        background_color: '#000000',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // woff2 only: every browser with service workers supports it, the .woff fallbacks would only add ~175 kB.
        globPatterns: ['**/*.{js,css,html,woff2,svg,png,json,webmanifest,bin,txt}'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/map\//, /\.txt$/],
        // The offline map is large and downloaded by the app itself (src/map/offlineMap.ts).
        globIgnores: ['map/**'],
      },
    }),
    // The Cloudflare plugin moves the output to .cloudflare/: only the deploy build uses it, dist/ stays for Docker and preview.
    ...(mode === 'cloudflare' ? [cloudflare()] : []),
  ],
}));
