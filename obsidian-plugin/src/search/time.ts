// The Time filter (docs/design/todoist-style.md §4, TD6): Overdue, Today, This week and No time, by a Node's own time.
// The search box and the saved filters of the Tasks tab ask here, so the two never disagree. Pure calculation.

import type { Status } from '../board/model';
import { type When, daysOf, holds, periodAt, spanOf } from '../when';

export type TimeKey = 'overdue' | 'today' | 'week' | 'none';
export const TIME_KEYS: readonly TimeKey[] = ['overdue', 'today', 'week', 'none'];
export const TIME_TITLES: Record<TimeKey, string> = { overdue: 'Overdue', today: 'Today', week: 'This week', none: 'No time' };

/**
 * Does time [when] (null: none) with status [status] fit [key] on day [today]? Overdue: over and not done. Today: days
 * that have today. This week: a time inside this week, or days that reach into it (a month or more is not "this week").
 */
export function timeFits(when: When | null, key: TimeKey, today: string, status: Status | null): boolean {
  if (!when) return key === 'none';
  if (key === 'overdue') return status !== 'done' && daysOf(when).end < today;
  if (key === 'today') return !('in' in when) && when.start <= today && today <= when.end;
  if (key === 'week') {
    const week = spanOf(periodAt('week', today));
    return 'in' in when ? holds(week, daysOf(when)) : when.start <= week.end && when.end >= week.start;
  }
  return false;
}
