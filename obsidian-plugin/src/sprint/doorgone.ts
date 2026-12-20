// What a door that goes takes out of the Sprint box (docs/design/master-behind-doors.md §5, LV4d): the cards pinned to an
// open Sprint that live behind it stop showing, the pins stay in their files. Counted from the joined read before the
// door is removed or deleted, so the notice can say how many and where. Only calculates.

import { type RawTopic, attached, detachedOf, findTopic } from '../xmind';
import type { Joined } from '../joined';
import { fileLabel } from '../door';
import { isReference } from '../board/model';
import { pinMap } from './model';

/** The Sprint cards behind the doors under Nodes [ids] of [joined]'s sheet (the Nodes themselves count too: a door among them), by the file they live in. */
export function cardsBehindDoors(joined: Joined, ids: readonly string[]): { file: string; path: string; count: number }[] {
  const master = joined.files[0];
  const pins = pinMap(joined.sheet);
  if (pins.size === 0) return [];
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  // A pin under a pinned card is a subtask: the card holds it, it is no card of its own.
  const walk = (t: RawTopic, held: boolean): void => {
    if (seen.has(t.id)) return;
    seen.add(t.id);
    const home = joined.home.get(t.id);
    const pinned = pins.has(t.id) && !isReference(t);
    if (home !== undefined && home !== master && pinned && !held) counts.set(home, (counts.get(home) ?? 0) + 1);
    for (const c of [...attached(t), ...detachedOf(t)]) walk(c, held || pinned);
  };
  for (const id of ids) {
    const t = findTopic(joined.sheet.rootTopic, id);
    if (t) walk(t, false);
  }
  return [...counts].map(([path, count]) => ({ file: fileLabel(path), path, count }));
}

/** The notice for [gone] (from cardsBehindDoors), or null when no card is lost from the box. */
export function goneNotice(gone: readonly { file: string; count: number }[]): string | null {
  if (gone.length === 0) return null;
  const total = gone.reduce((n, g) => n + g.count, 0);
  const where = gone.map((g) => g.file).join(', ');
  return `Forma: ${total} Sprint ${total === 1 ? 'card' : 'cards'} in ${where} will not show in the Sprint box without this door. They stay pinned in their file.`;
}
