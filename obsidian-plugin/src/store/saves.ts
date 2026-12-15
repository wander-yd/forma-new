// The save-id chain and the versions each device keeps (docs/design/file-sync.md §7, N5b). Every save of a .forma
// file writes a new random id into its forma.json in front of the ids before it ("saves", newest first, the last 20),
// and the device keeps the bytes of the last few versions it wrote or read, by id. When two versions must be merged,
// the newest id both chains share that this device still has is the version they both started from (the base).
// No page, no Obsidian, no timers (FS14).

import { strFromU8, strToU8 } from 'fflate';
import type { XmindDoc } from '../xmind';

/** How many ids a file carries. */
export const CHAIN = 20;
/** How many versions of one map a device keeps. */
export const KEEP_PER_MAP = 5;

/** The ids of the saves [doc] comes from, newest first ([] for an .xmind or a file from before N5b). */
export function savesOf(doc: XmindDoc): string[] {
  const raw = doc.entries['forma.json'];
  if (!raw) return [];
  try {
    const saves = (JSON.parse(strFromU8(raw)) as { saves?: unknown }).saves;
    return Array.isArray(saves) ? saves.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Sets the chain of [doc] (only a .forma has one: an .xmind is left alone). Every other field of forma.json stays. */
export function setSaves(doc: XmindDoc, saves: string[]): void {
  const raw = doc.entries['forma.json'];
  if (!raw) return;
  let info: Record<string, unknown>;
  try {
    info = JSON.parse(strFromU8(raw)) as Record<string, unknown>;
  } catch {
    return; // a damaged forma.json is not this code's to fix (readMap refuses such a file anyway)
  }
  info.saves = [...new Set(saves)].slice(0, CHAIN);
  doc.entries['forma.json'] = strToU8(JSON.stringify(info));
}

/** Both chains in one, newest first from each in turn, so either device still finds an id it has after a merge. */
export function joinChains(a: string[], b: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) for (const x of [a[i], b[i]]) if (x !== undefined && !out.includes(x)) out.push(x);
  return out.slice(0, CHAIN);
}

/** A new save id: random enough that two devices never pick the same one. */
export function newSaveId(): string {
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
}

/** The versions this device keeps (Obsidian: IndexedDB, outside the vault so Syncthing does not copy it). */
export interface Versions {
  get(id: string): Promise<Uint8Array | null>;
  /** Keeps [bytes] as version [id] of the map at [path] (the map's older versions beyond the last few go). */
  put(id: string, path: string, bytes: Uint8Array): Promise<void>;
}

/** Versions kept in memory only (tests, and the fallback when the device store cannot be opened). */
export class MemoryVersions implements Versions {
  private readonly kept = new Map<string, { path: string; bytes: Uint8Array }>();

  async get(id: string): Promise<Uint8Array | null> { return this.kept.get(id)?.bytes ?? null; }

  async put(id: string, path: string, bytes: Uint8Array): Promise<void> {
    this.kept.delete(id);
    this.kept.set(id, { path, bytes });
    const mine = [...this.kept].filter(([, v]) => v.path === path);
    for (const [old] of mine.slice(0, Math.max(0, mine.length - KEEP_PER_MAP))) this.kept.delete(old);
  }

  get size(): number { return this.kept.size; }
}

/** Is [path] a conflict copy (Syncthing's, or Forma's own)? It opens read-only (FS16). */
export function isConflictCopy(path: string): boolean {
  return syncOriginal(path) !== null || FORMA_COPY.test(path);
}

const SYNC_COPY = /^(.*)\.sync-conflict-\d{8}-\d{6}-[A-Za-z0-9]+(\.[^./]+)$/;
const FORMA_COPY = / \(conflict \d{4}-\d{2}-\d{2} \d{4}\)( \d+)?\.[^./]+$/;

/** The map a Syncthing conflict copy belongs to ("Life.sync-conflict-20261215-131200-ABC1234.forma" -> "Life.forma"). */
export function syncOriginal(path: string): string | null {
  const m = SYNC_COPY.exec(path);
  return m ? m[1] + m[2] : null;
}
