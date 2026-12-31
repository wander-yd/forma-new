// A short list of rows that hangs at a caret while something is typed (the tags after "#", the priority after "!1"). It
// never takes the focus: a press on a row is kept from the text box, and a click picks. Moving and picking by key is the
// caller's (the text box keeps the keys). Plain DOM, no Obsidian; the rows are drawn by the caller.

import { keepIn, sideFor } from './popup';

export interface InlineListOptions<T> {
  /** Fills the row element for [item]. */
  render(item: T, el: HTMLElement): void;
  /** A row was clicked or tapped. */
  pick(item: T): void;
  /** A class of its own beside the list's, for a list that looks different. */
  className?: string;
}

/** Where the caret is, px of the element the list hangs in: the list sits under it, or above it. */
export interface InlineAt { x: number; y: number; h: number; above: boolean }

export class InlineList<T> {
  private el: HTMLElement | null = null;
  private rows: T[] = [];
  private at = 0;
  constructor(private readonly doc: Document, private readonly parent: HTMLElement, private readonly opts: InlineListOptions<T>) {}

  get open(): boolean { return this.el !== null; }
  /** The row the keys are on, if the list is open. */
  get current(): T | undefined { return this.el ? this.rows[this.at] : undefined; }

  /** Shows [items] at [where] (an empty list closes it). The first row is the one the keys are on. */
  show(items: T[], where: InlineAt): void {
    if (items.length === 0) { this.hide(); return; }
    const el = this.el ?? this.parent.appendChild(this.doc.createElement('div'));
    if (!this.el) {
      this.el = el;
      el.className = this.opts.className ? `forma-inline-list ${this.opts.className}` : 'forma-inline-list';
      el.setAttribute('role', 'listbox');
      // A press keeps the focus in the text box (a blur would close the title).
      el.addEventListener('mousedown', (e) => e.preventDefault());
      // What is done on the list is not done on what lies under it: a wheel scrolls the list, a press is no press on the map.
      for (const type of ['pointerdown', 'wheel', 'click', 'dblclick', 'contextmenu']) el.addEventListener(type, (e) => e.stopPropagation());
    }
    this.rows = items;
    this.at = 0;
    el.textContent = '';
    items.forEach((item, i) => {
      const row = el.appendChild(this.doc.createElement('div'));
      row.className = 'forma-inline-row';
      row.setAttribute('role', 'option');
      this.opts.render(item, row);
      row.addEventListener('mousedown', (e) => e.preventDefault());
      row.addEventListener('click', () => this.opts.pick(items[i]));
    });
    this.place(where); // first: scrolling to the marked row must not scroll what the list hangs in
    this.mark();
  }

  /** Moves the list to [where] (the map moved or the text grew), kept inside the element it hangs in. */
  place(where: InlineAt): void {
    const el = this.el;
    if (!el) return;
    // Under the caret, or above it; the other side when this one has no room (a phone's list that would go off the top).
    Object.assign(el.style, { position: 'absolute', left: '0px', top: '0px', transform: '' } as Partial<CSSStyleDeclaration>);
    const w = el.offsetWidth || 0, h = el.offsetHeight || 0;
    const room = { w: this.parent.clientWidth || 0, h: this.parent.clientHeight || 0 };
    const prefer = where.above ? 'above' : 'below';
    const above = (h > 0 && room.h > 0 ? sideFor(prefer, h + 4, { above: where.y, below: room.h - where.y - where.h }, 'fits') : prefer) === 'above';
    Object.assign(el.style, {
      left: `${room.w > 0 && w > 0 ? keepIn(where.x, w, room.w, 0, 4) : Math.max(0, where.x)}px`,
      top: `${above ? where.y - 4 : where.y + where.h + 4}px`,
      transform: above ? 'translateY(-100%)' : '',
    } as Partial<CSSStyleDeclaration>);
  }

  /** The keys' row moves by [by] rows (it stops at the ends). */
  move(by: number): void {
    if (!this.el) return;
    this.at = Math.max(0, Math.min(this.rows.length - 1, this.at + by));
    this.mark();
  }

  /** The keys go to the first row that [match] takes; they stay where they are when none does. */
  choose(match: (item: T) => boolean): void {
    const i = this.rows.findIndex(match);
    if (!this.el || i < 0) return;
    this.at = i;
    this.mark();
  }

  hide(): void {
    this.el?.remove();
    this.el = null;
    this.rows = [];
  }

  private mark(): void {
    const kids = this.el ? Array.from(this.el.children) : [];
    kids.forEach((r, i) => { (r as HTMLElement).classList?.toggle('is-selected', i === this.at); });
    (kids[this.at] as HTMLElement | undefined)?.scrollIntoView?.({ block: 'nearest' });
  }
}
