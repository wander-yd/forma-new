// Changing a Node's level. Lane, card and subtask are one tree: a board only shows each level differently, so moving
// one up or down is moving a Node under another and then telling the board where it sits (its column and place in
// it). Every drag that does that goes through here (a card to another row, a subtask out of its card, a map Node in,
// a card out to the map, a card onto a card), so the move, the status and the place are written one way.
// The caller wraps each call in one ViewHost.change (one undo step) and checks its own source first.
import { type RawTopic, attached, findTopic } from '../xmind';
import { contains, floatTopic, moveTopic, parentOf } from '../edit';
import { type Status, isLane, isLeafDoor, isLeafTask, setDoorStatus, isReference, laneByRule, laneFlagOf, rolledStatus, setLane, setManual, setStatus, taskOf, today } from './model';
import { KANBAN_KEY, displayOf } from './display';
import { setGantt } from '../ganttkey';
import { type Card, type Columns, type Grouping, type Subtasks, objectBoard } from './projection';
import { insertAt } from './cards';
import { pinColours } from '../core/colours';
import { isNoteAt } from '../note/model';
import { isViewBox } from '../viewbox';
import { hasFileKey } from '../filekey';

/** The row of tasks directly under the scope. Every other row is named by its lane's topic id. */
export const DIRECT = 'direct';

export interface Row { parent: RawTopic; columns: Columns }

/** A board's rows: the scope's own tasks and one per lane, each with its real parent Node. Null: no board there. */
export function rowsOf(root: RawTopic, scopeId: string, grouping: Grouping, subtasks: Subtasks): Map<string, Row> | null {
  const board = objectBoard(root, scopeId, grouping, subtasks);
  if (!board) return null;
  const rows = new Map<string, Row>([[DIRECT, { parent: board.scope, columns: board.direct }]]);
  for (const lane of board.lanes) rows.set(lane.area.id, { parent: lane.area, columns: lane.columns });
  return rows;
}

/** Where a Node goes. */
export type Dest =
  /**
   * A cell of the board: under row [row]'s Node, in column [status], before card [before] (null: at the end), or just
   * after card [after] when that is given (several Nodes dropped one after the other).
   */
  | { to: 'cell'; row: string; status: Status; before: string | null; after?: string | null }
  /** Onto a card of the board: its last subtask. */
  | { to: 'card'; onto: string }
  /** Out onto the map: floating, centred at [pos] (sheet coordinates), or the last child of the map Node [under]. */
  | { to: 'map'; pos: { x: number; y: number }; under: string | null }
  /** A lane of the board, before lane [before] (null: after the last Node under the board's Node). */
  | { to: 'lane'; before: string | null };

/** The board a Node moves from or to: its Node, and how it groups its rows and shows subtasks. */
export interface BoardScope { id: string; grouping: Grouping; subtasks: Subtasks }

/**
 * Under the board's Node a Node with tasks is a lane (a row), not a card of Direct tasks, unless lanes are off. So it
 * may not go into the Direct tasks row while lanes are shown.
 */
export function wouldBeLane(t: RawTopic, rowId: string, grouping: Grouping): boolean {
  return rowId === DIRECT && grouping !== 'none' && isLane(t, grouping === 'all');
}

/**
 * A card with no tasks takes the status of the column it lands in. A card with tasks has its status from its tasks,
 * unless it lands in another column: then the status is set by hand.
 */
export function takeStatus(t: RawTopic, status: Status): void {
  if (isLeafDoor(t)) setDoorStatus(t, status === 'backlog' ? null : status, today());
  else if (isLeafTask(t)) setStatus(t, status, today());
  else if (status !== rolledStatus(t)) setManual(t, status);
}

/**
 * Puts [t], already under its row's Node, in column [status] of row [rowId] at the slot [slotOf] picks among the cards
 * that column shows without it (-1 or past the end: last). The board is read again, since the move changed it.
 */
export function placeInColumn(
  root: RawTopic, scope: BoardScope, t: RawTopic, rowId: string, status: Status, slotOf: (rest: Card[]) => number,
): void {
  const rest = rowsOf(root, scope.id, scope.grouping, scope.subtasks)!.get(rowId)!.columns[status].filter(c => c.topic !== t);
  const slot = slotOf(rest);
  insertAt(rest, slot < 0 || slot > rest.length ? rest.length : slot, t);
}

/** The slot before card [before] in [rest] (-1 when there is none: the caller appends). */
export const slotBefore = (rest: Card[], before: string | null): number =>
  before === null ? -1 : rest.findIndex(c => c.topic.id === before);

/**
 * A board that comes into a board is a board no more, and its own display choices go: it takes the look of the board
 * it joins (owner's answer 2026-12-15). Only an open board: a closed one keeps what it remembers. A Gantt closes too, and
 * those under it: a board draws none.
 */
function joinBoard(t: RawTopic): void {
  if (displayOf(t).open) delete t[KANBAN_KEY];
  const close = (x: RawTopic): void => { setGantt(x, { open: false }); attached(x).forEach(close); };
  close(t);
}

/**
 * Can Node [t] become a subtask of card [ontoId]? Not of itself, one under it, or the card it is in already; a card the board draws (not the
 * board's Node, reference material, hidden, a picture or file, a note box, a Sprint box or a board of its own), and
 * every Node between the board's Node and it is drawn too. A Node right under the board's Node may be a lane: a row,
 * not a card, and a card of Direct tasks would turn into a lane with its first task, so it takes none then.
 */
export function cardTakesSubtask(root: RawTopic, scope: BoardScope, t: RawTopic, ontoId: string): boolean {
  const scopeTopic = findTopic(root, scope.id);
  const onto = findTopic(root, ontoId);
  if (!scopeTopic || !onto || onto === scopeTopic || t === onto) return false;
  if (!contains(scopeTopic, ontoId) || contains(t, ontoId) || attached(onto).includes(t)) return false;
  if (isReference(onto) || taskOf(onto).hidden || hasFileKey(onto) || isNoteAt(root, ontoId) || isViewBox(onto) || displayOf(onto).open) return false;
  const up = parentOf(root, ontoId);
  if (up?.parent === scopeTopic && scope.grouping !== 'none') {
    if (isLane(onto, scope.grouping === 'all') || (isLeafTask(onto) && laneFlagOf(onto) !== false)) return false;
  }
  for (let at = up; at && at.parent !== scopeTopic; at = parentOf(root, at.parent.id)) {
    const p = at.parent;
    if (isReference(p) || taskOf(p).hidden || hasFileKey(p) || isNoteAt(root, p.id) || isViewBox(p) || displayOf(p).open) return false;
  }
  return true;
}

/**
 * Moves Node [id] with all it holds to [dest] and writes what the new place means: a cell gives the column's status and
 * the slot, a card makes it its last subtask, the map floats it or hangs it under a Node. Same id, note and own tasks
 * all through. Where the Node comes from is the caller's to judge (a card or subtask of the board, a map Node, a note
 * box made into a card): only the destination is checked here, plus that it is not the board's Node or above it, and
 * for the map that it is under the board. Null when it did not move; nothing is written then. A floating Node's side is forgotten, as
 * a map drop forgets it.
 */
/**
 * Writes the colour each lane of the board shows into it before a lane leaves, moves or changes place, so the lanes left
 * keep their colours and the one that goes takes its own with it (core/colours.ts).
 */
export function pinLaneColours(root: RawTopic, scope: BoardScope): void {
  pinColours((objectBoard(root, scope.id, scope.grouping, scope.subtasks)?.lanes ?? []).map(l => l.area));
}

export function changeLevel(root: RawTopic, scope: BoardScope, id: string, dest: Dest): string | null {
  const t = findTopic(root, id);
  const scopeTopic = findTopic(root, scope.id);
  if (!t || !scopeTopic || t === root || contains(t, scope.id)) return null;
  switch (dest.to) {
    case 'cell': {
      const row = rowsOf(root, scope.id, scope.grouping, scope.subtasks)?.get(dest.row);
      if (!row || dest.before === id || wouldBeLane(t, dest.row, scope.grouping)) return null;
      if (!moveTopic(root, id, row.parent.id, attached(row.parent).length)) return null;
      delete t.growSide;
      joinBoard(t);
      // A card is no lane: a "show as lane" mark it had goes (only the rule holds, should it come back under the board's Node).
      if (laneFlagOf(t) === true) setLane(t, laneByRule(t, scope.grouping === 'all'), scope.grouping === 'all');
      takeStatus(t, dest.status);
      placeInColumn(root, scope, t, dest.row, dest.status, rest => {
        const after = dest.after == null ? -1 : rest.findIndex(c => c.topic.id === dest.after);
        return after >= 0 ? after + 1 : slotBefore(rest, dest.before);
      });
      return id;
    }
    case 'card': {
      if (!cardTakesSubtask(root, scope, t, dest.onto)) return null;
      if (!moveTopic(root, id, dest.onto, attached(findTopic(root, dest.onto)!).length)) return null;
      delete t.growSide;
      // As in a cell: a board that comes in stops being one, and a subtask is no lane.
      joinBoard(t);
      if (laneFlagOf(t) === true) setLane(t, laneByRule(t, scope.grouping === 'all'), scope.grouping === 'all');
      return id;
    }
    case 'lane': {
      // A row of its own: the Node goes right under the board's Node and is shown as a lane, even one with no tasks
      // (the same mark as "show as lane"). Not a Node of the board already (moving lanes is reorderLane), not with lanes off.
      if (scope.grouping === 'none' || contains(scopeTopic, id)) return null;
      const kids = attached(scopeTopic);
      const at = dest.before === null ? kids.length : kids.findIndex(k => k.id === dest.before);
      if (at < 0 || !moveTopic(root, id, scope.id, at)) return null;
      delete t.growSide;
      joinBoard(t);
      if (!isLane(t, scope.grouping === 'all')) setLane(t, true, scope.grouping === 'all');
      return id;
    }
    case 'map': {
      if (!contains(scopeTopic, id)) return null;
      if (dest.under === null) { pinLaneColours(root, scope); return floatTopic(root, id, dest.pos); }
      const parent = findTopic(root, dest.under);
      if (!parent || contains(scopeTopic, dest.under)) return null;
      pinLaneColours(root, scope);
      return moveTopic(root, id, dest.under, attached(parent).length);
    }
  }
}
