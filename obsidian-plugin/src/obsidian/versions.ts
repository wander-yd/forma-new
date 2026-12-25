// The versions of each map this device keeps, as the base of a merge (docs/design/file-sync.md §7, N5b): in the
// browser's IndexedDB, one database per vault, never in the vault (Syncthing would copy it to every device).
// Which are kept: versionsToDrop in store/saves.ts (the newest few of each map, older ones thinned out by time, none
// older than 30 days, at most 50 MB in all).
// When IndexedDB cannot be opened, the versions are kept in memory for this session only.

import { MemoryVersions, type VersionInfo, type Versions, movedPath, versionsToDrop } from '../store/saves';

const done = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
/** The database [name], made by [make] the first time; null when there is none to be had. */
const opened = (name: string, make: (db: IDBDatabase) => void): Promise<IDBDatabase | null> => new Promise((ok) => {
  try {
    const open = indexedDB.open(name, 1);
    open.onupgradeneeded = () => make(open.result);
    open.onsuccess = () => ok(open.result);
    open.onerror = () => ok(null);
    open.onblocked = () => ok(null);
  } catch {
    ok(null);
  }
});
const finished = (t: IDBTransaction): Promise<void> => new Promise((ok, fail) => { t.oncomplete = () => ok(); t.onerror = () => fail(t.error); t.onabort = () => fail(t.error); });

/** A text of an .md this device has shown, and when last. */
interface TextMark { seen: string; at: number }
/** How many of them are kept (about 30 bytes each); older ones go when Forma starts. */
const MAX_TEXTS = 5000;

export class DeviceVersions implements Versions {
  private readonly db: Promise<IDBDatabase | null>;
  private readonly memory = new MemoryVersions();
  private readonly vault: string;
  /** The time given to the last version kept (two in the same millisecond still have an order). */
  private last = 0;

  /** [vault]: the vault's own id, so two vaults on one device keep apart. */
  constructor(vault: string) {
    this.vault = vault;
    this.db = opened(`forma-versions-${vault}`, (db) => {
      db.createObjectStore('meta', { keyPath: 'id' });
      db.createObjectStore('bytes');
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

  /** A database of its own: the one of the versions cannot get another store while an older Forma has it open. */
  private marks: Promise<IDBDatabase | null> | null = null;
  private marksDb(): Promise<IDBDatabase | null> {
    return (this.marks ??= opened(`forma-texts-${this.vault}`, (db) => { db.createObjectStore('texts', { keyPath: 'seen' }); }));
  }

  async texts(): Promise<string[]> {
    const db = await this.marksDb();
    if (!db) return this.memory.texts();
    const all = (await done(db.transaction('texts').objectStore('texts').getAll())) as TextMark[];
    const old = all.sort((a, b) => b.at - a.at).splice(MAX_TEXTS);
    if (old.length > 0) { const t = db.transaction('texts', 'readwrite'); for (const x of old) t.objectStore('texts').delete(x.seen); }
    return all.map((x) => x.seen);
  }

  async keepText(seen: string): Promise<void> {
    const db = await this.marksDb();
    if (!db) return this.memory.keepText(seen);
    const t = db.transaction('texts', 'readwrite');
    t.objectStore('texts').put({ seen, at: Date.now() } satisfies TextMark);
    await finished(t);
  }
}
