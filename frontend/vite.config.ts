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
// Tesseract expects stable language filenames and classic worker scripts.
const ocrFiles = new Map([
  ['ocr-worker-v7.js', 'tesseract.js/dist/worker.min.js'],
  ['ocr-core-v7.js', 'tesseract.js-core/tesseract-core-lstm.wasm.js'],
  ...['eng', 'hin', 'ben'].map(
    (code) =>
      [
        code + '.traineddata.gz',
        '@tesseract.js-data/' +
          code +
          '/4.0.0_best_int/' +
          code +
          '.traineddata.gz',
      ] as const,
  ),
]);
function ocrFile(path: string) {
  return readFileSync(new URL('./node_modules/' + path, import.meta.url));
}
export default defineConfig({
  preview:
    cert && key
      ? { https: { cert: readFileSync(cert), key: readFileSync(key) } }
      : {},
  plugins: [
    react(),
    tailwind(),
    {
      name: 'self-host-ocr',
      generateBundle() {
        for (const [file, path] of ocrFiles)
          this.emitFile({
            type: 'asset',
            fileName: 'assets/' + file,
            source: ocrFile(path),
          });
      },
      configureServer(server) {
        server.middlewares.use('/assets', (req, res, next) => {
          const name = req.url?.slice(1) ?? '';
          const path = ocrFiles.get(name);
          if (!path) return next();
          res.setHeader(
            'Content-Type',
            name.endsWith('.js')
              ? 'application/javascript'
              : 'application/octet-stream',
          );
          res.end(ocrFile(path));
        });
      },
    },
  ],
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
