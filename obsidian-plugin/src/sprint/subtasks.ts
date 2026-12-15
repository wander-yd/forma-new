// Moving subtasks on the cards of a Sprint box (S-3), the Sprint side of the board's B1 and B2 drags. A card of a Sprint
// is a Node pinned to it; the Nodes under it are its subtasks, as long as they stay under it. So a subtask that is let
// go in a column must leave its card to be a card of its own: it moves up beside its card, in the map too (owner's
// choice, 2026-12-15), is pinned to the Sprint and takes the column's status. A card or subtask that rests on another
// card or subtask of the same box and is let go there becomes its last subtask; the pin it had goes, since the card
// above it holds it now. Only the destination's rules are here: the box judges where the drag started. No view in here;
// the caller wraps each move in one change (one undo step).
// A Node of the map, or a Note Box, let go on a card of the box rests there the same way (K2).

import { type RawSheet, type RawTopic, attached, detachedOf, findTopic } from '../xmind';
import { clone } from '../core/ids';
import { contains, floatTopic, moveTopic } from '../edit';
import { isReference, isTaskChild, taskOf } from '../board/model';
import { displayOf } from '../board/display';
import { takeStatus } from '../board/level';
import type { Status } from '../board/model';
import { isNoteAt } from '../note/model';
import { turnIntoCard } from '../note/convert';
import { restoreSheet } from '../board/objectcards';
import { isSprintBox } from '../sprintboxkey';
import { hasFileKey } from '../filekey';
import { openSprints, setSprint, sprintOf } from './model';

/** How far below its card, in map units, a subtask of a floating card lands when it leaves it. */
export const BESIDE_FLOATING = 80;

/** The Nodes from the central Node down to [id], both included, or null when it is not in the tree. */
function pathTo(root: RawTopic, id: string): RawTopic[] | null {
  if (root.id === id) return [root];
  for (const c of [...attached(root), ...detachedOf(root)]) {
    const p = pathTo(c, id);
    if (p) return [root, ...p];
  }
  return null;
}

/** Is [t] drawn in a card's list of subtasks (sprint/cards.ts subsOf)? */
const listed = (root: RawTopic, t: RawTopic): boolean =>
  isTaskChild(t) && !taskOf(t).hidden && !isNoteAt(root, t.id) && !isSprintBox(t);

/**
 * Where Node [id] is drawn in the box of Sprint [sprint]: [card] is the index in [path] of the card that shows it (the
 * outermost Node pinned to the Sprint), the Node itself when it is a card. Null when the box does not draw it: the Sprint
 * is not open, nothing above it (or it) is pinned there, it is under Reference material, or it is a task the card's
 * list leaves out.
 */
function placeOf(sheet: RawSheet, id: string, sprint: string): { path: RawTopic[]; card: number } | null {
  if (!openSprints(sheet).some((s) => s.id === sprint)) return null;
  const root = sheet.rootTopic;
  const path = pathTo(root, id);
  if (!path || path.length < 2) return null;
  const card = path.findIndex((t, i) => i > 0 && sprintOf(t) === sprint);
  if (card < 0) return null;
  for (let i = 1; i < path.length; i++) {
    const t = path[i];
    if (isReference(t) || isSprintBox(t) || hasFileKey(t)) return null;
    if (i > card && !listed(root, t)) return null;
  }
  return { path, card };
}

/** The id of the card of Sprint [sprint] that shows Node [id] (itself when it is a card), or null when the box does not draw it. */
export function cardIdOf(sheet: RawSheet, id: string, sprint: string): string | null {
  const at = placeOf(sheet, id, sprint);
  return at ? at.path[at.card].id : null;
}

/** Can subtask [id] of a card of Sprint [sprint] be let go in a column of its box (it leaves its card for a place beside it)? Not a card itself. */
export function canTakeOutSubtask(sheet: RawSheet, id: string, sprint: string): boolean {
  const at = placeOf(sheet, id, sprint);
  return !!at && at.card < at.path.length - 1;
}

/**
 * Subtask [id] let go in the [status] column of Sprint [sprint]'s box: it leaves its card (with what it holds) and goes
 * right after it, under the same Node; beside a floating card it floats, a little below it. It is pinned to the Sprint
 * and takes the column's status, so it is a card there now. Returns [id], or null when it cannot go (nothing written).
 */
export function takeOutSubtask(sheet: RawSheet, id: string, sprint: string, status: Status): string | null {
  const at = placeOf(sheet, id, sprint);
  if (!at || at.card >= at.path.length - 1) return null;
  const root = sheet.rootTopic;
  const t = at.path[at.path.length - 1], card = at.path[at.card], parent = at.path[at.card - 1];
  if (parent === root && detachedOf(root).includes(card)) {
    const p = card.position as { x?: unknown; y?: unknown } | undefined;
    const x = typeof p?.x === 'number' ? p.x : 0, y = typeof p?.y === 'number' ? p.y : 0;
    if (!floatTopic(root, id, { x, y: y + BESIDE_FLOATING })) return null;
  } else if (!moveTopic(root, id, parent.id, attached(parent).indexOf(card) + 1)) return null;
  delete t.growSide;
  setSprint(t, sprint);
  takeStatus(t, status);
  return id;
}

/**
 * Can card or subtask [id] of Sprint [sprint]'s box become a subtask of [onto], a card or subtask of the same box? Not
 * of itself, of one under it, or of the Node it is under already; not a note box (it floats on its own), and not onto a
 * Node that would not list it (a note box, or one drawn as a board). A picture or file Node is no card or subtask here,
 * and a main branch stays where it is.
 */
export function canNestInSprint(sheet: RawSheet, id: string, onto: string, sprint: string): boolean {
  if (id === onto) return false;
  const from = placeOf(sheet, id, sprint), to = placeOf(sheet, onto, sprint);
  if (!from || !to) return false;
  const root = sheet.rootTopic;
  const t = from.path[from.path.length - 1], o = to.path[to.path.length - 1];
  if (to.path.includes(t) || attached(o).includes(t)) return false;
  // A main branch (an area) is never nested by a drag in the box: one drop would move a whole area (sprint-lanes.md).
  if (attached(root).includes(t)) return false;
  if (isNoteAt(root, t.id) || isNoteAt(root, o.id) || displayOf(o).open) return false;
  return listed(root, t);
}

/** Card or subtask [id] let go on [onto] after resting there: its last subtask now, and no longer pinned on its own. Returns [id], or null (nothing written). */
export function nestInSprint(sheet: RawSheet, id: string, onto: string, sprint: string): string | null {
  if (!canNestInSprint(sheet, id, onto, sprint)) return null;
  const root = sheet.rootTopic;
  const o = findTopic(root, onto)!;
  if (!moveTopic(root, id, onto, attached(o).length)) return null;
  const t = findTopic(root, id)!;
  delete t.growSide;
  if (sprintOf(t) === sprint) setSprint(t, null);
  return id;
}

/** Is Node [t], or one under it, drawn as an open board? */
const holdsBoard = (t: RawTopic): boolean => displayOf(t).open || attached(t).some(holdsBoard);

/** Is Node [t], or one under it, pinned to a Sprint other than [sprint]? */
const pinnedElsewhere = (t: RawTopic, sprint: string): boolean => {
  const pin = sprintOf(t);
  return (pin !== null && pin !== sprint) || attached(t).some((c) => pinnedElsewhere(c, sprint));
};

/**
 * Can the map Nodes [ids] be let go on [onto], a card or subtask of Sprint [sprint]'s box (K2), each to be its last
 * subtask? As for a board's card (board/objectcards.ts canDropOnCard) with the Sprint's own rules: the card or subtask is
 * one the box draws and lists tasks (canNestInSprint); the Nodes are not the central Node, itself or what holds it, a
 * Node it has as a subtask already, Reference material (a box draws none), a picture or file, a hidden task, a board or
 * what holds one, a Sprint box, nor a Node, or one under it, pinned to another Sprint (it would be in two boxes: refused, conservatively).
 * Nodes outside the box and subtasks of other cards may go; a card of this Sprint too (its pin goes). A Note Box only
 * with [notes]: it is judged as the one card dropOnSprintCard makes of it, on a copy.
 */
export function canDropOnSprintCard(sheet: RawSheet, ids: string[], onto: string, sprint: string, notes = false): boolean {
  if (notes && ids.some((id) => isNoteAt(sheet.rootTopic, id))) {
    const copy = { id: '', title: '', rootTopic: clone(sheet.rootTopic) } as RawSheet;
    copy.formaSprints = sheet.formaSprints;
    if (!ids.every((id) => !isNoteAt(copy.rootTopic, id) || turnIntoCard(copy, id).length > 0)) return false;
    return canDropOnSprintCard(copy, ids, onto, sprint);
  }
  const to = placeOf(sheet, onto, sprint);
  if (!to || ids.length === 0) return false;
  const root = sheet.rootTopic;
  const o = to.path[to.path.length - 1];
  if (isNoteAt(root, onto) || displayOf(o).open) return false;
  const found = ids.map((id) => findTopic(root, id));
  return found.every((t) => {
    if (!t || t === root || t === o || contains(t, onto) || attached(o).includes(t)) return false;
    if (found.some((u) => u && u !== t && contains(u, t.id))) return false;
    return !isNoteAt(root, t.id) && !isReference(t) && !isSprintBox(t) && !hasFileKey(t) && !taskOf(t).hidden && !holdsBoard(t)
      && !pinnedElsewhere(t, sprint);
  });
}

/**
 * Map Nodes and Note Boxes let go on [onto] after resting there (K2): each Note Box first becomes the one card its text
 * makes (turnIntoCard, as for a board), then each, in order and with its whole branch, goes under it as its last subtask,
 * with its own status, note and tasks. A floating Node loses its place and side; the pin of this Sprint a card had goes
 * (the card above holds it). Every check is made before the first move; if anything is refused the sheet is left as it
 * was. The caller wraps it in one change. Returns the last id.
 */
export function dropOnSprintCard(sheet: RawSheet, ids: string[], onto: string, sprint: string): string | null {
  if (!canDropOnSprintCard(sheet, ids, onto, sprint, true)) return null;
  const root = sheet.rootTopic;
  const before = JSON.stringify(sheet);
  for (const id of ids) if (isNoteAt(root, id)) turnIntoCard(sheet, id);
  let last: string | null = null;
  for (const id of ids) {
    const o = findTopic(root, onto)!;
    if (!moveTopic(root, id, onto, attached(o).length)) { restoreSheet(sheet, before); return null; }
    const t = findTopic(root, id)!;
    delete t.growSide;
    if (sprintOf(t) === sprint) setSprint(t, null);
    last = id;
  }
  return last;
}
