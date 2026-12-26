// What a thing on a space was left showing, on this device only: the page of a PDF (pdfmemory.ts), the sheet of an Excel
// file (sheetmemory.ts). Changing it is no change to the file, so it is not saved, synced or merged, and a phone and a
// desktop keep their own. Kept by the space's file and the Node's id, so the same file put twice has two places. The
// storage is passed in, so this only calculates.

import type { KeyValue } from '../space/viewmemory';

/** How many places are remembered; the ones changed longest ago are forgotten first. */
export const MAX_SPOTS = 500;

/** [value, when] */
type Kept = [unknown, number];
type Table = Record<string, Record<string, Kept>>;

export class SpotMemory<V> {
  /** [key]: the one storage key all files' places are kept under. [valid]: a kept value as it is used, null when it is none. */
  constructor(private readonly key: string, private readonly valid: (v: unknown) => V | null, private readonly store: KeyValue, private readonly now: () => number = () => Date.now()) {}

  /** Everything kept (read each time: another tab or window of the app may have written since). */
  private read(): Table {
    try {
      const v: unknown = JSON.parse(this.store.get(this.key) ?? '{}');
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Table;
    } catch { /* nothing kept, or unreadable: start empty */ }
    return {};
  }

  private write(table: Table): void {
    try { this.store.set(this.key, JSON.stringify(table)); } catch { /* full or denied: not kept */ }
  }

  /** What Node [id] of the space at [path] was left at, or null when it was never changed here. */
  get(path: string, id: string): V | null {
    return this.valid(this.read()[path]?.[id]?.[0]);
  }

  set(path: string, id: string, value: V): void {
    const table = this.read();
    (table[path] ??= {})[id] = [value, this.now()];
    const all = Object.entries(table).flatMap(([p, ids]) => Object.entries(ids).map(([i, k]) => ({ p, i, t: k?.[1] ?? 0 })));
    if (all.length > MAX_SPOTS) {
      for (const { p, i } of all.sort((a, b) => a.t - b.t).slice(0, all.length - MAX_SPOTS)) {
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
