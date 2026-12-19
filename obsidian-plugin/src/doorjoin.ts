// The joined read of the file open in a tab (docs/design/master-behind-doors.md §4.4, LV4e part 2): its doors' files
// hung under the doors (src/joined.ts), for the in-place boards (a door on a board lists its file's tasks) and for the
// map's status marks (a door shows the status its file's tasks roll up to). Made again only when the map or a file
// behind its doors changed; a file not read yet is read in the background (doorsheets.ts), and the map is drawn again
// when it comes. Never saved, never changed: a change to a Node behind a door goes to its own file (doorwrite.ts). No
// page, no Obsidian.

import type { RawSheet, RawTopic } from './xmind';
import { attached, detachedOf } from './xmind';
import { type Joined, joinDoors } from './joined';
import type { DoorSheets } from './doorsheets';
import { doorOf } from './doorkey';

function hasDoor(t: RawTopic): boolean {
  return !!doorOf(t) || [...attached(t), ...detachedOf(t)].some(hasDoor);
}

export class DoorJoin {
  private last: { sheet: RawSheet; revision: number; generation: number; path: string; joined: Joined | null } | null = null;

  /**
   * [path]: the vault path of the file open here (null: none). [revision]: moves with every change of its document
   * (MapStore.revision), so a joined read is kept while the map stays as it is.
   */
  constructor(private readonly doors: DoorSheets, private readonly path: () => string | null, private readonly revision: () => number) {}

  /** Moves when what the files behind the doors hold changed (a board drawn from the joined read is built again). */
  get generation(): number { return this.doors.generation; }

  /** The joined read of [file] (the open file's sheet), or null when no file is joined through its doors. */
  of(file: RawSheet | null | undefined): Joined | null {
    const path = this.path();
    if (!file || !path) { this.last = null; return null; }
    const l = this.last, revision = this.revision(), generation = this.doors.generation;
    if (l && l.sheet === file && l.revision === revision && l.generation === generation && l.path === path) return l.joined;
    let joined: Joined | null = null;
    if (hasDoor(file.rootTopic)) {
      const master = { path, sheet: file };
      const j = joinDoors(master, this.doors.read);
      // A file not read yet is read in the background; the map is drawn again when it comes.
      if (j.doors.some((d) => d.state === 'unread')) void this.doors.refresh(master);
      joined = j.files.length > 1 ? j : null;
    }
    this.last = { sheet: file, revision, generation, path, joined };
    return joined;
  }

  /** Other files changed (the vault told): the files behind the doors of [file] are looked at again. */
  refresh(file: RawSheet | null | undefined): void {
    const path = this.path();
    if (file && path && hasDoor(file.rootTopic)) void this.doors.refresh({ path, sheet: file });
  }
}
