import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import tailwind from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
const target = process.env.API_ORIGIN || 'http://127.0.0.1:8080';
// Optional trusted certificate for a phone preview. Keep both files outside the project.
const { LOCAL_PREVIEW_CERT: cert, LOCAL_PREVIEW_KEY: key } = process.env;
if (!!cert !== !!key)
  throw Error('Provide both LOCAL_PREVIEW_CERT and LOCAL_PREVIEW_KEY.');
export default defineConfig({
  preview:
    cert && key
      ? { https: { cert: readFileSync(cert), key: readFileSync(key) } }
      : {},
  plugins: [react(), tailwind()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    proxy: {
      '^/api(?!/v1/dining/scan(?:$|[?]))': target,
      '/socket.io': { target, ws: true },
      '^/staff(?:$|[?]|/(?:staff[.]css|(?:app|manage|operations|ui)[.]js)(?:$|[?]))':
        target,
    },
  },
  test: { environment: 'jsdom', include: ['src/**/*.test.ts?(x)'] },
});
