// The files of PDF.js the web version serves beside its page (web/pdfjs.ts): used by web/build.mjs and smoke/web.mjs.
import { cpSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const from = fileURLToPath(new URL('../node_modules/pdfjs-dist/', import.meta.url));

/** Puts PDF.js into [out]/pdfjs/. */
export function copyPdfJs(out) {
  const to = join(out, 'pdfjs');
  mkdirSync(to, { recursive: true });
  // (The build for older browsers: a phone that has not been updated reads the same pages.)
  for (const f of ['legacy/build/pdf.min.mjs', 'legacy/build/pdf.worker.min.mjs', 'LICENSE']) cpSync(join(from, f), join(to, f.slice(f.lastIndexOf('/') + 1)));
  // The tables a PDF may ask for (Chinese without its own font, standard fonts, some scans). Not the part that runs a PDF's scripts.
  for (const d of ['cmaps', 'standard_fonts', 'wasm']) cpSync(join(from, d), join(to, d), { recursive: true, filter: (p) => !/quickjs/i.test(p) });
}
