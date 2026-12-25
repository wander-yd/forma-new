// The Today page of the Tasks tab as it stands on the screen (docs/design/todoist-style.md §4, TD4): the sections with one
// row for each task. Plain DOM; what a press on it does is the tab's (src/taskstab.ts), which finds a row by its key.

import { button, part } from '../cards/dom';
import { priorityBadge, progressText, tagChips } from '../cards/badges';
import { drawTitle } from '../cards/title';
import { oneDay, whenLabel } from '../when';
import type { TaskRow, TodayPage } from './today';

export interface TasksLook {
  page: TodayPage;
  today: string;
  /** Files not read for the first time yet. */
  reading: number;
  /** Files that cannot be read, by name. */
  lost: readonly string[];
}

export interface TasksDone {
  /** Move to today, over all that is late. */
  move(): void;
  add(): void;
}

export const ROW = '[data-row]', TICK = '.ftd-tick';
/** The colour of a task that is in no main branch. */
const NO_BRANCH = '#929ba9';

function row(parent: HTMLElement, r: TaskRow, colours: readonly string[], late: boolean): void {
  const { task: t } = r;
  const el = part(parent, 'ftd-row');
  el.dataset.row = r.key;
  el.dataset.status = r.status;
  if (t.ticks) {
    const tick = button(el, '', () => {});
    tick.className = 'ftd-tick';
    tick.setAttribute('role', 'checkbox');
    tick.setAttribute('aria-checked', String(r.status === 'done'));
    tick.setAttribute('aria-label', t.title);
    part(tick, 'ftd-box').dataset.state = r.status;
  } else part(el, 'ftd-notick');
  const main = part(el, 'ftd-main');
  const title = part(main, 'ftd-title');
  title.tabIndex = 0;
  title.setAttribute('role', 'link');
  drawTitle(title, t.written ?? t.title, true);
  const under = part(main, 'ftd-under');
  part(under, 'ftd-dot').style.background = t.area >= 0 ? colours[t.area % colours.length] : NO_BRANCH;
  if (t.progress) part(under, 'ftd-progress', progressText(t.progress));
  part(under, 'ftd-where', r.where).title = [r.file, ...(t.path ? [t.path] : [])].join(' › ');
  tagChips(under, t.tags, 'ftd-tags');
  const side = part(el, 'ftd-side');
  if (r.pinned) part(side, 'fb-pin').title = 'In the Sprint';
  if (t.priority) priorityBadge(side, t.priority);
  if (r.time) {
    const time = part(side, 'fm-when', r.time.text);
    if (r.time.late) time.dataset.late = '';
    if (r.time.late && !late) time.title = 'Outside the time of the Node above';
  }
}

/** Draws [look] in [el], which is empty. */
export function drawTasks(el: HTMLElement, look: TasksLook, colours: readonly string[], done: TasksDone): void {
  const head = part(el, 'ftd-head');
  part(head, 'ftd-name', 'Today').setAttribute('role', 'heading');
  part(head, 'ftd-day', whenLabel(oneDay(look.today), look.today));
  if (look.reading > 0) part(el, 'ftd-note', `Reading ${look.reading} ${look.reading === 1 ? 'file' : 'files'}…`);
  const { overdue, today, week } = look.page;
  const section = (name: string, cls: string, rows: readonly TaskRow[]): HTMLElement | null => {
    if (rows.length === 0) return null;
    const box = part(el, `ftd-section ${cls}`);
    const top = part(box, 'ftd-sechead');
    part(top, 'ftd-secname', name).setAttribute('role', 'heading');
    // (One ticked just now is still there, and counts no more.)
    part(top, 'ftd-count', String(rows.filter((r) => r.status !== 'done').length));
    for (const r of rows) row(box, r, colours, cls === 'is-late');
    return top;
  };
  const late = section('Overdue', 'is-late', overdue);
  if (late && overdue.some((r) => r.status !== 'done')) button(late, 'Move to today', () => done.move()).className = 'ftd-move';
  section('Today', 'is-today', today);
  section('Any day this week', 'is-week', week);
  if (look.reading === 0 && overdue.length + today.length + week.length === 0) part(el, 'ftd-empty', 'Nothing for today.');
  button(el, 'Add task', () => done.add()).className = 'ftd-add';
  if (look.lost.length > 0) part(el, 'ftd-note', `Cannot be read: ${look.lost.join(', ')}. Its tasks are not shown.`);
}
