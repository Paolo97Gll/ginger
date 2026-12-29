import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'ginger',
    workersDev: false,
    previewUrls: false,
    compatibilityDate: '2026-12-19',
    assets: {
      // The app routes by URL hash only. A fallback to index.html would be cached by browsers as the missing script.
      notFoundHandling: 'none',
    },
  },
});
