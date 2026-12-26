// Programs on one computer that have the same vault open take turns at a file (docs/design/file-sync.md §12): Obsidian
// with this plugin, and Forma's own app. Whoever wants to look at a file and then write it first makes a small lock file
// for it, and takes it away after; the other waits, a few milliseconds. The lock files are in a folder of this computer's
// own, never in the vault, so no sync carries them. FORMA'S APP MUST DO THE SAME, to the letter: §12 says how.
//
// A lock is a help, never a wall: where it cannot be had (a phone, a folder that cannot be written, a lock that will not
// go away) the work goes on without it, as it did before, and the save ids in the file (store/saves.ts) are what is left.
// No run time import of Obsidian; Node's parts are asked of the page (fileout.ts NodeSide), so a phone has none of this.

import type { NodeSide } from './fileout';

type Fs = Pick<typeof import('node:fs/promises'), 'mkdir' | 'readFile' | 'readdir' | 'realpath' | 'stat' | 'unlink' | 'writeFile'>;
type Path = Pick<typeof import('node:path'), 'join'>;
type Os = Pick<typeof import('node:os'), 'homedir'>;
type Crypto = Pick<typeof import('node:crypto'), 'createHash' | 'randomUUID'>;
type Timers = Pick<typeof import('node:timers'), 'setTimeout'>;

/** A lock that stays the same this long (ms) is of a program that is gone: it is taken away. */
export const STALE = 5000;
/** And it was looked at this often meanwhile: a computer that slept has not waited. */
const LOOKS = 20;
/** Nobody waits longer than this (ms). */
export const GIVE_UP = 12_000;
/** So often in a row the lock file could not be made though nobody has it: it cannot be made here now. */
const REFUSED = 25;
/** Then nobody tries for this long (ms): a save does not wait each time. */
const PAUSE = 60_000;
/** What was left in the folder longer than this (ms) goes when Forma starts. */
const OLD = 60 * 60 * 1000;

export class FileTurns {
  /** In this program they wait for each other here, without looking at the disk. */
  private readonly tails = new Map<string, Promise<unknown>>();
  private ready: Promise<string | null> | null = null;
  /** Till when no lock is asked for (performance.now()): any lock (''), or the lock of one file. */
  private readonly paused = new Map<string, number>();

  /** [vault]: the vault's folder; [folder]: where the lock files are (turnsFolder); [stale], [giveUp]: a test does not wait so long. */
  constructor(private readonly node: { fs: Fs; path: Path; crypto: Crypto; timers: Timers }, private readonly vault: string, private readonly folder: string, private readonly stale = STALE, private readonly giveUp = GIVE_UP) {}

  /** Runs [work] while no one else has a turn at the file at [path] (in the vault). */
  async run<T>(path: string, work: () => Promise<T>): Promise<T> {
    const before = this.tails.get(path);
    let done = (): void => {};
    const mine = new Promise<void>((r) => { done = r; });
    this.tails.set(path, mine);
    try {
      await before;
      const lock = await this.lockOf(path), token = lock && (await this.take(lock));
      try {
        return await work();
      } finally {
        if (lock && token) await this.leave(lock, token);
      }
    } finally {
      if (this.tails.get(path) === mine) this.tails.delete(path);
      done();
    }
  }

  /** The lock file for [path]; null when there can be none here. */
  private async lockOf(path: string): Promise<string | null> {
    const vault = await (this.ready ??= this.start());
    if (vault === null || this.off('')) return null;
    const name = `${vault}/${path}`.replace(/\\/g, '/').normalize('NFC').toLowerCase();
    const lock = this.node.path.join(this.folder, `${this.node.crypto.createHash('sha256').update(name, 'utf8').digest('hex').slice(0, 32)}.lock`);
    return this.off(lock) ? null : lock;
  }

  private off(lock: string): boolean { return performance.now() < (this.paused.get(lock) ?? 0); }

  /** Makes the folder, and clears what a program that stopped in the middle left there. The vault's real place, or null: no locks. */
  private async start(): Promise<string | null> {
    const { fs, path } = this.node;
    try {
      await fs.mkdir(this.folder, { recursive: true });
      const vault = await fs.realpath(this.vault); // (it may be opened by another name: a link, a drive letter)
      for (const f of await fs.readdir(this.folder)) {
        if (!/\.(?:lock|gone)$/.test(f)) continue;
        const at = path.join(this.folder, f);
        if (Date.now() - (await fs.stat(at).catch(() => null) ?? { mtimeMs: Infinity }).mtimeMs > OLD) await fs.unlink(at).catch(() => {});
      }
      return vault;
    } catch {
      return null;
    }
  }

  private wait(ms: number): Promise<void> { return new Promise((r) => { this.node.timers.setTimeout(r, ms); }); } // (Node's: the page's own are slow while its window is hidden)

  /** Makes the lock file; what is written in it, or null when it could not be had. */
  private async take(lock: string): Promise<string | null> {
    const { fs, crypto } = this.node, token = crypto.randomUUID(), begun = performance.now();
    let seen: string | null = null, since = begun, looks = 0, refused = 0, readable = begun;
    for (;;) {
      try {
        await fs.writeFile(lock, token, { flag: 'wx' });
        return token;
      } catch (e) { // someone has it (Windows says so in more than one way while a file is being taken away), or the folder is gone
        if ((e as { code?: string }).code === 'ENOENT') await fs.mkdir(this.folder, { recursive: true }).catch(() => {});
      }
      // (a lock that is there and cannot be read now, since a virus scanner has it, is still somebody's)
      const read = await fs.readFile(lock, 'utf8').catch((e: { code?: string }) => (e.code === 'ENOENT' || e.code === 'ENOTDIR' ? null : undefined));
      const now = performance.now(), holder = read ?? null;
      if (holder !== seen) { seen = holder; since = now; looks = 0; }
      if (holder !== null && ++looks > LOOKS && now - since > this.stale) { await this.clear(lock, holder); looks = 0; since = now; }
      refused = read === null ? refused + 1 : 0;
      if (read !== undefined) readable = now; // (one that nobody can read for so long cannot be cleared either)
      if (now - begun > this.giveUp || now - readable > this.stale || refused > REFUSED) {
        this.paused.set(refused > REFUSED ? '' : lock, now + PAUSE);
        return null;
      }
      await this.wait(Math.min(2 + looks + refused, 20));
    }
  }

  /**
   * Takes away the lock of a program that is gone ([holder]: what it wrote). Of all that wait only one does: the one that
   * makes the .gone file for it; and it looks once more, so that it never takes away the lock of the next one.
   */
  private async clear(lock: string, holder: string): Promise<void> {
    const { fs } = this.node, gone = `${lock}.${holder.replace(/[^\w-]/g, '').slice(0, 40)}.gone`;
    try {
      await fs.writeFile(gone, '', { flag: 'wx' });
    } catch {
      return;
    }
    if ((await fs.readFile(lock, 'utf8').catch(() => null)) === holder) await fs.unlink(lock).catch(() => {});
    await fs.unlink(gone).catch(() => {});
  }

  /** Takes our lock away, if it still is ours. Another program (a virus scanner) can have it for a moment. */
  private async leave(lock: string, token: string): Promise<void> {
    const { fs } = this.node;
    for (let i = 0; i < 10; i++) {
      const now = await fs.readFile(lock, 'utf8').catch((e: { code?: string }) => (e.code === 'ENOENT' ? null : token));
      if (now !== token) return;
      if (await fs.unlink(lock).then(() => true, () => false)) return;
      await this.wait(5 * (i + 1));
    }
  }
}

/** Where the lock files are on this computer: the same for every program of Forma. */
export function turnsFolder(local: string | undefined, home: string, join: (...parts: string[]) => string): string {
  return local ? join(local, 'Forma', 'locks') : join(home, '.cache', 'forma', 'locks');
}

/** The turns at the files of the vault in the folder [vault]; null where there is no Node (a phone). */
export function fileTurns(node: NodeSide, vault: string | undefined): FileTurns | null {
  if (!node.req || !vault) return null;
  try {
    const get = <T>(name: string): T => node.req!(name) as T;
    const path = get<Path>('path');
    const local = typeof process === 'undefined' ? undefined : process.env.LOCALAPPDATA;
    return new FileTurns({ fs: get<{ promises: Fs }>('fs').promises, path, crypto: get<Crypto>('crypto'), timers: get<Timers>('timers') }, vault, turnsFolder(local, get<Os>('os').homedir(), path.join));
  } catch {
    return null;
  }
}
