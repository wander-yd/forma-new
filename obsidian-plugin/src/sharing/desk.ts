// Everything Forma does with shared spaces on this device, once for the whole app (docs/design/share-link.md §9.5): the
// Share window, Settings and the mark in a space all ask it. It is the only thing in the plugin that talks to the share
// server, and it does so only from a method that a press leads to: look() (the Share window opens, with sharing set up),
// refresh() (Check and Refresh in Settings), send() (Create link, Update) and stop(). Marks and counts are made
// from what this device kept of the last sending; they ask nobody.
//
// A sending belongs to the desk, not to the window: it goes on when the window is closed. The list on the server is the
// truth; what is kept here is what it said last, and the print of what was sent (sharing/changes.ts).

import type { KeyValue } from '../space/viewmemory';
import type { PictureFrom } from '../share/copy';
import { hashKey } from '../store/devicesizes';
import { readShared } from '../share/receive';
import { linkKey, linkOf, newMainKey, ownerMark, ownerToken } from '../share/seal';
import { type Outgoing, type Share, Sharing } from '../share/send';
import { ShareError, type Wire } from '../share/wire';
import { type Changes, type Print, changesOf, countOf, isPrint, lacksOf, printOf } from './changes';
import { type Choices, type CopyMaker, type Made, tooLarge } from './make';
import { shareOf } from './match';
import { type Setup, SetupStore, readAddress, readSetupCode, serverLock, setupCode } from './setup';

export interface DeskHost {
  /** What this device keeps of the vault (no file, no sync). */
  kept: KeyValue;
  maker: Pick<CopyMaker, 'make'>;
  readBytes(path: string): Promise<Uint8Array>;
  /** A picture as it may go (share/pictures.ts); null: this device cannot read it. */
  picture(from: PictureFrom, bytes: Uint8Array): Promise<Uint8Array | null>;
  exists(path: string): boolean;
  wire(address: string): Wire;
  /** The version of this Forma. */
  version: string;
  wait(ms: number): Promise<void>;
}

/** What the Share window shows of a file. */
export interface Looked {
  share: Share | null;
  /** The copy that was compared, when it was made anew with what the share was sent with. */
  made?: Made;
  /** Since the version friends see; null: it is not known (not shared yet, or that version could not be read). */
  changes: Changes | null;
  /** The path it was shared from, when only its Nodes say that this is that space: the owner is asked before it is sent. */
  from: string | null;
  /** Friends see something that an Update would take away, because it is missing on this device. */
  lacks: boolean;
}

/** What a space on the screen says of itself. [changes]: how many friends have not seen; null: not known here (another device sent the last version). */
export interface Mark { changes: number | null }

/** A sending on its way: bytes that are there, of those known so far. */
export interface Job { done: number; of: number }

interface Kept {
  of: string;
  shares: Share[];
  prints: Record<string, { version: number; print: Print }>;
  /** Files renamed or moved here since they were sent, by share: [from] as the list has it, [to] where it is. */
  moved: Record<string, { from: string; to: string }>;
  /** What was chosen to go along, by share, as this device sent it last: a Forma from before S6 drops it from the list. */
  picked: Record<string, Choices>;
}

const KEY = 'forma-share-known';
/** The spaces (by the id of their central Node) whose links open as a Pitch, on this device. */
const PITCHED = 'forma-share-pitch';
/** How long after a change a space with a mark is counted again (ms). */
export const COUNT_AFTER = 2500;

const isShare = (v: unknown): v is Share => !!v && typeof v === 'object' && ['id', 'file', 'space', 'title', 'sent', 'print'].every((k) => typeof (v as Record<string, unknown>)[k] === 'string')
  && typeof (v as Share).version === 'number' && typeof (v as Share).size === 'number';

export class ShareDesk {
  private readonly setup: SetupStore;
  private readonly watching = new Set<() => void>();
  private readonly jobs = new Map<string, Job>();
  /** Spaces on the screen: how often, and what each says (null: it is not shared). */
  private readonly followed = new Map<string, { times: number; mark: Mark | null; turn: number; behind?: readonly string[] }>();
  private sharing: { of: string; sharing: Sharing } | null = null;
  /** How often the list was kept: one that was asked for before the last time is old. */
  private keeps = 0;

  constructor(private readonly host: DeskHost) { this.setup = new SetupStore(host.kept); }

  /** Tells [f] when anything here changed: the list, a sending, a count. Returns the way to stop. */
  watch(f: () => void): () => void {
    this.watching.add(f);
    return () => { this.watching.delete(f); };
  }

  private tell(): void { for (const f of [...this.watching]) f(); }

  // ------------------------------------------------------------ setting up

  get address(): string { return this.setup.address; }
  /** Is there a setup code on this device? */
  get hasCode(): boolean { return this.setup.main !== null; }
  get ready(): boolean { return this.setup.ready !== null; }

  /** The setup code, for the owner's other devices and password manager; null: there is none. */
  code(): string | null { const m = this.setup.main; return m && setupCode(m); }
  /** What the server is told of its owner; null: there is no setup code. */
  async lock(): Promise<string | null> {
    const m = this.setup.main;
    return m && serverLock(await ownerMark(await ownerToken(m)));
  }

  /** Makes a setup code, unless there is one: that one opens what is shared already. */
  makeCode(): void { if (!this.hasCode) { this.setup.setMain(newMainKey()); this.settled(); } }
  /** Takes a code copied on another device; false: it is none, or this device has another one. */
  takeCode(text: string): boolean {
    const key = readSetupCode(text);
    if (!key || (this.hasCode && this.code() !== setupCode(key))) return false;
    this.setup.setMain(key);
    this.settled();
    return true;
  }
  /** This device forgets the setup code (and what it knows of the shares). Nothing is asked of the server. */
  dropCode(): void { this.setup.setMain(null); this.settled(); }
  /** The address of the server; '' to have none. False: this is no address, and nothing changed. */
  setAddress(text: string): boolean {
    const address = text.trim() === '' ? '' : readAddress(text);
    if (address === null) return false;
    this.setup.setAddress(address);
    this.settled();
    return true;
  }

  private settled(): void { this.sharing = null; this.recount(); this.tell(); }

  // ------------------------------------------------------------ what this device knows

  /** Whose list is kept: another server or key has other shares. (The key itself is not in it.) */
  private owner({ address, main }: Setup): string { return hashKey(`${address} ${setupCode(main)}`); }

  private known(): Kept {
    const setup = this.setup.ready, of = setup ? this.owner(setup) : '', none: Kept = { of, shares: [], prints: {}, moved: {}, picked: {} };
    if (!setup) return none;
    try {
      const v = JSON.parse(this.host.kept.get(KEY) ?? 'null') as Partial<Kept> | null;
      if (v?.of !== of || !Array.isArray(v.shares)) return none;
      const prints = Object.entries(v.prints ?? {}).filter(([, p]) => typeof p?.version === 'number' && isPrint(p.print));
      const moved = Object.entries(v.moved ?? {}).filter(([, m]) => typeof m?.from === 'string' && typeof m.to === 'string');
      const picked = Object.entries(v.picked ?? {}).filter(([, c]) => Array.isArray(c?.with) && Array.isArray(c.without));
      return { of, shares: v.shares.filter(isShare), prints: Object.fromEntries(prints), moved: Object.fromEntries(moved), picked: Object.fromEntries(picked) };
    } catch { return none; }
  }

  /** Keeps [shares] as they are for the setup [of]; not when another server or code was set meanwhile, whose shares are others. */
  private keep(of: string, shares: Share[], add?: { id: string; version: number; print: Print; picked?: Choices }): void {
    const known = this.known(), { prints, moved, picked } = known;
    if (of !== known.of) return;
    this.keeps++;
    const at = new Map(shares.map((s) => [s.id, s.file]));
    if (add) prints[add.id] = { version: add.version, print: add.print };
    if (add?.picked) picked[add.id] = add.picked;
    this.store({
      of, shares, prints: Object.fromEntries(Object.entries(prints).filter(([id]) => at.has(id))),
      moved: Object.fromEntries(Object.entries(moved).filter(([id, m]) => at.get(id) === m.from)), // (sent from its new place: the list has it)
      picked: Object.fromEntries(Object.entries(picked).filter(([id]) => at.has(id))),
    });
    this.recount();
    this.tell();
  }

  private store(v: Kept): void {
    try { this.host.kept.set(KEY, JSON.stringify(v)); } catch { /* no room on this device: it is asked for again next time */ }
  }

  /** Where the file of each share is, as far as this device saw it go. */
  private placed(): (share: Share) => string {
    const { moved } = this.known(), exists = (p: string): boolean => this.host.exists(p);
    return (s) => {
      const m = moved[s.id];
      return m?.from === s.file && (exists(m.to) || !exists(s.file)) ? m.to : s.file; // (else it was put back, and not by this device)
    };
  }

  /** What is shared, as this device heard it last. */
  get shares(): readonly Share[] { return this.known().shares; }

  /** The sending of the file at [path] that is on its way, or null. */
  jobOf(path: string): Job | null { return this.jobs.get(path) ?? null; }

  /** Does the link of the space [space] (the id of its central Node) open as a Pitch? Kept on this device only: the tick is in the link itself. */
  asPitch(space: string): boolean { return this.pitched().includes(space); }
  setAsPitch(space: string, on: boolean): void {
    const rest = this.pitched().filter((s) => s !== space);
    try { this.host.kept.set(PITCHED, JSON.stringify(on ? [...rest, space] : rest)); } catch { /* no room on this device: it is ticked again next time */ }
  }
  private pitched(): string[] {
    try {
      const v: unknown = JSON.parse(this.host.kept.get(PITCHED) ?? '[]');
      return Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : [];
    } catch { return []; }
  }

  /** The link of [share], as every device of the owner makes it (opening as a Pitch or not is this device's choice). */
  async linkOf(share: Share): Promise<string> {
    const { address, main } = this.needed();
    return linkOf(address, share.id, await linkKey(main, share.id), this.asPitch(share.space));
  }

  // ------------------------------------------------------------ asking the server

  private needed(): Setup {
    const s = this.setup.ready;
    if (!s) throw new ShareError('not-set-up', 'this device');
    return s;
  }

  private server(): { of: string; server: Sharing } {
    const setup = this.needed(), of = this.owner(setup);
    if (this.sharing?.of !== of) this.sharing = { of, sharing: new Sharing({ wire: this.host.wire(setup.address), main: setup.main, version: this.host.version, wait: (ms) => this.host.wait(ms) }) };
    return { of, server: this.sharing.sharing };
  }

  /** What is shared now, asked of the server. */
  async refresh(): Promise<readonly Share[]> {
    const { of, server } = this.server();
    for (;;) {
      const { keeps } = this, shares = await server.list();
      if (keeps !== this.keeps) continue; // (a sending or a stop ended meanwhile: this list may be from before it)
      this.keep(of, shares);
      return shares;
    }
  }

  /** The clean copy of the file at [path] as it is now, with [choices]. The server is not asked. */
  make(path: string, choices?: Choices): Promise<Made> { return this.host.maker.make(path, choices); }

  /** What [share] was sent with: as the list says, else as this device remembers it. */
  picked(share: Share): Choices | undefined { return share.picked ?? this.known().picked[share.id]; }

  /**
   * [made], made again with what [share] was sent with, unless [choices] were made here. A version that friends see and
   * that says nothing of it is from a Forma before S6, which sent no files: they stay here until ticked.
   */
  async asSent(share: Share | null, made: Made, choices?: Choices): Promise<Made> {
    if (choices || !share) return made;
    const picked = this.picked(share) ?? (share.version > 0 && made.files.length > 0 ? { with: [], without: made.files.map(({ path, size }) => ({ path, size })) } : undefined);
    return picked ? this.make(made.file, picked) : made;
  }

  /** Can friends see the file of [made], and what have they not seen? Asks the server. [choices]: what was chosen in the window. */
  async look(made: Made, choices?: Choices): Promise<Looked> {
    const share = await this.find(await this.refresh(), made), sent = await this.asSent(share, made, choices);
    const looked = await this.compare(share, sent);
    return sent === made ? looked : { ...looked, made: sent };
  }

  private async find(shares: readonly Share[], made: Made): Promise<Share | null> {
    const at = this.placed(), others = new Set<string>();
    // (Where the shared file was there may be another space now, called as it was: that one is not in the way.)
    for (const s of shares) {
      const there = at(s);
      if (there === made.file || !made.ids.has(s.space) || !this.host.exists(there)) continue;
      const it = await this.host.maker.make(there).catch(() => null);
      if (it && !it.ids.has(s.space)) others.add(there);
    }
    return shareOf(shares, made.file, (id) => made.ids.has(id), (p) => this.host.exists(p) && !others.has(p), at);
  }

  /** [made] beside [share] as friends see it. The server is asked only when another device sent that version. */
  async compare(share: Share | null, made: Made): Promise<Looked> {
    if (!share) return { share, changes: null, from: null, lacks: false };
    const from = this.placed()(share) === made.file ? null : share.file;
    if (share.version === 0) return { share, changes: null, from, lacks: false };
    const now = made.print, { of } = this.server(), kept = this.known().prints[share.id];
    if (kept?.version === share.version) return { share, changes: changesOf(kept.print, now), from, lacks: lacksOf(kept.print, now) };
    // Another device sent it: what friends see is read back, its words only.
    try {
      const { address, main } = this.needed(), there = await readShared(this.host.wire(address), share.id, await linkKey(main, share.id)), print = printOf(there.copy);
      this.keep(of, [...this.shares], { id: share.id, version: there.version, print });
      return { share, changes: changesOf(print, now), from, lacks: lacksOf(null, now) };
    } catch { return { share, changes: null, from, lacks: lacksOf(null, now) }; }
  }

  /**
   * Create link, or Update: sends the file at [path] as it is now, with [choices] (left out: what it was sent with last).
   * Its pictures and files that could not be made or read are said by path. While
   * one is on its way for this file, another one is refused. [same]: the share that the owner saw and updates
   * (needed when only its Nodes say that this is that space, Looked.from); one that was stopped meanwhile is not made anew.
   */
  async send(path: string, same?: string, choices?: Choices): Promise<{ share: Share; left: string[] }> {
    if (this.jobs.has(path)) throw new ShareError('changed', 'it is being sent');
    this.jobs.set(path, { done: 0, of: 0 });
    this.tell();
    try {
      const { of, server } = this.server(), first = await this.make(path, choices);
      const progress = (done: number, all: number): void => { this.jobs.set(path, { done, of: all }); this.tell(); };
      // (Asked again now: another device may have shared it, or stopped it, since the window opened.)
      const share = await this.find(await this.refresh(), first);
      if (same && !share) throw new ShareError('gone', 'it was stopped meanwhile'); // (no new link: somebody meant to end it)
      if (share && share.id !== same && this.placed()(share) !== path) throw new ShareError('changed', 'is it the same space?');
      const made = await this.asSent(share, first, choices);
      const cards = made.files.filter((f) => !f.off);
      const out: Outgoing = {
        copy: made.copy,
        files: [
          ...made.pictures.map((p) => ({ name: p.name, read: () => this.pictureOf(p) })),
          // (A file shown twice is kept once: its size counts once.)
          ...cards.map((f, i) => ({ name: f.name, ...(cards.findIndex((o) => o.path === f.path) === i ? { size: f.size } : {}), read: () => this.fileOf(f.path) })),
        ],
      };
      const about = { file: path, space: made.space, title: made.copy.title, picked: made.choices };
      const sent = await server.send(share?.id ?? null, about, out, progress).catch(async (e: unknown) => {
        // A first sending that was cut off before anything was there: that link shows nothing to anybody. It is ended, and a new one made.
        if (!(e instanceof ShareError) || e.why !== 'empty' || !share) throw e;
        await server.stop(share.id);
        return server.send(null, about, out, progress);
      });
      const others = this.shares.filter((s) => s.id !== sent.share.id && s.id !== share?.id);
      this.keep(of, [...others, sent.share], { id: sent.share.id, version: sent.share.version, print: made.print, picked: made.choices });
      const left = new Set(sent.left);
      return { share: sent.share, left: [...made.pictures, ...cards].filter((p) => left.has(p.name)).map((p) => p.path) };
    } catch (e) {
      if (e instanceof ShareError && e.why === 'gone') await this.refresh().catch(() => {});
      throw e;
    } finally {
      this.jobs.delete(path);
      this.tell();
    }
  }

  /** The bytes of a file as they are; null: it cannot be read, or is too large by now. */
  private async fileOf(path: string): Promise<Uint8Array | null> {
    try {
      const bytes = await this.host.readBytes(path);
      return tooLarge(bytes.length) ? null : bytes;
    } catch { return null; }
  }

  /** The file that the card [name] of [made] stands for, as it would go: for the Preview. */
  async card(made: Made, name: string): Promise<Uint8Array | null> {
    const f = made.files.find((x) => x.name === name && !x.off);
    return f ? this.fileOf(f.path) : null;
  }

  private async pictureOf(p: PictureFrom): Promise<Uint8Array | null> {
    try { return await this.host.picture(p, await this.host.readBytes(p.path)); } catch { return null; }
  }

  /** The pictures of [made] as they would go, by their names there: for the Preview. */
  async *pictures(made: Made): AsyncGenerator<{ name: string; bytes: Uint8Array | null }> {
    for (const p of made.pictures) yield { name: p.name, bytes: await this.pictureOf(p) };
  }

  /** Stop sharing: the link shows nothing any more, and what the server has of it is deleted. */
  async stop(share: Pick<Share, 'id'>): Promise<void> {
    const { of, server } = this.server();
    await server.stop(share.id);
    this.keep(of, this.shares.filter((s) => s.id !== share.id));
  }

  // ------------------------------------------------------------ the mark in a space

  /** The space at [path] is on the screen: its changes are counted from now on (markOf). Returns the way to end it. */
  follow(path: string): () => void {
    const one = this.followed.get(path) ?? { times: 0, mark: null, turn: 0 };
    one.times++;
    this.followed.set(path, one);
    if (one.times === 1) this.countSoon(path, 0);
    let on = true;
    return () => { if (!on) return; on = false; if (--one.times === 0 && this.followed.get(path) === one) this.followed.delete(path); };
  }

  /** What the space at [path] says of itself; null: nothing, it is not shared. */
  markOf(path: string): Mark | null { return this.followed.get(path)?.mark ?? null; }

  /** The file at [path] was saved, came or went: a shared space that shows it is counted again in a moment. */
  changed(path: string): void {
    // (An edit does not make a space shared: those without a mark are left alone.)
    for (const [p, one] of this.followed) if (one.mark && (p === path || one.behind?.includes(path) || !/\.(?:forma|xmind)$/i.test(path))) this.countSoon(p, COUNT_AFTER);
  }

  /** The file or folder at [old] is at [path] now: a shared space keeps its link, and a copy of it does not get it. */
  renamed(old: string, path: string): void {
    const known = this.known(), at = this.placed();
    let any = false;
    for (const s of known.shares) {
      const was = at(s);
      if (was !== old && !was.startsWith(`${old}/`)) continue;
      known.moved[s.id] = { from: s.file, to: path + was.slice(old.length) };
      any = true;
    }
    if (!any) { this.changed(old); this.changed(path); return; } // (a picture that a shared space shows, perhaps)
    this.store(known);
    this.recount();
    this.tell();
  }

  private recount(): void { for (const p of this.followed.keys()) this.countSoon(p, 0); }

  private countSoon(path: string, ms: number): void {
    const one = this.followed.get(path);
    if (!one || (!one.mark && !this.maybeShared(path))) return; // (most files are not shared: nothing is made of them)
    const turn = ++one.turn;
    void (async () => {
      if (ms > 0) await this.host.wait(ms);
      if (one.turn !== turn || one.times === 0) return;
      const mark = await this.count(path).catch(() => one.mark); // (unreadable just now: as it was)
      if (one.turn !== turn || JSON.stringify(one.mark) === JSON.stringify(mark)) return;
      one.mark = mark;
      this.tell();
    })();
  }

  private maybeShared(path: string): boolean { const at = this.placed(); return this.shares.some((s) => s.version > 0 && (at(s) === path || !this.host.exists(at(s)))); }

  private async count(path: string): Promise<Mark | null> {
    if (!this.maybeShared(path)) return null;
    const first = await this.make(path), { shares, prints } = this.known(), share = await this.find(shares, first);
    if (!share || share.version === 0) return null;
    const made = await this.asSent(share, first), one = this.followed.get(path);
    if (one) one.behind = made.behind;
    const kept = prints[share.id];
    return { changes: kept?.version === share.version ? countOf(changesOf(kept.print, made.print)) : null };
  }
}
