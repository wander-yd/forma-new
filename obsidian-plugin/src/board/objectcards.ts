// Edits made from one object's board. A row is the scope's own tasks or one lane, and its parent is a real topic.
import { clone } from '../core/ids';
import { type RawSheet, type RawTopic, attached, findTopic } from '../xmind';
import { addChild, contains, moveTopic, moveTopics } from '../edit';
import { type Status, STATUSES, isLane, isReference, setStatus, taskOf, today } from './model';
import { type Display, displayOf, openBoard, setDisplay } from './display';
import { type Card, type Grouping, type Subtasks } from './projection';
import { insertAt, preserveSourceOrder, writeCard } from './cards';
import { type BoardScope, DIRECT, cardTakesSubtask, changeLevel, pinLaneColours, rowsOf, takeStatus, wouldBeLane } from './level';
import { isNoteAt } from '../note/model';
import { turnIntoCard } from '../note/convert';
import { isViewBox } from '../viewbox';
import { hasFileKey } from '../filekey';
import { childPicture } from '../attach/free';

export { DIRECT };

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
  if (from !== dest && wouldBeLane(t, rowId, grouping)) return null;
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
  takeStatus(t, status);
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
  return changeLevel(root, { id: scopeId, grouping, subtasks }, id, { to: 'cell', row: rowId, status, before: beforeId });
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
  if (!scope || !t || t === scope || !contains(scope, id)) return false;
  return cardTakesSubtask(root, { id: scopeId, grouping, subtasks: 'inside' }, t, ontoId);
}

/**
 * Card or subtask [id] let go on card [ontoId] after resting there (B2, owner's choice 2026-12-15): it becomes that
 * card's last subtask, with its own status, note and tasks. The card it left keeps the column it showed; a card that
 * gets its first task shows what its tasks show from then on, as Add subtask does (ViewHost.change settles both). The
 * caller wraps it in one change.
 */
export function nestCard(root: RawTopic, scopeId: string, id: string, ontoId: string, grouping: Grouping = 'auto'): string | null {
  if (!canNestCard(root, scopeId, id, ontoId, grouping)) return null;
  return changeLevel(root, { id: scopeId, grouping, subtasks: 'inside' }, id, { to: 'card', onto: ontoId });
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
 * Null when it would not move, or when either is not a lane of the board. [display]: the board's choices, when it keeps
 * them on another Node than the one it shows (board/frame.ts).
 */
export function reorderLane(root: RawTopic, scopeId: string, laneId: string, targetId: string, after: boolean, display?: Display): string | null {
  const scope = findTopic(root, scopeId);
  if (!scope || laneId === targetId) return null;
  const kids = attached(scope);
  if (!kids.some(k => k.id === laneId) || !kids.some(k => k.id === targetId)) return null;
  const rest = kids.filter(k => k.id !== laneId);
  const at = rest.findIndex(k => k.id === targetId) + (after ? 1 : 0);
  const next = [...rest.slice(0, at).map(k => k.id), laneId, ...rest.slice(at).map(k => k.id)];
  if (next.every((id, i) => id === kids[i].id)) return null;
  const d = display ?? displayOf(scope);
  pinLaneColours(root, { id: scopeId, grouping: d.grouping, subtasks: d.subtasks });
  return moveTopics(root, [laneId], scopeId, at);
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
  return changeLevel(root, { id: scopeId, grouping: 'auto', subtasks: 'inside' }, id, { to: 'map', pos, under });
}

/**
 * A lane dragged out of its board (owner's answer 2026-12-15): the lane Node, with its cards and their subtasks, leaves
 * the board and is a board of its own, floating centred at [pos], or hanging under the map Node [under] it is let go on
 * (a Node of that same board is refused). It has no lanes: what were the lane's cards stay its cards (with Lanes on, a
 * card with subtasks would be a lane), and it keeps the look of the board it left (lane style, compact cards, fields,
 * subtasks, done ones). Only a lane, a Node right under the board's Node. [display] as for reorderLane. The caller wraps
 * it in one change.
 */
export function dragOutLane(
  root: RawTopic, scopeId: string, laneId: string, pos: { x: number; y: number }, under: string | null = null,
  display?: Display,
): string | null {
  const scope = findTopic(root, scopeId);
  const lane = findTopic(root, laneId);
  if (!scope || !lane || !attached(scope).includes(lane)) return null;
  const was = display ?? displayOf(scope);
  if (was.grouping === 'none' || !isLane(lane, was.grouping === 'all')) return null;
  if (changeLevel(root, { id: scopeId, grouping: was.grouping, subtasks: was.subtasks }, laneId, { to: 'map', pos, under }) === null) return null;
  openBoard(lane);
  setDisplay(lane, {
    grouping: 'none', style: was.style, hideReference: was.hideReference, hidden: [...was.hidden], compact: was.compact,
    showDone: was.showDone, doneOpen: [...was.doneOpen], subtasks: was.subtasks,
  });
  return laneId;
}

/**
 * Can the map Nodes [ids] be dropped into row [rowId] of the board on [scopeId]? Not the map's central Node, not
 * the board's own Node or one above it, not a card already on the board (that is a card drag), not a Sprint box,
 * not reference material or a hidden Node (no board draws them), not a Node that is a board or holds one, and,
 * while lanes are shown, not a Node with tasks into Direct tasks (it would be a new lane). A note box only with
 * [notes]: it is judged as the card dropNodesIntoBoard makes of it, with what Back to note kept, on a copy. A picture
 * (a free one, or a Node that is only a picture) may go in and is a picture card there; another file card may not (F3b).
 * [within]: the board is in a box beside its branch, so the map draws its Nodes too: one of them may be let go in it, which
 * moves it there as a card drag would.
 */
export function canDropIntoBoard(
  root: RawTopic, scopeId: string, grouping: Grouping, ids: string[], rowId: string, subtasks: Subtasks = 'inside',
  notes = false, within = false,
): boolean {
  if (notes && ids.some(id => isNoteAt(root, id))) {
    const copy = { id: '', title: '', rootTopic: clone(root) } as RawSheet;
    if (!ids.every(id => !isNoteAt(copy.rootTopic, id) || turnIntoCard(copy, id).length > 0)) return false;
    return canDropIntoBoard(copy.rootTopic, scopeId, grouping, ids, rowId, subtasks, false, within);
  }
  const scope = findTopic(root, scopeId);
  if (!scope || ids.length === 0 || !rowsOf(root, scopeId, grouping, subtasks)?.has(rowId)) return false;
  return ids.every(id => {
    const t = findTopic(root, id);
    // (A lane let go in its own row would go under itself.)
    return !!t && comesIn(root, scope, t, false, within) && !wouldBeLane(t, rowId, grouping) && !contains(t, rowId);
  });
}

/**
 * Can map Node [t] come into the board on [scope]? Not the map's central Node, not the board's own Node or one above
 * it, not a card already on the board (that is a card drag), not a note box (only through dropNodesIntoBoard), a Sprint
 * box, reference material or a hidden Node (no board draws them), not a file card but a picture. A board may come in,
 * and stops being one (owner's answer 2026-12-15), but not one that holds another board under it: a board inside a
 * board is not drawn as one. [within]: a Node of the board may come too (canDropIntoBoard).
 */
function comesIn(root: RawTopic, scope: RawTopic, t: RawTopic, reference = false, within = false): boolean {
  const holdsBoard = (x: RawTopic): boolean => displayOf(x).open || attached(x).some(holdsBoard);
  return t !== root && !contains(t, scope.id) && (within || !contains(scope, t.id)) && !isNoteAt(root, t.id) && !isViewBox(t)
    && (!hasFileKey(t) || childPicture(t) !== null) && (reference || !isReference(t)) && !taskOf(t).hidden
    && !attached(t).some(holdsBoard);
}

/**
 * Can the map Nodes [ids] be let go on card [cardId] of the board on [scopeId] (K1), each to be its last subtask? They
 * come in as into a cell (comesIn), except that reference material may: a card shows its "Reference (n)" line, and the
 * Node stays Reference there (owner's answer 2026-12-15). The card takes subtasks as for a card dropped on it
 * (cardTakesSubtask: drawn by this board, not a lane, not a Direct card while lanes are shown, not reference material, a
 * picture, a note box, a Sprint box or a board). A note box only with [notes] (K2): it is judged as the card
 * dropNodesOnCard makes of it, on a copy, as for a cell. [within] as for a cell.
 */
export function canDropOnCard(root: RawTopic, scopeId: string, grouping: Grouping, ids: string[], cardId: string, notes = false, within = false): boolean {
  if (notes && ids.some(id => isNoteAt(root, id))) {
    const copy = { id: '', title: '', rootTopic: clone(root) } as RawSheet;
    if (!ids.every(id => !isNoteAt(copy.rootTopic, id) || turnIntoCard(copy, id).length > 0)) return false;
    return canDropOnCard(copy.rootTopic, scopeId, grouping, ids, cardId, false, within);
  }
  const scope = findTopic(root, scopeId);
  if (!scope || ids.length === 0) return false;
  // (Whether subtasks are drawn as cards changes nothing for a card or a lane: only a cell asks.)
  const board: BoardScope = { id: scopeId, grouping, subtasks: 'inside' };
  return ids.every(id => {
    const t = findTopic(root, id);
    return !!t && comesIn(root, scope, t, true, within) && cardTakesSubtask(root, board, t, cardId);
  });
}

/**
 * Map Nodes let go on card [cardId] after resting there (K1, owner's answers 2026-12-15): each, in order and with its
 * whole branch, goes under the card as its last subtask, keeping its own status, note and tasks (a Reference Node stays
 * Reference; it is moved, not linked). A floating Node loses its place on the map; a board stops being one. The card
 * then shows what its tasks show, as with Add subtask (ViewHost.change settles it). Every check is made before the first
 * move; the caller wraps it in one change. Returns the last id.
 */
export function dropOnCard(root: RawTopic, scopeId: string, grouping: Grouping, ids: string[], cardId: string, within = false): string | null {
  if (!canDropOnCard(root, scopeId, grouping, ids, cardId, false, within)) return null;
  const scope: BoardScope = { id: scopeId, grouping, subtasks: 'inside' };
  let previous: string | null = null;
  for (const id of ids) {
    if (changeLevel(root, scope, id, { to: 'card', onto: cardId }) === null) return previous;
    previous = id;
  }
  return previous;
}

/**
 * Map Nodes and Note Boxes let go on card [cardId] (K2): each Note Box first becomes the one card its text makes
 * (turnIntoCard, as for a cell), then all go under the card as dropOnCard puts them. If anything is refused the sheet is
 * left as it was. The caller wraps it in one change. Returns the last id.
 */
export function dropNodesOnCard(sheet: RawSheet, scopeId: string, grouping: Grouping, ids: string[], cardId: string, within = false): string | null {
  if (!canDropOnCard(sheet.rootTopic, scopeId, grouping, ids, cardId, true, within)) return null;
  const before = JSON.stringify(sheet);
  for (const id of ids) if (isNoteAt(sheet.rootTopic, id)) turnIntoCard(sheet, id);
  const next = dropOnCard(sheet.rootTopic, scopeId, grouping, ids, cardId, within);
  if (next === null) restoreSheet(sheet, before);
  return next;
}

/** Puts [sheet] back as [before] (its JSON) was, the same objects at the top, so the caller's view of it stays true. */
export function restoreSheet(sheet: RawSheet, before: string): void {
  const was = JSON.parse(before) as RawSheet;
  const root = sheet.rootTopic as Record<string, unknown>;
  for (const k of Object.keys(root)) delete root[k];
  Object.assign(root, was.rootTopic);
  for (const k of Object.keys(sheet) as (keyof RawSheet)[]) if (k !== 'rootTopic') delete sheet[k];
  Object.assign(sheet, { ...was, rootTopic: root });
}

/**
 * Can the map Nodes [ids] (a board dragged back, most often) be let go on the lane column of the board on [scopeId],
 * before lane [before] (null: after the last), each to be a lane of it? As for a cell (comesIn), and the board shows
 * lanes. Not a note box, a picture or a file.
 */
export function canDropAsLanes(root: RawTopic, scopeId: string, grouping: Grouping, ids: string[], before: string | null): boolean {
  const scope = findTopic(root, scopeId);
  if (!scope || ids.length === 0 || grouping === 'none') return false;
  if (before !== null && !attached(scope).some(k => k.id === before)) return false;
  // A picture or file would be an empty lane named after its file: it stays out.
  return ids.every(id => { const t = findTopic(root, id); return !!t && comesIn(root, scope, t) && !hasFileKey(t); });
}

/**
 * Map Nodes let go on a board's lane column (owner's answers 2026-12-15): each, in order, goes right under the board's
 * Node before lane [before] (null: last) and is a lane, with its cards; a board stops being one and its own display
 * choices go. Every check is made before the first move; the caller wraps it in one change. Returns the last id.
 */
export function dropAsLanes(root: RawTopic, scopeId: string, grouping: Grouping, ids: string[], before: string | null): string | null {
  if (!canDropAsLanes(root, scopeId, grouping, ids, before)) return null;
  const scope: BoardScope = { id: scopeId, grouping, subtasks: 'inside' };
  let previous: string | null = null;
  for (const id of ids) {
    if (changeLevel(root, scope, id, { to: 'lane', before }) === null) return previous;
    previous = id;
  }
  return previous;
}

/** Is Node [id] a card of a row of board [scope] (not a lane, nor a subtask inside a card)? */
function isCardOf(root: RawTopic, scope: BoardScope, id: string): boolean {
  return [...rowsOf(root, scope.id, scope.grouping, scope.subtasks)?.values() ?? []].some(r => STATUSES.some(s => r.columns[s].some(c => c.topic.id === id)));
}

/**
 * Map Nodes dragged into a board (owner's answer 2026-12-14): they go under row [rowId]'s Node, in column [status]
 * before card [beforeId] (null: at the end), in their order, and take that column's status (a Node with tasks of its
 * own gets it as its manual status). A floating Node loses its place on the map. Every check is made before the
 * first move; the caller wraps it in one change. Returns the last id.
 */
export function dropIntoBoard(
  root: RawTopic, scopeId: string, grouping: Grouping, ids: string[], rowId: string, status: Status,
  beforeId: string | null, subtasks: Subtasks = 'inside', within = false,
): string | null {
  if (!canDropIntoBoard(root, scopeId, grouping, ids, rowId, subtasks, false, within)) return null;
  const scope = { id: scopeId, grouping, subtasks };
  let previous: string | null = null;
  for (const id of ids) {
    // A Node the board draws as a card already changes column, order or row, as a drag of that card does (it may be where
    // it was let go: nothing changes then).
    if (within && isCardOf(root, scope, id)) {
      if (moveObjectCard(root, scopeId, grouping, id, rowId, status, beforeId, subtasks) !== null) previous = id;
      continue;
    }
    // Checked above, so this holds; if not, what moved so far is still one change to record.
    if (changeLevel(root, scope, id, { to: 'cell', row: rowId, status, before: beforeId, after: previous }) === null) return previous;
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
  beforeId: string | null, subtasks: Subtasks = 'inside', within = false,
): string | null {
  // The check ran the same conversion on a copy, so what follows holds; were it ever refused, the sheet is put back
  // in place (same objects at the top), so the caller's view of it stays true.
  if (!canDropIntoBoard(sheet.rootTopic, scopeId, grouping, ids, rowId, subtasks, true, within)) return null;
  const before = JSON.stringify(sheet);
  for (const id of ids) if (isNoteAt(sheet.rootTopic, id)) turnIntoCard(sheet, id);
  const next = dropIntoBoard(sheet.rootTopic, scopeId, grouping, ids, rowId, status, beforeId, subtasks, within);
  if (next === null) restoreSheet(sheet, before);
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
  if (hasFileKey(card) || isViewBox(card) || isNoteAt(root, cardId) || displayOf(card).open) return false;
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
