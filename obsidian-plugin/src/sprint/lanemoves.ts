// Dragging lanes in a Sprint box (SL2, docs/design/sprint-lanes.md). A lane is a card of the Sprint drawn as a row of its
// box (SL1, the box's laneCards list); its tasks are the cards of the row. What only changes the drawing changes only the
// box's list: a card let go in the lane column becomes a lane, a lane moves to another place, a lane let go among the
// plain cards is a card again (owner's choice A, 2026-12-15: the map and the boards do not move). What changes the tree
// moves the Node in the map, as the box's other drags do (sprint/subtasks.ts): a card, task or lane let go in another
// lane's cell goes under that lane's Node, a lane resting on a card becomes its subtask; its own pin goes, since the
// Node above holds it. A main branch (an area) never goes into a lane, and as a lane it is never nested: one drop would
// move a whole area (sprint-lanes.md, blind spots). As a plain card it nests as S-3 shipped it. No view in here; the
// caller wraps each call in one change (one undo step), so the list and the tree go back together.

import { type RawSheet, type RawTopic, findTopic } from '../xmind';
import { areasOf } from '../areas';
import { type Status, rolledStatus } from '../board/model';
import { takeStatus } from '../board/level';
import { boxInfo, placeBoxLane, setBoxLaneCards } from './box';
import { canBeLane } from './cards';
import { openSprints } from './model';
import { canNestInSprint, canTakeOutSubtask, nestInSprint, takeOutSubtask } from './subtasks';

/** Box [boxId] of an open Sprint, with its info and the ids of its list whose Nodes are gone (dropped as it writes). */
function boxOf(sheet: RawSheet, boxId: string): { box: RawTopic; sprint: string; lanes: string[]; gone: Set<string> } | null {
  const root = sheet.rootTopic;
  const box = findTopic(root, boxId);
  const info = box ? boxInfo(box) : null;
  if (!box || !info || !openSprints(sheet).some((s) => s.id === info.sprint)) return null;
  return { box, sprint: info.sprint, lanes: info.laneCards, gone: new Set(info.laneCards.filter((x) => !findTopic(root, x))) };
}

/** Is [id] a main branch (an area), or on a page a Node standing on it? */
const isArea = (sheet: RawSheet, id: string): boolean => areasOf(sheet.rootTopic).some((t) => t.id === id);

/** Is [id] a lane of box [boxId] now: in its list and still a card of its Sprint? */
export function isBoxLane(sheet: RawSheet, boxId: string, id: string): boolean {
  const b = boxOf(sheet, boxId);
  return !!b && b.lanes.includes(id) && canBeLane(sheet, b.sprint, id);
}

/**
 * Can [id] be let go in the lane column of box [boxId]? A card of the box's Sprint (a lane too: it changes place), or a
 * task the box draws under a card or lane (it leaves its card first, as in a column).
 */
export function canMakeLane(sheet: RawSheet, boxId: string, id: string): boolean {
  const b = boxOf(sheet, boxId);
  return !!b && (canBeLane(sheet, b.sprint, id) || canTakeOutSubtask(sheet, id, b.sprint));
}

/**
 * [id] let go in the lane column of box [boxId], before lane [before] (null: after the last). A card is drawn as a lane
 * there: the map, its pin and its status stay. A task first leaves its card (S-3: right after it in the map, pinned to
 * the Sprint) with the status it has. Returns [id], or null when nothing changed.
 */
export function makeLane(sheet: RawSheet, boxId: string, id: string, before: string | null): string | null {
  const b = boxOf(sheet, boxId);
  if (!b || !canMakeLane(sheet, boxId, id)) return null;
  if (!canBeLane(sheet, b.sprint, id)) {
    const t = findTopic(sheet.rootTopic, id)!;
    if (!takeOutSubtask(sheet, id, b.sprint, rolledStatus(t))) return null;
  }
  return placeBoxLane(b.box, id, before, b.gone) ? id : null;
}

/**
 * Lane [id] of box [boxId] let go in a cell of the plain cards (or on a column's title): a card again, with that
 * column's status (a card with tasks has it set by hand, as on a board). The map stays. Returns [id], or null.
 */
export function laneToCard(sheet: RawSheet, boxId: string, id: string, status: Status): string | null {
  const b = boxOf(sheet, boxId);
  if (!b || !b.lanes.includes(id)) return null;
  setBoxLaneCards(b.box, [id], false, b.gone);
  takeStatus(findTopic(sheet.rootTopic, id)!, status);
  return id;
}

/**
 * Can [id] (a card, a lane, or a task the box draws) be let go in a cell of lane [lane] of box [boxId], to be a task of
 * it? Not into its own lane (that is a column change), not a lane into itself or one under it, and not a main branch.
 */
export function canMoveIntoLane(sheet: RawSheet, boxId: string, id: string, lane: string): boolean {
  const b = boxOf(sheet, boxId);
  return !!b && !isArea(sheet, id) && isBoxLane(sheet, boxId, lane) && canNestInSprint(sheet, id, lane, b.sprint);
}

/**
 * [id] let go in the [status] cell of lane [lane]: its last task in the map, with what it holds; its pin of this Sprint
 * goes (the lane holds it) and it takes the column's status. A lane is a lane no more. Returns [id], or null (nothing written).
 */
export function moveIntoLane(sheet: RawSheet, boxId: string, id: string, lane: string, status: Status): string | null {
  const b = boxOf(sheet, boxId);
  if (!b || !canMoveIntoLane(sheet, boxId, id, lane) || !nestInSprint(sheet, id, lane, b.sprint)) return null;
  takeStatus(findTopic(sheet.rootTopic, id)!, status);
  if (b.lanes.includes(id)) setBoxLaneCards(b.box, [id], false, b.gone);
  return id;
}

/** Can card, task or lane [id] of box [boxId] rest on [onto] to be its subtask? The S-3 rule, and a main branch lane stays. */
export function canNestInBox(sheet: RawSheet, boxId: string, id: string, onto: string): boolean {
  const b = boxOf(sheet, boxId);
  return !!b && canNestInSprint(sheet, id, onto, b.sprint) && !(isArea(sheet, id) && isBoxLane(sheet, boxId, id));
}

/**
 * Card, task or lane [id] let go on [onto] after resting there (sprint/subtasks.ts nestInSprint): its last subtask, its
 * pin gone. A lane is a lane no more. Returns [id], or null (nothing written).
 */
export function nestInBox(sheet: RawSheet, boxId: string, id: string, onto: string): string | null {
  const b = boxOf(sheet, boxId);
  if (!b || !canNestInBox(sheet, boxId, id, onto) || !nestInSprint(sheet, id, onto, b.sprint)) return null;
  if (b.lanes.includes(id)) setBoxLaneCards(b.box, [id], false, b.gone);
  return id;
}
