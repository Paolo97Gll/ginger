import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'ginger',
    compatibilityDate: '2026-12-19',
    assets: {
      notFoundHandling: 'single-page-application',
    },
  },
});
