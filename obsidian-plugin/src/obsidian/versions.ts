// The versions of each map this device keeps, as the base of a merge (docs/design/file-sync.md §7, N5b): in the
// browser's IndexedDB, one database per vault, never in the vault (Syncthing would copy it to every device).
// Kept: the last KEEP_PER_MAP versions of each map, none older than 30 days, at most 50 MB in all (oldest go first).
// When IndexedDB cannot be opened, the versions are kept in memory for this session only.

import { KEEP_PER_MAP, MemoryVersions, type Versions } from '../store/saves';

const DAYS = 30;
const MAX_BYTES = 50 * 1024 * 1024;

interface Meta { id: string; path: string; at: number; size: number }

const done = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
const finished = (t: IDBTransaction): Promise<void> => new Promise((ok, fail) => { t.oncomplete = () => ok(); t.onerror = () => fail(t.error); t.onabort = () => fail(t.error); });

export class DeviceVersions implements Versions {
  private readonly db: Promise<IDBDatabase | null>;
  private readonly memory = new MemoryVersions();

  /** [vault]: the vault's name, so two vaults on one device keep apart. */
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

  async put(id: string, path: string, bytes: Uint8Array): Promise<void> {
    const db = await this.db;
    if (!db) return this.memory.put(id, path, bytes);
    const t = db.transaction(['meta', 'bytes'], 'readwrite');
    const meta = t.objectStore('meta'), store = t.objectStore('bytes');
    meta.put({ id, path, at: Date.now(), size: bytes.length } satisfies Meta);
    store.put(bytes.slice(), id);
    const all = (await done(meta.getAll())) as Meta[];
    // What goes: this map's older versions past the last few, anything not touched for 30 days, then the oldest
    // while the total is over budget.
    const drop = new Set<string>();
    const mine = all.filter((m) => m.path === path).sort((a, b) => b.at - a.at);
    for (const m of mine.slice(KEEP_PER_MAP)) drop.add(m.id);
    const old = Date.now() - DAYS * 24 * 60 * 60 * 1000;
    for (const m of all) if (m.at < old) drop.add(m.id);
    let total = all.filter((m) => !drop.has(m.id)).reduce((n, m) => n + m.size, 0);
    for (const m of all.filter((x) => !drop.has(x.id) && x.id !== id).sort((a, b) => a.at - b.at)) {
      if (total <= MAX_BYTES) break;
      drop.add(m.id);
      total -= m.size;
    }
    for (const x of drop) { meta.delete(x); store.delete(x); }
    await finished(t);
  }
}
