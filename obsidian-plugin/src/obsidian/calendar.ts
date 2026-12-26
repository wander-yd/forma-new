// What the calendars (src/calendar/source.ts) need of Obsidian and of the device (docs/design/google-calendar.md §5): the
// addresses in Obsidian's own store of secrets, and what was read in the browser's IndexedDB, one database per vault. Neither
// is in the vault, so no sync carries it.

import type { App } from 'obsidian';
import type { KeyValue } from '../space/viewmemory';
import type { CalendarData } from '../calendar/ical';
import type { Card, Secrets, Shelf, SourceDeps } from '../calendar/source';

/** Where the vault's own part of the secrets' name is kept. */
const VAULT_KEY = 'forma-calendar-vault';

/** Obsidian's secret storage (1.11.4 on); null in an older one. */
export function calendarSecrets(app: App, kept: KeyValue): Secrets | null {
  const store = (app as { secretStorage?: { getSecret(id: string): string | null; setSecret(id: string, secret: string): void; listSecrets?(): string[] } }).secretStorage;
  if (typeof store?.getSecret !== 'function' || typeof store.setSecret !== 'function') return null;
  // On a phone several vaults were seen to share one store: a name of its own for each. (An id takes only a-z, 0-9 and "-".)
  const id = (): string | null => { const v = kept.get(VAULT_KEY); return v && /^[0-9a-f]{16}$/.test(v) ? `forma-cal-${v}` : null; };
  return {
    get: () => {
      const name = id(), text = name ? store.getSecret(name) : null;
      // (There, but not given: not the same as deleted. Taken for deleted, the next address written would wipe the others.)
      if (name && text === null && store.listSecrets?.().includes(name)) throw new Error('not given');
      return text;
    },
    set: (text) => {
      if (!id()) kept.set(VAULT_KEY, newId());
      store.setSecret(id()!, text);
    },
  };
}

/** 16 hex digits, by chance. */
export const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

/** requestUrl, as far as this needs it. */
type Request = (param: { url: string; method: string; headers?: Record<string, string>; throw: boolean }) => Promise<{ status: number; arrayBuffer: ArrayBuffer }>;
/** After this long (ms) without an answer there is none. */
const PATIENCE = 60_000;

export function calendarAsk(request: Request, wait: (ms: number) => Promise<void>): SourceDeps['ask'] {
  return async (address) => {
    const a = await Promise.race([
      wait(PATIENCE).then(() => { throw new Error('no answer'); }),
      request({ url: address, method: 'GET', headers: { 'Cache-Control': 'no-cache' }, throw: false }), // (not one the device kept)
    ]);
    return { status: a.status, text: new TextDecoder().decode(a.arrayBuffer) };
  };
}

const done = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
const finished = (t: IDBTransaction): Promise<void> => new Promise((ok, fail) => { t.oncomplete = () => ok(); t.onerror = () => fail(t.error); t.onabort = () => fail(t.error); });

export class CalendarShelf implements Shelf {
  private opened: Promise<IDBDatabase> | null = null;

  /** [vault]: the vault's own id. The database is opened when it is first asked for. */
  constructor(private readonly vault: string) {}

  private db(): Promise<IDBDatabase> {
    return this.opened ??= new Promise((ok, fail) => {
      const open = indexedDB.open(`forma-calendar-${this.vault}`, 1);
      open.onupgradeneeded = () => { open.result.createObjectStore('cards', { keyPath: 'id' }); open.result.createObjectStore('data'); };
      open.onsuccess = () => ok(open.result);
      open.onerror = () => fail(open.error);
      open.onblocked = () => fail(new Error('blocked'));
    });
  }

  /** Opened again when it could not be, or when the system closed it meanwhile (a phone's app in the background). */
  private async transaction(mode: IDBTransactionMode): Promise<IDBTransaction> {
    try { return (await this.db()).transaction(['cards', 'data'], mode); } catch {
      this.opened = null;
      return (await this.db()).transaction(['cards', 'data'], mode);
    }
  }

  async all(): Promise<{ card: unknown; data: unknown }[]> {
    const t = await this.transaction('readonly');
    // (Asked together: a transaction that is waited beside is over.)
    const [cards, ids, data] = await Promise.all([done(t.objectStore('cards').getAll()) as Promise<{ id: string }[]>, done(t.objectStore('data').getAllKeys()), done(t.objectStore('data').getAll()) as Promise<unknown[]>]);
    return cards.map((card) => ({ card, data: data[ids.indexOf(card.id)] }));
  }

  async put(card: Card, data?: CalendarData): Promise<void> {
    const t = await this.transaction('readwrite');
    t.objectStore('cards').put(card);
    if (data) t.objectStore('data').put(data, card.id);
    await finished(t);
  }

  async drop(id: string): Promise<void> {
    const t = await this.transaction('readwrite');
    t.objectStore('cards').delete(id);
    t.objectStore('data').delete(id);
    await finished(t);
  }
}
