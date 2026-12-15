// Sprint boxes (docs/design/sprint-module.md, M1): a Sprint is drawn as a box in the Forma space of the master map,
// beside the map, the boards and the note boxes. The box is a floating Node of the central Node with one field,
// formaSprintBox { sprint, width?, height? }; the Sprint itself stays in the sheet's formaSprints and its cards are
// the Nodes pinned to it. One box per Sprint. Deleting the box leaves the Sprint and its pins as they are.
//
// The box's position is its top-left corner (a floating Node's position is otherwise its centre): the box grows down
// and to the right as cards come and go, and never moves.

import { type RawSheet, type RawTopic, detachedOf } from '../xmind';
import { newId } from '../edit';
import { SPRINT_BOX_KEY, isSprintBox } from '../sprintboxkey';
import { type Sprint, openSprints, sprintsOf } from './model';
import { type Display, DEFAULT_DISPLAY } from '../board/display';

export { SPRINT_BOX_KEY, isSprintBox };

/** The narrowest and widest a box is drawn, and the least and most height set by its corner. */
export const BOX_MIN_WIDTH = 480, BOX_MAX_WIDTH = 3000, BOX_MIN_HEIGHT = 120, BOX_MAX_HEIGHT = 4000;
export const clampBoxWidth = (n: number): number => Math.min(BOX_MAX_WIDTH, Math.max(BOX_MIN_WIDTH, Math.round(n)));
export const clampBoxHeight = (n: number): number => Math.min(BOX_MAX_HEIGHT, Math.max(BOX_MIN_HEIGHT, Math.round(n)));

/** An ended Sprint's box is a record card this wide until it is opened (M3). */
export const FOLDED_WIDTH = 380;
/** The gap between a Sprint's box and the one made for the Sprint that follows it. */
export const BOX_GAP = 40;

export interface BoxInfo {
  /** The id of the Sprint it shows. */
  sprint: string;
  /** Set by dragging the corner, in the map's own px; null: automatic. */
  width: number | null;
  height: number | null;
  /** Rows by area: one row per main branch, the cards of floating Nodes in a last row. */
  lanes: boolean;
  /** An ended Sprint's record card is opened (▾) rather than folded (▸). */
  open: boolean;
  /** What its cards show: the board's Display choices that Sprint cards have (see boxDisplay). Defaults: everything, Done tasks folded. */
  hidden: string[];
  compact: boolean;
  showDone: boolean;
  doneOpen: string[];
  /** The cards whose tasks are folded by hand (the ▸/▾ at a card's top right): their ids. None: every card shows its tasks. */
  foldedCards: string[];
  /**
   * The cards drawn as lanes (SL1): each is a row of the box, its subtasks the cards of that row. Ids of Nodes pinned to
   * this Sprint, in the order of the rows. Only the box's drawing: the map and the boards do not change.
   */
  laneCards: string[];
  /** How the rows are drawn: the names in a column on the left (the file without the field), or a bar above each row. */
  style: LaneStyle;
  /** The rows folded away in the Top bar style (the row keys of sprintBoxRows). */
  foldedRows: string[];
}

export type LaneStyle = 'left' | 'top';

const strings = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

const size = (v: unknown, least: number, clamp: (n: number) => number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= least ? clamp(v) : null;

/** What the box field of [t] says, or null when [t] is no box or the field names no Sprint. */
export function boxInfo(t: RawTopic): BoxInfo | null {
  if (!isSprintBox(t)) return null;
  const v = t[SPRINT_BOX_KEY] as Record<string, unknown>;
  if (typeof v.sprint !== 'string' || v.sprint === '') return null;
  return { sprint: v.sprint, width: size(v.width, 1, clampBoxWidth), height: size(v.height, BOX_MIN_HEIGHT, clampBoxHeight), lanes: v.lanes === true, open: v.open === true,
    hidden: strings(v.hidden), compact: v.compact === true, showDone: v.showDone === true, doneOpen: strings(v.doneOpen), foldedCards: strings(v.foldedCards),
    laneCards: strings(v.laneCards), style: v.style === 'top' ? 'top' : 'left', foldedRows: strings(v.foldedRows) };
}

export interface SprintBox { topic: RawTopic; sprint: Sprint; info: BoxInfo }

/**
 * The boxes drawn in [sheet]: floating Nodes of the central Node with a box field that names a Sprint of this sheet,
 * one per Sprint (the first in the file; a second one, from a hand edit or a copy, is drawn as a plain Node).
 */
export function sprintBoxes(sheet: RawSheet): SprintBox[] {
  const byId = new Map(sprintsOf(sheet).map((s) => [s.id, s]));
  const out: SprintBox[] = [];
  const seen = new Set<string>();
  for (const t of detachedOf(sheet.rootTopic)) {
    const info = boxInfo(t);
    const sprint = info ? byId.get(info.sprint) : undefined;
    if (!info || !sprint || seen.has(sprint.id)) continue;
    seen.add(sprint.id);
    out.push({ topic: t, sprint, info });
  }
  return out;
}

/** The box of Sprint [id], or null when it has none. */
export function boxOfSprint(sheet: RawSheet, id: string): RawTopic | null {
  return sprintBoxes(sheet).find((b) => b.sprint.id === id)?.topic ?? null;
}

/** The Sprints that have no box, for Show Sprint: the open ones first (current, then next), then the ended ones, latest first. */
export function sprintsWithoutBox(sheet: RawSheet): Sprint[] {
  const boxed = new Set(sprintBoxes(sheet).map((b) => b.sprint.id));
  const open = openSprints(sheet);
  const ended = sprintsOf(sheet).filter((s) => s.ended)
    .map((s, i) => ({ s, i }))
    .sort((a, b) => (a.s.ended! < b.s.ended! ? 1 : a.s.ended! > b.s.ended! ? -1 : b.i - a.i))
    .map(({ s }) => s);
  return [...open, ...ended].filter((s) => !boxed.has(s.id));
}

/**
 * Puts the box of Sprint [sprintId] in [sheet] with its top-left corner at [corner] (map coordinates, the central
 * Node's centre is 0,0). Returns the box Node, or null with nothing written when the Sprint is not in this sheet or
 * already has a box.
 */
export function addSprintBox(sheet: RawSheet, sprintId: string, corner: { x: number; y: number }, id: string = newId()): RawTopic | null {
  const sprint = sprintsOf(sheet).find((s) => s.id === sprintId);
  if (!sprint || boxOfSprint(sheet, sprintId)) return null;
  const root = sheet.rootTopic;
  const t: RawTopic = {
    id, title: sprint.name,
    position: { x: Math.round(corner.x * 10) / 10, y: Math.round(corner.y * 10) / 10 },
    // A new box draws its rows with the Top bar, as a new board does; a box saved without the field keeps the left column.
    [SPRINT_BOX_KEY]: { sprint: sprintId, style: 'top' },
  };
  const children = (root.children ??= {});
  children.detached = [...detachedOf(root), t];
  return t;
}

/** Sets the size of box [t] (null: automatic). Returns whether anything changed. */
export function setBoxSize(t: RawTopic, width: number | null, height: number | null): boolean {
  const info = boxInfo(t);
  if (!info) return false;
  const before = JSON.stringify(t[SPRINT_BOX_KEY]);
  const out: Record<string, unknown> = { ...(t[SPRINT_BOX_KEY] as Record<string, unknown>) };
  delete out.width;
  delete out.height;
  if (width !== null) out.width = clampBoxWidth(width);
  if (height !== null) out.height = clampBoxHeight(height);
  t[SPRINT_BOX_KEY] = out;
  return JSON.stringify(out) !== before;
}

/** The Display choices of a box as the board's Display, so cards, the "N done" fold and the Display panel are the board's own code. */
export function boxDisplay(info: BoxInfo): Display {
  return { ...DEFAULT_DISPLAY, folded: [], hidden: [...info.hidden], compact: info.compact, showDone: info.showDone, doneOpen: [...info.doneOpen] };
}

/** The choices of Display a Sprint box takes. */
export type BoxDisplayChange = Partial<Pick<Display, 'hidden' | 'compact' | 'showDone' | 'doneOpen'>> & { foldedCards?: string[] };

/**
 * Writes the Display choices [change] on box [t]. Only what differs from the default is stored (a box on the defaults has no
 * such field); other fields of the box, and any a newer Forma wrote, are kept. Returns whether anything changed.
 */
export function setBoxDisplay(t: RawTopic, change: BoxDisplayChange): boolean {
  const info = boxInfo(t);
  if (!info) return false;
  const next = { hidden: info.hidden, compact: info.compact, showDone: info.showDone, doneOpen: info.doneOpen, foldedCards: info.foldedCards, ...change };
  const before = JSON.stringify(t[SPRINT_BOX_KEY]);
  const out: Record<string, unknown> = { ...(t[SPRINT_BOX_KEY] as Record<string, unknown>) };
  for (const k of ['hidden', 'compact', 'showDone', 'doneOpen', 'foldedCards']) delete out[k];
  // The order of the keys is the file's: sprint first, the choices after what was there.
  if (next.hidden.length) out.hidden = [...next.hidden];
  if (next.compact) out.compact = true;
  if (next.showDone) out.showDone = true;
  if (next.doneOpen.length) out.doneOpen = [...next.doneOpen];
  if (next.foldedCards.length) out.foldedCards = [...next.foldedCards];
  t[SPRINT_BOX_KEY] = out;
  return JSON.stringify(out) !== before;
}

/**
 * Draws cards [ids] as lanes in box [t] (on), or as plain cards again. Ids already in stay where they are; new ones go last.
 * Ids of Nodes in [gone] (deleted ones) are dropped as it writes. No list is no field. Returns whether anything changed.
 */
export function setBoxLaneCards(t: RawTopic, ids: string[], on: boolean, gone: ReadonlySet<string> = new Set()): boolean {
  const info = boxInfo(t);
  if (!info) return false;
  const kept = info.laneCards.filter((x) => !gone.has(x) && !(!on && ids.includes(x)));
  const next = on ? [...kept, ...ids.filter((x) => !kept.includes(x))] : kept;
  const changed = writeList(t, 'laneCards', next);
  // A row that is no lane any more (shown as a card, or its Node deleted) is not remembered as folded: as a lane again it opens.
  const dropped = new Set(info.laneCards.filter((x) => !next.includes(x)).map((x) => 'lane:' + x));
  const folded = info.foldedRows.filter((k) => !dropped.has(k));
  return (folded.length !== info.foldedRows.length && writeList(t, 'foldedRows', folded)) || changed;
}

/**
 * Puts lane [id] in box [t]'s list just before lane [before] (null, or an id not in the list: last), SL2: a card let go
 * in the lane column, or a lane moved to another place. A lane already in the list moves. Ids of Nodes in [gone] are
 * dropped as it writes. Returns whether the list changed.
 */
export function placeBoxLane(t: RawTopic, id: string, before: string | null, gone: ReadonlySet<string> = new Set()): boolean {
  const info = boxInfo(t);
  return !!info && writeList(t, 'laneCards', laneOrder(info.laneCards, id, before, gone));
}

/** List [lanes] with [id] put just before [before] (null, or not in the list: last); before itself it stays where it is. */
export function laneOrder(lanes: readonly string[], id: string, before: string | null, gone: ReadonlySet<string> = new Set()): string[] {
  const kept = lanes.filter((x) => !gone.has(x));
  if (before === id && kept.includes(id)) return kept;
  const rest = kept.filter((x) => x !== id);
  const at = before === null ? -1 : rest.indexOf(before);
  return at < 0 ? [...rest, id] : [...rest.slice(0, at), id, ...rest.slice(at)];
}

/** Sets the lane style of box [t]; Left column is no field. Returns whether anything changed. */
export function setBoxStyle(t: RawTopic, style: LaneStyle): boolean {
  const info = boxInfo(t);
  if (!info) return false;
  const known = t[SPRINT_BOX_KEY] as Record<string, unknown>;
  if (known.style === (style === 'top' ? 'top' : undefined)) return false;
  const out: Record<string, unknown> = { ...known };
  delete out.style;
  if (style === 'top') out.style = 'top';
  t[SPRINT_BOX_KEY] = out;
  return true;
}

/** Sets the rows folded away in box [t] (Top bar style); none is no field. Returns whether anything changed. */
export function setBoxFoldedRows(t: RawTopic, keys: string[]): boolean {
  return boxInfo(t) !== null && writeList(t, 'foldedRows', keys);
}

/** Writes list field [name] of box [t] (an empty list is no field). Returns whether the list changed. */
function writeList(t: RawTopic, name: 'laneCards' | 'foldedRows', list: string[]): boolean {
  const known = t[SPRINT_BOX_KEY] as Record<string, unknown>;
  const before = JSON.stringify(known[name] ?? []);
  if (before === JSON.stringify(list)) return false;
  const out: Record<string, unknown> = { ...known };
  delete out[name];
  if (list.length) out[name] = [...list];
  t[SPRINT_BOX_KEY] = out;
  return true;
}

/** Turns rows by area on or off for box [t]; off is no field. Returns whether anything changed. */
export function setBoxLanes(t: RawTopic, on: boolean): boolean {
  const info = boxInfo(t);
  if (!info || info.lanes === on) return false;
  const out: Record<string, unknown> = { ...(t[SPRINT_BOX_KEY] as Record<string, unknown>) };
  delete out.lanes;
  if (on) out.lanes = true;
  t[SPRINT_BOX_KEY] = out;
  return true;
}

/** Opens or folds the record card of an ended Sprint's box [t]; folded is no field. Returns whether anything changed. */
export function setBoxOpen(t: RawTopic, on: boolean): boolean {
  const info = boxInfo(t);
  if (!info || info.open === on) return false;
  const out: Record<string, unknown> = { ...(t[SPRINT_BOX_KEY] as Record<string, unknown>) };
  delete out.open;
  if (on) out.open = true;
  t[SPRINT_BOX_KEY] = out;
  return true;
}

/**
 * Right after Sprint [endedId] ended: the box of Sprint [nextId] goes right of the ended Sprint's box (now a folded record
 * card), at its height. Nothing is made when the ended Sprint has no box (nobody asked for one), or the next one has its own.
 * It does not look for other boxes in the way: a box dropped there is moved by hand, as anywhere in the space.
 */
export function placeNextBox(sheet: RawSheet, endedId: string, nextId: string): RawTopic | null {
  const old = boxOfSprint(sheet, endedId);
  const at = old?.position as { x: number; y: number } | undefined;
  if (!at || boxOfSprint(sheet, nextId)) return null;
  return addSprintBox(sheet, nextId, { x: at.x + FOLDED_WIDTH + BOX_GAP, y: at.y });
}
