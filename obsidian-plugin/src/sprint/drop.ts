// Dragging Nodes onto a Sprint box (docs/design/sprint-module.md, M4): a map Node, an in-place board's card or a card
// of another box let go on a column of a box is pinned to that box's Sprint and takes the column's status, as a Node
// dragged into a board cell does (owner's answer for boards, 2026-12-14). The Node does not move: the box is another
// view of it. No view in here; the caller wraps the drop in one change.

import { type RawSheet, type RawTopic, attached, detachedOf, findTopic } from '../xmind';
import { type Status, isReference, setTaskStatus } from '../board/model';
import { takesStatus } from '../viewmenu';
import { isSprintBox } from '../sprintboxkey';
import { hasFileKey } from '../filekey';
import { openSprints, setSprint, sprintOf } from './model';

/**
 * Can the Nodes [ids] be dropped on the box of Sprint [sprint]? The Sprint must be open in this file (an ended one is a
 * record). Every Node must be one that can be pinned (model.ts canPin: not the central Node, Reference material or
 * what is under it, nor a Sprint box) and not one under a card of this Sprint, which already holds it. One Node that
 * cannot go stops the drop, as on a board, and so does one dragged with a Node above it (it would be pinned inside
 * that Node's card; the map drag lifts top-level Nodes only). A Node with cards of this Sprint under it may go: its card holds them then,
 * as when it is pinned from its menu. Asked on every move of a drag, so the tree is walked once.
 */
export function canDropOnSprint(sheet: RawSheet, ids: string[], sprint: string): boolean {
  if (ids.length === 0 || !openSprints(sheet).some((s) => s.id === sprint)) return false;
  const root = sheet.rootTopic;
  const wanted = new Set(ids);
  // Each dragged Node with the Nodes above it (the central Node left out), found in one walk.
  const found = new Map<string, { t: RawTopic; above: RawTopic[] }>();
  const above: RawTopic[] = [];
  const walk = (t: RawTopic): void => {
    if (wanted.has(t.id)) found.set(t.id, { t, above: [...above] });
    if (t !== root) above.push(t);
    for (const c of [...attached(t), ...detachedOf(t)]) if (found.size < wanted.size) walk(c);
    if (t !== root) above.pop();
  };
  walk(root);
  return ids.every((id) => {
    const f = found.get(id);
    return !!f && f.t !== root && !isReference(f.t) && !isSprintBox(f.t) && !hasFileKey(f.t)
      && !f.above.some((a) => isReference(a) || sprintOf(a) === sprint || wanted.has(a.id));
  });
}

/**
 * Drops the Nodes [ids] on the [status] column of Sprint [sprint]'s box: each is pinned to it (a pin on another
 * Sprint is replaced; carried stays) and takes [status] where it can have one (a task as its own, a Node with tasks by
 * hand; a note box has none). [day] is YYYY-MM-DD. Returns whether anything changed; a refused drop changes nothing.
 */
export function dropOnSprint(sheet: RawSheet, ids: string[], sprint: string, status: Status, day: string): boolean {
  if (!canDropOnSprint(sheet, ids, sprint)) return false;
  const root = sheet.rootTopic;
  let any = false;
  for (const id of ids) {
    const t = findTopic(root, id)!;
    if (setSprint(t, sprint)) any = true;
    if (takesStatus(root, t) && setTaskStatus(t, status, day)) any = true;
  }
  return any;
}
