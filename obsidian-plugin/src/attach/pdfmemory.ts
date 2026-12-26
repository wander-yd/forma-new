// The page each PDF on a space was left at, on this device only (docs/design/read-pdf.md section 6): turning a page is no
// change to the file, so it is not saved, synced or merged, and a phone and a desktop keep their own. Kept by the space's
// file and the Node's id, so the same PDF put twice has two places. The storage is passed in, so this only calculates.

import type { KeyValue } from '../space/viewmemory';

/** The one key all files' pages are kept under. */
export const PAGES_KEY = 'forma-pdf-pages';
/** How many PDFs' pages are remembered; the ones turned longest ago are forgotten first. */
export const MAX_PAGES = 500;

/** [page, when] */
type Kept = [number, number];
type Table = Record<string, Record<string, Kept>>;

export class PdfPageMemory {
  constructor(private readonly store: KeyValue, private readonly now: () => number = () => Date.now()) {}

  /** Everything kept (read each time: another tab or window of the app may have written since). */
  private read(): Table {
    try {
      const v: unknown = JSON.parse(this.store.get(PAGES_KEY) ?? '{}');
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Table;
    } catch { /* nothing kept, or unreadable: start empty */ }
    return {};
  }

  private write(table: Table): void {
    try { this.store.set(PAGES_KEY, JSON.stringify(table)); } catch { /* full or denied: not kept */ }
  }

  /** The page Node [id] of the space at [path] was left at, or null when it was never turned here. */
  get(path: string, id: string): number | null {
    const page = this.read()[path]?.[id]?.[0];
    return typeof page === 'number' && page >= 1 ? Math.floor(page) : null;
  }

  set(path: string, id: string, page: number): void {
    const table = this.read();
    (table[path] ??= {})[id] = [page, this.now()];
    const all = Object.entries(table).flatMap(([p, ids]) => Object.entries(ids).map(([i, k]) => ({ p, i, t: k?.[1] ?? 0 })));
    if (all.length > MAX_PAGES) {
      for (const { p, i } of all.sort((a, b) => a.t - b.t).slice(0, all.length - MAX_PAGES)) {
        delete table[p][i];
        if (Object.keys(table[p]).length === 0) delete table[p];
      }
    }
    this.write(table);
  }

  /** The file, or folder, [from] is now [to]: what was kept for it (and for the files in it) goes along. */
  renamed(from: string, to: string): void {
    const table = this.read();
    const moved = Object.keys(table).filter((p) => p === from || p.startsWith(`${from}/`));
    if (moved.length === 0) return;
    const kept = moved.map((p): [string, Table[string]] => [to + p.slice(from.length), table[p]]);
    for (const p of moved) delete table[p];
    for (const [p, ids] of kept) table[p] = ids;
    this.write(table);
  }

  /** The file, or folder, [path] is gone. */
  deleted(path: string): void {
    const table = this.read();
    const gone = Object.keys(table).filter((p) => p === path || p.startsWith(`${path}/`));
    if (gone.length === 0) return;
    for (const p of gone) delete table[p];
    this.write(table);
  }
}
