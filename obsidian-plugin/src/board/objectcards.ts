// Edits made from one object's board. A row is the scope's own tasks or one lane, and its parent is a real topic.
import { clone } from '../core/ids';
import { type RawSheet, type RawTopic, attached, findTopic } from '../xmind';
import { addChild, contains, floatTopic, moveTopic, parentOf } from '../edit';
import { type Status, STATUSES, isLane, isLeafTask, isReference, laneFlagOf, rolledStatus, setManual, setStatus, taskOf, today } from './model';
import { displayOf } from './display';
import { type Card, type Columns, type Grouping, type Subtasks, objectBoard } from './projection';
import { insertAt, preserveSourceOrder, writeCard } from './cards';
import { isNoteAt } from '../note/model';
import { turnIntoCard } from '../note/convert';
import { isSprintBox } from '../sprintboxkey';
import { hasFileKey } from '../filekey';
import { childPicture } from '../attach/free';

/** The row of tasks directly under the scope. Every other row is named by its lane's topic id. */
export const DIRECT = 'direct';

interface Row { parent: RawTopic; columns: Columns }

function rowsOf(root: RawTopic, scopeId: string, grouping: Grouping, subtasks: Subtasks): Map<string, Row> | null {
  const board = objectBoard(root, scopeId, grouping, subtasks);
  if (!board) return null;
  const rows = new Map<string, Row>([[DIRECT, { parent: board.scope, columns: board.direct }]]);
  for (const lane of board.lanes) rows.set(lane.area.id, { parent: lane.area, columns: lane.columns });
  return rows;
}

/**
 * Another column sets the status, another row moves the whole branch under that row's topic.
 * A null beforeId means append. The caller wraps this entire operation in one ViewHost.change.
 * With Subtasks: Cards a card can be a subtask: in its own row it changes column and order only; dropped in another
 * row it leaves its parent and goes, with its own tasks, under that row's Node.
 */
export function moveObjectCard(
  root: RawTopic, scopeId: string, grouping: Grouping, id: string, rowId: string, status: Status, beforeId: string | null,
  subtasks: Subtasks = 'inside',
): string | null {
  const rows = rowsOf(root, scopeId, grouping, subtasks);
  const dest = rows?.get(rowId);
  const t = findTopic(root, id);
  if (!rows || !dest || !t || beforeId === id) return null;
  const fromId = [...rows].find(([, r]) => STATUSES.some(s => r.columns[s].some(c => c.topic === t)))?.[0];
  if (fromId === undefined) return null;
  const from = rows.get(fromId)!;
  // Under the scope a card with tasks is a lane, not a direct task, unless lanes are off.
  if (from !== dest && rowId === DIRECT && isLane(t, grouping === 'all') && grouping !== 'none') return null;
  const slotIn = (cards: Card[]): number => beforeId === null ? cards.length : cards.findIndex(c => c.topic.id === beforeId);
  const current = dest.columns[status];
  let rest = current.filter(c => c.topic !== t);
  let slot = slotIn(rest);
  if (slot < 0 || current[slot]?.topic === t) return null;
  if (from !== dest) {
    if (!moveTopic(root, id, dest.parent.id, attached(dest.parent).length)) return null;
    // A lane that lost its last task is a plain task of the scope now. Its old row is gone, and it takes a
    // place among the direct tasks, so both rows may need their manual order repaired.
    const after = rowsOf(root, scopeId, grouping, subtasks)!;
    for (const [rowBefore, key] of [[from, fromId], [dest, rowId]] as const) {
      const now = after.get(key);
      if (now) preserveSourceOrder(rowBefore.columns, now.columns);
    }
    rest = rowsOf(root, scopeId, grouping, subtasks)!.get(rowId)!.columns[status].filter(c => c.topic !== t);
    slot = slotIn(rest);
  }
  // A card with tasks has its status from its tasks, unless it is moved to another column: then the status is set by hand.
  if (isLeafTask(t)) setStatus(t, status, today());
  else if (status !== rolledStatus(t)) setManual(t, status);
  insertAt(rest, slot, t);
  return id;
}

/**
 * A subtask dragged out of its card and let go in a cell (Subtasks Inside, B1): it leaves its parent and goes, with its
 * own tasks, under row [rowId]'s Node, in column [status] before card [beforeId] (null: at the end), and takes that
 * column's status (a subtask with tasks of its own gets it as its manual status). Only a subtask under one of the board's
 * cards (the caller carries only what it draws there); a card of a row is moved by moveObjectCard. The card it leaves
 * keeps the column it showed (ViewHost.change settles that). Under the board's own Node a subtask with tasks would be
 * a lane, so it stays out of Direct tasks while lanes are shown. The caller wraps it in one change.
 */
export function subtaskToCard(
  root: RawTopic, scopeId: string, grouping: Grouping, id: string, rowId: string, status: Status, beforeId: string | null,
  subtasks: Subtasks = 'inside',
): string | null {
  const rows = rowsOf(root, scopeId, grouping, subtasks);
  const dest = rows?.get(rowId);
  const t = findTopic(root, id);
  if (!rows || !dest || !t || beforeId === id) return null;
  const cards = [...rows.values()].flatMap(r => STATUSES.flatMap(s => r.columns[s]));
  if (cards.some(c => c.topic === t)) return null;
  // Drawn inside a card: every Node from that card down to it is a task the card lists (no reference, nothing hidden).
  const lists = (c: RawTopic): boolean => !isReference(c) && !taskOf(c).hidden;
  const drawn = (from: RawTopic): boolean => attached(from).some(c => lists(c) && (c === t || (contains(c, id) && drawn(c))));
  if (!cards.some(c => contains(c.topic, id) && drawn(c.topic))) return null;
  if (rowId === DIRECT && grouping !== 'none' && isLane(t, grouping === 'all')) return null;
  if (!moveTopic(root, id, dest.parent.id, attached(dest.parent).length)) return null;
  if (isLeafTask(t)) setStatus(t, status, today());
  else if (status !== rolledStatus(t)) setManual(t, status);
  const rest = rowsOf(root, scopeId, grouping, subtasks)!.get(rowId)!.columns[status].filter(c => c.topic !== t);
  const slot = beforeId === null ? rest.length : rest.findIndex(c => c.topic.id === beforeId);
  insertAt(rest, slot < 0 ? rest.length : slot, t);
  return id;
}

/**
 * Add subtask on a card (Tab, right-click): [text] becomes a new last child of the card's Node, in Backlog. Nothing is
 * written for empty text. The card's own status then follows its tasks, as for any Node that gains a task.
 */
export function addSubtask(root: RawTopic, parentId: string, text: string): string | null {
  if (!text.trim()) return null;
  const id = addChild(root, parentId);
  if (!id) return null;
  writeCard(root, id, text);
  return id;
}

/**
 * Can card or subtask [id] become a subtask of card [ontoId] (B2)? Both are under the board's Node [scopeId]; not onto
 * itself, a card under it or the card it is in already; the target is a card the board draws (not the board's Node, not
 * reference material, hidden, a picture or file, a note box, a Sprint box or a board of its own).
 */
export function canNestCard(root: RawTopic, scopeId: string, id: string, ontoId: string, grouping: Grouping = 'auto'): boolean {
  const scope = findTopic(root, scopeId);
  const t = findTopic(root, id);
  const onto = findTopic(root, ontoId);
  if (!scope || !t || !onto || t === scope || onto === scope || t === onto) return false;
  if (!contains(scope, id) || !contains(scope, ontoId) || contains(t, ontoId) || attached(onto).includes(t)) return false;
  if (isReference(onto) || taskOf(onto).hidden || hasFileKey(onto) || isNoteAt(root, ontoId) || isSprintBox(onto) || displayOf(onto).open) return false;
  // A Node right under the board's Node may be a lane: a row, not a card. A card of Direct tasks would turn into a lane
  // with its first task while lanes are shown, so it takes none then (only a leftover "show as card" mark keeps it a card).
  const up = parentOf(root, ontoId);
  if (up?.parent === scope && grouping !== 'none') {
    if (isLane(onto, grouping === 'all') || (isLeafTask(onto) && laneFlagOf(onto) !== false)) return false;
  }
  // Every Node between the board's Node and the target is drawn on this board as a card or a row (nothing hidden or
  // reference above it, no note box, Sprint box or board of its own).
  for (let at = up; at && at.parent !== scope; at = parentOf(root, at.parent.id)) {
    const p = at.parent;
    if (isReference(p) || taskOf(p).hidden || hasFileKey(p) || isNoteAt(root, p.id) || isSprintBox(p) || displayOf(p).open) return false;
  }
  return true;
}

/**
 * Card or subtask [id] let go on card [ontoId] after resting there (B2, owner's choice 2026-12-15): it becomes that
 * card's last subtask, with its own status, note and tasks. The card it left keeps the column it showed; a card that
 * gets its first task shows what its tasks show from then on, as Add subtask does (ViewHost.change settles both). The
 * caller wraps it in one change.
 */
export function nestCard(root: RawTopic, scopeId: string, id: string, ontoId: string, grouping: Grouping = 'auto'): string | null {
  if (!canNestCard(root, scopeId, id, ontoId, grouping)) return null;
  if (!moveTopic(root, id, ontoId, attached(findTopic(root, ontoId)!).length)) return null;
  delete findTopic(root, id)!.growSide;
  return id;
}

export function addObjectCard(
  root: RawTopic, scopeId: string, grouping: Grouping, rowId: string, status: Status, text: string,
  subtasks: Subtasks = 'inside',
): string | null {
  if (!text.trim()) return null;
  const row = rowsOf(root, scopeId, grouping, subtasks)?.get(rowId);
  if (!row) return null;
  const id = addChild(root, row.parent.id);
  if (!id) return null;
  const t = findTopic(root, id)!;
  writeCard(root, id, text);
  setStatus(t, status, today());
  const cards = row.columns[status];
  if (cards.length) insertAt(cards, cards.length, t);
  return id;
}

/**
 * Drag a lane title: the lane Node [laneId] moves among the Nodes under the board's Node [scopeId], to sit just
 * before [targetId] (or just after it with [after]). The map order follows, since the lanes are the Nodes themselves.
 * Null when it would not move, or when either is not a lane of the board.
 */
export function reorderLane(root: RawTopic, scopeId: string, laneId: string, targetId: string, after: boolean): string | null {
  const scope = findTopic(root, scopeId);
  if (!scope || laneId === targetId) return null;
  const kids = attached(scope);
  if (!kids.some(k => k.id === laneId) || !kids.some(k => k.id === targetId)) return null;
  const rest = kids.filter(k => k.id !== laneId);
  const at = rest.findIndex(k => k.id === targetId) + (after ? 1 : 0);
  const next = [...rest.slice(0, at).map(k => k.id), laneId, ...rest.slice(at).map(k => k.id)];
  if (next.every((id, i) => id === kids[i].id)) return null;
  return moveTopic(root, laneId, scopeId, at);
}

/**
 * A card dragged out of the board and let go on the map (owner's answer 2026-12-14): it becomes a plain Node, with
 * the same id, status, note and its own tasks. On empty map it floats, centred at [pos] (sheet coordinates); let go
 * on a Node of the map ([under]) it becomes that Node's last child, as a map drag does. Only a Node under the
 * board's own Node can go, and never under a Node of that same board; anything else is refused and nothing is
 * written. The caller wraps it in one change.
 */
export function dragOutCard(
  root: RawTopic, scopeId: string, id: string, pos: { x: number; y: number }, under: string | null = null,
): string | null {
  const scope = findTopic(root, scopeId);
  if (!scope || id === scopeId || !contains(scope, id)) return null;
  if (under === null) return floatTopic(root, id, pos);
  const parent = findTopic(root, under);
  if (!parent || contains(scope, under)) return null;
  return moveTopic(root, id, under, attached(parent).length);
}

/**
 * Can the map Nodes [ids] be dropped into row [rowId] of the board on [scopeId]? Not the map's central Node, not
 * the board's own Node or one above it, not a card already on the board (that is a card drag), not a Sprint box,
 * not reference material or a hidden Node (no board draws them), not a Node that is a board or holds one, and,
 * while lanes are shown, not a Node with tasks into Direct tasks (it would be a new lane). A note box only with
 * [notes]: it is judged as the card dropNodesIntoBoard makes of it, with what Back to note kept, on a copy. A picture
 * (a free one, or a Node that is only a picture) may go in and is a picture card there; another file card may not (F3b).
 */
export function canDropIntoBoard(
  root: RawTopic, scopeId: string, grouping: Grouping, ids: string[], rowId: string, subtasks: Subtasks = 'inside',
  notes = false,
): boolean {
  if (notes && ids.some(id => isNoteAt(root, id))) {
    const copy = { id: '', title: '', rootTopic: clone(root) } as RawSheet;
    if (!ids.every(id => !isNoteAt(copy.rootTopic, id) || turnIntoCard(copy, id).length > 0)) return false;
    return canDropIntoBoard(copy.rootTopic, scopeId, grouping, ids, rowId, subtasks);
  }
  const scope = findTopic(root, scopeId);
  if (!scope || ids.length === 0 || !rowsOf(root, scopeId, grouping, subtasks)?.has(rowId)) return false;
  // A board inside a board is not drawn as one: a Node that is a board, or holds one, stays on the map.
  const holdsBoard = (t: RawTopic): boolean => displayOf(t).open || attached(t).some(holdsBoard);
  return ids.every(id => {
    const t = findTopic(root, id);
    return !!t && t !== root && !contains(t, scopeId) && !contains(scope, id) && !isNoteAt(root, id) && !isSprintBox(t) && (!hasFileKey(t) || childPicture(t) !== null)
      && !isReference(t) && !taskOf(t).hidden && !holdsBoard(t)
      && !(rowId === DIRECT && grouping !== 'none' && isLane(t, grouping === 'all'));
  });
}

/**
 * Map Nodes dragged into a board (owner's answer 2026-12-14): they go under row [rowId]'s Node, in column [status]
 * before card [beforeId] (null: at the end), in their order, and take that column's status (a Node with tasks of its
 * own gets it as its manual status). A floating Node loses its place on the map. Every check is made before the
 * first move; the caller wraps it in one change. Returns the last id.
 */
export function dropIntoBoard(
  root: RawTopic, scopeId: string, grouping: Grouping, ids: string[], rowId: string, status: Status,
  beforeId: string | null, subtasks: Subtasks = 'inside',
): string | null {
  if (!canDropIntoBoard(root, scopeId, grouping, ids, rowId, subtasks)) return null;
  const parent = rowsOf(root, scopeId, grouping, subtasks)!.get(rowId)!.parent;
  let previous: string | null = null;
  for (const id of ids) {
    // Checked above, so this holds; if not, what moved so far is still one change to record.
    if (!moveTopic(root, id, parent.id, attached(parent).length)) return previous;
    const t = findTopic(root, id)!;
    delete t.growSide; // a floating Node's side, as a map drop forgets it
    if (isLeafTask(t)) setStatus(t, status, today());
    else if (status !== rolledStatus(t)) setManual(t, status);
    const rest = rowsOf(root, scopeId, grouping, subtasks)!.get(rowId)!.columns[status].filter(c => c.topic !== t);
    const at = (x: string | null) => x === null ? -1 : rest.findIndex(c => c.topic.id === x);
    const slot = previous !== null ? at(previous) + 1 : beforeId !== null && at(beforeId) >= 0 ? at(beforeId) : rest.length;
    insertAt(rest, slot, t);
    previous = id;
  }
  return previous;
}

/**
 * Map Nodes and Note Boxes dragged into a board cell: each Note Box first becomes the one card its text makes
 * (turnIntoCard), then all go in as dropIntoBoard puts them. If anything is refused the sheet is left as it was.
 */
export function dropNodesIntoBoard(
  sheet: RawSheet, scopeId: string, grouping: Grouping, ids: string[], rowId: string, status: Status,
  beforeId: string | null, subtasks: Subtasks = 'inside',
): string | null {
  // The check ran the same conversion on a copy, so what follows holds; were it ever refused, the sheet is put back
  // in place (same objects at the top), so the caller's view of it stays true.
  if (!canDropIntoBoard(sheet.rootTopic, scopeId, grouping, ids, rowId, subtasks, true)) return null;
  const before = JSON.stringify(sheet);
  for (const id of ids) if (isNoteAt(sheet.rootTopic, id)) turnIntoCard(sheet, id);
  const next = dropIntoBoard(sheet.rootTopic, scopeId, grouping, ids, rowId, status, beforeId, subtasks);
  if (next === null) {
    const was = JSON.parse(before) as RawSheet;
    const root = sheet.rootTopic as Record<string, unknown>;
    for (const k of Object.keys(root)) delete root[k];
    Object.assign(root, was.rootTopic);
    for (const k of Object.keys(sheet) as (keyof RawSheet)[]) if (k !== 'rootTopic') delete sheet[k];
    Object.assign(sheet, { ...was, rootTopic: root });
  }
  return next;
}

/**
 * Can the free pictures or picture Nodes [ids] be let go on card [cardId] of the board on [scopeId] (F3b)? They become
 * its children, shown inside it. Only pictures; the card is one this board draws (under the board's Node, not
 * reference material or hidden, not a picture itself, not a Sprint box, a note box or a board), and not one of [ids].
 */
export function canDropPicturesOnCard(root: RawTopic, scopeId: string, ids: string[], cardId: string): boolean {
  const scope = findTopic(root, scopeId);
  const card = findTopic(root, cardId);
  if (!scope || !card || card === scope || !contains(scope, cardId) || ids.length === 0) return false;
  if (hasFileKey(card) || isSprintBox(card) || isNoteAt(root, cardId) || displayOf(card).open) return false;
  // Every Node from the board's Node down to the card is one the board draws.
  const shown = (t: RawTopic): boolean => {
    if (t === card) return true;
    return attached(t).some(c => !isReference(c) && !taskOf(c).hidden && !(hasFileKey(c)) && shown(c));
  };
  if (!shown(scope)) return false;
  return ids.every(id => {
    const t = findTopic(root, id);
    return !!t && t !== root && childPicture(t) !== null && !contains(t, cardId) && id !== cardId;
  });
}

/**
 * Pictures let go on a card (F3b): each becomes the card's last child, in their order, with no position of its own.
 * Nothing is written unless all of them fit; the card keeps its kind and status, since a picture is no task.
 * The caller wraps it in one change. Returns the last id.
 */
export function dropPicturesOnCard(root: RawTopic, scopeId: string, ids: string[], cardId: string): string | null {
  if (!canDropPicturesOnCard(root, scopeId, ids, cardId)) return null;
  let last: string | null = null;
  for (const id of ids) {
    if (!moveTopic(root, id, cardId, attached(findTopic(root, cardId)!).length)) return last;
    delete findTopic(root, id)!.growSide;
    last = id;
  }
  return last;
}
