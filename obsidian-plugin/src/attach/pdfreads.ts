// Which PDF was read in a Forma space, and the page reached, on this device (docs/design/read-pdf.md section 6, step R2),
// for another plugin to read: Reading Log asks app.plugins.plugins['xmind-trial'].api. Forma keeps the list and only
// gives copies of it; nothing here is written to any file. The storage and the timer are passed in, so this only
// calculates. Later versions only add fields; `version` goes up only if one changes.

import type { KeyValue } from '../space/viewmemory';
import type { PdfPages } from './pdfpages';

export interface PdfRead {
  /** The PDF's path in the vault. */
  path: string;
  /** The page it was left at, from 1. */
  page: number;
  pages: number;
  /** When, ms since 1970. */
  at: number;
}

export interface FormaApi {
  version: 1;
  /** What was read on this device, the latest first. */
  pdfReads(): PdfRead[];
  /** [on] hears a PDF about 2 seconds after its last page turn; the returned function stops that. */
  onPdfRead(on: (r: PdfRead) => void): () => void;
}

/** What the map screen needs to show PDF pages: the plugin's one [pages], and where a page turned is told. */
export interface PdfService {
  readonly pages: PdfPages;
  /** Nothing else here opens a PDF (no Obsidian around the page): a PDF asked for is read full screen (screen/pdfnotes.ts readFile). */
  readonly only?: boolean;
  read(path: string, page: number, pages: number): void;
}

export const READS_KEY = 'forma-pdf-reads';
export const MAX_READS = 200;
/** A listener hears of a PDF once its pages have not been turned for this long (ms). */
export const QUIET = 2000;

const under = (p: string, path: string): boolean => p === path || p.startsWith(`${path}/`);

export class PdfReads {
  private readonly on = new Set<(r: PdfRead) => void>();
  private readonly waiting = new Map<string, () => void>();

  /** [later]: runs [f] in [ms], and returns the way to call it off. */
  constructor(private readonly store: KeyValue, private readonly later: (ms: number, f: () => void) => () => void, private readonly now: () => number = () => Date.now()) {}

  all(): PdfRead[] {
    try {
      const v: unknown = JSON.parse(this.store.get(READS_KEY) ?? '[]');
      if (Array.isArray(v)) {
        return (v as PdfRead[]).filter((r) => r && typeof r.path === 'string' && typeof r.page === 'number' && typeof r.pages === 'number' && typeof r.at === 'number')
          .map(({ path, page, pages, at }) => ({ path, page, pages, at }));
      }
    } catch { /* nothing kept, or unreadable */ }
    return [];
  }

  private write(list: PdfRead[]): void {
    try { this.store.set(READS_KEY, JSON.stringify(list.slice(0, MAX_READS))); } catch { /* full or denied: not kept */ }
  }

  /** A page of the PDF at [path] was turned to. */
  read(path: string, page: number, pages: number): void {
    this.write([{ path, page, pages, at: this.now() }, ...this.all().filter((r) => r.path !== path)]);
    this.tell(path);
  }

  /** Tells the listeners of the PDF at [path] once it has been quiet for a while. */
  private tell(path: string): void {
    this.waiting.get(path)?.();
    this.waiting.set(path, this.later(QUIET, () => {
      this.waiting.delete(path);
      const r = this.all().find((x) => x.path === path);
      if (!r) return;
      // (A listener that fails is its own plugin's trouble, never Forma's.)
      for (const f of this.on) try { f({ ...r }); } catch (e) { console.error('Forma: a PDF listener failed', e); }
    }));
  }

  renamed(from: string, to: string): void {
    const list = this.all();
    if (list.some((r) => under(r.path, from))) this.write(list.map((r) => (under(r.path, from) ? { ...r, path: to + r.path.slice(from.length) } : r)));
    // (One not told of yet is told of under its new name.)
    for (const [path, off] of [...this.waiting]) {
      if (!under(path, from)) continue;
      off();
      this.waiting.delete(path);
      this.tell(to + path.slice(from.length));
    }
  }

  deleted(path: string): void {
    const list = this.all();
    if (list.some((r) => under(r.path, path))) this.write(list.filter((r) => !under(r.path, path)));
  }

  api(): FormaApi {
    return Object.freeze({
      version: 1 as const,
      pdfReads: () => this.all(),
      onPdfRead: (f: (r: PdfRead) => void) => {
        const own = (r: PdfRead): void => f(r); // (the same function given twice is two listeners)
        this.on.add(own);
        return () => { this.on.delete(own); };
      },
    });
  }

  close(): void {
    for (const off of this.waiting.values()) off();
    this.waiting.clear();
    this.on.clear();
  }
}
