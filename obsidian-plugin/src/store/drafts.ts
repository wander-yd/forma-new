// What a map had at the moment its page closed with a save not finished (the web version: a reload or closing the tab
// while a write is running loses that write). The latest map is kept on this device (the browser's IndexedDB, never
// in the folder), and read in when the file is opened next (FileSaver.recover). No page, no timers: a calculation file.

import { movedPath } from './saves';

/** The whole map as it was when the page went (packed like a save), and when it was last edited (ms). */
export interface Draft {
  bytes: Uint8Array;
  at: number;
}

export interface Drafts {
  /** Keeps [draft] for the map at [path]. Must start its write before returning: the page may be going. */
  put(path: string, draft: Draft): void;
  /** What is kept for the map at [path]; null when nothing is (or it cannot be read). */
  get(path: string): Promise<Draft | null>;
  /** Forgets what is kept for [path]. */
  clear(path: string): Promise<void>;
  /** The file or folder [from] is at [to] now: what is kept for it is found there. */
  moved?(from: string, to: string): void;
}

/** Kept in memory only (tests, and where no IndexedDB is). */
export class MemoryDrafts implements Drafts {
  readonly kept = new Map<string, Draft>();
  put(path: string, draft: Draft): void { this.kept.set(path, draft); }
  async get(path: string): Promise<Draft | null> { return this.kept.get(path) ?? null; }
  async clear(path: string): Promise<void> { this.kept.delete(path); }
  moved(from: string, to: string): void {
    for (const [path, draft] of [...this.kept]) { const now = movedPath(path, from, to); if (now !== null) { this.kept.delete(path); this.kept.set(now, draft); } }
  }
}
