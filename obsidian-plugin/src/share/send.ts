// Sending a clean copy to the owner's share server, sending it again, and taking it back (docs/design/share-link.md §7 and
// §9.3). Nothing in the plugin calls this yet (the Share window, S5, will). It only gets what may go: it knows neither
// the vault nor the .forma file, and nothing of it is written there.
//
// The order is what makes it safe to be cut off anywhere:
//   1. the list on the server gets the new share first, so that none is ever there that no device knows of;
//   2. the pieces that are not there yet go up; friends still see the version before;
//   3. one last request makes them the new version, all at once, and the server drops what it no longer needs.
// Cut off before 3, the next try goes on where it was: a file's id is made from what is in it (share/seal.ts).

import { deflateSync } from 'fflate';
import type { CleanCopy } from './copy';
import { type FileRef, type Head, errorOf, splitHead } from './receive';
import { fileId, headName, newShareId, ownerKeys, ownerToken, pieceAt, pieceName, piecesOf, seal, toText, unseal } from './seal';
import { HEAD_MAX, LIMITS, LIST, Lanes, SEAL, ShareError, WIRE, aboutPath, headPath, heldPath, jsonBytes, jsonOf, piecePath, placeOf, type About, type Answer, type Commit, type Held, type Refused, type Wire } from './wire';

/** One shared space, as the sealed list on the server has it: how every device of the owner knows what is shared. */
export interface Share {
  id: string;
  /** The path of the .forma file and the id of its central Node: the file is found again when it was moved or renamed. */
  file: string;
  space: string;
  title: string;
  /** The version friends see; 0: the first sending did not end. */
  version: number;
  /** When it was sent last (ISO), and how many bytes are on the server. */
  sent: string;
  size: number;
  /** The id of the copy that was sent last: the same Nodes and words have the same one (Sharing.printOf). */
  print: string;
}

/** What goes out: the copy (share/copy.ts) and its pictures and files, each made when it is its turn. */
export interface Outgoing {
  copy: CleanCopy;
  /** read: the bytes as they may go (share/pictures.ts); null: it does not go. */
  files: { name: string; read(): Promise<Uint8Array | null> }[];
}

export interface Sent { share: Share; /** Pictures and files that did not go. */ left: string[] }

export interface SharingOptions {
  wire: Wire;
  /** The owner's main key (share/seal.ts). */
  main: Uint8Array;
  /** The version of this Forma. */
  version: string;
  /** Between two tries. (Handed in: this file knows no page, so no timer.) */
  wait(ms: number): Promise<void>;
  now?(): Date;
}

/** Is version [a] ("0.5.71") older than [b]? */
export function isOlder(a: string, b: string): boolean {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
}

const packed = (copy: CleanCopy): Uint8Array => deflateSync(jsonBytes(copy));

export class Sharing {
  private token: Promise<string> | null = null;

  constructor(private readonly o: SharingOptions) {}

  /** What is shared. */
  async list(): Promise<Share[]> { return (await this.readList()).shares; }

  /** Would [copy] be what friends of share [id] have already (its pictures aside)? Compare with [Share.print]. */
  async printOf(id: string, copy: CleanCopy): Promise<string> { return fileId(await ownerKeys(this.o.main, id), packed(copy)); }

  /**
   * Sends [out]: as a new version of share [id], or as a new share when [id] is null. Friends see all of it or what
   * they saw before. [progress]: bytes that are there of those known so far.
   */
  async send(id: string | null, about: Pick<Share, 'file' | 'space' | 'title'>, out: Outgoing, progress?: (done: number, of: number) => void): Promise<Sent> {
    await this.checkServer();
    let share: Share | undefined, others = 0;
    const wanted = id ?? newShareId();
    await this.changeList((shares) => {
      share = shares.find((s) => s.id === wanted);
      others = shares.reduce((n, s) => n + (s.id === wanted ? 0 : s.size), 0);
      if (share) return shares;
      if (id !== null) throw new ShareError('gone', id);
      share = { id: wanted, ...about, version: 0, sent: '', size: 0, print: '' };
      return [...shares, share];
    });
    const { left, ...done } = await this.push(share!, out, others, progress).catch(async (e: unknown) => {
      if (e instanceof ShareError && e.why === 'gone') await this.forget(wanted); // (another device stopped it)
      throw e;
    });
    let known = false;
    await this.changeList((shares) => { known = shares.some((s) => s.id === wanted); return !known ? shares : shares.map((s) => (s.id === wanted ? { ...s, ...about, ...done } : s)); });
    // (Another device stopped it just now: it stays stopped.)
    if (!known) { await this.drop(wanted); throw new ShareError('gone', wanted); }
    return { share: { ...share!, ...about, ...done }, left };
  }

  /** Stops share [id]: what the server has of it is deleted, and the link never works again. */
  async stop(id: string): Promise<void> {
    await this.drop(id);
    await this.forget(id);
  }

  // -------------------------------------------------- one version

  private async push(share: Share, out: Outgoing, others: number, progress?: (done: number, of: number) => void): Promise<Pick<Share, 'version' | 'sent' | 'size' | 'print'> & { left: string[] }> {
    const { id } = share, keys = await ownerKeys(this.o.main, id);
    for (let tries = 0; ; tries++) {
      const held = jsonOf(this.good(await this.ask('GET', heldPath(id)), 'held')) as Held;
      if (held.version === 0 && share.version > 0) throw new ShareError('gone', id);
      const there = new Map(Object.entries(held.pieces).map(([f, list]) => [f, new Set(list)])), files: Record<string, number> = {};
      const lanes = new Lanes(4), left: string[] = [];
      let size = 0, done = 0;
      const put = async (bytes: Uint8Array, what: string): Promise<FileRef> => {
        if (bytes.length > LIMITS.file) throw new ShareError('too-big', what);
        const file = await fileId(keys, bytes), pieces = piecesOf(bytes.length), has = there.get(file) ?? new Set<number>();
        there.set(file, has);
        if (!(file in files)) size += bytes.length + pieces * SEAL;
        if (size > LIMITS.space) throw new ShareError('too-big', 'space');
        if (others + size > LIMITS.all) throw new ShareError('full', 'all');
        if (!(file in files)) {
          files[file] = pieces;
          for (let i = 0; i < pieces; i++) {
            const long = pieceAt(bytes, i).length + SEAL;
            if (has.has(i)) { done += long; continue; }
            await lanes.run(async () => {
              this.good(await this.ask('PUT', piecePath(id, file, i), await seal(keys, pieceName(file, i, pieces), pieceAt(bytes, i))), what);
              done += long;
              progress?.(done, size);
            });
          }
        }
        progress?.(done, size);
        return { id: file, pieces, size: bytes.length };
      };
      const sent = (this.o.now?.() ?? new Date()).toISOString(), head: Head = { v: 1, sent, copy: { id: '', pieces: 0, size: 0 }, files: {} };
      try {
        head.copy = await put(packed(out.copy), 'copy');
        for (const f of out.files) {
          const bytes = await f.read();
          if (bytes === null) left.push(f.name); else head.files[f.name] = await put(bytes, f.name);
        }
      } finally { await lanes.done(); } // (nothing goes on in the background after an error)
      const answer = await this.commit(id, held.version, await seal(keys, headName(held.version + 1), jsonBytes(head)), files);
      if (answer === null) return { version: held.version + 1, sent, size, print: head.copy.id, left };
      if (answer.why === 'missing' && tries < 2) continue; // (the server tidied up what a sending long ago had left: send that again)
      throw new ShareError(answer.version === 0 && held.version > 0 ? 'gone' : 'changed', id);
    }
  }

  /** Makes the pieces that are there a new version; null when it is done. */
  private async commit(id: string, base: number, sealed: Uint8Array, files: Record<string, number>): Promise<Refused | null> {
    if (sealed.length > HEAD_MAX) throw new ShareError('too-big', 'head');
    // (Asked again after a lost answer, the server knows by the same sealed bytes that it did this already.)
    const a = await this.ask('PUT', headPath(id), jsonBytes({ base, head: toText(sealed), files } satisfies Commit));
    if (a.status === 409) return jsonOf(a.bytes) as Refused;
    this.good(a, 'commit');
    return null;
  }

  private async drop(id: string): Promise<void> { this.good(await this.ask('DELETE', placeOf(id)), 'stop'); }

  private forget(id: string): Promise<void> { return this.changeList((shares) => (shares.some((s) => s.id === id) ? shares.filter((s) => s.id !== id) : shares)); }

  // -------------------------------------------------- the list

  private async readList(): Promise<{ version: number; shares: Share[] }> {
    const a = await this.ask('GET', headPath(LIST));
    if (a.status === 404) return { version: 0, shares: [] };
    const { version, sealed } = splitHead(this.good(a, 'list')), list = jsonOf(await unseal(await ownerKeys(this.o.main, LIST), headName(version), sealed)) as { v: number; shares: Share[] };
    if (list?.v !== 1) throw new ShareError('old-forma', 'list');
    return { version, shares: list.shares };
  }

  /** Writes what [change] makes of the list; asks it again when another device wrote it in between. */
  private async changeList(change: (shares: Share[]) => Share[]): Promise<void> {
    for (let tries = 0; tries < 6; tries++) {
      const { version, shares } = await this.readList(), next = change(shares);
      if (next === shares) return;
      const sealed = await seal(await ownerKeys(this.o.main, LIST), headName(version + 1), jsonBytes({ v: 1, shares: next }));
      if (await this.commit(LIST, version, sealed, {}) === null) return;
      await this.o.wait(50 * 2 ** tries * (1 + Math.random()));
    }
    throw new ShareError('changed', 'list');
  }

  // -------------------------------------------------- asking

  /** Is it a share server that can show what this Forma sends? Asked before anything goes. */
  private async checkServer(): Promise<void> {
    const about = jsonOf((await this.ask('GET', aboutPath, undefined, false)).bytes) as About | undefined;
    if (about?.forma !== 'share') throw new ShareError('not-set-up', 'about');
    if (about.wire > WIRE) throw new ShareError('old-forma', 'about');
    if (about.wire < WIRE || isOlder(about.version, this.o.version)) throw new ShareError('old-page', `${about.version} < ${this.o.version}`);
  }

  /** Asks up to four times when there is no answer or the server stumbled: everything it is asked can be asked twice. */
  private async ask(method: 'GET' | 'PUT' | 'DELETE', path: string, body?: Uint8Array, owner = true): Promise<Answer> {
    const token = owner ? await (this.token ??= ownerToken(this.o.main)) : undefined;
    for (let tries = 0; ; tries++) {
      let a: Answer | null = null;
      try { a = await this.o.wire(method, path, body, token); } catch { /* no answer */ }
      if (a && (a.status < 500 || a.status === 501 || a.status === 507)) return a;
      if (tries >= 3) throw a ? errorOf(a, path) : new ShareError('offline', path);
      await this.o.wait(500 * 2 ** tries);
    }
  }

  private good(a: Answer, what: string): Uint8Array {
    if (a.status < 200 || a.status > 299) throw errorOf(a, what);
    return a.bytes;
  }
}
