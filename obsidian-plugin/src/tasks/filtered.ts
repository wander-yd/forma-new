// The No time page and a saved filter's page of the Tasks tab (docs/design/todoist-style.md §4, TD6): which tasks of all
// Forma files are on it, under which heading. A filter fits a task by the rules of the search box (search/match.ts
// fitsFilter). Only calculates.

import { type Status } from '../board/model';
import { type Chip, filterOf } from '../search/chips';
import { fitsFilter } from '../search/match';
import { timeFits } from '../search/time';
import { dayText, hoursLabel } from '../planner/levels';
import { daysOf, whenLabel } from '../when';
import { type Found, type Placed, type TaskFile, type TaskHours, type TaskRow, NO_HOUR, byHour, hoursFor, openSprintIds, openTasks, rowOf, rowsOf } from './today';

export interface ListSection { key: 'overdue' | 'today' | 'week' | 'later' | 'none' | 'done'; name: string; rows: TaskRow[] }

/** The status each task had before it was ticked here, by key: the row stays where it was until the page is left. */
export type Ticked = ReadonlyMap<string, Status>;

const HEADS: readonly (readonly [ListSection['key'], string])[] = [['overdue', 'Overdue'], ['today', 'Today'], ['week', 'This week'], ['later', 'Later'], ['none', 'No time'], ['done', 'Done']];

const byPriority = (a: Placed, b: Placed): number => (a.row.task.priority || 4) - (b.row.task.priority || 4)
  || Number(b.row.status === 'wip') - Number(a.row.status === 'wip') || a.order - b.order;
const byTime = (a: Placed, b: Placed): number => {
  const x = daysOf(a.when!).start, y = daysOf(b.when!).start;
  return x === y ? byPriority(a, b) : x < y ? -1 : 1;
};

/** Every task of every file, done ones too: worked out once, for all the lists and counts of one draw. */
export const everyTask = (files: readonly TaskFile[]): Found[] => [...openTasks(files, { has: () => true })];

/** What these lists can hold: not a note box (it is no task, though a Sprint may have it); a card folded into a note is one. */
const listed = ({ task }: Found): boolean => task.takes.status || task.note !== undefined;

/** No time: what has no time and a priority, or is WIP; not the done ones, but one ticked here. */
export function noTimeRows(files: readonly TaskFile[], ticked: Ticked, every: readonly Found[] = everyTask(files)): TaskRow[] {
  const open = openSprintIds(files), out: Placed[] = [];
  for (const found of every) {
    if (found.status === 'done' && !ticked.has(found.key)) continue;
    const t = found.task, status = ticked.get(found.key) ?? found.status;
    if (!listed(found) || t.when || !(t.priority > 0 || status === 'wip')) continue;
    out.push({ when: null, hour: NO_HOUR, order: out.length, row: rowOf(found, null, open) });
  }
  return rowsOf(out, byPriority);
}

/** The tasks that fit [chips] on day [today], done ones too unless a chip says otherwise. No chips: nothing. */
export function fitting(every: readonly Found[], today: string, ticked: Ticked, chips: readonly Chip[]): Found[] {
  if (chips.length === 0) return [];
  const filter = { ...filterOf([...chips]), today };
  return every.filter((found) => {
    const t = found.task;
    return listed(found) && fitsFilter({ keys: new Set(t.tags.map((x) => x.toLowerCase())), priority: t.priority, status: ticked.get(found.key) ?? found.status, when: t.when }, filter);
  });
}

/** [fitting], as the page of a filter has them. */
export function filterSections(files: readonly TaskFile[], today: string, hours: TaskHours, ticked: Ticked, chips: readonly Chip[], every: readonly Found[] = everyTask(files)): ListSection[] {
  const open = openSprintIds(files), hoursOfTask = hoursFor(files, hours);
  const lists = new Map<ListSection['key'], Placed[]>();
  let order = 0;
  for (const found of fitting(every, today, ticked, chips)) {
    const t = found.task, status = ticked.get(found.key) ?? found.status;
    const is = (k: 'overdue' | 'today' | 'week'): boolean => timeFits(t.when, k, today, status);
    const key: ListSection['key'] = status === 'done' ? 'done' : is('overdue') ? 'overdue' : is('today') ? 'today' : is('week') ? 'week' : t.when ? 'later' : 'none';
    const hour = key === 'today' ? hoursOfTask(found) : [];
    const said = hour.length > 0 ? { text: hoursLabel(hour), late: false }
      : !t.when || (key === 'today' && dayText(t.when) === null) ? null
        : { text: (key === 'today' && dayText(t.when)) || whenLabel(t.when, today), late: key === 'overdue' || t.late };
    let list = lists.get(key);
    if (!list) lists.set(key, (list = []));
    list.push({ when: t.when, hour: hour[0] ?? NO_HOUR, order: order++, row: rowOf(found, said, open) });
  }
  return HEADS.flatMap(([key, name]) => {
    const list = lists.get(key);
    if (!list) return [];
    const by = key === 'today' ? byHour : key === 'none' ? byPriority : key === 'done' ? (a: Placed, b: Placed) => a.order - b.order : byTime;
    return [{ key, name, rows: rowsOf(list, by) }];
  });
}
