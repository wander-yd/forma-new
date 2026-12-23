// Read-only projections. Cards point at the original topics, including their nested tasks.
import { type RawTopic, attached, findTopic } from '../xmind';
import { plainOneLine } from '../note/words';
import { childPicture } from '../attach/free';
import { type Status, STATUSES, taskOf, rolledStatus, isLeafTask, isLane, isReference, manualOf } from './model';

/** [parent] is the title of the Node a subtask card sits under (Subtasks: Cards); none for a card of its row. */
export interface Card { topic: RawTopic; path: string; rank: string; parent?: string }
export type Columns = Record<Status, Card[]>;
export interface Lane { area: RawTopic; columns: Columns }
export interface ObjectBoard { scope: RawTopic; direct: Columns; lanes: Lane[] }

// Both boards use the same per-row ordering and visibility rules. [descend]: a card's own tasks are cards too, at
// every level, in the tree order right after it (Subtasks: Cards).
export function projectColumns(topics: RawTopic[], leavesOnly: boolean, descend = false): Columns {
  const columns: Columns = { backlog: [], wip: [], done: [] };
  let index = 0;
  const visit = (t: RawTopic, path: string, parent?: string): void => {
    // Reference material is neither a card nor a lane, and so is nothing under it.
    if (isReference(t)) return;
    if (leavesOnly && !isLeafTask(t)) {
      const next = [path, plainOneLine(t.title ?? '')].filter(Boolean).join(' › ');
      for (const child of attached(t)) visit(child, next);
      return;
    }
    // Hidden and ranked cards still occupy their original slots.
    const fallback = 'V' + (++index).toString(36).padStart(8, '0') + 'V';
    const { hidden, rank } = taskOf(t);
    if (hidden) return;
    columns[rolledStatus(t)].push({ topic: t, path, ...(parent !== undefined ? { parent } : {}),
      rank: typeof rank === 'string' && /^[0-9A-Za-z]*[1-9A-Za-z]$/.test(rank) ? rank : fallback });
    if (descend) {
      const name = plainOneLine(t.title ?? '') || 'Untitled';
      const next = path ? path + ' › ' + name : name;
      for (const child of attached(t)) visit(child, next, name);
    }
  };
  for (const child of topics) visit(child, '');
  for (const status of STATUSES) {
    columns[status].sort((a, b) => a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0);
  }
  return columns;
}

// File board: every first-level area gets a lane, even when it has no cards.
export function projectLane(area: RawTopic): Lane {
  return { area, columns: projectColumns(attached(area), true) };
}

export function lanes(root: RawTopic): Lane[] {
  return attached(root).filter(a => !isReference(a)).map(projectLane);
}

/** The Nodes the file Board can move a card to: exactly its lanes (a Reference area is no lane). */
export function moveTargets(root: RawTopic): RawTopic[] {
  return lanes(root).map(l => l.area);
}

/**
 * What a file Board lane header says: the lane's own manual status if it has one, otherwise the roll-up of the cards
 * it shows (all Done is Done, some Done or any WIP is WIP, else Backlog), and how many of those cards are Done.
 * It counts what is drawn, so an inner parent set by hand does not make a lane say Done over Backlog cards.
 */
export function laneSummary(lane: Lane): { status: Status; done: number; total: number } {
  const { backlog, wip, done } = lane.columns;
  const total = backlog.length + wip.length + done.length;
  const auto: Status = total > 0 && done.length === total ? 'done' : wip.length > 0 || done.length > 0 ? 'wip' : 'backlog';
  // A manual status only means something on a Node with child tasks; the Manual mark shows only then too.
  const own = isLeafTask(lane.area) ? null : manualOf(lane.area);
  return { status: own ?? auto, done: done.length, total };
}

import type { Grouping, Subtasks } from './display';
export type { Grouping, Subtasks };

/** The tasks a card lists under its title (Subtasks: Inside): not Reference material, not a hidden task. */
export function listedSubtasks(t: RawTopic): RawTopic[] {
  return attached(t).filter(child => !isReference(child) && !taskOf(child).hidden);
}

/** The ids of the cards of [board] that list subtasks: the ones "Collapse all" folds. A picture card lists none. */
export function cardsWithSubtasks(board: ObjectBoard): string[] {
  return [board.direct, ...board.lanes.map(l => l.columns)]
    .flatMap(columns => STATUSES.flatMap(s => columns[s]))
    .filter(c => !childPicture(c.topic) && listedSubtasks(c.topic).length > 0)
    .map(c => c.topic.id);
}

// The scope is the board header. A leaf therefore opens an empty board.
// Only the scope lookup follows detached branches. Never invent a parent for direct tasks.
export function objectBoard(root: RawTopic, scopeId: string, grouping: Grouping = 'auto', subtasks: Subtasks = 'inside'): ObjectBoard | null {
  const scope = findTopic(root, scopeId);
  if (!scope) return null;
  const direct: RawTopic[] = [];
  const rows: Lane[] = [];
  for (const child of attached(scope)) {
    if (isReference(child)) continue;
    if (grouping === 'none' || !isLane(child, grouping === 'all')) direct.push(child);
    else rows.push({ area: child, columns: projectColumns(attached(child), false, subtasks === 'cards') });
  }
  return { scope, direct: projectColumns(direct, false, subtasks === 'cards'), lanes: rows };
}
