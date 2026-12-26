// The page side of smoke/pdf-pages.mjs: the real attach/pdfpages.ts with the real PDF.js, and the PDFs of smoke/pdf/.
import { type PdfAsk, type PdfPicture, type PdfShown, PdfPages, browserPaper } from '../src/attach/pdfpages';
import type { PdfJs } from '../src/core/platform';

type Lib = PdfJs & { GlobalWorkerOptions: { workerSrc: string } };
let lib: Lib | null = null;
/** PDF.js, loaded once; [log] counts what is opened and closed. */
const load = async (): Promise<Lib> => {
  if (lib) return lib;
  const module = await import(`${location.origin}/pdfjs/build/pdf.min.mjs`).catch(() => null) as Lib | null;
  if (module) lib = module;
  else { // versions before 4 are a plain script
    await new Promise((done, fail) => {
      const s = document.createElement('script');
      s.src = '/pdfjs/build/pdf.min.js';
      s.onload = done; s.onerror = fail;
      document.head.append(s);
    });
    lib = (window as unknown as { pdfjsLib: Lib }).pdfjsLib;
  }
  lib.GlobalWorkerOptions.workerSrc = `/pdfjs/build/pdf.worker.min.${module ? 'mjs' : 'js'}`;
  return lib;
};

const log = { open: 0, most: 0, opened: 0 };
const made = (o: { phone?: boolean; tables?: boolean; opts?: Record<string, unknown> }): PdfPages => new PdfPages({
  source: async () => {
    const real = await load();
    const counted: PdfJs = { getDocument: (from) => {
      const task = real.getDocument({ ...from, ...o.opts });
      log.opened++;
      log.most = Math.max(log.most, ++log.open);
      return { promise: task.promise, destroy: () => { log.open--; return task.destroy(); } };
    } };
    return { lib: counted, ...(o.tables === false ? {} : { data: `${location.origin}/pdfjs/` }) };
  },
  read: async (path) => new Uint8Array(await (await fetch(`/files/${path}`)).arrayBuffer()),
  phone: !!o.phone,
  paper: browserPaper,
});

/** What the picture shows: how much of its left edge, of its lower half and of all of it is dark, and its first pixel. */
async function look(p: PdfPicture): Promise<{ w: number; h: number; left: number; lower: number; ink: number; corner: number[] }> {
  const img = new Image();
  img.src = p.url;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const dark = (x: number, y: number, w: number, h: number): number => {
    const d = g.getImageData(x, y, w, h).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 128) n++;
    return Math.round((n / (d.length / 4)) * 1000) / 1000;
  };
  return {
    w: c.width, h: c.height, left: dark(Math.floor(c.width / 100), 0, 1, c.height), lower: dark(0, Math.floor(c.height * 0.6), c.width, Math.floor(c.height * 0.3)),
    ink: dark(0, 0, c.width, c.height), corner: [...g.getImageData(c.width - 1, 0, 1, 1).data],
  };
}

/** Does this machine have a font for Chinese? Without one (CI) two words look the same, and PDF.js, which leaves such text to the system's fonts, draws none. */
function writesChinese(): boolean {
  const word = (w: string): string => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!;
    g.font = '40px sans-serif';
    g.fillText(w, 0, 50);
    return c.toDataURL();
  };
  return word('睡') !== word('眠');
}

const ask = (path: string, page = 1, more: Partial<PdfAsk> = {}): PdfAsk => ({ path, stamp: '1', bytes: 1000, page, ...more });
/** What [path] shows once nothing more comes: the page asked for is there (sharp when asked for), or it is said why not. */
function settled(pages: PdfPages, a: PdfAsk): Promise<PdfShown> {
  return new Promise((done) => {
    const place = pages.place(() => look1());
    const look1 = (): void => {
      const s = place.want(a);
      if (s.trouble || (s.picture?.page === s.page && (!a.sharp || s.picture.w > 800))) done(s);
    };
    look1();
  });
}

Object.assign(window, { pdf: { made, look, ask, settled, log, load, writesChinese } });
