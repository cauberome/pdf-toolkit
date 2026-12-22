import { fileURLToPath } from 'node:url';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Publishes pdf.js's predefined character maps at `cmaps/`, straight from the
 * installed package so they always match its version. The directory's licence
 * file travels with them.
 */
function pdfCMaps(): Plugin {
  const directory = new URL('./node_modules/pdfjs-dist/cmaps/', import.meta.url);
  const names = readdirSync(directory);
  const read = (name: string) => readFileSync(new URL(name, directory));

  return {
    name: 'pdf-cmaps',
    configureServer(server) {
      server.middlewares.use('/cmaps', (request, response, next) => {
        const name = (request.url ?? '').replace(/^\//, '').split('?')[0];
        // Matched against the directory listing, so no other path is readable.
        if (!names.includes(name)) return next();
        response.setHeader('Content-Type', 'application/octet-stream');
        response.end(read(name));
      });
    },
    generateBundle() {
      for (const name of names) {
        this.emitFile({ type: 'asset', fileName: `cmaps/${name}`, source: read(name) });
      }
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), pdfCMaps()],
  base: './',
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Vitest would otherwise collect `e2e/*.spec.ts` by its default glob and
    // fail on Playwright's runner. Those specs belong to `npm run test:e2e`.
    // Listing this replaces the defaults, so the usual two are repeated here.
    exclude: ['**/node_modules/**', '**/dist/**', 'e2e/**'],
    // jsdom has no `Worker`, so pdf.js imports its worker module directly.
    // Vite's `?url` import resolves to a server path Node cannot import, so
    // tests swap in a module exporting the same file as a `file://` URL.
    alias: [
      {
        find: /^pdfjs-dist\/build\/pdf\.worker\.mjs\?url$/,
        replacement: fileURLToPath(new URL('./src/test/pdfWorkerUrl.ts', import.meta.url)),
      },
      // Likewise, character maps are read from disk in Node, not fetched.
      {
        find: /^\.\/cMapUrl$/,
        replacement: fileURLToPath(new URL('./src/test/cMapUrl.ts', import.meta.url)),
      },
    ],
  },
  optimizeDeps: {
    include: ['pdfjs-dist'],
  },
  build: {
    target: 'esnext',
  },
});
