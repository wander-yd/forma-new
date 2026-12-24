// What an in-place Kanban board remembers in the file (docs/design/kanban-display-options.md, 5b): that the Node is
// a board, and its display choices. One optional field, formaKanban, on the board's own Node. Only what differs from
// the default is written, and the field is gone when nothing differs. A damaged value reads as the defaults. A
// Forma that does not know the field keeps it when it saves (xmind.ts keeps unknown fields). Not formaBoard:
// that name is the whole-file Board's sheet settings.

import { canBeBoard } from './model';
import type { RawTopic } from '../xmind';
import { ganttOf, setGantt } from '../ganttkey';

export const KANBAN_KEY = 'formaKanban';

/** Lanes: Auto (a Node with tasks is a lane), All (every direct child is), None. A board with no field is Auto. */
export type Grouping = 'auto' | 'all' | 'none';
export type LaneStyle = 'left' | 'top';
/** Subtasks stay inside their card (a list), or are cards of their own in the column of their status. */
export type Subtasks = 'inside' | 'cards';

export interface Display {
  /** The Node is shown as a board. */
  open: boolean;
  grouping: Grouping;
  style: LaneStyle;
  /** Reference lines are left out of the board. */
  hideReference: boolean;
  /** Ids of the lanes folded in the top bar style (DIRECT = 'direct' for Direct tasks). */
  folded: string[];
  /** Card fields left off the cards (CardField names; a name this build does not know is kept and ignored). */
  hidden: string[];
  /** Compact cards: a one-line title, no note preview and no subtask list. */
  compact: boolean;
  /** Done subtasks stay in the list. Off: they fold into one "N done" line under their parent. */
  showDone: boolean;
  /** Ids of the cards (or subtasks) whose folded done subtasks are unfolded. */
  doneOpen: string[];
  /** The board's size in px at the map's own scale, set by dragging its corner. Null: automatic. */
  width: number | null;
  height: number | null;
  /** Where the subtasks of a card are drawn (Kanban 5c). */
  subtasks: Subtasks;
  /**
   * A board that came from a note reads its text by line (Kanban 6c, "Split by line"): the headings stay the lanes,
   * every other non-empty line is a card of its own. Kept on the Node, so Back to note and Turn into Kanban again
   * read it the same way.
   */
  split: boolean;
}

/** The narrowest a board is drawn (its lane column and three card columns), and the largest size either way. */
/** How wide a board is on a desktop until it is resized. */
export const BOARD_WIDTH = 774;
export const BOARD_MIN_WIDTH = 420, BOARD_MAX_WIDTH = 3000, BOARD_MIN_HEIGHT = 120, BOARD_MAX_HEIGHT = 4000;
export const clampBoardWidth = (n: number): number => Math.min(BOARD_MAX_WIDTH, Math.max(BOARD_MIN_WIDTH, Math.round(n)));
export const clampBoardHeight = (n: number): number => Math.min(BOARD_MAX_HEIGHT, Math.max(BOARD_MIN_HEIGHT, Math.round(n)));
// A size below the least a board can be (a damaged or hand-edited value) reads as automatic.
const size = (v: unknown, least: number, clamp: (n: number) => number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= least ? clamp(v) : null;

/** What a card can show besides its title. */
export const CARD_FIELDS = ['subtasks', 'note', 'priority', 'progress', 'tags', 'when'] as const;
export type CardField = typeof CARD_FIELDS[number];

export const DEFAULT_DISPLAY: Display = {
  open: false, grouping: 'auto', style: 'left', hideReference: false, folded: [],
  hidden: [], compact: false, showDone: false, doneOpen: [], width: null, height: null, subtasks: 'inside', split: false,
};

const strings = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

/** The display choices on [t]; the defaults for none, and for damaged data. */
export function displayOf(t: RawTopic): Display {
  return readDisplay(t[KANBAN_KEY]);
}

/** The display choices that field [v] says (a board's own field, or a view box's, branchview.ts). */
export function readDisplay(v: unknown): Display {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return { ...DEFAULT_DISPLAY, folded: [] };
  const r = v as Record<string, unknown>;
  return {
    open: r.open === true,
    grouping: r.grouping === 'none' || r.grouping === 'all' ? r.grouping : 'auto',
    style: r.style === 'top' ? 'top' : 'left',
    hideReference: r.hideReference === true,
    folded: strings(r.folded),
    hidden: strings(r.hidden),
    compact: r.compact === true,
    showDone: r.showDone === true,
    doneOpen: strings(r.doneOpen),
    width: size(r.width, 1, clampBoardWidth),
    height: size(r.height, BOARD_MIN_HEIGHT, clampBoardHeight),
    subtasks: r.subtasks === 'cards' ? 'cards' : 'inside',
    split: r.split === true,
  };
}

/** Writes [change] over the display choices of [t]. Returns whether the file's data changed. */
export function setDisplay(t: RawTopic, change: Partial<Display>): boolean {
  const old = t[KANBAN_KEY];
  const known = old !== null && typeof old === 'object' && !Array.isArray(old) ? (old as Record<string, unknown>) : {};
  const out = writeDisplay(known, { ...displayOf(t), ...change });
  const before = JSON.stringify(old ?? null);
  if (Object.keys(out).length === 0) delete t[KANBAN_KEY];
  else t[KANBAN_KEY] = out;
  return JSON.stringify(t[KANBAN_KEY] ?? null) !== before;
}

/** Field [known] with the choices [next] in it: only what differs from the default is written. */
export function writeDisplay(known: Record<string, unknown>, next: Display): Record<string, unknown> {
  // Keep fields a newer Forma wrote; replace only the ones this build owns.
  const out: Record<string, unknown> = { ...known };
  for (const k of ['open', 'grouping', 'style', 'hideReference', 'folded', 'hidden', 'compact', 'showDone', 'doneOpen', 'width', 'height', 'subtasks', 'split']) delete out[k];
  if (next.open) out.open = true;
  if (next.grouping !== 'auto') out.grouping = next.grouping;
  if (next.style !== 'left') out.style = next.style;
  if (next.hideReference) out.hideReference = true;
  if (next.folded.length) out.folded = [...next.folded];
  if (next.hidden.length) out.hidden = [...next.hidden];
  if (next.compact) out.compact = true;
  if (next.showDone) out.showDone = true;
  if (next.doneOpen.length) out.doneOpen = [...next.doneOpen];
  if (next.width !== null) out.width = clampBoardWidth(next.width);
  if (next.height !== null) out.height = clampBoardHeight(next.height);
  if (next.subtasks === 'cards') out.subtasks = 'cards';
  if (next.split) out.split = true;
  return out;
}

/** Does the card show [field]? Compact cards never show the subtask list or the note preview. */
export function fieldShown(d: Display, field: CardField): boolean {
  if (d.hidden.includes(field)) return false;
  return !(d.compact && (field === 'subtasks' || field === 'note'));
}

/**
 * Does a card ([depth] 0) or a subtask (1 and up) show the page icon of its note (design note-preview.md, NP1b)? Only when
 * its note text is not on it: a card shows the first lines of its note while the Note field is on, a subtask never does.
 */
export function noteMarkShown(d: Display, depth: number): boolean {
  return depth > 0 || !fieldShown(d, 'note');
}

/**
 * The subtasks [children] of [parentId] split for drawing: the ones listed, and the done ones folded into one
 * "N done" line (kept in [done]; [unfolded] says whether that line is open, in the file per parent).
 * With showDone nothing is folded.
 */
export function splitDone<T>(d: Display, parentId: string, children: T[], isDone: (t: T) => boolean):
  { shown: T[]; done: T[]; unfolded: boolean } {
  if (d.showDone) return { shown: children, done: [], unfolded: false };
  return {
    shown: children.filter(t => !isDone(t)),
    done: children.filter(isDone),
    unfolded: d.doneOpen.includes(parentId),
  };
}

/**
 * Opens [t] as a board; a Gantt there closes (gantt/open.ts). A Node that has no board settings yet is a new board: its
 * Lanes start as All and its lane style as Top bar. A saved board keeps its style (no style field reads as Left column, as
 * before).
 */
export function openBoard(t: RawTopic): boolean {
  const closed = setGantt(t, { open: false });
  return setDisplay(t, t[KANBAN_KEY] ? { open: true } : { open: true, grouping: 'all', style: 'top' }) || closed;
}

/**
 * Closes the board on [t]. Auto is the unwritten default, so the choice is kept as an explicit `grouping: 'auto'`:
 * without it a closed Auto board would have no settings left and open again as a new board, with Lanes All. A Gantt that
 * two devices left open under it closes too: the Node is branches again.
 */
export function closeBoard(t: RawTopic): boolean {
  const gantt = setGantt(t, { open: false });
  const changed = setDisplay(t, { open: false }) || gantt;
  if (displayOf(t).grouping !== 'auto') return changed;
  const field = t[KANBAN_KEY];
  t[KANBAN_KEY] = { ...(field !== null && typeof field === 'object' && !Array.isArray(field) ? field : {}), grouping: 'auto' };
  return true;
}

/**
 * Is Node [t] of the map [root] shown in place as something that holds its whole branch (a board or a Gantt)? As the file
 * says; while it is Reference material it is drawn as branches, whatever the file keeps.
 */
export const isInPlaceView = (root: RawTopic, t: RawTopic): boolean => (displayOf(t).open || ganttOf(t).open) && canBeBoard(root, t);
