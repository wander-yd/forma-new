// PDF.js for the web version (docs/design/read-pdf.md, step R5): Obsidian brings its own, a browser does not give one to
// pages, so it is a folder of files beside the page (pdfjs/, put there by web/pdf-files.mjs from the pdfjs-dist package:
// its build for older browsers), fetched the first time a page of a PDF is to be shown.
//
// Unlike in Obsidian all of it comes over a network that can be lost in the middle. PDF.js copes badly: a worker that
// did not load is never tried again, and a page whose font or character table did not load is drawn without its words.

import type { PdfJs, PdfKit, PdfSource } from '../src/core/platform';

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

/** How long after a table did not come it is asked for again (ms). */
const PAUSE = 2000;

/** The file at [url]; when it did not come, [gone]: the server has none, asking again is no use. */
async function bytes(get: typeof fetch, url: string, signal?: AbortSignal): Promise<{ data: Uint8Array } | { gone: boolean }> {
  try {
    const r = await get(url, { signal });
    // (Too long, too early, too many: "not now".)
    if (!r.ok) return { gone: r.status < 500 && ![408, 425, 429].includes(r.status) };
    return { data: new Uint8Array(await r.arrayBuffer()) };
  } catch {
    return { gone: false };
  }
}

/**
 * What PDF.js asks for its tables (its BinaryDataFactory), for one PDF. A table is asked for as long as that PDF is
 * open: PDF.js shares one among the pages, and draws a page without its words when it is refused. A page that waits too
 * long counts as too slow (attach/pdfpages.ts), which closes the PDF, and is drawn anew later.
 */
const tablesFrom = (net: WebPdfNet, closed: AbortSignal) => class {
  constructor(private readonly at: Record<string, string | null>) {}

  async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const url = `${this.at[kind]}${filename}`;
    for (;;) {
      const got = await bytes(net.get, url, closed);
      if ('data' in got) return got.data;
      if (got.gone || closed.aborted) throw new Error(`Unable to load ${url}`);
      await net.pause();
    }
  }
};

/** [base]: the address of the page, which pdfjs/ is beside. */
export function webPdf(base: () => string, net: WebPdfNet = browser): PdfSource {
  let failed = 0;
  /** Loaded once for the page, however many folders ask. */
  let kit: Promise<PdfKit> | null = null;
  const load = async (): Promise<PdfKit> => {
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
    const getDocument: PdfJs['getDocument'] = (from) => {
      const closed = new AbortController(); // (a request that stalls is given up with its PDF)
      const task = lib.getDocument({ ...from, BinaryDataFactory: tablesFrom(net, closed.signal) });
      return { promise: task.promise, destroy: () => { closed.abort(); return task.destroy(); } };
    };
    return { lib: { getDocument }, data: at('') };
  };
  return () => (kit ??= load().catch((e: unknown) => { kit = null; throw e; }));
}
