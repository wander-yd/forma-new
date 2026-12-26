// Draws the Calendar look of a month (calendar.ts) for levelscreen.ts: what has no day above, then a row for each week.
// Each place a card can be let go carries data-col (the day or week it gets), as a column does; data-any: a place for
// some time in it. What the cards are and what a press does are the caller's.

import { WEEKDAYS } from '../core/days';
import { part } from '../cards/dom';
import type { CalendarPage } from './calendar';
import type { LevelCard } from './levels';

export interface CalendarHooks {
  /** Draws [card] in [parent]. */
  card(parent: HTMLElement, card: LevelCard): void;
  /** A button that goes to period [key] (a day or a week). */
  into(parent: HTMLElement, label: string, key: string): HTMLButtonElement;
}

/** The height of a line of a cell (styles.css: a card is 20 px with 2 px under it), and of the day's number over them. */
const LINE = 22, HEAD = 22;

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
