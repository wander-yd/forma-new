// Where the box sizes of this device are kept (docs/design/grey-boards.md, G1): the browser's IndexedDB, one database per
// vault (apart from the saved versions), one record per Forma file, only numbers and hashes. Never in the vault, so Syncthing
// does not carry it to another device: each device measures and keeps its own. The rules are in src/store/devicesizes.ts.
// When IndexedDB cannot be opened, nothing is kept (every open measures, as before).

import { MAX_FILES, filesToDrop, parseRecord, type Clock, type SizeBacking, type SizeRecord } from '../store/devicesizes';

const done = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
const finished = (t: IDBTransaction): Promise<void> => new Promise((ok, fail) => { t.oncomplete = () => ok(); t.onerror = () => fail(t.error); t.onabort = () => fail(t.error); });

/** The page's own time and timers, for DeviceSizes (a popout window's timers are the main window's here: a write is not tied to a window). */
export const pageClock: Clock = {
  now: () => Date.now(),
  later: (f, ms) => { const t = window.setTimeout(f, ms); return () => window.clearTimeout(t); },
};

export class DeviceSizeStore implements SizeBacking {
  private readonly db: Promise<IDBDatabase | null>;

  /** [vault]: the vault's own id, so two vaults on one device keep apart. The database is opened now, not when the first file is. */
  constructor(vault: string) {
    this.db = new Promise<IDBDatabase | null>((ok) => {
      try {
        const open = indexedDB.open(`forma-sizes-${vault}`, 1);
        open.onupgradeneeded = () => { open.result.createObjectStore('files', { keyPath: 'path' }); };
        open.onsuccess = () => ok(open.result);
        open.onerror = () => ok(null);
        open.onblocked = () => ok(null);
      } catch {
        ok(null);
      }
    });
  }

  async read(path: string): Promise<SizeRecord | null> {
    const db = await this.db;
    if (!db) return null;
    return parseRecord(await done(db.transaction('files').objectStore('files').get(path)), path);
  }

  async write(record: SizeRecord): Promise<void> {
    const db = await this.db;
    if (!db) return;
    const t = db.transaction('files', 'readwrite');
    const store = t.objectStore('files');
    store.put(record);
    // At most MAX_FILES records: the ones written longest ago go (only their keys are read, not their sizes).
    const keys = (await done(store.getAllKeys())) as string[];
    if (keys.length > MAX_FILES) {
      const all = (await done(store.getAll())) as SizeRecord[];
      for (const p of filesToDrop(all.map((r) => ({ path: r.path, at: r.at })))) store.delete(p);
    }
    await finished(t);
  }

  async remove(path: string): Promise<void> {
    const db = await this.db;
    if (!db) return;
    const t = db.transaction('files', 'readwrite');
    t.objectStore('files').delete(path);
    await finished(t);
  }
}
