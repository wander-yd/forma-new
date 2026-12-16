// The versions of each map this device keeps, as the base of a merge (docs/design/file-sync.md §7, N5b): in the
// browser's IndexedDB, one database per vault, never in the vault (Syncthing would copy it to every device).
// Which are kept: versionsToDrop in store/saves.ts (the newest few of each map, older ones thinned out by time, none
// older than 30 days, at most 50 MB in all).
// When IndexedDB cannot be opened, the versions are kept in memory for this session only.

import { MemoryVersions, type VersionInfo, type VersionStats, type Versions, movedPath, versionStats, versionsToDrop } from '../store/saves';

const done = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
const finished = (t: IDBTransaction): Promise<void> => new Promise((ok, fail) => { t.oncomplete = () => ok(); t.onerror = () => fail(t.error); t.onabort = () => fail(t.error); });

export class DeviceVersions implements Versions {
  private readonly db: Promise<IDBDatabase | null>;
  private readonly memory = new MemoryVersions();
  /** The time given to the last version kept (two in the same millisecond still have an order). */
  private last = 0;
  /** What was kept after the last put (the put reads every record anyway, so counting costs nothing more); null before the first. */
  private counted: VersionStats | null = null;

  stats(): VersionStats | null {
    const mem = this.memory.stats();
    return this.counted ?? (mem.count > 0 ? mem : null); // memory: the device store could not be opened
  }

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

  async put(id: string, path: string, bytes: Uint8Array, outside = false): Promise<void> {
    const db = await this.db;
    if (!db) return this.memory.put(id, path, bytes, outside);
    const t = db.transaction(['meta', 'bytes'], 'readwrite');
    const meta = t.objectStore('meta'), store = t.objectStore('bytes');
    // A version never changes: kept once, with where it first came from.
    if ((await done(meta.getKey(id))) !== undefined) return finished(t);
    this.last = Math.max(Date.now(), this.last + 1);
    meta.put({ id, path, at: this.last, size: bytes.length, outside } satisfies VersionInfo);
    store.put(bytes.slice(), id);
    const all = (await done(meta.getAll())) as VersionInfo[];
    const dropped = versionsToDrop(all, path, Date.now());
    for (const x of dropped) { meta.delete(x); store.delete(x); }
    const kept = versionStats(all.filter((v) => !dropped.has(v.id)));
    await finished(t);
    this.counted = kept; // only once the transaction is committed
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
