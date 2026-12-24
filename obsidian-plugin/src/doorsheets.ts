// The files behind the doors of the master map, read for the joined read (docs/design/master-behind-doors.md §5, LV4b).
// joinDoors (joined.ts) is a plain calculation that asks for each door's file with a function that answers at once; this
// keeps what was read, reads the rest in the background and says when what the answers hold changed, so the Sprint box
// draws what is there now and again when a file arrives or changes. A file is read again only when its version (modified
// time and size) changed; until then the old copy stands (a file being read again is not drawn as gone). What is read is
// the file as saved: a tab that has the file open writes it to disk within a moment, and the vault's change then brings
// it here (deviation, decisions.md); a file written from here (LV4c, doorwrite.ts) is taken at once. Nothing is
// written. No page, no Obsidian.

import type { RawSheet } from './xmind';
import type { DoorRef } from './doorkey';
import { type DoorFile, type ReadDoor, joinDoors } from './joined';

/** What the plugin tells about the vault's Forma files (note/linkindex.ts FormaIndex does). */
export interface DoorSource {
  /** Where the file of a door is now (see FormaIndex.fileOf); null when it is lost. */
  fileOf(file: string, id: string, here: string): Promise<string | null>;
  /** The file's version as the vault has it now, with that of the .md files it shows; null when it is not there. */
  versionOf(path: string): string | null;
  /** What the file holds now: its first sheet, with the words of the .md files it shows in it (store/unfold.ts, EM7); not [whole] when one of those could not be read just now. */
  sheetOf(path: string): Promise<{ sheet: RawSheet; whole: boolean }>;
}

/** [src], but a map that is open here ([open]: its sheet as it is now, null when it is not) is asked first: its Nodes are the ones a change is made on. */
export function openFirst(src: DoorSource, open: (path: string) => Promise<RawSheet | null>): DoorSource {
  return {
    fileOf: (file, id, here) => src.fileOf(file, id, here),
    versionOf: (path) => src.versionOf(path),
    sheetOf: async (path) => {
      const sheet = await open(path);
      return sheet ? { sheet, whole: true } : src.sheetOf(path);
    },
  };
}

interface Entry {
  path: string | null;
  version: string | null;
  /** The file as read: null when it cannot be found or read. */
  file: { path: string; sheet: RawSheet } | null;
  /** The read failed, or that of an .md it shows (it is tried again at the next refresh). */
  failed: boolean;
  /** An .md it shows could not be read: tried again in a while too (nothing tells when another program lets go of a file). */
  partial: boolean;
}

const keyOf = (d: DoorRef): string => `${d.file}\n${d.id}`;
/** Doors followed one after another in one refresh (doors behind doors): a chain longer than this is cut. */
const MAX_ROUNDS = 40;
/** How long to wait before each new read of a map with an .md that could not be read (ms); the last one again and again. */
const AGAIN = [5_000, 15_000, 60_000];

export class DoorSheets {
  private readonly entries = new Map<string, Entry>();
  /** Counts the changes in what [read] answers: a joined read made at another count is out of date. */
  generation = 0;
  private running: Promise<void> | null = null;
  private again: DoorFile | null = null;
  private closed = false;

  /** The waits for a file held by another program, since all could be read. */
  private tries = 0;
  private waiting = false;
  /** The master map as it was given last. */
  private latest: DoorFile | null = null;
  /** How often each file was written from here (wrote): what was being read meanwhile is older. */
  private readonly written = new Map<string, number>();

  /** [changed]: what [read] answers changed (a file came, changed or went). [wait]: waits so many ms, to read a file again that another program holds. */
  constructor(private readonly src: DoorSource, private readonly changed: () => void, private readonly wait?: (ms: number) => Promise<void>) {}

  /** Joined read's way to ask for a file: what was read, null when it is lost, undefined when it is not read yet. */
  readonly read: ReadDoor = (d) => {
    const e = this.entries.get(keyOf(d));
    return e === undefined ? undefined : e.file;
  };

  /** Is a refresh going on? */
  get busy(): boolean { return this.running !== null; }

  /**
   * Reads the files behind the doors of [master] (and the doors in them) that are not read yet or changed since, and
   * says when anything changed. A call while one runs is folded into it. Never throws.
   */
  refresh(master: DoorFile): Promise<void> {
    this.latest = master;
    if (this.running) { this.again = master; return this.running; }
    this.again = null;
    this.running = (async () => {
      await Promise.resolve(); // (this.running is set before anything below runs)
      let any = false;
      try {
        let next: DoorFile | null = master;
        while (next) {
          if (await this.round(next)) any = true;
          // A call made while this ran (a door made meanwhile) is run next.
          next = this.again;
          this.again = null;
        }
      } catch { /* a door that cannot be read is a lost door, not an error (round says so per door) */ }
      // No longer running when the draw that follows asks again (a door made while this ran is read by that call).
      this.running = null;
      if (any && !this.closed) { this.generation++; this.changed(); }
      this.later();
    })();
    return this.running;
  }

  /**
   * File [path] was just written from here (a card behind a door changed, LV4c): what it holds now is [sheet], taken at
   * once instead of waiting for the vault to say so. Its version is the vault's now (a later one is read again).
   */
  wrote(path: string, sheet: RawSheet): void {
    let any = false;
    this.written.set(path, (this.written.get(path) ?? 0) + 1);
    for (const e of this.entries.values()) {
      if (e.path !== path) continue;
      e.file = { path, sheet: JSON.parse(JSON.stringify(sheet)) as RawSheet };
      e.version = this.src.versionOf(path);
      e.failed = e.partial = false;
      any = true;
    }
    if (any && !this.closed) { this.generation++; this.changed(); }
  }

  /** An .md behind a door could not be read: looked at again in a while. */
  private later(): void {
    if (![...this.entries.values()].some((e) => e.partial)) { this.tries = 0; return; }
    if (!this.wait || this.waiting || this.closed) return;
    this.waiting = true;
    void this.wait(AGAIN[Math.min(this.tries++, AGAIN.length - 1)]).then(() => {
      this.waiting = false;
      if (!this.closed && this.latest) void this.refresh(this.latest);
    });
  }

  /** The screen is gone: nothing is told any more. */
  close(): void { this.closed = true; }

  private async round(master: DoorFile): Promise<boolean> {
    let any = false;
    let seen = new Map<string, DoorRef>();
    for (let i = 0; i < MAX_ROUNDS; i++) {
      seen = new Map();
      joinDoors(master, (d) => { seen.set(keyOf(d), d); return this.read(d); });
      let changed = false;
      for (const [k, d] of seen) {
        let path: string | null = null, version: string | null = null, file: Entry['file'] = null, failed = false, partial = false;
        try {
          path = await this.src.fileOf(d.file, d.id, master.path);
          version = path === null ? null : this.src.versionOf(path);
          const had = this.entries.get(k);
          // Not read again: the same file, the same version (a read that failed is tried again).
          if (had && !had.failed && had.path === path && had.version === version) continue;
          if (path !== null && version !== null) {
            const writes = this.written.get(path);
            try {
              const got = await this.src.sheetOf(path);
              file = { path, sheet: got.sheet };
              failed = partial = !got.whole;
            } catch { failed = true; }
            if (this.written.get(path) !== writes) { changed = true; continue; } // written from here meanwhile: that stands, and is looked at again
          }
        } catch { failed = true; }
        const had = this.entries.get(k);
        this.entries.set(k, { path, version, file, failed, partial });
        // Told only when what [read] answers differs (a file that still cannot be read is no change).
        if (!had || had.path !== path || had.version !== version || (had.file === null) !== (file === null) 
          || (had.failed && JSON.stringify(had.file) !== JSON.stringify(file))) changed = true;
      }
      if (!changed) break;
      any = true;
    }
    // What no door of the master map's joined read asks for any more is forgotten.
    for (const k of [...this.entries.keys()]) if (!seen.has(k)) this.entries.delete(k);
    return any;
  }
}
