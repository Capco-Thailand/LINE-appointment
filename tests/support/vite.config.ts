import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = new URL('../../dist/playwright/', import.meta.url);

export default defineConfig(({ isPreview }) => {
  if (!isPreview) {
    mkdirSync(root, { recursive: true });
    copyFileSync(new URL('../../index.html', import.meta.url), new URL('index.html', root));
  }

  return {
    root: fileURLToPath(root),
    publicDir: fileURLToPath(new URL('../../public', import.meta.url)),
    plugins: [
      react(),
      tailwindcss(),
      cloudflare({
        configPath: fileURLToPath(new URL('../../wrangler.jsonc', import.meta.url)),
        config: {
          vars: { APP_ORIGIN: 'http://127.0.0.1:4173', ALLOW_INSECURE_LOCAL_SESSION_COOKIE: 'true' },
        },
        inspectorPort: isPreview ? 0 : undefined,
        persistState: false,
        remoteBindings: false,
      }),
    ],
    define: {
      'import.meta.env.VITE_LIFF_ID': JSON.stringify('synthetic-liff-id'),
      'import.meta.env.GATHERING_TEST_ANALYTICS': 'true',
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('../../src/client', import.meta.url)),
        '@line/liff': fileURLToPath(new URL('./mock-liff.ts', import.meta.url)),
        '/src/client/main.tsx': fileURLToPath(new URL('../../src/client/main.tsx', import.meta.url)),
      },
    },
  };
});
