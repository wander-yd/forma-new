// The Upcoming page of the Tasks tab (docs/design/todoist-style.md §4, TD5): one section for each day from today on, and
// before the days of a week, month, quarter or year what is for any day of it. The rules of a day are the Daywheel's, as
// on Today (today.ts); what was not done in time is on Today only. Each task stands here once: days that go on stand on
// their first day from today. Only calculates.

import { anyDayIn, dayText, hoursLabel, runsIn } from '../planner/levels';
import { type Level, type Span, type When, LEVELS, daysOf, levelOf, nextTo, oneDay, periodAt, spanOf, whenLabel } from '../when';
import { addDays } from '../core/days';
import { type Placed, type TaskFile, type TaskHours, type TaskRow, NO_HOUR, byHour, hoursFor, openSprintIds, openTasks, rowOf, rowsOf } from './today';

export interface UpcomingSection {
  /** The period it is of: a day, or a week, month, quarter or year for "any day of it". */
  key: string;
  level: Level;
  rows: TaskRow[];
}

/** How many days from today are drawn with nothing on them. */
export const FILLED_DAYS = 14;

/** Where a section stands: at its first day from today, a larger period before the smaller ones that begin with it. */
const place = (key: string, today: string): string => {
  const { start } = spanOf(key);
  return `${start > today ? start : today} ${LEVELS.indexOf(levelOf(key)!)}`;
};

/** The first week from [today]'s in which a Sprint of the days [s] runs and a card with time [when] is for any day of it. */
function sprintWeek(s: Span, when: When | null, today: string): string | null {
  const now = periodAt('week', today), first = periodAt('week', s.start);
  for (let week = spanOf(first).start > spanOf(now).start ? first : now; runsIn(s, week); week = nextTo(week, 1)) {
    if (anyDayIn(when, week)) return week;
  }
  return null;
}

/**
 * The page from day [today] on. [hoursOn]: the hours of a day that have a task; [also]: a day that is drawn even with
 * nothing on it. A task that is done is not on it, but one ticked here ([ticked], by key) stays.
 */
export function upcomingPage(files: readonly TaskFile[], today: string, hoursOn: (day: string) => TaskHours, ticked: { has(key: string): boolean }, also?: string): UpcomingSection[] {
  const open = openSprintIds(files);
  // A Sprint's days are those the card's own file says (a copy of a file has the same ids); else of the file that has it.
  const any = new Map<string, Span>(files.flatMap((f) => f.tasks.sprints.map((s) => [s.id, s] as const)));
  const own = new Map(files.map((f) => [f.path, new Map<string, Span>(f.tasks.sprints.map((s) => [s.id, s]))]));
  const sections = new Map<string, Placed[]>();
  for (let i = 0; i < FILLED_DAYS; i++) sections.set(addDays(today, i), []);
  if (also && also >= today) sections.set(also, []);
  const hoursByDay = new Map<string, ReturnType<typeof hoursFor>>();
  const hoursOfDay = (day: string): ReturnType<typeof hoursFor> => {
    let have = hoursByDay.get(day);
    if (!have) hoursByDay.set(day, (have = hoursFor(files, hoursOn(day))));
    return have;
  };
  let order = 0;
  for (const found of openTasks(files, ticked)) {
    const t = found.task, when = t.when;
    // What is over is Today's (Overdue).
    if (when && daysOf(when).end < today) continue;
    const sprint = t.card && t.pin !== null ? own.get(found.path)!.get(t.pin) ?? any.get(t.pin) : undefined;
    const key = (sprint && sprintWeek(sprint, when, today))
      ?? (!when ? null : 'in' in when ? when.in : when.start > today ? when.start : today);
    if (!key) continue;
    const level = levelOf(key)!;
    const hour = level === 'day' ? hoursOfDay(key)(found) : [];
    // The head of its section says the day or the period: a row says only what the head does not.
    const other = !!when && (level === 'day' ? dayText(when) !== null : !('in' in when) || when.in !== key);
    const said = hour.length > 0 ? { text: hoursLabel(hour), late: false }
      : when && (other || t.late) ? { text: (level === 'day' && dayText(when)) || whenLabel(when, today), late: t.late } : null;
    let list = sections.get(key);
    if (!list) sections.set(key, (list = []));
    list.push({ when, hour: hour[0] ?? NO_HOUR, order: order++, row: rowOf(found, said, open) });
  }
  return [...sections.keys()].sort((a, b) => (place(a, today) < place(b, today) ? -1 : 1))
    .map((key) => ({ key, level: levelOf(key)!, rows: rowsOf(sections.get(key)!, byHour) }));
}

/** The time a Node gets on section [key]: that day, or some time in that period. */
export const timeOfSection = (key: string): When => (levelOf(key) === 'day' ? oneDay(key) : { in: key });
