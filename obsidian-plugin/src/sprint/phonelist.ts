// The phone's list of a Sprint (Sprint module M5, docs/design/phone-notes.md section 7): the cards one under the other,
// grouped by status, WIP first, Done folded. This is the data; src/cards/phonecard.ts draws a card and
// src/mapview/sprintboxes.ts the box. Nothing here writes: a tick is the same status edit as a drag between columns.

import { type Status } from '../board/model';
import type { SprintCard, SprintColumns } from './cards';

/** The order on a phone: what is being worked on first, then what waits, then what is done. */
export const PHONE_ORDER: readonly Status[] = ['wip', 'backlog', 'done'];
const NAMES: Record<Status, string> = { wip: 'WIP', backlog: 'Backlog', done: 'Done' };

export interface PhoneGroup {
  status: Status;
  cards: SprintCard[];
  /** Are the cards drawn? Done is folded until it is opened. */
  shown: boolean;
}

/** The groups of a Sprint's columns that have a card, in phone order; [doneOpen]: Done shows its cards. */
export function phoneGroups(columns: SprintColumns, doneOpen: boolean): PhoneGroup[] {
  return PHONE_ORDER.filter((s) => columns[s].length > 0).map((s) => ({ status: s, cards: columns[s], shown: s !== 'done' || doneOpen }));
}

/** "WIP · 3"; Done carries ▸ (folded) or ▾ (open), the one group a tap folds or opens. */
export function groupTitle(g: PhoneGroup): string {
  return `${NAMES[g.status]} · ${g.cards.length}` + (g.status === 'done' ? (g.shown ? ' ▾' : ' ▸') : '');
}

/** The one small tag a card wears: its priority (unless the box's Display leaves Priority off), else how many times it was carried, else the branch it lives in. */
export function phoneTag(c: SprintCard, showPriority = true): string {
  if (c.priority && showPriority) return 'P' + c.priority;
  if (c.carried > 0) return `carried ${c.carried}×`;
  return c.path.split(' › ')[0];
}

/** What a tick on a card of status [s] does: not done becomes Done, Done goes back to Backlog (the status before is not kept). */
export function tickedStatus(s: Status): Status {
  return s === 'done' ? 'backlog' : 'done';
}

/** The width of a Sprint box on a phone, in map px: a phone's width at 100%, so one card is one row. */
export const PHONE_WIDTH = 360;
/** The side margin and the room above the box when the view goes to it (the undo buttons sit at the top left). */
const MARGIN = 8, TOP = 56;

/** Where the view goes to show a Sprint box [box] (map px) with its width filling a view [viewW] px wide: its top-left corner at the top. */
export function phonePan(box: { x: number; y: number; w: number }, viewW: number): { tx: number; ty: number; scale: number } {
  const scale = Math.max(0.1, (viewW - 2 * MARGIN) / box.w);
  return { scale, tx: MARGIN - box.x * scale, ty: TOP - box.y * scale };
}
