// A map file renamed or moved by another program (Forma's own app, Explorer, Syncthing) while Forma runs
// (docs/design/standalone-app.md §6, A3): the vault only says that one file went and that another came, in either order.
// The two are one move when the central Node is the same. Then whoever keeps something by the file's path follows, as for
// a rename the vault itself made; what is kept for the old path is forgotten only when no move is found in time.
// No page, no Obsidian: the vault and the waiting come in through MovesHost.

import { isConflictCopy, syncOriginal } from './saves';

export interface MovesHost {
  /** The id of the central Node of the map at [path] as it was known before the file went; null: not known here. */
  knownId(path: string): string | null;
  /** The same, read from the file now; null: it cannot be read (yet). */
  readId(path: string): Promise<string | null>;
  /** The maps in the vault now whose central Node is known to be [id]. */
  withId(id: string): string[];
  /** Does the vault have a file at [path] now? */
  exists(path: string): boolean;
  /** The file [from] is the file [to] now. */
  moved(from: string, to: string): void;
  /** The file [path] that went is at its place again: it was replaced, not moved. */
  back(path: string): void;
  /** No move was found for the file [path] that went: it was deleted. */
  gone(path: string): void;
  wait(ms: number): Promise<void>;
  now(): number;
}

/** How long a file that went is looked for among those that come (and the other way round). */
export const MOVE_WINDOW_MS = 60_000;
/** A file that came and cannot be read yet (another program is still writing it) is tried again after these. */
const AGAIN_MS = [300, 1000, 3000, 10_000];

const isMap = (path: string): boolean => /\.(?:forma|xmind)$/i.test(path) && !isConflictCopy(path) && syncOriginal(path) === null;

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const extOf = (path: string): string => path.slice(path.lastIndexOf('.') + 1).toLowerCase();

interface Came { at: number; id: string | null; tries: number }

export class OutsideMoves {
  /** The maps that went and are not found again yet, by path. */
  private readonly left = new Map<string, { id: string; at: number }>();
  /** The maps that came a short while ago, by path; they are read only when one that went is looked for. */
  private readonly came = new Map<string, Came>();
  private work: Promise<void> = Promise.resolve();
  private queued = false;

  constructor(private readonly host: MovesHost) {}

  /** The vault says [path] is gone. False: it is no map whose central Node is known, so nothing is waited for. */
  deleted(path: string): boolean {
    this.came.delete(path);
    const id = isMap(path) ? this.host.knownId(path) : null;
    if (id === null) return false;
    const mine = { id, at: this.host.now() };
    this.left.set(path, mine);
    this.look();
    void this.host.wait(MOVE_WINDOW_MS).then(() => {
      if (this.left.get(path) !== mine) return;
      this.left.delete(path);
      this.host.gone(path);
    });
    return true;
  }

  /** The vault says [path] was made. */
  created(path: string): void {
    if (this.left.delete(path)) this.host.back(path);
    if (!isMap(path)) return;
    this.came.set(path, { at: this.host.now(), id: null, tries: 0 });
    this.look();
  }

  /** The vault says [path] was written: one that came may be whole now. */
  modified(path: string): void {
    const came = this.came.get(path);
    if (!came) return;
    came.id = null;
    came.tries = 0;
    this.look();
  }

  /** The vault renamed [from] itself. */
  renamed(from: string, to: string): void {
    if (this.left.delete(to)) this.host.gone(to); // another file has its place now
    for (const [path, came] of [...this.came]) {
      if (path !== from && !path.startsWith(`${from}/`)) continue;
      this.came.delete(path);
      this.came.set(to + path.slice(from.length), came);
    }
  }

  /** Resolves once what was asked for so far is looked at. */
  async idle(): Promise<void> { while (this.queued) await this.work; await this.work; }

  private look(): void {
    if (this.queued) return;
    this.queued = true;
    // (Files that go and come together are told one by one: they are looked at together.)
    this.work = this.work.then(() => this.host.wait(0)).then(() => { this.queued = false; return this.pair(); }).catch(() => {});
  }

  private async pair(): Promise<void> {
    const now = this.host.now();
    for (const [path, came] of [...this.came]) if (now - came.at > MOVE_WINDOW_MS || !this.host.exists(path)) this.came.delete(path);
    if (this.left.size === 0) return;
    let again = -1;
    for (const [path, came] of [...this.came]) {
      if (came.id !== null) continue;
      const id = await this.host.readId(path).catch(() => null);
      if (this.came.get(path) !== came) continue; // gone again or moved on meanwhile
      came.id = id;
      if (id === null && came.tries < AGAIN_MS.length) again = Math.max(again, AGAIN_MS[came.tries++]);
    }
    for (const [from, { id }] of [...this.left]) {
      if (this.host.exists(from)) { this.left.delete(from); this.host.back(from); continue; }
      const there = [...this.came].filter(([path, came]) => came.id === id && this.host.exists(path)).map(([path]) => path);
      // More files of that central Node (copies), gone or here: only the one with the same name is it for certain.
      const others = [...this.left].filter(([path, l]) => path !== from && l.id === id).map(([path]) => path)
        .concat(this.host.withId(id).filter((path) => path !== from && isMap(path) && extOf(path) === extOf(from) && !there.includes(path)));
      const same = there.filter((path) => nameOf(path) === nameOf(from));
      const sure = there.length === 1 && others.length === 0 ? there : same;
      if (sure.length !== 1) continue;
      this.left.delete(from);
      this.came.delete(sure[0]);
      this.host.moved(from, sure[0]);
    }
    if (again >= 0 && this.left.size > 0) void this.host.wait(again).then(() => this.look());
  }
}
