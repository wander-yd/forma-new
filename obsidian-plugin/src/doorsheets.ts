// The files behind the doors of the master map, read for the joined read (docs/design/master-behind-doors.md §5, LV4b).
// joinDoors (joined.ts) is a plain calculation that asks for each door's file with a function that answers at once; this
// keeps what was read, reads the rest in the background and says when what the answers hold changed, so the Sprint box
// draws what is there now and again when a file arrives or changes. A file is read again only when its version (modified
// time and size) changed; until then the old copy stands (a file being read again is not drawn as gone). What is read is
// the file as saved: a tab that has the file open writes it to disk within a moment, and the vault's change then brings
// it here (deviation, decisions.md). Nothing is written. No page, no Obsidian.

import type { RawSheet } from './xmind';
import type { DoorRef } from './doorkey';
import { type DoorFile, type ReadDoor, joinDoors } from './joined';
import { readMap } from './forma';

/** What the plugin tells about the vault's Forma files (note/linkindex.ts FormaIndex does). */
export interface DoorSource {
  /** Where the file of a door is now (see FormaIndex.fileOf); null when it is lost. */
  fileOf(file: string, id: string, here: string): Promise<string | null>;
  /** The file's version as the vault has it now; null when it is not there. */
  versionOf(path: string): string | null;
  /** What the file holds now. */
  bytesOf(path: string): Promise<Uint8Array>;
}

interface Entry {
  path: string | null;
  version: string | null;
  /** The file as read: null when it cannot be found or read. */
  file: { path: string; sheet: RawSheet } | null;
}

const keyOf = (d: DoorRef): string => `${d.file}\n${d.id}`;
/** Doors followed one after another in one refresh (doors behind doors): a chain longer than this is cut. */
const MAX_ROUNDS = 40;

export class DoorSheets {
  private readonly entries = new Map<string, Entry>();
  /** Counts the changes in what [read] answers: a joined read made at another count is out of date. */
  generation = 0;
  private running: Promise<void> | null = null;
  private again: DoorFile | null = null;

  /** [changed]: what [read] answers changed (a file came, changed or went). */
  constructor(private readonly src: DoorSource, private readonly changed: () => void) {}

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
    if (this.running) { this.again = master; return this.running; }
    this.running = (async () => {
      try {
        let next: DoorFile | null = master;
        let any = false;
        while (next) {
          const now: DoorFile = next;
          this.again = null;
          if (await this.round(now)) any = true;
          next = this.again;
        }
        if (any) { this.generation++; this.changed(); }
      } catch { /* a file that cannot be read is a lost door, not an error */ } finally { this.running = null; }
    })();
    return this.running;
  }

  private async round(master: DoorFile): Promise<boolean> {
    let any = false;
    let seen = new Map<string, DoorRef>();
    for (let i = 0; i < MAX_ROUNDS; i++) {
      seen = new Map();
      joinDoors(master, (d) => { seen.set(keyOf(d), d); return this.read(d); });
      let changed = false;
      for (const [k, d] of seen) {
        const path = await this.src.fileOf(d.file, d.id, master.path);
        const version = path === null ? null : this.src.versionOf(path);
        const had = this.entries.get(k);
        if (had && had.path === path && had.version === version) continue;
        let file: Entry['file'] = null;
        if (path !== null && version !== null) {
          try { file = { path, sheet: readMap(await this.src.bytesOf(path)).sheets[0] }; } catch { file = null; }
        }
        this.entries.set(k, { path, version, file });
        changed = true;
      }
      if (!changed) break;
      any = true;
    }
    // What no door of the master map's joined read asks for any more is forgotten.
    for (const k of [...this.entries.keys()]) if (!seen.has(k)) this.entries.delete(k);
    return any;
  }
}
