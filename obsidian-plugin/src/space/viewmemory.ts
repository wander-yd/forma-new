// Where each Forma file was last seen on screen: its pan and zoom, kept per file on this device (never in the file, so
// nothing is saved to it, synced or merged: two devices keep their own view). The space opens there again instead of
// fitting the whole map. The storage is passed in (the page's local storage, or any key-value store), so this file only
// calculates.

import { movedPath } from '../store/saves';
import type { Pan, Rect, Size } from './viewport';
import { MAX_ZOOM } from '../zoom';

/** The little the memory needs of a store: a string by key. */
export interface KeyValue {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/** Where a tab looks, part of the tab's own state: two tabs of one file each come back to their own place. */
export const TAB_VIEW_KEY = 'formaView';
export interface TabView extends Pan { path: string }

/** The place kept in a tab's saved state, or null (none, or unreadable). */
export function readTabView(state: unknown): TabView | null {
  const v = (state as Record<string, unknown> | null)?.[TAB_VIEW_KEY] as Partial<TabView> | undefined;
  if (!v || typeof v !== 'object' || typeof v.path !== 'string') return null;
  const pan = { tx: v.tx as number, ty: v.ty as number, scale: v.scale as number };
  return sane(pan) ? { path: v.path, ...pan } : null;
}

/** The one key all files' positions are kept under. */
export const VIEW_KEY = 'forma-last-views';
/** How many files are remembered; the ones seen longest ago are forgotten first. */
export const MAX_REMEMBERED = 200;
/** The farthest a kept position may be zoomed in or out (a fit of a very wide space goes below the usual lowest zoom). */
const LOWEST = 0.001;

interface Kept extends Pan { t: number }
type Table = Record<string, Kept>;

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const sane = (p: Pan): boolean => finite(p.tx) && finite(p.ty) && finite(p.scale) && p.scale >= LOWEST && p.scale <= MAX_ZOOM;

export class ViewMemory {
  constructor(private readonly store: KeyValue, private readonly now: () => number = () => Date.now()) {}

  /** Everything kept (read each time: another tab or window of the app may have written since; a file is opened rarely). */
  private read(): Table {
    try {
      const v: unknown = JSON.parse(this.store.get(VIEW_KEY) ?? '{}');
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Table;
    } catch { /* nothing kept, or unreadable: start empty */ }
    return {};
  }

  /** Where [path] was last seen, or null. */
  get(path: string): Pan | null {
    const k = this.read()[path];
    if (!k || !sane(k)) return null;
    return { tx: k.tx, ty: k.ty, scale: k.scale };
  }

  /** Keeps [pan] as where [path] is seen now. */
  set(path: string, pan: Pan): void {
    if (!sane(pan)) return;
    const table = this.read();
    table[path] = { tx: pan.tx, ty: pan.ty, scale: pan.scale, t: this.now() };
    const paths = Object.keys(table);
    if (paths.length > MAX_REMEMBERED) {
      paths.sort((a, b) => (table[a].t ?? 0) - (table[b].t ?? 0));
      for (const p of paths.slice(0, paths.length - MAX_REMEMBERED)) delete table[p];
    }
    this.write(table);
  }

  private write(table: Table): void {
    try { this.store.set(VIEW_KEY, JSON.stringify(table)); } catch { /* full or denied: not kept */ }
  }

  /** The file or folder [from] is [to] now. */
  renamed(from: string, to: string): void {
    const table = this.read(), now: Table = {};
    // (What was kept for a file that was at the new place before goes.)
    for (const [path, k] of Object.entries(table)) if (movedPath(path, from, to) === null && movedPath(path, to, to) === null) now[path] = k;
    let any = false;
    for (const [path, k] of Object.entries(table)) { const there = movedPath(path, from, to); if (there !== null) { now[there] = k; any = true; } }
    if (any) this.write(now);
  }
}

/**
 * Is a kept position still any good for [content] (the bounds of what is drawn) in a view of [view] px? It must show a
 * tenth of the content across and down: the file may have changed on another device since, and a view of empty space
 * would look like a lost map.
 */
export function usable(pan: Pan, content: Rect | null, view: Size): boolean {
  if (!content || !sane(pan) || view.w <= 0 || view.h <= 0) return false;
  const seen = { x: -pan.tx / pan.scale, y: -pan.ty / pan.scale, w: view.w / pan.scale, h: view.h / pan.scale };
  const across = Math.min(content.x + content.w, seen.x + seen.w) - Math.max(content.x, seen.x);
  const down = Math.min(content.y + content.h, seen.y + seen.h) - Math.max(content.y, seen.y);
  return across >= Math.min(content.w, seen.w) * 0.1 && down >= Math.min(content.h, seen.h) * 0.1;
}
