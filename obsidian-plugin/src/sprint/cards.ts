// What a Sprint shows, without any view: the cards of a Sprint (the Nodes pinned to it), the cards that can
// be added to it, and the filter that finds them. A card is a Node; its status is the one the boards show (rolledStatus),
// so dragging a card to another column is the same edit as on a board. Sprint is its own module: this reads the tree and
// writes nothing.

import { WEEKDAYS, monthShort, weekday } from '../core/days';
import { type RawTopic, type RawSheet, attached, detachedOf } from '../xmind';
import { isNoteAt, isNoteBox, keptTitles, noteOf, noteText } from '../note';
import { plainOneLine } from '../note/words';
import { type Status, STATUSES, TASK_KEY, isLeafTask, isReference, isTaskChild, progressOf, rolledStatus, taskOf } from '../board/model';
import { type Display, splitDone } from '../board/display';
import { type Priority, priorityOf } from '../board/priority';
import { type Sprint, openSprints, pinMap, sprintOf } from './model';
import { isViewBox } from '../viewbox';
import { hasFileKey } from '../filekey';
import { type KeptLine, keptOf } from '../note/keep';
import { tagsOf } from '../tags';
import { areasOf } from '../areas';
import { isCentre } from '../centre';
import { isPage } from '../page';
import { DATE_KEY, daysOf, whenOf } from '../when';

export interface SprintCard {
  topic: RawTopic;
  /** The Node's own text, first line: a note box shows its first line. In plain words. */
  title: string;
  /** That line as written, when it is not [title]: the card draws it with its formatting. */
  written?: string;
  /** The Nodes above it, from the main branch down, joined with ›: where this card lives. '' for a floating Node. */
  path: string;
  /** Index of its main branch (the colour bar), or -1 for a floating Node. */
  area: number;
  /** The id of its main branch (what the area filter compares), or null. */
  areaId: string | null;
  priority: Priority;
  status: Status;
  /** Done of its child tasks, for a Node that has some. */
  progress: { done: number; total: number } | null;
  /** How many times it was carried to the next Sprint (set when a Sprint ends, S3). */
  carried: number;
  /**
   * Set for a card that is folded into a note ("Back to note"): `topic` is then a stand-in made from the record the note
   * keeps (id, title, task fields), not a Node of the tree, and this is that record. Ending a Sprint writes back to it.
   */
  folded?: KeptLine;
  /** The id of the note such a card is folded into. */
  host?: string;
  /** Its tasks, in map order (Reference and hidden ones left out). Only the cards of a Sprint list them: a card to add has none. */
  subs: SprintSub[];
  /** Set on a card drawn inside a lane (SL1): the title of the lane card it is a task of. */
  lane?: string;
}

/** A task under a card (a child Node of it, at any depth), as the card lists it. */
export interface SprintSub {
  id: string;
  title: string;
  /** The title's line as written, when it is not [title]: the row draws it with its formatting. */
  written?: string;
  /** Rolled up from its own tasks when it has some. */
  status: Status;
  /** No tasks of its own listed: it takes a tick. */
  leaf: boolean;
  /** Its tags, in the order added (design 2026-12-15, tags T2). */
  tags: string[];
  /** It holds a note: its row wears the page icon (NP1b). */
  note: boolean;
  subs: SprintSub[];
}

export type SprintColumns = Record<Status, SprintCard[]>;

/** The Nodes a walk of the tree visits, in map order, each with the Nodes above it (the central Node left out). */
interface Visit { topic: RawTopic; above: RawTopic[]; order: number }

/** Every Node under the central Node, main branches first, floating ones after; Reference material and what is under it, and Sprint boxes, left out. */
function visits(root: RawTopic): Visit[] {
  const out: Visit[] = [];
  const walk = (t: RawTopic, above: RawTopic[]): void => {
    if (isReference(t) || isViewBox(t) || hasFileKey(t)) return;
    out.push({ topic: t, above, order: out.length });
    for (const c of attached(t)) walk(c, [...above, t]);
  };
  for (const c of attached(root)) walk(c, []);
  // The central Node of a map turned into a page (src/centre.ts) is the central Node still: its branches are the main branches.
  for (const f of detachedOf(root)) { if (isCentre(f) && isPage(root)) { for (const c of attached(f)) walk(c, []); } else walk(f, []); }
  return out;
}

/**
 * The records of a note's formaKeep that [take] picks, as cards: the note is their path, their stand-in Node holds what
 * the record kept (its time too). [asNow]: only the ones whose line is still in the note's text, with its words of now.
 */
function foldedCards(root: RawTopic, v: Visit, take: (line: KeptLine) => boolean, areas: readonly RawTopic[], asNow = false): SprintCard[] {
  const lines = keptOf(v.topic)?.lines;
  if (!lines) return [];
  const out: SprintCard[] = [];
  for (const line of lines) {
    // The note's own line is the note itself; a Reference record makes no card.
    if (line.id === v.topic.id || line.task?.kind === 'reference' || !take(line)) continue;
    const now = asNow ? keptTitles(v.topic) : null;
    if (now && !now.has(line.id)) continue;
    const when = line.more?.[DATE_KEY];
    const stand: RawTopic = { id: line.id, title: now?.get(line.id) ?? line.title ?? '', ...(line.task ? { [TASK_KEY]: JSON.parse(JSON.stringify(line.task)) } : {}), ...(when === undefined ? {} : { [DATE_KEY]: when }) };
    const card = cardOf(root, { topic: stand, above: [...v.above, v.topic], order: v.order }, false, areas);
    card.folded = line;
    card.host = v.topic.id;
    out.push(card);
  }
  return out;
}

/**
 * The Nodes [take] picks, each as a card of its own (one under another that is picked too), in map order; and what notes
 * keep of Nodes folded into them, when [takeKept] picks it. The time levels show them (planner/levels.ts).
 */
export function cardsOf(sheet: RawSheet, take: (t: RawTopic) => boolean, takeKept: (line: KeptLine) => boolean): SprintCard[] {
  const root = sheet.rootTopic, areas = areasOf(root);
  return visits(root).flatMap((v) => [...(take(v.topic) ? [cardOf(root, v, false, areas)] : []), ...foldedCards(root, v, takeKept, areas, true)]);
}

/** The title a card of Node [t] shows (the first line of its text), in plain words and, when that differs, as written. */
function titleOf(t: RawTopic): { title: string; written?: string } {
  const written = noteText(t).split('\n')[0];
  const title = plainOneLine(written) || 'Untitled';
  return written === title ? { title } : { title, written };
}

/**
 * The tasks under [t]: its child Nodes that count as tasks (as the in-place board lists them; a note box or Sprint box is none), each
 * with its own. A task with none listed has the tick, even when it has hidden ones: its status is then set by hand.
 */
function subsOf(root: RawTopic, t: RawTopic): SprintSub[] {
  return attached(t).filter((c) => isTaskChild(c) && !taskOf(c).hidden && !isNoteAt(root, c.id) && !isViewBox(c)).map((c) => {
    const subs = subsOf(root, c);
    return { id: c.id, ...titleOf(c), status: rolledStatus(c), leaf: subs.length === 0, tags: tagsOf(c), note: noteOf(c).trim() !== '', subs };
  });
}

/** [areas]: what the rows are made of (areasOf): a mind map's main branches, a page's Nodes. */
const cardOf = (root: RawTopic, v: Visit, withSubs = false, areas: readonly RawTopic[] = areasOf(root)): SprintCard => {
  const area = v.above[0] ?? (areas.includes(v.topic) ? v.topic : null);
  const t = v.topic;
  return {
    topic: t,
    ...titleOf(t),
    path: v.above.map((a) => plainOneLine(a.title ?? '') || 'Untitled').join(' › '),
    area: area ? areas.indexOf(area) : -1,
    areaId: area && areas.includes(area) ? area.id : null,
    priority: priorityOf(t),
    status: rolledStatus(t),
    progress: progressOf(t),
    carried: typeof taskOf(t).carried === 'number' ? (taskOf(t).carried as number) : 0,
    subs: withSubs ? subsOf(root, t) : [],
  };
};

/** P1, P2, P3, then no priority; the order of the map inside each. */
const byPriority = (a: { card: SprintCard; order: number }, b: { card: SprintCard; order: number }): number =>
  (a.card.priority || 4) - (b.card.priority || 4) || a.order - b.order;

/**
 * The cards of Sprint [id]: the Nodes pinned to it, outermost only. A Node and its subtasks both pinned give one card
 * (the Node's, with its Progress), so a subtask is not counted twice. A pin on Reference material or the central Node
 * makes no card. Sorted by priority, then map order.
 */
function sprintVisits(sheet: RawSheet, id: string): { card: SprintCard; order: number }[] {
  const root = sheet.rootTopic;
  const out: { card: SprintCard; order: number }[] = [];
  const covered = new Set<RawTopic>();
  const areas = areasOf(root);
  for (const v of visits(root)) {
    const mine = sprintOf(v.topic) === id;
    if (v.above.some((a) => covered.has(a) || sprintOf(a) === id)) {
      if (mine) covered.add(v.topic);
      continue;
    }
    if (mine) {
      covered.add(v.topic);
      out.push({ card: cardOf(root, v, true, areas), order: v.order });
      continue;
    }
    // A note this Node was folded into: what it keeps for Nodes pinned to this Sprint still counts, as cards.
    for (const card of foldedCards(root, v, (line) => line.task?.sprint === id, areas)) out.push({ card, order: v.order });
  }
  return out.sort(byPriority);
}

/** The cards pinned to Sprint [id], open or ended (an ended Sprint's pins are its record), by priority then map order. */
export function pinnedCards(sheet: RawSheet, id: string): SprintCard[] {
  return sprintVisits(sheet, id).map((x) => x.card);
}

/**
 * The cards of Sprint [id] by column. Only an open Sprint of this file has cards: an ended one is a record (S3) and an unknown id has none.
 * A card in [laneIds] (drawn as a lane in its box) is no card here: its tasks are, each with the lane's title in [SprintCard.lane].
 */
export function sprintColumns(sheet: RawSheet, id: string, laneIds: readonly string[] = []): SprintColumns {
  const columns: SprintColumns = { backlog: [], wip: [], done: [] };
  if (!openSprints(sheet).some((s) => s.id === id)) return columns;
  const { plain, lanes } = sprintLayout(sheet, id, laneIds);
  for (const card of plain) columns[card.status].push(card);
  for (const lane of lanes) for (const status of STATUSES) columns[status].push(...lane.columns[status]);
  return columns;
}

// ------------------------------------------------------------------ lanes (SL1)

/** A card drawn as a row of its Sprint box: the lane's own tasks are the cards of the row, by status. */
export interface SprintLane { card: SprintCard; columns: SprintColumns }

/**
 * The cards of Sprint [id] with the ones in [laneIds] taken out as lanes (docs/design/sprint-lanes.md). A lane is a card
 * of the Sprint (the outermost pinned Node) whose Node is not folded into a note; an id that is none of that (deleted,
 * moved to another Sprint, under another card now) is left out, so a stale id costs nothing. The lanes keep the order
 * of [laneIds]. A task of a lane is a card of its row: it keeps its own tasks as a list, and its status is its own.
 * Nothing is written, and the tree is not touched: the lane is only how the box draws the card.
 */
export function sprintLayout(sheet: RawSheet, id: string, laneIds: readonly string[]): { plain: SprintCard[]; lanes: SprintLane[] } {
  const root = sheet.rootTopic;
  const all = sprintVisits(sheet, id);
  const laneOf = new Map<string, { card: SprintCard; order: number }>();
  for (const v of all) if (!v.card.folded && laneIds.includes(v.card.topic.id)) laneOf.set(v.card.topic.id, v);
  const plain = all.filter((v) => !laneOf.has(v.card.topic.id)).map((v) => v.card);
  const lanes: SprintLane[] = [];
  const aboveOf = new Map(visits(root).map((x) => [x.topic, x.above]));
  const areas = areasOf(root);
  for (const laneId of laneIds) {
    const v = laneOf.get(laneId);
    if (!v || lanes.some((l) => l.card.topic.id === laneId)) continue;
    const columns: SprintColumns = { backlog: [], wip: [], done: [] };
    const above = [...(aboveOf.get(v.card.topic) ?? []), v.card.topic];
    for (const t of attached(v.card.topic)) {
      if (!isTaskChild(t) || taskOf(t).hidden || isNoteAt(root, t.id) || isViewBox(t)) continue;
      // A task planned for another Sprint is a card of that one's box, not of this lane's row.
      const pin = sprintOf(t);
      if (pin !== null && pin !== id) continue;
      const task = cardOf(root, { topic: t, above, order: v.order }, true, areas);
      task.lane = v.card.title;
      columns[task.status].push(task);
    }
    lanes.push({ card: v.card, columns });
  }
  return { plain, lanes };
}

/** Can card [cardId] of Sprint [sprint] be drawn as a lane? Only a card of that Sprint's own list (not one folded into a note). */
export function canBeLane(sheet: RawSheet, sprint: string, cardId: string): boolean {
  return pinnedCards(sheet, sprint).some((c) => c.topic.id === cardId && !c.folded);
}

/**
 * What "Collapse all" / "Expand all" of a Sprint box does with [cards], the box's cards, and [folded], the ids folded now:
 * [collapse] while any card that lists tasks is open, and [next] the folded ids after the press. Null: no card lists tasks.
 * A card folded into a note has no Node to hold a fold.
 */
export function foldAll(cards: readonly SprintCard[], folded: readonly string[]): { collapse: boolean; next: string[] } | null {
  const ids = cards.filter((c) => !c.folded && c.subs.length > 0).map((c) => c.topic.id);
  if (ids.length === 0) return null;
  const collapse = ids.some((id) => !folded.includes(id));
  return { collapse, next: collapse ? [...new Set([...folded, ...ids])] : folded.filter((id) => !ids.includes(id)) };
}

/** One line under a card: a task, or the "N done" line that holds the done ones of a list. */
export type SubRow =
  | { kind: 'sub'; sub: SprintSub; depth: number; /** It has tasks of its own: an arrow. */ arrow: boolean; /** Its tasks show. */ open: boolean }
  | { kind: 'done'; /** The id of the card or task whose list it ends. */ parent: string; count: number; unfolded: boolean; depth: number }
  /** The card's whole list folded by hand ([foldedCards] holds its id): one line, how many tasks it holds. */
  | { kind: 'folded'; parent: string; count: number }
  /** A long list cut after [SUB_ROW_LIMIT] lines: one "+N" line for the [count] lines left out (it shows them all). */
  | { kind: 'more'; parent: string; count: number }
  /** Such a list shown whole ([allShown]): one "Show less" line at its end, which cuts it again. */
  | { kind: 'less'; parent: string };

/** A card's list shows this many lines; a longer one is cut here and ends in a "+N" line, so one card does not take the whole column. */
export const SUB_ROW_LIMIT = 5;

/**
 * What a card draws under its title, as lines to draw in order. Only the card's own tasks show: a task with tasks of its
 * own is closed until its arrow opens it ([expanded], id to open or closed, this session). A card folded by hand has
 * its id in [foldedCards] (kept in the file). The done tasks of a list fold into one "N done" line, open as
 * [display].doneOpen says, unless [display].showDone. A list of more than [SUB_ROW_LIMIT] lines is cut there with one
 * "+N" line, unless the card's id is in [allShown] (this session): then the whole list and a "Show less" line.
 */
export function subRows(subs: SprintSub[], parent: string, display: Display, expanded: ReadonlyMap<string, boolean>, foldedCards: readonly string[] = [], allShown: ReadonlySet<string> = new Set()): SubRow[] {
  // Only a card folds its whole list this way ([foldedCards] holds its id); a task folds with its arrow.
  if (subs.length > 0 && foldedCards.includes(parent)) return [{ kind: 'folded', parent, count: subs.length }];
  const rows = listRows(subs, parent, display, expanded, 0);
  // One line left out costs the same as the line, so a "+1" is never worth it.
  if (rows.length - SUB_ROW_LIMIT < 2) return rows;
  if (allShown.has(parent)) return [...rows, { kind: 'less', parent }];
  return [...rows.slice(0, SUB_ROW_LIMIT), { kind: 'more', parent, count: rows.length - SUB_ROW_LIMIT }];
}

function listRows(subs: SprintSub[], parent: string, display: Display, expanded: ReadonlyMap<string, boolean>, depth: number): SubRow[] {
  const { shown, done, unfolded } = splitDone(display, parent, subs, (s) => s.status === 'done');
  const rows: SubRow[] = [];
  const draw = (s: SprintSub): void => {
    const open = s.subs.length > 0 && (expanded.get(s.id) ?? false);
    rows.push({ kind: 'sub', sub: s, depth, arrow: s.subs.length > 0, open });
    if (open) rows.push(...listRows(s.subs, s.id, display, expanded, depth + 1));
  };
  shown.forEach(draw);
  if (done.length) {
    rows.push({ kind: 'done', parent, count: done.length, unfolded, depth });
    if (unfolded) done.forEach(draw);
  }
  return rows;
}

/** One row of a Sprint box with rows by area: a main branch (areaId null: the floating Nodes) and its cards by column. */
export interface SprintRow { areaId: string | null; title: string; area: number; columns: SprintColumns }

/**
 * The cards of Sprint [id] by main branch, in map order, then the floating Nodes' cards in a last row ("Other"). A
 * branch with no card has no row. The cards are those of sprintColumns, so the two views always agree.
 */
export function sprintRows(sheet: RawSheet, id: string): SprintRow[] {
  const areas = areasOf(sheet.rootTopic);
  const rows = new Map<string | null, SprintRow>();
  if (!openSprints(sheet).some((s) => s.id === id)) return [];
  for (const { card } of sprintVisits(sheet, id)) {
    let row = rows.get(card.areaId);
    if (!row) {
      const area = card.areaId ? areas.find((a) => a.id === card.areaId) : undefined;
      row = { areaId: card.areaId, title: area ? plainOneLine(area.title ?? '') || 'Untitled' : 'Other', area: card.area, columns: { backlog: [], wip: [], done: [] } };
      rows.set(card.areaId, row);
    }
    row.columns[card.status].push(card);
  }
  return [...rows.values()].sort((a, b) => (a.areaId === null ? 1 : 0) - (b.areaId === null ? 1 : 0) || a.area - b.area);
}

/**
 * "3 of 7 done": the cards of Sprint [id] that show Done, and all of them. A lane is no card, its tasks are (as on a
 * board); a lane with none counts nothing.
 */
export function sprintTally(sheet: RawSheet, id: string, laneIds: readonly string[] = []): { done: number; total: number } {
  const c = sprintColumns(sheet, id, laneIds);
  return { done: c.done.length, total: c.backlog.length + c.wip.length + c.done.length };
}

/** One row of a box drawn by rows (SL1): a lane, the plain cards of an area, or the plain cards together. [key] names it in the file (folded rows) and in the page. */
export interface BoxRow { key: string; title: string; areaId: string | null; area: number; columns: SprintColumns; lane?: SprintCard }

/** The key of the row of plain cards when the box has lanes and no rows by area. */
export const CARDS_ROW = '~cards';
const LAST = Number.MAX_SAFE_INTEGER;

/**
 * The rows of a Sprint box that is drawn by rows: its lanes, and the other cards. With [byArea] (Rows by area) those are one
 * row for each main branch that has cards, the floating Nodes' cards last, a lane after the row of its own branch; without
 * it they are one row "Cards" and the lanes follow it, in the order of [laneIds]. Empty when the box has no lane and
 * [byArea] is off, which is the plain columns. A lane with no tasks is still a row (an empty one).
 */
export function sprintBoxRows(sheet: RawSheet, id: string, laneIds: readonly string[], byArea: boolean): BoxRow[] {
  if (!openSprints(sheet).some((s) => s.id === id)) return [];
  const { plain, lanes } = sprintLayout(sheet, id, laneIds);
  if (lanes.length === 0 && !byArea) return [];
  const areaList = areasOf(sheet.rootTopic);
  const rows: { row: BoxRow; at: number; lane: number }[] = [];
  const laneRow = (l: SprintLane, i: number): { row: BoxRow; at: number; lane: number } => ({
    row: { key: 'lane:' + l.card.topic.id, title: l.card.title, areaId: l.card.areaId, area: l.card.area, columns: l.columns, lane: l.card },
    at: byArea ? (l.card.areaId === null ? LAST : l.card.area) : LAST, lane: i + 1,
  });
  if (byArea) {
    const areas = new Map<string | null, BoxRow>();
    for (const card of plain) {
      let row = areas.get(card.areaId);
      if (!row) {
        const area = card.areaId ? areaList.find((a) => a.id === card.areaId) : undefined;
        row = { key: card.areaId ?? '~floating', title: area ? plainOneLine(area.title ?? '') || 'Untitled' : 'Other', areaId: card.areaId, area: card.area, columns: { backlog: [], wip: [], done: [] } };
        areas.set(card.areaId, row);
      }
      row.columns[card.status].push(card);
    }
    for (const row of areas.values()) rows.push({ row, at: row.areaId === null ? LAST : row.area, lane: 0 });
  } else if (plain.length) {
    const columns: SprintColumns = { backlog: [], wip: [], done: [] };
    for (const card of plain) columns[card.status].push(card);
    rows.push({ row: { key: CARDS_ROW, title: 'Cards', areaId: null, area: -1, columns }, at: -1, lane: 0 });
  }
  lanes.forEach((l, i) => rows.push(laneRow(l, i)));
  // Floating Nodes' rows ("Other", and the lanes among them) come after the branches; a lane follows its own branch's row.
  return rows.map((r, i) => ({ ...r, i })).sort((a, b) => a.at - b.at || a.lane - b.lane || a.i - b.i).map((r) => r.row);
}

// ------------------------------------------------------------------ finding cards to add

/** What the filter bar says. [priorities] empty means any (and none); [area] is a main branch's id, null for all areas. */
export interface CandidateFilter { priorities: Priority[]; area: string | null; notDone: boolean }

export const NO_FILTER: CandidateFilter = { priorities: [], area: null, notDone: true };

/** The main branches (Reference left out), for the area picker. */
export function areaChoices(sheet: RawSheet): { id: string; title: string }[] {
  return areasOf(sheet.rootTopic).filter((a) => !isReference(a)).map((a) => ({ id: a.id, title: plainOneLine(a.title ?? '') || 'Untitled' }));
}

/** [filter] with priority [p] turned on or off. */
export function toggledPriority(filter: CandidateFilter, p: Priority): CandidateFilter {
  const has = filter.priorities.includes(p);
  return { ...filter, priorities: has ? filter.priorities.filter((x) => x !== p) : [...filter.priorities, p] };
}

/** [filter] for this file: an area that is not a main branch any more (deleted, or Reference) means all areas. */
export function usableFilter(sheet: RawSheet, filter: CandidateFilter): CandidateFilter {
  return filter.area !== null && !areaChoices(sheet).some((a) => a.id === filter.area) ? { ...filter, area: null } : filter;
}

/**
 * The cards that can be added to Sprint [id], found with [filter]: tasks (Nodes with no subtasks) and any Node that has a
 * priority, so a branch worth a Sprint of its own can be found by its P1. Not the central Node, a note box (add it from its
 * menu), Reference material, nor anything under it. Not a Node already pinned to an open Sprint (move it from its menu),
 * nor one under a Node pinned to [id]: that Node's card holds it. Sorted by priority, then map order.
 */
export function candidates(sheet: RawSheet, id: string, filter: CandidateFilter): SprintCard[] {
  const pinned = pinMap(sheet);
  return cardsToAdd(sheet, filter, (t, above) => pinned.has(t.id) || above.some((a) => sprintOf(a) === id));
}

/** The cards [candidates] looks among, without the Nodes [skip] says no to ([above]: the Nodes above one, from its main branch down). */
export function cardsToAdd(sheet: RawSheet, filter: CandidateFilter, skip: (t: RawTopic, above: readonly RawTopic[]) => boolean): SprintCard[] {
  const root = sheet.rootTopic;
  const areas = areasOf(root);
  const out: { card: SprintCard; order: number }[] = [];
  for (const v of visits(root)) {
    const t = v.topic;
    if (skip(t, v.above) || isNoteAt(root, t.id)) continue;
    if (!isLeafTask(t) && !priorityOf(t)) continue;
    const card = cardOf(root, v, false, areas);
    if (filter.notDone && card.status === 'done') continue;
    if (filter.priorities.length && !filter.priorities.includes(card.priority)) continue;
    if (filter.area !== null && card.areaId !== filter.area) continue;
    out.push({ card, order: v.order });
  }
  return out.sort(byPriority).map((x) => x.card);
}

// ------------------------------------------------------------------ the groups of Add cards (docs/design/priority-as-time.md)

/**
 * One group of the Add cards list: the cards of one priority (0: none). [add] is what its Add takes: all of them but
 * the ones in [outside], whose When has no day in the Sprint (the time is the more exact of the two); those are listed
 * last, and only their own + adds them.
 */
export interface CandidateGroup { priority: Priority; name: string; cards: SprintCard[]; add: string[]; outside: ReadonlySet<string> }

/**
 * [cards] (as [candidates] found them for Sprint [id]) by what their priority says about time: P1 the Sprint that runs,
 * P2 the next one, none, P3 Someday. The group that is this Sprint's own comes first; a group with no card is left out.
 */
export function candidateGroups(sheet: RawSheet, id: string, cards: readonly SprintCard[]): CandidateGroup[] {
  // (Two are open at most when made here; a merge of files or devices can leave a third, whose box lists its cards too.)
  const open = openSprints(sheet);
  const sprint = open.find((s) => s.id === id);
  if (!sprint) return [];
  const [current, next] = open;
  const order: Priority[] = sprint === next ? [2, 1, 0, 3] : [1, 2, 0, 3];
  const names: Record<Priority, string> = { 1: current.name, 2: next?.name ?? 'Next Sprint', 0: 'No priority', 3: 'Someday' };
  return order.flatMap((priority) => {
    const mine = cards.filter((c) => c.priority === priority);
    if (mine.length === 0) return [];
    const outside = new Set(mine.filter((c) => outsideSprint(c.topic, sprint)).map((c) => c.topic.id));
    const inside = mine.filter((c) => !outside.has(c.topic.id));
    return [{ priority, name: names[priority], cards: [...inside, ...mine.filter((c) => outside.has(c.topic.id))], add: inside.map((c) => c.topic.id), outside }];
  });
}

/** Has Node [t] a time with no day in [sprint]? The time is the more exact of the two, so it wins over the priority. */
function outsideSprint(t: RawTopic, sprint: Sprint): boolean {
  const when = whenOf(t);
  if (!when) return false;
  const days = daysOf(when);
  return days.end < sprint.start || days.start > sprint.end;
}

// ------------------------------------------------------------------ the line on the box (PP2)

/** The priority that means "in Sprint [id]": 1 for the one that runs, 2 for the next; null for any other. */
export function lineFor(open: readonly Sprint[], id: string): { sprint: Sprint; priority: 1 | 2 } | null {
  const i = open.findIndex((s) => s.id === id);
  return i === 0 || i === 1 ? { sprint: open[i], priority: i === 0 ? 1 : 2 } : null;
}

/** A Node the line names. */
export interface WaitingNode { id: string; title: string }

export const waitingNode = (t: RawTopic): WaitingNode => ({ id: t.id, title: titleOf(t).title });

/**
 * Is Node [t] one the line of [sprint]'s box names: marked [priority], not pinned to a Sprint of [open], not a note box,
 * not Done, its time not wholly outside the Sprint? [floats]: it stands on the central Node. What a Node above decides
 * (it is pinned to this Sprint, or is named itself) is for the walk to say: waitingFor here, sprint/reads.ts for a redraw.
 */
export function waits(t: RawTopic, sprint: Sprint, priority: 1 | 2, open: readonly Sprint[], floats: boolean): boolean {
  if (priorityOf(t) !== priority) return false;
  const pin = sprintOf(t);
  if (pin !== null && open.some((s) => s.id === pin)) return false;
  return !isNoteBox(t, floats) && rolledStatus(t) !== 'done' && !outsideSprint(t, sprint);
}

/**
 * The line of Sprint [id]'s box: the Nodes its priority marks for it that are not in it, outermost only, in map order.
 * Each is one Add cards offers too. Null: no line (nothing waits, or neither the Sprint that runs nor the next).
 */
export function waitingFor(sheet: RawSheet, id: string): { priority: 1 | 2; nodes: WaitingNode[] } | null {
  const open = openSprints(sheet);
  const line = lineFor(open, id);
  if (!line) return null;
  const floating = new Set(detachedOf(sheet.rootTopic));
  const named = new Set<RawTopic>();
  const nodes: WaitingNode[] = [];
  for (const { topic, above } of visits(sheet.rootTopic)) {
    if (above.some((a) => named.has(a) || sprintOf(a) === id)) continue;
    if (!waits(topic, line.sprint, line.priority, open, floating.has(topic))) continue;
    named.add(topic);
    nodes.push(waitingNode(topic));
  }
  return nodes.length ? { priority: line.priority, nodes } : null;
}

// ------------------------------------------------------------------ the P2 Nodes at End Sprint (PP3)

/**
 * The P2 Nodes End Sprint offers for [next], the Sprint that starts (made ahead, or about to be made): as the line of a
 * box names Nodes (waits), outermost only, in map order. Not one under a Node pinned to an open Sprint: that Node's card
 * holds it, and the window asks about that card (or it is in [next] already).
 */
export function p2For(sheet: RawSheet, next: Sprint): SprintCard[] {
  const root = sheet.rootTopic, areas = areasOf(root);
  const open = openSprints(sheet);
  const pinned = new Set(open.map((s) => s.id));
  const floating = new Set(detachedOf(root));
  const named = new Set<RawTopic>();
  const out: SprintCard[] = [];
  for (const v of visits(root)) {
    if (v.above.some((a) => named.has(a) || pinned.has(sprintOf(a) ?? ''))) continue;
    if (!waits(v.topic, next, 2, open, floating.has(v.topic))) continue;
    named.add(v.topic);
    out.push(cardOf(root, v, false, areas));
  }
  return out;
}

// ------------------------------------------------------------------ the header

/** "Mon 14 – Sun 20 Dec": the Sprint's days. The month is said once when both ends share it, and the year only across years. */
export function rangeText(s: Pick<Sprint, 'start' | 'end'>): string {
  const [a, b] = [s.start, s.end].map((d) => {
    const [y, m, day] = d.split('-').map(Number);
    return { y, m, day, dow: WEEKDAYS[weekday(d)] };
  });
  const sameYear = a.y === b.y;
  const first = `${a.dow} ${a.day}${a.m === b.m && sameYear ? '' : ` ${monthShort(a.m)}`}${sameYear ? '' : ` ${a.y}`}`;
  return `${first} – ${b.dow} ${b.day} ${monthShort(b.m)}${sameYear ? '' : ` ${b.y}`}`;
}
