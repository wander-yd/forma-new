// The status and the count of a Node that has a door in it, or is one (docs/design/todoist-style.md §4, TD4). A file is
// read by itself (read.ts), so what such a Node shows is worked out once the other files are known, by the rule of the joined
// read (src/joined.ts, board/model.ts rolledStatus): the first level of a door's file counts as tasks under the door. Only calculates.

import type { DoorRef } from '../doorkey';
import { type Status, autoOf } from '../board/model';
import { fileLabel } from '../door';

/** What the status of a Node with a door in it is made of; its child tasks without one are just their status. */
export interface Roll {
  /** Its own status, which counts while it has no tasks. */
  own: Status;
  /** The status given by hand. */
  hand: Status | null;
  kids: (Status | Roll)[];
  door?: DoorRef;
}

/** What a door to a file hangs under it: the id of its central Node, and the tasks of its first level. */
export interface Top { id: string; kids: (Status | Roll)[] }

/** What a Node shows; [auto]: what its tasks make, whatever was set by hand (null: it has none). */
export interface Shown { status: Status; auto: Status | null; progress: { done: number; total: number } | null }

/** How each Node with a door in it shows, over [files] (their paths and tops). */
export function rolls(files: readonly { path: string; top: Top }[]): (roll: Roll, here: string) => Shown {
  const byPath = new Map(files.map((f) => [f.path, f.top]));
  const byId = new Map<string, string[]>();
  for (const { path, top } of files) byId.set(top.id, [...(byId.get(top.id) ?? []), path]);
  /** Where the file of door [d] in file [here] is now, as FormaIndex.fileOf says it: by its path, else the one file with its central Node. */
  const fileOf = (d: DoorRef, here: string): string | null => {
    if (byPath.get(d.file)?.id === d.id) return d.file;
    const found = (byId.get(d.id) ?? []).filter((p) => p !== here);
    if (found.length <= 1) return found[0] ?? null;
    const named = found.filter((p) => fileLabel(p).toLowerCase() === fileLabel(d.file).toLowerCase());
    return named.length === 1 ? named[0] : null;
  };
  /** By the file asked from: the statuses of the first level of each file met; null while it is being worked out (a door on the way back to it hangs nothing). */
  const known = new Map<string, Map<string, Status[] | null>>();
  return (roll, start) => {
    const tops = known.get(start) ?? new Map<string, Status[] | null>([[start, null]]);
    known.set(start, tops);
    const topOf = (path: string): Status[] | null => {
      const have = tops.get(path);
      if (have !== undefined) return have;
      tops.set(path, null);
      const kids = byPath.get(path)!.kids.map((k) => (typeof k === 'string' ? k : shown(k, path).status));
      tops.set(path, kids);
      return kids;
    };
    const shown = (r: Roll, here: string): Shown => {
      const to = r.door ? fileOf(r.door, here) : null;
      const kids = [...r.kids.map((k) => (typeof k === 'string' ? k : shown(k, here).status)), ...((to !== null && topOf(to)) || [])];
      if (kids.length === 0) return { status: r.own, auto: null, progress: null };
      const auto = autoOf(kids);
      return { status: r.hand ?? auto, auto, progress: { done: kids.filter((s) => s === 'done').length, total: kids.length } };
    };
    return shown(roll, start);
  };
}
