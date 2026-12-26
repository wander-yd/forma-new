// PDF.js as Obsidian brings it (loadPdfJs, a documented function; the same on a computer and a phone), for
// attach/pdfpages.ts. The caller hands loadPdfJs in, so this file has no run time import of Obsidian.

import type { PdfJs, PdfSource } from '../core/platform';

type Loaded = PdfJs & { GlobalWorkerOptions?: { workerSrc?: string } };

/**
 * The folder PDF.js's tables are in: the one its worker was loaded from, else where Obsidian keeps them. Obsidian does
 * not document it; without the tables a PDF is still shown, but Chinese text that has no font of its own stays empty.
 */
export function pdfData(workerSrc: string | undefined, page: string): string {
  const own = /^(.*\/pdfjs\/)/.exec(workerSrc ?? '')?.[1];
  return new URL(own && !own.startsWith('blob:') ? own : '/lib/pdfjs/', page).href;
}

export const obsidianPdf = (loadPdfJs: () => Promise<unknown>, page: () => string): PdfSource => async () => {
  const lib = (await loadPdfJs()) as Loaded | undefined;
  if (typeof lib?.getDocument !== 'function') throw new Error('Obsidian gave no PDF.js');
  return { lib, data: pdfData(lib.GlobalWorkerOptions?.workerSrc, page()) };
};
