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
import { fileId, headName, newShareId, ownerKeys, ownerMark, ownerToken, pieceAt, pieceName, piecesOf, seal, toText, unseal } from './seal';
import { HEAD_MAX, LIMITS, LIST, Lanes, MEANWHILE, SEAL, ShareError, WIRE, aboutPath, headPath, heldPath, leftPath, jsonBytes, jsonOf, piecePath, placeOf, type About, type Answer, type Commit, type Held, type Refused, type Wire } from './wire';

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
  /** What the owner chose to send along (sharing/make.ts Choices): every device sends the same. */
  picked?: { with: { id: string; file: string }[]; without: { path: string; size: number }[] };
}

/** What goes out: the copy (share/copy.ts) and its pictures and files, each made when it is its turn. */
export interface Outgoing {
  copy: CleanCopy;
  /** read: the bytes as they may go (share/pictures.ts); null: it does not go. size: when it is known before that (a video): too large is said at once. */
  files: { name: string; size?: number; read(): Promise<Uint8Array | null> }[];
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

/** Throws when the largest file, a space of [size] bytes, or it together with the [others] is over its limit. */
function fits(largest: number, size: number, others: number): void {
  if (largest > LIMITS.file || size > LIMITS.space) throw new ShareError('too-big', largest > LIMITS.file ? 'file' : 'space');
  if (others + size > LIMITS.all) throw new ShareError('full', 'all');
}

const packed = (copy: CleanCopy): Uint8Array => deflateSync(jsonBytes(copy));

export class Sharing {
  private token: Promise<string> | null = null;
  /** The address is this owner's share server: only then it gets the token. */
  private known = false;

  constructor(private readonly o: SharingOptions) {}

  /** What is shared, as friends see it now: each share is asked too, because a sending may have been cut off before its end got into the list. */
  async list(): Promise<Share[]> {
    return (await Promise.all((await this.readList()).shares.map((s) => this.settled(s)))).filter((s): s is Share => s !== null);
  }

  /** Would [copy] be what friends of share [id] have already (its pictures aside)? Compare with [Share.print]. */
  async printOf(id: string, copy: CleanCopy): Promise<string> { return fileId(await ownerKeys(this.o.main, id), packed(copy)); }

  /**
   * Sends [out]: as a new version of share [id], or as a new share when [id] is null. Friends see all of it or what
   * they saw before. [progress]: bytes that are there of those known so far.
   */
  async send(id: string | null, about: Pick<Share, 'file' | 'space' | 'title' | 'picked'>, out: Outgoing, progress?: (done: number, of: number) => void): Promise<Sent> {
    const page = (await this.about()).version;
    if (isOlder(page, this.o.version)) throw new ShareError('old-page', `${page} < ${this.o.version}`);
    let share: Share | undefined;
    const wanted = id ?? newShareId(), others = (await this.list()).reduce((n, s) => n + (s.id === wanted ? 0 : s.size), 0);
    const known = out.files.map((f) => f.size ?? 0);
    fits(Math.max(0, ...known), known.reduce((n, x) => n + x, 0), others);
    await this.changeList((shares) => {
      const old = shares.find((s) => s.id === wanted);
      if (id !== null && !old) throw new ShareError('gone', id);
      share = { ...(old ?? { id: wanted, version: 0, sent: '', size: 0, print: '' }), ...about };
      return !old ? [...shares, share] : JSON.stringify(old) === JSON.stringify(share) ? shares : shares.map((s) => (s === old ? share! : s));
    });
    const { left, ...done } = await this.push(share!, id !== null, out, others, progress).catch(async (e: unknown) => {
      if (e instanceof ShareError && e.why === 'gone') await this.forget(wanted); // (another device stopped it)
      throw e;
    });
    // (What the line of the list says that this Forma does not know stays on it.)
    const mine: Share = { ...share!, ...about, ...done };
    let listed = false;
    await this.changeList((shares) => {
      const now = shares.find((s) => s.id === wanted);
      listed = now !== undefined;
      return !now || now.version >= mine.version ? shares : shares.map((s) => (s === now ? mine : s)); // (another device may have sent a newer one)
    });
    // (Another device stopped it just now: it stays stopped.)
    if (!listed) { await this.drop(wanted); throw new ShareError('gone', wanted); }
    return { share: mine, left };
  }

  /** Stops share [id]: what the server has of it is deleted, and the link never works again (the server remembers that it was stopped). */
  async stop(id: string): Promise<void> {
    await this.drop(id);
    await this.forget(id);
  }

  // -------------------------------------------------- one version

  private async push(share: Share, known: boolean, out: Outgoing, others: number, progress?: (done: number, of: number) => void): Promise<Pick<Share, 'version' | 'sent' | 'size' | 'print'> & { left: string[] }> {
    const { id } = share, keys = await ownerKeys(this.o.main, id);
    let base: number | null = null;
    for (let tries = 0; ; tries++) {
      const held = this.heldIn(await this.ask('GET', heldPath(id)));
      if (held.version === 0 && (share.version > 0 || base)) throw new ShareError('gone', id);
      // (Not begun again under its old link: it may have been stopped. Its line of the list stays: another device may just have begun it.)
      if (known && tries === 0 && held.version === 0 && held.bytes === 0) throw new ShareError('empty', id);
      if (held.version !== (base ??= held.version)) throw new ShareError('changed', id);
      const byFile = (h: Held): Map<string, Set<number>> => new Map(Object.entries(h.pieces).map(([f, list]) => [f, new Set(list)]));
      let has = byFile(held), tidied = false;
      const files: Record<string, number> = {};
      const lanes = new Lanes(4), left: string[] = [];
      let size = 0, done = 0, there = held.bytes;
      const put = async (bytes: Uint8Array, what: string): Promise<FileRef> => {
        const file = await fileId(keys, bytes), pieces = piecesOf(bytes.length), here = has.get(file) ?? new Set<number>();
        has.set(file, here);
        if (!(file in files)) size += bytes.length + pieces * SEAL;
        fits(bytes.length, size, others);
        if (!(file in files)) {
          files[file] = pieces;
          for (let i = 0; i < pieces; i++) {
            const long = pieceAt(bytes, i).length + SEAL;
            if (here.has(i)) { done += long; continue; }
            const over = (): boolean => there + long > MEANWHILE.space || others + there + long > MEANWHILE.all;
            if (over() && !tidied) { // (what a sending that was cut off left there may go)
              tidied = true;
              await lanes.done();
              const now = this.heldIn(await this.ask('PUT', leftPath(id), jsonBytes(Object.keys(files))));
              has = byFile(now);
              there = now.bytes;
            }
            if (over()) throw new ShareError('full', 'beside the version before');
            there += long;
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

  /** [share] as friends see it now; null when another device stopped it. One that cannot be read stays as the list has it: it can still be stopped, and the others are not held up. */
  private async settled(share: Share): Promise<Share | null> {
    try { return await this.asSeen(share); } catch (e) {
      if (e instanceof ShareError && ['broken', 'old-forma', 'server'].includes(e.why)) return share;
      throw e;
    }
  }

  private async asSeen(share: Share): Promise<Share | null> {
    const b = await this.ask('GET', heldPath(share.id));
    if (b.status === 410) return null;
    const held = this.heldIn(b);
    if (held.version === 0 && share.version > 0) return null;
    if (held.version === share.version) return { ...share, size: held.bytes }; // (with what a sending that was cut off left there)
    const a = await this.ask('GET', headPath(share.id));
    if (a.status === 404 || a.status === 410) return null; // (stopped between the two questions)
    const { version, sealed } = splitHead(this.good(a, 'head')), head = jsonOf(await unseal(await ownerKeys(this.o.main, share.id), headName(version), sealed)) as Head;
    if (head?.v !== 1) throw new ShareError('old-forma', 'head');
    return { ...share, version, sent: head.sent, print: head.copy.id, size: held.bytes };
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

  /** What the server says it is; throws when it is no share server, another person's, or one that speaks another language. */
  private async about(): Promise<About> {
    const a = await this.ask('GET', aboutPath, undefined, false), about = jsonOf(a.bytes) as About | undefined;
    if (a.status !== 200 && a.status !== 404) throw errorOf(a, 'about');
    if (about?.forma !== 'share') throw new ShareError('not-set-up', 'about');
    if (about.wire !== WIRE) throw new ShareError(about.wire > WIRE ? 'old-forma' : 'old-page', 'about');
    if (!about.owner) throw new ShareError('not-set-up', 'owner');
    if (about.owner !== await ownerMark(await (this.token ??= ownerToken(this.o.main)))) throw new ShareError('denied', 'owner');
    this.known = true;
    return about;
  }

  /** Asks up to four times when there is no answer or the server stumbled: everything it is asked can be asked twice. */
  private async ask(method: 'GET' | 'PUT' | 'DELETE', path: string, body?: Uint8Array, owner = true): Promise<Answer> {
    if (owner && !this.known) await this.about();
    const token = owner ? await (this.token ??= ownerToken(this.o.main)) : undefined;
    for (let tries = 0; ; tries++) {
      let a: Answer | null = null;
      try { a = await this.o.wire(method, path, body, token); } catch { /* no answer */ }
      if (a && (a.status < 500 || a.status === 501 || a.status === 507)) return a;
      if (tries >= 3) throw a ? errorOf(a, path) : new ShareError('offline', path);
      await this.o.wait(500 * 2 ** tries);
    }
  }

  private heldIn(a: Answer): Held {
    const held = jsonOf(this.good(a, 'held')) as Held | undefined;
    if (typeof held?.version !== 'number' || typeof held.bytes !== 'number') throw new ShareError('server', 'held');
    return held;
  }

  private good(a: Answer, what: string): Uint8Array {
    if (a.status < 200 || a.status > 299) throw errorOf(a, what);
    return a.bytes;
  }
}
