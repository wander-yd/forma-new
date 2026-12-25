// The Today page of the Tasks tab (docs/design/todoist-style.md §4, TD4): what was not done in time, what is for today, and
// what can be done any day of this week, over the tasks of every Forma file (read.ts). Which task is of a day is the
// Daywheel's rule (planner/levels.ts dayList, missed, runsIn, anyDayIn), so the two never disagree. Only calculates.

import type { Status } from '../board/model';
import { anyDayIn, dayList, dayText, hoursLabel, missed, runsIn } from '../planner/levels';
import { type When, daysOf, periodAt, whenLabel } from '../when';
import type { TimeMark } from '../whenmarks';
import { fileLabel } from '../door';
import type { FileTasks, Task } from './read';

/** The tasks of one Forma file. */
export interface TaskFile { path: string; tasks: FileTasks }

/** A task as its row says it. */
export interface TaskRow {
  /** File and Node: a copied file has the same ids. */
  key: string;
  file: string;
  task: Task;
  /** What it shows: a door has the status of its file's tasks. */
  status: Status;
  /** Where it lives: "Thesis › Methods". */
  where: string;
  /** Its hours today, or its time where the list does not say it. */
  time: TimeMark | null;
  /** It is in a Sprint that has not ended. */
  pinned: boolean;
}

export interface TodayPage { overdue: TaskRow[]; today: TaskRow[]; week: TaskRow[] }

/** The hours of today that have a task: the Node, and its hours in order. */
export type TaskHours = ReadonlyMap<string, { file: string; hours: readonly number[] }>;

export const taskKey = (file: string, id: string): string => `${file}\n${id}`;

/** The hours of a day (planner/model.ts, joined with the next) that have a task, by Node; [from]: when the day begins (06:00 with ☀ / ☾). */
export function hoursOf(hours: readonly { hour: number; node?: { file: string; id: string } }[], from: number): Map<string, { file: string; hours: number[] }> {
  const out = new Map<string, { file: string; hours: number[] }>();
  for (const { hour, node } of [...hours].sort((a, b) => a.hour - b.hour)) {
    if (!node || hour < from || hour >= from + 24) continue;
    const have = out.get(node.id);
    if (have) have.hours.push(hour);
    else out.set(node.id, { file: node.file, hours: [hour] });
  }
  return out;
}

/** The status task [t] shows: a door that has none by hand has that of its file's tasks (board/model.ts, LV4e). */
function statusOf(t: Task, files: ReadonlyMap<string, FileTasks>): Status {
  if (!t.door) return t.status;
  const to = files.get(t.door.file)?.top;
  return t.door.hand ?? (to?.id === t.door.id ? to.status : null) ?? t.status;
}

interface Placed { row: TaskRow; when: When | null; hour: number; order: number }

const priority = (p: Placed): number => p.row.task.priority || 4;
/** What was to be done first, then what lasts longest, then the priority, as a page of the Daywheel has it. */
const byTime = (a: Placed, b: Placed): number => {
  const x = daysOf(a.when!), y = daysOf(b.when!);
  if (x.start !== y.start) return x.start < y.start ? -1 : 1;
  if (x.end !== y.end) return x.end > y.end ? -1 : 1;
  return priority(a) - priority(b) || a.order - b.order;
};
/** The ones with an hour first, in the order of the hours; the others by priority. */
const byHour = (a: Placed, b: Placed): number => (a.hour === b.hour ? priority(a) - priority(b) || a.order - b.order : a.hour - b.hour);
const NO_HOUR = 99;

/**
 * The page of day [today]. A task that is done is not on it, but one ticked here ([ticked], by key) stays where it was
 * until the page is left.
 */
export function todayPage(files: readonly TaskFile[], today: string, hours: TaskHours, ticked: { has(key: string): boolean }): TodayPage {
  const week = periodAt('week', today);
  const byPath = new Map(files.map((f) => [f.path, f.tasks]));
  const open = new Set<string>(), running = new Set<string>();
  for (const f of files) for (const s of f.tasks.sprints) { open.add(s.id); if (runsIn(s, week)) running.add(s.id); }
  const overdue: Placed[] = [], own: Placed[] = [], any: Placed[] = [];
  let order = 0;
  for (const { path, tasks } of files) for (const t of tasks.tasks) {
    const key = taskKey(path, t.id), status = statusOf(t, byPath);
    if (status === 'done' && !ticked.has(key)) continue;
    const list = t.when && dayList(t.when, today);
    // (One folded into a note is no Node: its time cannot be changed from here, so it is not said to be late.)
    const to = t.when && !t.note && missed(t.when, today, today) ? overdue
      : list === 'own' ? own
        : list === 'week' || (t.card && t.pin !== null && running.has(t.pin) && anyDayIn(t.when, week)) ? any : null;
    if (!to) continue;
    // The file an hour names may have been moved since; one that is there is the file meant (a copy has the same ids).
    const at = hours.get(t.id), hour = at && (at.file === path || !byPath.has(at.file)) ? at.hours : [];
    const said = to === overdue ? { text: whenLabel(t.when!, today), late: true }
      : hour.length > 0 ? { text: hoursLabel(hour), late: false }
        : t.when && (to === any || t.late || dayText(t.when) !== null) ? { text: (to === own && dayText(t.when)) || whenLabel(t.when, today), late: t.late } : null;
    to.push({
      when: t.when, hour: hour[0] ?? NO_HOUR, order: order++,
      row: { key, file: path, task: t, status, where: [fileLabel(path), ...(t.path ? [t.path] : [])].join(' › '), time: said, pinned: t.pin !== null && open.has(t.pin) },
    });
  }
  const rows = (list: Placed[], by: (a: Placed, b: Placed) => number): TaskRow[] => list.sort(by).map((p) => p.row);
  return { overdue: rows(overdue, byTime), today: rows(own, byHour), week: rows(any, byHour) };
}
