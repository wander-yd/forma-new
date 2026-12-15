// The phone's list of an in-place board (Kanban on a phone, P6, docs/design/phone-notes.md section 7): the cards one
// under the other, grouped by status, WIP first, Done folded; a board with lanes is one section per lane, each of which
// folds. This is the data; board/phoneboard.ts draws it and mapview/localboards.ts listens. Nothing here writes: a tick
// is the same status edit as a click on a subtask's dot.

import type { RawTopic } from '../xmind';
import { type Status, progressOf } from './model';
import { priorityOf } from './priority';
import type { Card, ObjectBoard } from './projection';

/** The order on a phone: what is being worked on first, then what waits, then what is done. */
export const PHONE_ORDER: readonly Status[] = ['wip', 'backlog', 'done'];
/** The id of the row of tasks directly under the board's Node (the same word as DIRECT in board/objectcards.ts, which a test keeps in step). */
export const DIRECT_SECTION = 'direct';

export interface PhoneBoardGroup {
  status: Status;
  cards: Card[];
  /** Are the cards drawn? Done is folded until it is opened. */
  shown: boolean;
}

export interface PhoneBoardSection {
  /** The lane Node's id, or DIRECT_SECTION. */
  id: string;
  /** The lane's name; empty for a board with no lanes (its cards need no heading). */
  title: string;
  /** The lane's Node, or null for the direct tasks. */
  area: RawTopic | null;
  done: number;
  total: number;
  /** The lane is folded: its cards are not drawn, its count stays. */
  folded: boolean;
  groups: PhoneBoardGroup[];
}

/** What is open on a phone's board, this session only: the lanes folded, and the sections whose Done is open. */
export interface PhoneState {
  folded: ReadonlySet<string>;
  doneOpen: ReadonlySet<string>;
}

/**
 * The sections of [board]: a lane each in map order, then Direct tasks; with no lanes one section with no title. A section with no
 * card is left out. [state]: what the person opened or folded.
 */
export function phoneSections(board: ObjectBoard, state: PhoneState): PhoneBoardSection[] {
  const lanes = board.lanes.length > 0;
  const section = (id: string, title: string, area: RawTopic | null, columns: ObjectBoard['direct']): PhoneBoardSection | null => {
    const total = columns.backlog.length + columns.wip.length + columns.done.length;
    if (total === 0) return null;
    const folded = lanes && state.folded.has(id);
    const groups = folded ? [] : PHONE_ORDER.filter((s) => columns[s].length > 0).map((s): PhoneBoardGroup => ({
      status: s, cards: columns[s], shown: s !== 'done' || state.doneOpen.has(id),
    }));
    return { id, title, area, done: columns.done.length, total, folded, groups };
  };
  const out: (PhoneBoardSection | null)[] = board.lanes.map((l) => section(l.area.id, l.area.title || 'Untitled', l.area, l.columns));
  out.push(section(DIRECT_SECTION, lanes ? 'Direct tasks' : '', null, board.direct));
  return out.filter((s): s is PhoneBoardSection => s !== null);
}

/** "WIP · 3"; Done carries ▸ (folded) or ▾ (open), the one group a tap folds or opens. */
export function groupTitle(g: PhoneBoardGroup): string {
  const name = g.status === 'wip' ? 'WIP' : g.status === 'backlog' ? 'Backlog' : 'Done';
  return `${name} · ${g.cards.length}` + (g.status === 'done' ? (g.shown ? ' ▾' : ' ▸') : '');
}

/**
 * The one small tag a card wears: its priority, else how many of its tasks are done, else (a subtask drawn as a card) the Node it
 * sits under, [parent]. A field the board's Display hides ([hidden]) is not the tag.
 */
export function boardTag(t: RawTopic, hidden: string[], parent: string | undefined): string | null {
  const priority = hidden.includes('priority') ? 0 : priorityOf(t);
  if (priority) return 'P' + priority;
  const progress = hidden.includes('progress') ? null : progressOf(t);
  if (progress) return `${progress.done}/${progress.total}`;
  return parent !== undefined ? '↳ ' + parent : null;
}
