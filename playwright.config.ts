import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './tests/browser',
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: origin },
  webServer: {
    command: 'npm run build -- --config tests/support/vite.config.ts && npm run preview -- --config tests/support/vite.config.ts --host 127.0.0.1 --port 4173 --strictPort',
    url: origin,
    timeout: 90_000,
  },
});
