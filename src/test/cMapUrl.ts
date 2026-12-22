/**
 * Test-only stand-in for `src/engine/cMapUrl.ts`. Under Node, pdf.js reads
 * character maps from disk rather than fetching them, so it needs a path.
 *
 * Wired up by the `test.alias` entry in `vite.config.ts`.
 */

import { createRequire } from 'node:module';
import { dirname, join, sep } from 'node:path';

const require = createRequire(import.meta.url);

export default join(dirname(require.resolve('pdfjs-dist/package.json')), 'cmaps') + sep;
