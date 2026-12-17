// Reads back the versions this device keeps of a map (src/obsidian/versions.ts writes them; the web version shares that
// store, in the browser's IndexedDB, one database per folder). Only used to restore a file that cannot be read any more
// (a write the browser did not finish, docs/design/web-shell.md blind spot 2): the newest version that still reads.

import { readMap } from '../src/forma';

interface Meta { id: string; path: string; at: number }

const done = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });

/** The name of the database DeviceVersions uses for [vault] (keep in step with src/obsidian/versions.ts). */
export const versionsDb = (vault: string): string => `forma-versions-${vault}`;

/** The newest kept version of the map at [path] that reads as a map, with when it was kept (ms); null when there is none. */
export async function lastReadable(vault: string, path: string): Promise<{ bytes: Uint8Array; at: number } | null> {
  const db = await new Promise<IDBDatabase | null>((ok) => {
    try {
      const open = indexedDB.open(versionsDb(vault));
      // The database does not exist yet (opening made an empty one at version 1 without the stores): nothing is kept.
      open.onupgradeneeded = () => { open.transaction?.abort(); ok(null); };
      open.onsuccess = () => ok(open.result);
      open.onerror = () => ok(null);
      open.onblocked = () => ok(null);
    } catch { ok(null); }
  });
  if (!db) return null;
  try {
    if (!db.objectStoreNames.contains('meta') || !db.objectStoreNames.contains('bytes')) return null;
    const metas = ((await done(db.transaction('meta').objectStore('meta').getAll())) as Meta[]).filter((m) => m.path === path).sort((a, b) => b.at - a.at);
    for (const m of metas) {
      const bytes = (await done(db.transaction('bytes').objectStore('bytes').get(m.id))) as Uint8Array | undefined;
      if (!bytes) continue;
      try { readMap(bytes); return { bytes, at: m.at }; } catch { /* this one is damaged too: the one before */ }
    }
    return null;
  } finally {
    db.close();
  }
}
