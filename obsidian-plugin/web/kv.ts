// A few things the web version keeps on this device between visits (the folder it was given, the file it had open):
// one small IndexedDB database. A folder handle can be stored there as it is. Never in the person's folder.

const open = (): Promise<IDBDatabase> => new Promise((ok, fail) => {
  const r = indexedDB.open('forma-web', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
});

/** Where the shell keeps what it remembers: this device's IndexedDB (kvGet, kvSet). A test gives its own. */
export interface Memory {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}

export const deviceMemory: Memory = { get: (k) => kvGet(k), set: (k, v) => kvSet(k, v) };

export async function kvGet<T>(key: string): Promise<T | undefined> {
  try {
    const db = await open();
    return await new Promise<T | undefined>((ok, fail) => {
      const r = db.transaction('kv').objectStore('kv').get(key);
      r.onsuccess = () => ok(r.result as T | undefined);
      r.onerror = () => fail(r.error);
    }).finally(() => db.close());
  } catch {
    return undefined; // no IndexedDB (a private window): nothing is remembered
  }
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  try {
    const db = await open();
    await new Promise<void>((ok, fail) => {
      const t = db.transaction('kv', 'readwrite');
      t.objectStore('kv').put(value, key);
      t.oncomplete = () => ok();
      t.onerror = () => fail(t.error);
    }).finally(() => db.close());
  } catch { /* nothing is remembered */ }
}
