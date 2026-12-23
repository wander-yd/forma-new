// The places visited lately (a Forma space, or a Node or note box in one), newest first: what Quick switch lists with
// nothing typed (docs/design/search.md). Kept on this device only (a key-value store is passed in), never in a .forma
// file, so nothing is saved to a file, synced or merged. This file only calculates.

import type { KeyValue } from '../space/viewmemory';

/** A place gone to: the space [path], or with [id] a Node or note box in it ([title]: what it was called then). */
export interface RecentPlace { path: string; id?: string; title?: string }

/** The one key the list is kept under. */
export const RECENT_KEY = 'forma-recent-places';
/** How many places are remembered. */
export const MAX_RECENT = 50;

const isPlace = (p: unknown): p is RecentPlace => {
  const x = p as Partial<RecentPlace> | null;
  return !!x && typeof x.path === 'string' && (x.id === undefined || typeof x.id === 'string') && (x.title === undefined || typeof x.title === 'string');
};

/** The same file, or (a folder was named) a file in it. */
const within = (path: string, of: string): boolean => path === of || path.startsWith(`${of}/`);

export class RecentPlaces {
  constructor(private readonly store: KeyValue) {}

  /** Newest first (read each time: another tab or window of the app may have written since). */
  list(): RecentPlace[] {
    try {
      const v: unknown = JSON.parse(this.store.get(RECENT_KEY) ?? '[]');
      if (Array.isArray(v)) return v.filter(isPlace);
    } catch { /* nothing kept, or unreadable: start empty */ }
    return [];
  }

  /** [p] was just gone to: it moves to the top. */
  visit(p: RecentPlace): void {
    const rest = this.list().filter((x) => x.path !== p.path || x.id !== p.id);
    this.write([p, ...rest].slice(0, MAX_RECENT));
  }

  /** The file, or folder, [from] is now [to]. */
  renamed(from: string, to: string): void {
    const list = this.list();
    if (!list.some((p) => within(p.path, from))) return;
    this.write(list.map((p) => (within(p.path, from) ? { ...p, path: to + p.path.slice(from.length) } : p)));
  }

  /** The file, or folder, [path] is gone: a later file of the same name is not the same place. */
  deleted(path: string): void {
    const list = this.list();
    const left = list.filter((p) => !within(p.path, path));
    if (left.length !== list.length) this.write(left);
  }

  private write(list: RecentPlace[]): void {
    try { this.store.set(RECENT_KEY, JSON.stringify(list)); } catch { /* full or denied: not kept */ }
  }
}
