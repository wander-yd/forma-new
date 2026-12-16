// The versions of each map this device keeps, as the base of a merge (docs/design/file-sync.md §7, N5b): in the
// browser's IndexedDB, one database per vault, never in the vault (Syncthing would copy it to every device).
// Which are kept: versionsToDrop in store/saves.ts (the newest few of each map, older ones thinned out by time, none
// older than 30 days, at most 50 MB in all).
// When IndexedDB cannot be opened, the versions are kept in memory for this session only.

import type { VersionStats } from '../core/speedlog';
import { MemoryVersions, type VersionInfo, type Versions, movedPath, versionsToDrop } from '../store/saves';

const done = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
const finished = (t: IDBTransaction): Promise<void> => new Promise((ok, fail) => { t.oncomplete = () => ok(); t.onerror = () => fail(t.error); t.onabort = () => fail(t.error); });

export class DeviceVersions implements Versions {
  private readonly db: Promise<IDBDatabase | null>;
  private readonly memory = new MemoryVersions();
  /** The time given to the last version kept (two in the same millisecond still have an order). */
  private last = 0;

  /** [vault]: the vault's own id, so two vaults on one device keep apart. */
  constructor(vault: string) {
    this.db = new Promise<IDBDatabase | null>((ok) => {
      try {
        const open = indexedDB.open(`forma-versions-${vault}`, 1);
        open.onupgradeneeded = () => {
          open.result.createObjectStore('meta', { keyPath: 'id' });
          open.result.createObjectStore('bytes');
        };
        open.onsuccess = () => ok(open.result);
        open.onerror = () => ok(null);
        open.onblocked = () => ok(null);
      } catch {
        ok(null);
      }
    });
  }

  async get(id: string): Promise<Uint8Array | null> {
    const db = await this.db;
    if (!db) return this.memory.get(id);
    const bytes = await done(db.transaction('bytes').objectStore('bytes').get(id)) as Uint8Array | undefined;
    return bytes ?? null;
  }

  async stats(): Promise<VersionStats> {
    const db = await this.db;
    if (!db) return this.memory.stats();
    const all = (await done(db.transaction('meta').objectStore('meta').getAll())) as VersionInfo[];
    return { versions: all.length, maps: new Set(all.map((v) => v.path)).size, bytes: all.reduce((n, v) => n + v.size, 0) };
  }

  async put(id: string, path: string, bytes: Uint8Array, outside = false, ran?: (waitedMs: number) => void): Promise<void> {
    const called = performance.now();
    const db = await this.db;
    if (!db) return this.memory.put(id, path, bytes, outside, ran);
    const t = db.transaction(['meta', 'bytes'], 'readwrite');
    const meta = t.objectStore('meta'), store = t.objectStore('bytes');
    // A version never changes: kept once, with where it first came from.
    const found = await done(meta.getKey(id));
    // The first answer is when the work really started: before it the call waited for the database and for the page.
    ran?.(performance.now() - called);
    if (found !== undefined) return finished(t);
    this.last = Math.max(Date.now(), this.last + 1);
    meta.put({ id, path, at: this.last, size: bytes.length, outside } satisfies VersionInfo);
    store.put(bytes.slice(), id);
    const all = (await done(meta.getAll())) as VersionInfo[];
    for (const x of versionsToDrop(all, path, Date.now())) { meta.delete(x); store.delete(x); }
    await finished(t);
  }

  async move(from: string, to: string): Promise<void> {
    const db = await this.db;
    if (!db) return this.memory.move(from, to);
    const t = db.transaction('meta', 'readwrite');
    const meta = t.objectStore('meta');
    for (const v of (await done(meta.getAll())) as VersionInfo[]) {
      const moved = movedPath(v.path, from, to);
      if (moved !== null) meta.put({ ...v, path: moved } satisfies VersionInfo);
    }
    await finished(t);
  }
}
