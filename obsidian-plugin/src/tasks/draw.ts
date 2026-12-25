// The Tasks tab's pages as they stand on the screen (docs/design/todoist-style.md §4, TD4 to TD6): the list of pages,
// Today's sections, Upcoming's days, No time and a saved filter's list, with one row for each task. Plain DOM; what a press on it does is the tab's
// (src/taskstab.ts), which finds a row by its key and a section by its period.

import { button, part } from '../cards/dom';
import { priorityBadge, progressText, tagChips } from '../cards/badges';
import { drawTitle } from '../cards/title';
import { type When, daysLabel, oneDay, periodAt, periodLabel, spanOf, whenLabel } from '../when';
import { WEEKDAYS, addDays } from '../core/days';
import type { TaskRow, TodayPage } from './today';
import { type UpcomingSection, timeOfSection } from './upcoming';
import type { ListSection } from './filtered';
import type { SavedFilter } from './filters';
import { chipText } from '../search/chips';

export interface TasksLook {
  page: TodayPage;
  today: string;
  /** Files not read for the first time yet. */
  reading: number;
  /** Files that cannot be read, by name. */
  lost: readonly string[];
}

export interface UpcomingLook {
  sections: UpcomingSection[];
  today: string;
  reading: number;
  lost: readonly string[];
}

/** No time or a saved filter. */
export interface ListLook {
  name: string;
  /** The filter's chips in words; null on No time. */
  chips: readonly string[] | null;
  sections: ListSection[];
  today: string;
  reading: number;
  lost: readonly string[];
}

export const listLook = (filter: SavedFilter | null, sections: ListSection[], rest: { today: string; reading: number; lost: readonly string[] }): ListLook =>
  ({ name: filter?.name ?? 'No time', chips: filter ? filter.chips.map(chipText) : null, sections, ...rest });

export interface TasksDone {
  /** Move to today, over all that is late. */
  move(): void;
  /** Quick capture, with time [when] filled in. */
  add(when?: When): void;
  /** Upcoming goes to day [day] (today, a day of the strip, or one a week on or back). */
  go(day: string): void;
  /** The chips of the filter on screen are to be changed. */
  edit(): void;
  /** The menu of the filter on screen, at a point of the screen. */
  more(at: { x: number; y: number }): void;
}

/** The pages of the tab, in the order of their list; the saved filters stand under them. */
export const PAGES = [['today', 'Today'], ['upcoming', 'Upcoming'], ['none', 'No time']] as const;
export type Page = (typeof PAGES)[number][0] | `filter:${string}`;

export const filterPage = (id: string): Page => `filter:${id}`;
export const filterId = (page: Page): string | null => (page.startsWith('filter:') ? page.slice(7) : null);

/** The list of pages: at the left, on a phone a row on top. */
export function drawPages(el: HTMLElement, filters: readonly SavedFilter[], done: { show(page: Page): void; newFilter(): void }): void {
  el.replaceChildren();
  const one = (page: Page, name: string): void => {
    const b = button(el, '', () => done.show(page));
    b.className = 'ftd-page';
    b.dataset.page = page;
    part(b, 'ftd-pagename', name);
    part(b, 'ftd-count');
  };
  for (const [page, name] of PAGES) one(page, name);
  const head = part(el, 'ftd-filtershead');
  part(head, 'ftd-filtersname', 'Filters');
  const add = button(head, '+', () => done.newFilter());
  add.className = 'ftd-newfilter';
  add.setAttribute('aria-label', 'New filter');
  for (const f of filters) one(filterPage(f.id), f.name);
}

/** Marks the page on screen and writes how many tasks that are not done each page has beside it. */
export function markPages(el: HTMLElement, page: Page, counts: ReadonlyMap<Page, number>): void {
  for (const b of el.querySelectorAll<HTMLElement>('.ftd-page')) {
    const on = b.dataset.page === page, count = counts.get(b.dataset.page as Page) ?? 0;
    b.toggleAttribute('data-on', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
    b.querySelector('.ftd-count')!.textContent = count > 0 ? String(count) : '';
  }
}

export const ROW = '[data-row]', TICK = '.ftd-tick';
/** The colour of a task that is in no main branch. */
const NO_BRANCH = '#929ba9';

function notes(el: HTMLElement, look: { reading: number; lost: readonly string[] }): void {
  if (look.reading > 0) part(el, 'ftd-note', `Reading ${look.reading} ${look.reading === 1 ? 'file' : 'files'}…`);
  if (look.lost.length > 0) part(el, 'ftd-note', `Cannot be read: ${look.lost.join(', ')}. Its tasks are not shown.`);
}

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
  if (r.progress) part(under, 'ftd-progress', progressText(r.progress));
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
  notes(el, { reading: look.reading, lost: [] });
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
  button(el, 'Add task', () => done.add(oneDay(look.today))).className = 'ftd-add';
  notes(el, { reading: 0, lost: look.lost });
}

/** The Monday of the week day [day] is in. */
export const weekStart = (day: string): string => spanOf(periodAt('week', day)).start;

/** The strip over Upcoming, of the week of day [shown]: its month, ‹ Today ›, and its seven days (those gone by are grey). */
export function drawStrip(top: HTMLElement, shown: string, today: string, done: TasksDone): void {
  const monday = weekStart(shown), first = weekStart(today);
  // (A week is of the month of its Thursday; the year is said when it is not today's.)
  top.querySelector('.ftd-month')!.textContent = whenLabel({ in: periodAt('month', monday) }, today);
  const nav = top.querySelector<HTMLElement>('.ftd-weeknav')!, strip = top.querySelector<HTMLElement>('.ftd-week')!;
  nav.replaceChildren();
  const back = button(nav, '‹', () => done.go(monday > addDays(first, 7) ? addDays(monday, -7) : today));
  back.setAttribute('aria-label', 'Week before');
  back.disabled = monday <= first;
  button(nav, 'Today', () => done.go(today)).className = 'ftd-now';
  button(nav, '›', () => done.go(addDays(monday, 7))).setAttribute('aria-label', 'Next week');
  strip.replaceChildren();
  WEEKDAYS.forEach((name, i) => {
    const day = addDays(monday, i);
    const b = button(strip, '', () => done.go(day));
    b.className = 'ftd-wday';
    b.setAttribute('aria-label', whenLabel(oneDay(day), today));
    part(b, 'ftd-wname', name);
    part(b, 'ftd-wnum', String(+day.slice(8)));
    if (day === today) b.dataset.today = '';
    if (day < today) b.disabled = true;
    else b.dataset.period = day; // (a row can be let go on it)
  });
}

/** The words over a section of Upcoming. */
function headOf({ key, level }: UpcomingSection, today: string): { name: string; sub: string } {
  if (level === 'day') {
    // Its month is said where it is not today's.
    const name = key.slice(0, 7) === today.slice(0, 7) ? periodLabel(key) : whenLabel(oneDay(key), today);
    return { name, sub: key === today ? 'Today' : key === addDays(today, 1) ? 'Tomorrow' : '' };
  }
  const name = `${level === 'week' ? 'Any day' : 'Any time'} in ${whenLabel({ in: key }, today)}`;
  return { name, sub: level === 'week' ? daysLabel(key) : '' };
}

/** Draws [look] in [el], which is empty; [shown]: the day whose week the strip has. */
export function drawUpcoming(el: HTMLElement, look: UpcomingLook, shown: string, colours: readonly string[], done: TasksDone): void {
  const top = part(el, 'ftd-top');
  const head = part(top, 'ftd-head');
  part(head, 'ftd-name', 'Upcoming').setAttribute('role', 'heading');
  part(head, 'ftd-day ftd-month');
  part(head, 'ftd-weeknav');
  part(top, 'ftd-week');
  drawStrip(top, shown, look.today, done);
  notes(el, look);
  for (const section of look.sections) {
    const box = part(el, `ftd-section is-${section.level}`);
    box.dataset.period = section.key;
    const bar = part(box, 'ftd-sechead');
    const { name, sub } = headOf(section, look.today);
    part(bar, 'ftd-secname', name).setAttribute('role', 'heading');
    if (sub) part(bar, 'ftd-secsub', sub);
    const add = (): void => done.add(timeOfSection(section.key));
    for (const r of section.rows) row(box, r, colours, false);
    if (section.rows.length === 0) button(box, 'Add task', add).className = 'ftd-add';
    else {
      const plus = button(bar, '+', add);
      plus.className = 'ftd-secadd';
      plus.setAttribute('aria-label', `Add task, ${name}`);
    }
  }
  // Room to bring the last day to the top.
  part(el, 'ftd-end');
}

/** Draws No time or a filter's list in [el], which is empty. */
export function drawList(el: HTMLElement, look: ListLook, colours: readonly string[], done: TasksDone): void {
  const head = part(el, 'ftd-head');
  part(head, 'ftd-name', look.name).setAttribute('role', 'heading');
  if (look.chips) {
    const more = button(head, '⋯', () => {});
    more.className = 'ftd-more';
    more.setAttribute('aria-label', 'Filter menu');
    more.addEventListener('click', () => { const b = more.getBoundingClientRect(); done.more({ x: b.left, y: b.bottom }); });
    const chips = part(el, 'ftd-chips');
    for (const words of look.chips) button(chips, words, () => done.edit()).className = 'ftd-chip';
    if (look.chips.length === 0) button(chips, 'Choose chips', () => done.edit()).className = 'ftd-chip';
  }
  notes(el, { reading: look.reading, lost: [] });
  for (const section of look.sections) {
    if (section.rows.length === 0) continue;
    const box = part(el, `ftd-section is-${section.key === 'overdue' ? 'late' : section.key}`);
    // (No time is one list: its head would only say the page's name again.)
    if (look.chips) {
      const top = part(box, 'ftd-sechead');
      part(top, 'ftd-secname', section.name).setAttribute('role', 'heading');
      part(top, 'ftd-count', String(section.rows.filter((r) => r.status !== 'done').length));
    }
    for (const r of section.rows) row(box, r, colours, section.key === 'overdue');
  }
  if (look.reading === 0 && look.sections.every((s) => s.rows.length === 0)) part(el, 'ftd-empty', look.chips ? 'Nothing fits this filter.' : 'Nothing here: no task with a priority or WIP is without a time.');
  if (!look.chips) button(el, 'Add task', () => done.add()).className = 'ftd-add';
  notes(el, { reading: 0, lost: look.lost });
}
