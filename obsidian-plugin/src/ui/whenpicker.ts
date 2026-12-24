// The window that picks a Node's time (docs/design/planner-levels.md §4, §5, step A2): the quick choices, then one period
// at a time along the path year › quarter › month › week › day, then exact days. A dialog on a desktop, a sheet from the
// bottom on a phone (screen/filing.ts makes either): this only draws into the element it is given and says what was picked.
// Which days make which week, month or quarter is src/when.ts.

import { type When, childrenOf, daysLabel, levelOf, nextTo, oneDay, parentOf, pathLabel, pathTo, periodAt, periodLabel, sameWhen, whenChoices } from '../when';

/** Something a phone's sheet shows above the picker, which may close the sheet (the hours of a day, planner B5). */
export type WhenExtra = (sheet: HTMLElement, close: () => void) => void;

export interface WhenPickerOptions {
  /** The time the picked Nodes have now; null when they have none or differ. */
  current: When | null;
  /** Do any of them have a time (No time is offered then)? */
  timed: boolean;
  today: string;
  /** A time, or null for No time. The caller closes the window. */
  pick(when: When | null): void;
}

/** The period whose parts the path starts at: the one that holds what the Node has now, else this month. */
function startPage(current: When | null, today: string): string {
  if (!current) return periodAt('month', today);
  if (!('in' in current)) return periodAt('week', current.start);
  return levelOf(current.in) === 'year' ? current.in : parentOf(current.in)!;
}

export function drawWhenPicker(el: HTMLElement, o: WhenPickerOptions): void {
  const doc = el.ownerDocument;
  const make = <K extends keyof HTMLElementTagNameMap>(into: HTMLElement, tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] => {
    const e = into.appendChild(doc.createElement(tag));
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const button = (into: HTMLElement, cls: string, text: string, run: () => void): HTMLButtonElement => {
    const b = make(into, 'button', cls, text);
    b.type = 'button';
    b.addEventListener('click', (e) => { e.stopPropagation(); run(); });
    return b;
  };
  const choice = (b: HTMLElement, when: When): void => { b.setAttribute('aria-pressed', String(sameWhen(o.current, when))); };

  const root = make(el, 'div', 'fn-when-pick');
  const quick = make(root, 'div', 'fn-when-quick');
  for (const c of whenChoices(o.today)) {
    const b = button(quick, 'fn-when-choice', '', () => o.pick(c.when));
    b.dataset.when = c.key;
    make(b, 'span', '', c.title);
    make(b, 'small', '', c.hint);
    choice(b, c.when);
  }

  // One page of the path: its own "Any time in" and what it is made of. A step or an arrow draws another page.
  let page = startPage(o.current, o.today);
  const pages = make(root, 'div', 'fn-when-page');
  const draw = (): void => {
    // A step or an arrow redraws the page it was on: a keyboard keeps its place (the same arrow, else the path's last step).
    const held = pages.contains(doc.activeElement) ? doc.activeElement!.getAttribute('aria-label') : undefined;
    pages.replaceChildren();
    const path = make(pages, 'div', 'fn-when-path');
    const step = (by: 1 | -1, text: string, label: string): void => {
      button(path, 'fn-when-arrow', text, () => { page = nextTo(page, by); draw(); }).setAttribute('aria-label', label);
    };
    step(-1, '‹', 'Before');
    const crumbs = make(path, 'span', 'fn-when-crumbs');
    for (const key of pathTo(page)) {
      if (crumbs.firstChild) make(crumbs, 'span', 'fn-when-sep', '›');
      const b = button(crumbs, 'fn-when-crumb', pathLabel(key), () => { page = key; draw(); });
      if (key === page) b.setAttribute('aria-current', 'true');
    }
    step(1, '›', 'After');

    const level = levelOf(page)!;
    const whole: When = { in: page };
    const any = button(pages, 'fn-when-any', 'Any time in ' + pathLabel(page), () => o.pick(whole));
    any.dataset.period = page;
    choice(any, whole);

    const cells = make(pages, 'div', 'fn-when-cells');
    cells.dataset.level = level;
    for (const key of childrenOf(page)) {
      const day = levelOf(key) === 'day';
      const when = day ? oneDay(key) : null;
      const b = button(cells, 'fn-when-cell', '', () => {
        if (when) o.pick(when);
        else { page = key; draw(); }
      });
      b.dataset.period = key;
      make(b, 'span', '', periodLabel(key));
      if (!day) make(b, 'small', '', daysLabel(key));
      if (when) choice(b, when);
      if (key === o.today) b.setAttribute('aria-current', 'date');
    }
    if (held !== undefined) pages.querySelector<HTMLElement>(held ? `[aria-label="${held}"]` : '.fn-when-crumb[aria-current]')?.focus();
  };
  draw();

  // Exact days: the end is the deadline. An end left empty is the start itself.
  const exact = make(root, 'div', 'fn-when-exact');
  const now = o.current && !('in' in o.current) ? o.current : null;
  const field = (label: string, value: string): HTMLInputElement => {
    const wrap = make(exact, 'label', '', label);
    const input = make(wrap, 'input', '');
    input.type = 'date';
    input.value = value;
    return input;
  };
  const from = field('From', now?.start ?? '');
  const to = field('To', now && now.end !== now.start ? now.end : '');
  const set = button(exact, 'fn-when-set', 'Set', () => {
    if (from.value) o.pick({ start: from.value, end: to.value || from.value });
  });
  const check = (): void => { set.disabled = !from.value || (!!to.value && to.value < from.value); };
  for (const input of [from, to]) input.addEventListener('input', check);
  check();

  if (o.timed) button(root, 'fn-when-none', 'No time', () => o.pick(null));
}
