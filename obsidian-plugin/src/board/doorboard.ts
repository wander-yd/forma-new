// In-place boards read through doors (docs/design/master-behind-doors.md §4.4, LV4e part 2). A door that is a card or a
// lane on a board lists the tasks of the file behind it: the board is drawn from the joined read (src/joined.ts), where
// the door's file hangs its first level under the door, so its Progress, its status (Auto roll-up) and its subtasks come
// from them. A board with no door joined in it is drawn from the file itself, exactly as before. What lives behind a door
// is changed in its own file (src/doorwrite.ts); this only tells which board Node to draw and where a Node lives. Only
// calculates.

import { type RawTopic, attached, detachedOf, findTopic } from '../xmind';
import type { Joined } from '../joined';
import { doorOf } from '../doorkey';

/** Is a door with its file joined in the tree under [t] (itself too)? */
function holdsJoinedDoor(t: RawTopic, joined: ReadonlySet<string>): boolean {
  if (joined.has(t.id) && doorOf(t)) return true;
  return [...attached(t), ...detachedOf(t)].some((k) => holdsJoinedDoor(k, joined));
}

/** Is there a door in the tree under [t] (itself too)? A board with none is drawn from the file, with no joined read made. */
export function holdsDoor(t: RawTopic): boolean {
  return !!doorOf(t) || [...attached(t), ...detachedOf(t)].some(holdsDoor);
}

/**
 * Board Node [scope] (of this file) as a board draws it: its copy in the joined read [j] when a door under it (or it,
 * itself a door) has its file joined, so the tasks of that file show under the door; else [scope] itself.
 */
export function boardScope(j: Joined | null, scope: RawTopic): RawTopic {
  if (!j) return scope;
  const joined = new Set(j.doors.filter((d) => d.state === 'joined').map((d) => d.door));
  if (joined.size === 0 || !holdsJoinedDoor(scope, joined)) return scope;
  return findTopic(j.sheet.rootTopic, scope.id) ?? scope;
}

/** Has [t] (a Node of this file) a door with its file joined under it (not [t] itself): its status rolls up through it. */
export function rollsThroughDoor(j: Joined | null, t: RawTopic): boolean {
  if (!j) return false;
  const joined = new Set(j.doors.filter((d) => d.state === 'joined').map((d) => d.door));
  return [...attached(t), ...detachedOf(t)].some((k) => holdsJoinedDoor(k, joined));
}

/** Does Node [id] live in a file behind a door of the joined read [j] (not in the file it was made from)? */
export function behindDoor(j: Joined | null, id: string | null | undefined): boolean {
  if (!j || !id) return false;
  const at = j.home.get(id);
  return at !== undefined && at !== j.files[0];
}

/** The file Node [id] lives in, when that is a file behind a door of [j]; else null. */
export function homeBehind(j: Joined | null, id: string): string | null {
  return behindDoor(j, id) ? j!.home.get(id)! : null;
}
