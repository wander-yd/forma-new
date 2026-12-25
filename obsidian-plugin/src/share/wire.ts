// What a device and the share server say to each other (docs/design/share-link.md §9.3, S3). The server is built from this
// file too (share-server/server.ts), so the two cannot drift apart. The server sees ids, sizes and sealed bytes only.
// Only calculates.

/** The language of this file. Raise it when an older server or page could not follow; both sides look at it first. */
export const WIRE = 1;
/** A file is cut into pieces of this many bytes before it is sealed: each is one request, and one row of the server's table (8 MB at most). */
export const PIECE = 4 * 1024 * 1024;
/** What sealing adds to a piece: 12 random bytes before it, 16 after it that show whether it was changed. */
export const SEAL = 28;
/** Forma's own limits, below those of Cloudflare's free plan (5 GB for everything): bytes of one file, one space, all spaces. */
export const LIMITS = { file: 100e6, space: 500e6, all: 4.5e9 } as const;
/** What may be on the server while an update is on its way: the version friends see is still there too. */
export const MEANWHILE = { space: 950e6, all: 4.9e9 } as const;
/** The head of a space is one row of the server's table. */
export const HEAD_MAX = 4 * 1024 * 1024;

/** An id of a share or of a file in it: 16 bytes in base64url. */
export const ID = /^[A-Za-z0-9_-]{22}$/;

/**
 * GET api/about, open to all: which Forma its page was built from, and the mark of its owner's token (share/seal.ts
 * ownerMark; null: it was not told). A device looks at the mark before it shows its token, so that a mistyped address does
 * not get it. (Nobody can make the token from its mark. Somebody who copies the mark on purpose and gets the owner to
 * type that address would still get the token: it can stop shares, and read nothing.)
 */
export interface About { forma: 'share'; wire: number; version: string; owner: string | null }
/** GET …/held: the version friends see (0: none), the pieces that are there, by file, and how many bytes they are. */
export interface Held { version: number; pieces: Record<string, number[]>; bytes: number }
/** PUT …/head: makes a new version of what was sent, all at once, if [base] is still the version that is there. */
export interface Commit {
  base: number;
  /** The sealed list of what the space is made of (base64url). */
  head: string;
  /** Every file of this version and its number of pieces. The server drops the others. */
  files: Record<string, number>;
}
/** Why the server did not take a [Commit]: another version is there, or pieces are not. */
export interface Refused { why: 'version' | 'missing'; version: number }

export const aboutPath = 'api/about';
/** Which spaces are shared: a sealed list, only for the owner's devices. */
export const LIST = 'list';
/** Where the server keeps space [id] ([LIST]: the list). */
export const placeOf = (id: string): string => (id === LIST ? 'api/list' : `api/s/${id}`);
export const headPath = (id: string): string => `${placeOf(id)}/head`;
export const heldPath = (id: string): string => `${placeOf(id)}/held`;
/** PUT, with the ids of the files that a sending needs: drops what an earlier one left there; answers with [Held]. */
export const leftPath = (id: string): string => `${placeOf(id)}/left`;
export const piecePath = (id: string, file: string, piece: number): string => `${placeOf(id)}/f/${file}/${piece}`;

/** What came back. */
export interface Answer { status: number; bytes: Uint8Array }
/**
 * Asks the server for [path] (no slash in front). [token]: shows that this is one of the owner's devices. Throws when
 * there is no network. Obsidian's requestUrl in the plugin, fetch on the friend's page.
 */
export type Wire = (method: 'GET' | 'PUT' | 'DELETE', path: string, body?: Uint8Array, token?: string) => Promise<Answer>;

/** Why sharing did not work. The words for it are the Share window's (S5) and the friend's page's (S4). */
export type Why =
  | 'offline' // no answer
  | 'server' // an answer nobody expected
  | 'quota' // the free plan's requests of today are used up
  | 'full' // no room left on the server, or over LIMITS.all
  | 'too-big' // a file or the space is over its limit
  | 'denied' // the server belongs to another main key
  | 'not-set-up' // the server has no owner yet, or this is not a share server
  | 'old-page' // the page at the server is older than this Forma
  | 'old-forma' // this Forma (or this open page) is older than what is there
  | 'changed' // another device sent this space at the same moment
  | 'newer' // friends: a newer version came while this one was being read
  | 'gone' // it is not shared (any more)
  | 'empty' // the first sending of this share left nothing on the server (or has only just begun): stop it, and share anew
  | 'broken'; // the key does not open it: the link was cut or changed

export class ShareError extends Error {
  constructor(readonly why: Why, detail = '') { super(`share: ${why}${detail && ` (${detail})`}`); this.name = 'ShareError'; }
}

export const jsonBytes = (v: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(v));
/** [bytes] as JSON; undefined when they are not. */
export function jsonOf(bytes: Uint8Array): unknown {
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { return undefined; }
}

/** Does at most [most] things at once. */
export class Lanes {
  private readonly busy = new Set<Promise<void>>();
  private failed: { e: unknown } | null = null;
  constructor(private readonly most: number) {}

  /** Starts [work] as soon as there is a free lane; throws when something started before has failed. */
  async run(work: () => Promise<void>): Promise<void> {
    while (this.busy.size >= this.most) await Promise.race(this.busy);
    this.check();
    const one: Promise<void> = work().catch((e: unknown) => { this.failed ??= { e }; }).finally(() => this.busy.delete(one));
    this.busy.add(one);
  }

  /** Waits for all of it. */
  async done(): Promise<void> {
    await Promise.all(this.busy);
    this.check();
  }

  private check(): void { if (this.failed) throw this.failed.e; }
}
