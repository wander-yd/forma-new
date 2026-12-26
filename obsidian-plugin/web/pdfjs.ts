// PDF.js for the web version (docs/design/read-pdf.md, step R5): Obsidian brings its own, a browser does not give one to
// pages, so it is a folder of files beside the page (pdfjs/, put there by web/pdf-files.mjs from the pdfjs-dist package:
// its build for older browsers), fetched the first time a page of a PDF is to be shown.

import type { PdfJs, PdfSource } from '../src/core/platform';

type Loaded = PdfJs & { GlobalWorkerOptions: { workerSrc: string } };

/** [base]: the address of the page, which pdfjs/ is beside. */
export function webPdf(base: () => string, load: (url: string) => Promise<unknown> = (url) => import(url)): PdfSource {
  let failed = 0;
  return async () => {
    const at = (name: string): string => new URL(`pdfjs/${name}`, base()).href;
    let lib: Loaded;
    try {
      // (A browser may remember that an address did not load: after a lost signal it is asked for by another one.)
      lib = (await load(at('pdf.min.mjs') + (failed ? `?again=${failed}` : ''))) as Loaded;
    } catch (e) {
      failed++;
      throw e;
    }
    lib.GlobalWorkerOptions.workerSrc = at('pdf.worker.min.mjs');
    return { lib, data: at('') };
  };
}
