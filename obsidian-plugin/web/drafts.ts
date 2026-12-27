// The map kept when the page goes with a save not finished (src/store/drafts.ts), on this device and never in the person's folder.
// Two places, because a page that is being reloaded or closed gives no time: Chrome drops an IndexedDB write that is not finished
// when the page ends (checked: a reload right after pagehide loses it), but localStorage is written at once. So a draft goes to
// localStorage first (when it is small enough; it holds text, so the bytes are written as base64) and to IndexedDB as well (any size,
// and it survives a page that stays a little longer). The IndexedDB connection is opened when the page starts, so put() can start
// its write inside pagehide, where there is no time to open a database first.

import type { Draft, Drafts } from '../src/store/drafts';
import { movedPath } from '../src/store/saves';

/** The name of the database for the folder with id [folder] (the same id the versions use). */
export const draftsDb = (folder: string): string => `forma-drafts-${folder}`;

/** The largest draft kept in localStorage (characters of base64; the browser's limit is about 5 million for everything on the site). */
export const LOCAL_LIMIT = 2_000_000;

const done = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });

export const toBase64 = (bytes: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
export const fromBase64 = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Where [path]'s draft is in localStorage. */
const localKey = (folder: string, path: string): string => `forma-draft:${folder}:${path}`;

export class DeviceDrafts implements Drafts {
  private db: IDBDatabase | null = null;
  /** The database has been tried (open, or not to be had). */
  private ready = false;
  /** Puts asked for before the database was open (they go in when it is). */
  private early: Array<() => void> = [];
  private readonly opened: Promise<IDBDatabase | null>;
  /** No IndexedDB: the draft is kept in memory (it only helps a page that stays). */
  private readonly memory = new Map<string, Draft>();

  /** [storage]: the page's localStorage (a test gives its own). */
  constructor(private readonly folder: string, private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'> | null = localStorageOrNull()) {
    this.opened = new Promise<IDBDatabase | null>((ok) => {
      try {
        const open = indexedDB.open(draftsDb(folder), 1);
        open.onupgradeneeded = () => { open.result.createObjectStore('drafts'); };
        open.onsuccess = () => ok(open.result);
        open.onerror = () => ok(null);
        open.onblocked = () => ok(null);
      } catch {
        ok(null);
      }
    }).then((db) => {
      this.db = db;
      this.ready = true;
      for (const f of this.early.splice(0)) f();
      return db;
    });
  }

  put(path: string, draft: Draft): void {
    this.putLocal(path, draft); // at once: nothing after this line is certain to run when the page is going
    const write = (): void => {
      if (!this.db) { this.memory.set(path, draft); return; }
      try {
        this.db.transaction('drafts', 'readwrite').objectStore('drafts').put({ bytes: draft.bytes.slice(), at: draft.at }, path);
      } catch {
        this.memory.set(path, draft); // the connection was closed by the browser: nothing more to do
      }
    };
    if (this.ready) write(); else this.early.push(write);
  }

  private putLocal(path: string, draft: Draft): void {
    if (!this.storage) return;
    try {
      const b64 = toBase64(draft.bytes);
      if (b64.length > LOCAL_LIMIT) return; // too big: IndexedDB only (an older, smaller one stays: get() takes the later)
      this.storage.setItem(localKey(this.folder, path), JSON.stringify({ at: draft.at, b64 }));
    } catch {
      // full, or not allowed: IndexedDB has it
    }
  }

  private getLocal(path: string): Draft | null {
    try {
      const text = this.storage?.getItem(localKey(this.folder, path));
      if (!text) return null;
      const v = JSON.parse(text) as { at: number; b64: string };
      return { bytes: fromBase64(v.b64), at: Number(v.at) || 0 };
    } catch {
      return null;
    }
  }

  async get(path: string): Promise<Draft | null> {
    const local = this.getLocal(path);
    let stored: Draft | null = this.memory.get(path) ?? null;
    const db = await this.opened;
    if (db) {
      try {
        const v = (await done(db.transaction('drafts').objectStore('drafts').get(path))) as { bytes: Uint8Array; at: number } | undefined;
        if (v && v.bytes instanceof Uint8Array) stored = { bytes: v.bytes, at: Number(v.at) || 0 };
      } catch { /* the one in localStorage, if any */ }
    }
    // Both hold the same map unless the page went between the two writes: the later edit is the one to use.
    return local && (!stored || local.at >= stored.at) ? local : stored;
  }

  moved(from: string, to: string): void {
    const start = localKey(this.folder, '');
    let all: (string | null)[] = [];
    try { all = Array.from({ length: this.storage?.length ?? 0 }, (_, n) => this.storage!.key(n)); } catch { /* not allowed: nothing is there */ }
    for (const key of all) {
      const path = key?.startsWith(start) ? key.slice(start.length) : null, now = path === null ? null : movedPath(path, from, to);
      if (key === null || path === null || now === null) continue;
      let text: string | null = null;
      try {
        text = this.storage!.getItem(key);
        if (text === null) continue;
        this.storage!.removeItem(key); // (first: there may be no room for both)
        this.storage!.setItem(start + now, text);
      } catch {
        // No room for the longer name: it stays where it was, and is known here until the page goes.
        try { if (text !== null) this.storage!.setItem(key, text); } catch { /* there was room for it just now */ }
        const draft = this.getLocal(path);
        if (draft) this.memory.set(now, draft);
      }
    }
    for (const [path, draft] of [...this.memory]) {
      const now = movedPath(path, from, to);
      if (now !== null) { this.memory.delete(path); this.memory.set(now, draft); }
    }
    // (Whoever asks for a draft after this gets it from the new place: the database does one thing after the other.)
    void this.opened.then((db) => {
      if (!db) return;
      const store = db.transaction('drafts', 'readwrite').objectStore('drafts'), keys = store.getAllKeys();
      keys.onsuccess = () => {
        for (const key of keys.result) {
          const now = movedPath(String(key), from, to);
          if (now === null) continue;
          const kept = store.get(key);
          kept.onsuccess = () => { store.put(kept.result, now); store.delete(key); };
        }
      };
    }).catch(() => { /* the connection was closed by the browser: the one in localStorage, if any */ });
  }

  async clear(path: string): Promise<void> {
    this.memory.delete(path);
    try { this.storage?.removeItem(localKey(this.folder, path)); } catch { /* nothing kept there */ }
    const db = await this.opened;
    if (!db) return;
    await new Promise<void>((ok, fail) => {
      const t = db.transaction('drafts', 'readwrite');
      t.objectStore('drafts').delete(path);
      t.oncomplete = () => ok();
      t.onerror = () => fail(t.error);
      t.onabort = () => fail(t.error);
    });
  }
}

function localStorageOrNull(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}
