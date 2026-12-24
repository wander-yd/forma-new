// What a drag in a Gantt makes of a Node's time (docs/design/planner-levels.md section 7, G2). A solid bar moves by whole days
// and keeps its length, or one end of it moves. A striped one ("some time in Q3") goes to the period the mouse is in, of the
// same level; one end of it dragged makes it exact days. A row with no bar gets the days the mouse went over. Days are counted
// as the time axis counts them (axis.ts). Only calculates.
import { type When, daysOf, levelOf, periodAt } from '../when';
import { addDays } from '../core/days';
import { dayAt } from './axis';

/** What the mouse has hold of: a bar's middle, its start or its end, or the empty time of a row that has no bar. */
export type Grip = 'move' | 'start' | 'end' | 'draw';

/**
 * The time of a Node that has [was], when the mouse that took hold of [grip] on day [from] of the axis is on day [to] now
 * (both with a part of a day).
 */
export function dragged(was: When | null, grip: Grip, from: number, to: number): When | null {
  if (grip === 'draw') return { start: dayAt(Math.min(from, to)), end: dayAt(Math.max(from, to)) };
  if (!was) return null;
  const n = Math.round(to - from), { start, end } = daysOf(was);
  if (grip === 'move') return 'in' in was ? { in: periodAt(levelOf(was.in)!, dayAt(to)) } : { start: addDays(start, n), end: addDays(end, n) };
  if (n === 0) return was;
  // An end stops at the other one: a bar is one day at least.
  if (grip === 'start') { const day = addDays(start, n); return { start: day < end ? day : end, end }; }
  const day = addDays(end, n);
  return { start, end: day > start ? day : start };
}
