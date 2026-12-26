// PDF.js for the web version (docs/design/read-pdf.md, step R5): Obsidian brings its own, a browser does not give one to
// pages, so it is a folder of files beside the page (pdfjs/, put there by web/pdf-files.mjs from the pdfjs-dist package:
// its build for older browsers), fetched the first time a page of a PDF is to be shown.
//
// Unlike in Obsidian all of it comes over a network that can be lost in the middle. PDF.js copes badly: a worker that
// did not load is never tried again, and a page whose font or character table did not load is drawn without its words.

import type { PdfJs, PdfSource } from '../src/core/platform';

type Loaded = PdfJs & { GlobalWorkerOptions: { workerSrc: string } };

export interface WebPdfNet {
  load: (url: string) => Promise<unknown>;
  get: typeof fetch;
  /** Waits before a table is asked for again. */
  pause: () => Promise<void>;
}

const browser: WebPdfNet = {
  load: (url) => import(url),
  get: (url, init) => fetch(url, init),
  pause: () => new Promise((done) => { setTimeout(done, PAUSE); }),
};

/** A table is asked for this often, this far apart (ms): longer than attach/pdfpages.ts waits for a page, so that a
 * page without its table counts as too slow (and is tried again later) instead of being kept without its words. */
const PAUSE = 2000, TRIES = 25;

/** The file at [url]; throws when it did not come. [gone]: the server says there is none, asking again is no use. */
async function bytes(get: typeof fetch, url: string): Promise<{ data: Uint8Array } | { gone: boolean }> {
  try {
    const r = await get(url);
    if (!r.ok) return { gone: r.status < 500 };
    return { data: new Uint8Array(await r.arrayBuffer()) };
  } catch {
    return { gone: false };
  }
}

/** What PDF.js asks for its tables (its BinaryDataFactory). */
const tablesFrom = (net: WebPdfNet) => class {
  constructor(private readonly at: Record<string, string | null>) {}

  async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const url = `${this.at[kind]}${filename}`;
    for (let n = 1; ; n++) {
      const got = await bytes(net.get, url);
      if ('data' in got) return got.data;
      if (got.gone || n >= TRIES) throw new Error(`Unable to load ${url}`);
      await net.pause();
    }
  }
};

/** [base]: the address of the page, which pdfjs/ is beside. */
export function webPdf(base: () => string, net: WebPdfNet = browser): PdfSource {
  let failed = 0;
  return async () => {
    const at = (name: string): string => new URL(`pdfjs/${name}`, base()).href;
    let lib: Loaded;
    try {
      // (A browser may remember that an address did not load: after a lost signal it is asked for by another one.)
      lib = (await net.load(at('pdf.min.mjs') + (failed ? `?again=${failed}` : ''))) as Loaded;
    } catch (e) {
      failed++;
      throw e;
    }
    // The worker is fetched here and handed over whole, so that PDF.js cannot lose it.
    const worker = await bytes(net.get, at('pdf.worker.min.mjs'));
    if (!('data' in worker)) throw new Error('PDF.js did not load');
    lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([worker.data as BlobPart], { type: 'text/javascript' }));
    const BinaryDataFactory = tablesFrom(net);
    return { lib: { getDocument: (from) => lib.getDocument({ ...from, BinaryDataFactory }) }, data: at('') };
  };
}
