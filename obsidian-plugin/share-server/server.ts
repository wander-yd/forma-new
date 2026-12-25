// The share server (docs/design/share-link.md §5 and §9.3): a Cloudflare Worker of the owner's own, on the free plan. It
// keeps sealed bytes, gives them to whoever has the id, and lets only the owner's devices change them. It has no key: it
// cannot read a title, a word or a picture. It writes down nothing about who looked.
//
// Each shared space is one Durable Object ([SharedSpace]) with its own small SQLite database, so stopping a share empties
// that database, and in stage 2 it is the room where people edit together. The sealed list of what is shared is one more.
//
//   GET    api/about              which Forma the page is from                      anyone
//   GET    api/s/<id>/head        the sealed head (?not=<version>: 204 if the same) anyone
//   GET    api/s/<id>/f/<file>/<n> a sealed piece of the version friends see        anyone
//   GET    api/s/<id>/held        which pieces are there                            the owner's devices
//   PUT    api/s/<id>/f/<file>/<n> a sealed piece, not shown to anyone yet          the owner's devices
//   PUT    api/s/<id>/head        makes what was sent the new version               the owner's devices
//   PUT    api/s/<id>/left        drops what an earlier sending left                the owner's devices
//   DELETE api/s/<id>             stops the share                                   the owner's devices
//   GET and PUT api/list/head     the sealed list                                   the owner's devices
//
// No other web site can read any of it: there is no CORS header, on purpose. Nothing is imported from Cloudflare, so the
// unit tests run this very code (fakestate.ts); test.mjs runs it in workerd, the program that runs Workers.

import { type About, type Commit, HEAD_MAX, type Held, ID, LIST, PIECE, type Refused, SEAL, WIRE, jsonOf } from '../src/share/wire';
import { fromText, ownerMark } from '../src/share/seal';

// ---------------------------------------------------------------- what is used of Cloudflare

interface Sql { exec(query: string, ...values: (string | number | Uint8Array)[]): { toArray(): Record<string, unknown>[] } }
export interface SpaceState {
  storage: {
    sql: Sql;
    transactionSync<T>(work: () => T): T;
    getAlarm(): Promise<number | null>;
    setAlarm(at: number): Promise<void>;
    deleteAlarm(): Promise<void>;
    deleteAll(): Promise<void>;
  };
}
interface Stub { fetch(request: Request): Promise<Response> }
export interface Env {
  SPACES: { idFromName(name: string): unknown; get(id: unknown, how?: { locationHint?: string }): Stub };
  /** The mark of the owner's token (share/seal.ts ownerMark). Without it nobody can send anything. */
  OWNER?: string;
  /** Where Cloudflare is asked to keep the spaces ("apac-se"). It does its best; it promises nothing. */
  LOCATION?: string;
}

// ---------------------------------------------------------------- answers

const HEADERS = {
  'Cache-Control': 'no-store', // (a stopped share must not go on living in a cache)
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
};
const plain = (status: number): Response => new Response(null, { status, headers: HEADERS });
const bytes = (...parts: BlobPart[]): Response => new Response(new Blob(parts), { headers: { ...HEADERS, 'Content-Type': 'application/octet-stream' } });
const json = (v: unknown, status = 200): Response => new Response(JSON.stringify(v), { status, headers: { ...HEADERS, 'Content-Type': 'application/json' } });

/** What went wrong inside, as a number the devices know: no room left, today's share of the free plan used up, or anything else. */
function failed(e: unknown): Response {
  const words = String(e);
  return plain(/SQLITE_FULL|database or disk is full|storage limit/i.test(words) ? 507 : /free tier|exceeded allowed/i.test(words) ? 429 : 500);
}

// ---------------------------------------------------------------- the Worker

/** The Worker. [version]: the Forma its page is built from. */
export const worker = (version: string): { fetch(request: Request, env: Env): Promise<Response> } => ({
  async fetch(request, env) {
    const url = new URL(request.url), { method } = request;
    if (url.pathname === '/api/about') return method === 'GET' ? json({ forma: 'share', wire: WIRE, version, owner: env.OWNER ?? null } satisfies About) : plain(405);
    // An id that cannot be one is turned away here: asking for a Durable Object costs a part of the free plan.
    const m = /^\/api\/(?:(list)|s\/([^/]+))(?:\/(head|held|left|f\/[^/]+\/\d{1,4}))?$/.exec(url.pathname);
    if (!m || (m[2] !== undefined && !ID.test(m[2]))) return plain(404);
    const name = m[1] ? LIST : m[2], what = m[3] ?? '';
    if (name === LIST && (what !== 'head' || method === 'DELETE')) return plain(404);
    const open = method === 'GET' && name !== LIST && what !== 'held';
    if (!open) {
      if (!env.OWNER) return plain(501);
      const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get('Authorization') ?? '')?.[1];
      // (Compared as hashes: how long it takes says nothing about the token.)
      if (token === undefined || await ownerMark(token) !== env.OWNER) return plain(401);
      if (Number(request.headers.get('Content-Length') ?? 0) > HEAD_MAX * 2) return plain(413);
    }
    try {
      const space = env.SPACES.get(env.SPACES.idFromName(name), env.LOCATION ? { locationHint: env.LOCATION } : undefined);
      return await space.fetch(new Request(`https://space/${what}${url.search}`, request)); // (the bytes go through unread)
    } catch (e) { return failed(e); }
  },
});

// ---------------------------------------------------------------- one shared space

/** Pieces that no version uses are dropped when they are this old: a sending that was given up. */
const LEFT_OVER = 24 * 60 * 60 * 1000;

/** One shared space: its head (one row), its files and their pieces. It asks nobody: the Worker did. */
export class SharedSpace {
  constructor(private readonly state: SpaceState) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url), what = url.pathname.slice(1), piece = /^f\/([^/]+)\/(\d+)$/.exec(what);
    try {
      if (piece && !ID.test(piece[1])) return plain(404);
      // The bytes first: a share may be stopped while they are still on their way, and after them nothing here waits before it writes.
      const body = request.method === 'PUT' ? new Uint8Array(await request.arrayBuffer()) : new Uint8Array(0);
      if (request.method !== 'DELETE' && this.has('stopped')) return plain(410); // (another device may still be sending it: it stays stopped)
      switch (`${request.method} ${piece ? 'f' : what}`) {
        case 'GET head': return this.head(url.searchParams.get('not'));
        case 'GET held':
          await this.leftOvers().catch(() => {}); // (should its alarm have failed: whoever looks at the list tidies up)
          return json(this.held());
        case 'GET f': return this.piece(piece![1], Number(piece![2]));
        case 'PUT f': return await this.keep(piece![1], Number(piece![2]), body);
        case 'PUT left': return this.tidy(jsonOf(body));
        case 'PUT head': return await this.commit(jsonOf(body) as Commit | undefined);
        case 'DELETE ': return await this.stop();
        default: return plain(405);
      }
    } catch (e) { return failed(e); }
  }

  /** Cloudflare calls this at the time that [keep] set: nobody finished that sending. */
  async alarm(): Promise<void> {
    // (Cloudflare tries a failed alarm again for some minutes only; the free plan's day may be used up for hours.)
    try { await this.leftOvers(); } catch { await this.state.storage.setAlarm(Date.now() + LEFT_OVER / 4); }
  }

  /** Drops what no version uses and is a day old, and sees to it that the rest is looked at again. */
  private async leftOvers(): Promise<void> {
    if (!this.made()) return;
    const { sql } = this.state.storage, before = Date.now() - LEFT_OVER;
    this.state.storage.transactionSync(() => {
      sql.exec('DELETE FROM pieces WHERE file IN (SELECT id FROM files WHERE used = 0 AND at <= ?)', before);
      sql.exec('DELETE FROM files WHERE used = 0 AND at <= ?', before);
    });
    const next = this.rows('SELECT min(at) AS at FROM files WHERE used = 0')[0].at as number | null;
    if (next !== null) { if (await this.state.storage.getAlarm() === null) await this.state.storage.setAlarm(next + LEFT_OVER); } else if (this.version() === 0) await this.empty();
  }

  /** Nothing is left, not even the database. */
  private async empty(): Promise<void> {
    await this.state.storage.deleteAlarm();
    await this.state.storage.deleteAll();
  }

  private rows(query: string, ...values: (string | number | Uint8Array)[]): Record<string, unknown>[] { return this.state.storage.sql.exec(query, ...values).toArray(); }

  /** Is there anything here? A question about a share that is not there must not make a database for it: that would take room for good. */
  private made(): boolean { return this.has('files'); }
  private has(table: string): boolean { return this.rows('SELECT 1 FROM sqlite_master WHERE name = ?', table).length > 0; }

  private make(): void {
    const { sql } = this.state.storage;
    sql.exec('CREATE TABLE IF NOT EXISTS head (one INTEGER PRIMARY KEY, version INTEGER NOT NULL, sealed BLOB NOT NULL)');
    // used: a file of the version friends see. at: when its last piece came.
    sql.exec('CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, used INTEGER NOT NULL, at INTEGER NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS pieces (file TEXT NOT NULL, n INTEGER NOT NULL, sealed BLOB NOT NULL, PRIMARY KEY (file, n))');
  }

  /** The version friends see; 0: none. */
  private version(): number { return this.made() ? (this.rows('SELECT version FROM head')[0]?.version as number | undefined) ?? 0 : 0; }

  private head(not: string | null): Response {
    const version = this.version();
    if (version === 0) return plain(404);
    if (not === String(version)) return plain(204);
    const front = new Uint8Array(4);
    new DataView(front.buffer).setUint32(0, version);
    return bytes(front, this.rows('SELECT sealed FROM head')[0].sealed as ArrayBuffer);
  }

  private held(): Held {
    const pieces: Record<string, number[]> = {};
    let bytes = 0;
    if (this.made()) for (const r of this.rows('SELECT file, n, length(sealed) AS size FROM pieces ORDER BY file, n')) { (pieces[r.file as string] ??= []).push(r.n as number); bytes += r.size as number; }
    return { version: this.version(), pieces, bytes };
  }

  /** A piece of the version friends see. (What was sent but is no version yet is nobody's to see.) */
  private piece(file: string, n: number): Response {
    const row = this.made() ? this.rows('SELECT p.sealed FROM files f JOIN pieces p ON p.file = f.id WHERE f.id = ? AND f.used = 1 AND p.n = ?', file, n)[0] : undefined;
    return row ? bytes(row.sealed as ArrayBuffer) : plain(404);
  }

  private async keep(file: string, n: number, sealed: Uint8Array): Promise<Response> {
    if (sealed.length > PIECE + SEAL) return plain(413);
    if (sealed.length < SEAL) return plain(400);
    const { storage } = this.state, now = Date.now();
    storage.transactionSync(() => {
      this.make();
      storage.sql.exec('INSERT INTO files VALUES (?, 0, ?) ON CONFLICT (id) DO UPDATE SET at = excluded.at', file, now);
      storage.sql.exec('INSERT OR REPLACE INTO pieces VALUES (?, ?, ?)', file, n, sealed);
    });
    if (await storage.getAlarm() === null) await storage.setAlarm(now + LEFT_OVER);
    return plain(204);
  }

  /** Drops the files that no version uses, but for those that the sending which asks is about to use. */
  private tidy(keep: unknown): Response {
    if (!Array.isArray(keep)) return plain(400);
    const { sql } = this.state.storage, ids = JSON.stringify(keep);
    if (this.made()) this.state.storage.transactionSync(() => {
      sql.exec('DELETE FROM pieces WHERE file IN (SELECT id FROM files WHERE used = 0 AND id NOT IN (SELECT value FROM json_each(?)))', ids);
      sql.exec('DELETE FROM files WHERE used = 0 AND id NOT IN (SELECT value FROM json_each(?))', ids);
    });
    return json(this.held());
  }

  /** All of the new version, or nothing: whoever asks sees the old head with the old files or the new one with the new. */
  private async commit(c: Commit | undefined): Promise<Response> {
    const sealed = typeof c?.head === 'string' ? fromText(c.head) : null;
    if (!c || !sealed || sealed.length < SEAL || !Number.isInteger(c.base) || c.base < 0 || typeof c.files !== 'object' || c.files === null) return plain(400);
    if (sealed.length > HEAD_MAX) return plain(413);
    const files = Object.entries(c.files), { storage } = this.state;
    if (!files.every(([id, n]) => ID.test(id) && Number.isInteger(n) && n > 0)) return plain(400);
    const refused = storage.transactionSync((): Refused | 'done before' | null => {
      const version = this.version();
      if (version !== c.base) {
        // Its own answer got lost, and it asks again: done already. (Two heads are never the same: they are sealed with random bytes.)
        const now = version === c.base + 1 ? new Uint8Array(this.rows('SELECT sealed FROM head')[0].sealed as ArrayBuffer) : null;
        return now?.length === sealed.length && now.every((b, i) => b === sealed[i]) ? 'done before' : { why: 'version', version };
      }
      const made = this.made();
      for (const [id, n] of files) {
        const there = made ? this.rows('SELECT count(*) AS n FROM pieces WHERE file = ? AND n < ?', id, n)[0].n : 0;
        if (there !== n) return { why: 'missing', version };
      }
      this.make();
      storage.sql.exec('INSERT OR REPLACE INTO head VALUES (1, ?, ?)', version + 1, sealed);
      // (Only what changes is written: the free plan counts rows.)
      const ids = JSON.stringify(files.map(([id]) => id));
      storage.sql.exec('UPDATE files SET used = 0 WHERE used = 1 AND id NOT IN (SELECT value FROM json_each(?))', ids);
      storage.sql.exec('UPDATE files SET used = 1 WHERE used = 0 AND id IN (SELECT value FROM json_each(?))', ids);
      storage.sql.exec('DELETE FROM pieces WHERE file IN (SELECT id FROM files WHERE used = 0)');
      storage.sql.exec('DELETE FROM files WHERE used = 0');
      return null;
    });
    if (refused === 'done before') return plain(204); // (what came since is another sending's: its alarm stays)
    if (refused) return json(refused, 409);
    await storage.deleteAlarm();
    return plain(204);
  }

  /** Everything is deleted, and that it was stopped (a few KB) stays for good: nothing can ever bring it back. */
  private async stop(): Promise<Response> {
    const { sql } = this.state.storage;
    const mark = (): void => { sql.exec('CREATE TABLE IF NOT EXISTS stopped (at INTEGER)'); };
    // One step, so that trouble leaves all of it or a dead link, never a link that could come back.
    this.state.storage.transactionSync(() => {
      for (const table of ['head', 'pieces', 'files']) sql.exec(`DROP TABLE IF EXISTS ${table}`);
      mark(); // (last: when there is no room left, it takes some of theirs)
    });
    await this.state.storage.deleteAlarm();
    // A dropped table's bytes stay in the database's file; only deleteAll takes them out, and the mark too. (Nothing waits in between.)
    const emptied = this.state.storage.deleteAll();
    mark();
    await emptied;
    return plain(204);
  }
}
