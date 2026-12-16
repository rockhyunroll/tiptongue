import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // 'prompt' left a new worker waiting forever (the app has no prompt UI), so the demo kept showing an old version.
      registerType: 'autoUpdate',
      manifest: {
        name: 'Tiptongue',
        short_name: 'Tiptongue',
        description: 'Korean vocabulary practice',
        lang: 'en',
        display: 'standalone',
        start_url: '.', // relative to the manifest, so it follows --base
        background_color: '#e0f7fd',
        theme_color: '#15803d',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
    }),
  ],
  test: { include: ['tests/unit/**/*.test.ts'], env: { VITE_SAMPLE: '1' } },
});
