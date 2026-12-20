import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'ginger',
    workersDev: false,
    previewUrls: false,
    compatibilityDate: '2026-12-19',
    assets: {
      notFoundHandling: 'single-page-application',
    },
  },
});
