// Draws the Calendar look of a month (calendar.ts) for levelscreen.ts: what has no day above, then a row for each week.
// Each place a card can be let go carries data-col (the day or week it gets), as a column does; data-any: a place for
// some time in it. What the cards are and what a press does are the caller's.
//
// Where a cell is too small for names (a phone, the Daywheel tab, a narrow box: drawDots), a day has dots, and the day
// pressed is listed under the calendar with its whole cards.

import { WEEKDAYS, daysBetween, mondayOf } from '../core/days';
import { button, part } from '../cards/dom';
import type { CalendarDay, CalendarPage } from './calendar';
import type { LevelCard } from './levels';

export interface CalendarHooks {
  /** Draws [card] in [parent]. */
  card(parent: HTMLElement, card: LevelCard): void;
  /** A button that goes to period [key] (a day or a week). */
  into(parent: HTMLElement, label: string, key: string): HTMLButtonElement;
}

export interface DotHooks extends CalendarHooks {
  /** Day [day] was pressed: it is the one listed. */
  pick(day: string): void;
}

/** So many dots stand in a day; with more, one fewer and a "+". */
const DOTS = 4;

/** The height of a line of a cell (styles.css: a card is 20 px with 2 px under it), and of the day's number over them. */
const LINE = 22, HEAD = 22;
/** In a small calendar: where the lines of days that go on start, under the number, and how far apart they are. */
const NUMBER = 24, BAR = 5;

export function drawCalendar(parent: HTMLElement, page: CalendarPage, hooks: CalendarHooks): void {
  const root = part(parent, 'fpl-cal');
  const any = part(root, 'fpl-calany');
  any.dataset.list = 'cal-any';
  for (const g of page.groups) {
    const box = part(any, 'fpl-calgroup');
    box.dataset.col = g.key;
    box.dataset.any = '';
    part(box, 'fpl-calgroupname', g.name);
    for (const c of g.cards) hooks.card(box, c);
  }
  const names = part(root, 'fpl-calnames');
  for (const name of ['', ...WEEKDAYS]) part(names, 'fpl-calname', name);
  const weeks = part(root, 'fpl-calweeks');
  weeks.dataset.list = 'cal-weeks';
  for (const w of page.weeks) {
    const row = part(weeks, 'fpl-calweek');
    const label = hooks.into(row, w.name, w.key);
    label.classList.add('fpl-calwk');
    if (w.out) label.classList.add('is-out');
    label.dataset.col = w.key;
    label.dataset.any = '';
    w.days.forEach((d, i) => {
      const cell = part(row, 'fpl-calday');
      cell.style.setProperty('grid-column', String(i + 2));
      cell.dataset.col = d.day;
      if (d.current) cell.dataset.current = '';
      if (d.out) cell.dataset.out = '';
      hooks.into(cell, d.name, d.day).classList.add('fpl-calnum');
      // (The bars of these days lie over this gap.)
      if (d.lines) part(cell, 'fpl-calgap').style.height = `${d.lines * LINE - 2}px`;
      for (const c of d.cards) hooks.card(cell, c);
      if (d.more) hooks.into(cell, `+ ${d.more} more`, d.day).classList.add('fpl-calmore');
    });
    for (const b of w.bars) {
      const bar = part(row, 'fpl-calbar');
      bar.style.setProperty('grid-column', `${b.from + 2} / ${b.to + 3}`);
      bar.style.marginTop = `${HEAD + b.line * LINE}px`;
      if (b.before) bar.dataset.before = '';
      if (b.after) bar.dataset.after = '';
      hooks.card(bar, b.card);
    }
  }
}

const dayLabel = (day: string): string => `${WEEKDAYS[daysBetween(mondayOf(day), day)]} ${+day.slice(8)}`;

/**
 * The calendar with a dot for a task and a thin line for days that go on; under it the day [picked], a day of the page,
 * with all its tasks, then what has no day. [drags]: cards can be let go here, so the month is a place also while empty.
 */
export function drawDots(parent: HTMLElement, page: CalendarPage, picked: string, hooks: DotHooks, drags: boolean): void {
  const root = part(parent, 'fpl-dots');
  root.dataset.list = 'cal-dots';
  const grid = part(root, 'fpl-dotgrid');
  const names = part(grid, 'fpl-dotnames');
  for (const name of ['', ...WEEKDAYS]) part(names, 'fpl-dotname', name.slice(0, 1));
  let listed: CalendarDay | null = null;
  for (const w of page.weeks) {
    const row = part(grid, 'fpl-dotweek');
    const label = hooks.into(row, w.name, w.key);
    label.classList.add('fpl-dotwk');
    if (w.out) label.classList.add('is-out');
    label.dataset.col = w.key;
    label.dataset.any = '';
    w.days.forEach((d, i) => {
      const cell = button(row, '', () => { cell.blur(); hooks.pick(d.day); });
      cell.className = 'fpl-dotday';
      cell.style.setProperty('grid-column', String(i + 2));
      cell.dataset.col = d.day;
      if (d.current) cell.dataset.current = '';
      if (d.out) cell.dataset.out = '';
      cell.setAttribute('aria-pressed', String(d.day === picked));
      cell.setAttribute('aria-label', `${dayLabel(d.day)}, ${d.all.length} ${d.all.length === 1 ? 'task' : 'tasks'}`);
      if (d.day === picked) listed = d;
      part(cell, 'fpl-dotnum', String(+d.day.slice(8)));
      const dots = part(cell, 'fpl-dotrow');
      // (Days that go on have their line; one with no line left counts in the "+".)
      const hidden = d.all.length - d.own.length - w.bars.filter((b) => b.from <= i && i <= b.to).length;
      const shown = d.own.length + hidden <= DOTS && hidden === 0 ? d.own.length : Math.min(d.own.length, DOTS - 1);
      for (const c of d.own.slice(0, shown)) {
        const dot = part(dots, 'fpl-dot');
        if (c.card.status === 'done') dot.dataset.done = '';
        if (c.time?.late) dot.dataset.late = '';
      }
      if (d.own.length - shown + hidden > 0) part(dots, 'fpl-dotmore', '+');
    });
    for (const b of w.bars) {
      const bar = part(row, 'fpl-dotbar');
      bar.style.setProperty('grid-column', `${b.from + 2} / ${b.to + 3}`);
      bar.style.marginTop = `${NUMBER + b.line * BAR}px`;
      if (b.before) bar.dataset.before = '';
      if (b.after) bar.dataset.after = '';
      if (b.card.card.status === 'done') bar.dataset.done = '';
    }
  }
  const day = listed as CalendarDay | null;
  if (day) {
    hooks.into(root, `${dayLabel(day.day)} ›`, day.day).classList.add('fpl-dayhead');
    const list = part(root, 'fpl-daylist');
    list.dataset.day = day.day;
    for (const c of day.all) hooks.card(list, c);
    if (day.all.length === 0) part(list, 'fpl-daynone', 'Nothing on this day.');
  }
  // (The first group is the month's.)
  for (const g of page.groups.filter((x, i) => x.cards.length > 0 || (drags && i === 0))) {
    const box = part(root, 'fpl-daygroup');
    box.dataset.col = g.key;
    box.dataset.any = '';
    part(box, 'fpl-calgroupname', g.name);
    for (const c of g.cards) hooks.card(box, c);
  }
}
