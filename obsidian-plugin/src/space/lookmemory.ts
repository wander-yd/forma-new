// The Display options (Hide Done, filters) each Forma file was last given, on this device: never in the file, so nothing is
// saved to it, synced or merged, and a phone and a desktop keep their own. A tab that opens the file again starts with
// them; while a tab is open its own options rule (space/display.ts). The storage is passed in, so this only calculates.

import { type LookOptions, NO_LOOK } from './hide';
import { LOOK_KEY, lookState, readLook } from './display';
import type { KeyValue } from './viewmemory';

/** The one key all files' options are kept under. */
export const LOOKS_KEY = 'forma-last-looks';
/** How many files are remembered; the ones set longest ago are forgotten first. */
export const MAX_LOOKS = 200;

interface Kept { look: unknown; t: number }
type Table = Record<string, Kept>;

export class LookMemory {
  constructor(private readonly store: KeyValue, private readonly now: () => number = () => Date.now()) {}

  /** Everything kept (read each time: another tab or window of the app may have written since). */
  private read(): Table {
    try {
      const v: unknown = JSON.parse(this.store.get(LOOKS_KEY) ?? '{}');
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Table;
    } catch { /* nothing kept, or unreadable: start empty */ }
    return {};
  }

  private write(table: Table): void {
    try { this.store.set(LOOKS_KEY, JSON.stringify(table)); } catch { /* full or denied: not kept */ }
  }

  /** The options [path] was last given; none on when nothing is kept for it. */
  get(path: string): LookOptions {
    const k = this.read()[path];
    return k ? readLook({ [LOOK_KEY]: k.look }) : NO_LOOK;
  }

  /** Keeps [o] for [path]; with nothing on, the file is forgotten. */
  set(path: string, o: LookOptions): void {
    const table = this.read();
    const look = lookState(o);
    if (!look) {
      if (!(path in table)) return;
      delete table[path];
    } else {
      table[path] = { look, t: this.now() };
      const paths = Object.keys(table);
      if (paths.length > MAX_LOOKS) {
        paths.sort((a, b) => (table[a].t ?? 0) - (table[b].t ?? 0));
        for (const p of paths.slice(0, paths.length - MAX_LOOKS)) delete table[p];
      }
    }
    this.write(table);
  }

  /** The file, or folder, [from] is now [to]: what was kept for it (and for the files in it) goes along. */
  renamed(from: string, to: string): void {
    const table = this.read();
    const moved = Object.keys(table).filter((p) => p === from || p.startsWith(`${from}/`));
    if (moved.length === 0) return;
    const kept = moved.map((p): [string, Kept] => [to + p.slice(from.length), table[p]]);
    for (const p of moved) delete table[p];
    for (const [p, k] of kept) table[p] = k;
    this.write(table);
  }

  /** The file, or folder, [path] is gone: a later file of the same name starts with everything shown. */
  deleted(path: string): void {
    const table = this.read();
    const gone = Object.keys(table).filter((p) => p === path || p.startsWith(`${path}/`));
    if (gone.length === 0) return;
    for (const p of gone) delete table[p];
    this.write(table);
  }
}
