// What a task's time becomes when its card is let go on a column of the time levels (docs/design/planner-levels.md §3,
// rule 6, step B3), and when one whose time is over is brought to the page of now (rule 5). Only calculates: the caller
// writes the times.

import { type RawTopic, MANY_IDS, findTopic, indexTopics } from '../xmind';
import { type When, columnOf, levelOf, oneDay, parentOf, periodAt, sameWhen, spanOf, whenOf } from '../when';
import { addDays, daysBetween } from '../core/days';
import { takesWhen } from '../whenmarks';

/** Exact days from a start to a later end: they keep how long they are, whatever moves them. */
const lasts = (when: When | null): when is { start: string; end: string } => when !== null && !('in' in when) && when.start !== when.end;

/**
 * The time [when] in column [column] (a period; [any]: it is the page's "Any time in …"). No time, some time in a period or
 * one day becomes the time of the column. Days with an end move as a whole and stay as long: to the same place in the
 * column's week, month or quarter, so a Tuesday stays a Tuesday. "Any time in …" would lose their deadline: null, not taken.
 */
export function movedTo(when: When | null, column: string, any: boolean): When | null {
  const level = levelOf(column)!;
  if (!lasts(when)) return level === 'day' ? oneDay(column) : { in: column };
  if (any) return null;
  const { start, end } = spanOf(column);
  let first = addDays(start, daysBetween(spanOf(periodAt(level, when.start)).start, when.start));
  while (first > end) first = addDays(first, -7); // (the fifth week of a month, in one of four)
  return { start: first, end: addDays(first, daysBetween(when.start, when.end)) };
}

/** A bar of days that go on, taken hold of on [day]. */
export interface Grabbed { id: string; day: string }

/** Days that go on, [n] days later (earlier when negative), as long as they were. */
const shifted = (when: { start: string; end: string }, n: number): When => {
  const start = addDays(when.start, n);
  return { start, end: addDays(start, daysBetween(when.start, when.end)) };
};

/**
 * The part [to] of a page's column that [when] stands in, for a card in column [column] (a year's wheel has the months of
 * its quarters): that part, or the column when it is in another of its parts or says none.
 */
export const partOf = (when: When | null, column: string | undefined, to: string): string | undefined =>
  (column !== undefined && when && parentOf(to) === column && columnOf(when, column) === to ? to : column);

/** The time of something not done in time, brought to the page [page], which holds [today]: any time in it; days with an end start today. */
export function broughtTo(when: When, page: string, today: string): When {
  return movedTo(when, page, true) ?? movedTo(when, today, false)!;
}

/**
 * The times of the Nodes [ids] of the tree under [root] once they are let go on [column]; [standsIn] says the column a
 * Node stands in now, and one that is there already stays as it is (in [column] itself, or in that part of its column). Null when nothing would change, or when one of them
 * cannot go there (it takes no time; see movedTo): then none goes, as on a board.
 * [grabbed]: the Node whose bar on a calendar was taken hold of on a day (not always its first): days that go on move by
 * as far as that day is carried.
 */
export function movesTo(root: RawTopic, ids: readonly string[], column: string, any: boolean, standsIn: (id: string) => string | undefined, grabbed?: Grabbed | null): Map<string, When> | null {
  const index = ids.length > MANY_IDS ? indexTopics(root) : undefined;
  const out = new Map<string, When>();
  for (const id of ids) {
    const t = (index ? index.topics.get(id) : findTopic(root, id)) ?? null;
    if (!takesWhen(root, t, index)) return null;
    const was = whenOf(t);
    if (partOf(was, standsIn(id), column) === column) continue;
    const now = grabbed?.id === id && lasts(was) && levelOf(column) === 'day' ? shifted(was, daysBetween(grabbed.day, column)) : movedTo(was, column, any);
    if (!now) return null;
    if (!sameWhen(was, now)) out.set(id, now);
  }
  return out.size > 0 ? out : null;
}

/**
 * Node [id] of the tree under [root] put into an hour of [day] (step B5): [time] is the time it gets with it, the same as a
 * drop on the day gives; null when it keeps its own, which covers the day already. Null altogether: it takes no time, so
 * it is no task for an hour.
 */
export function hourPut(root: RawTopic, id: string, day: string): { time: When | null; was: When | null } | null {
  const t = findTopic(root, id);
  if (!takesWhen(root, t)) return null;
  const was = whenOf(t);
  if (was && !('in' in was) && was.start <= day && day <= was.end) return { time: null, was };
  return { time: movedTo(was, day, false), was };
}
