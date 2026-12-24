// The time levels around a Daywheel (docs/design/planner-levels.md §4, step B2): the path 2027 › Q3 › August › W2 › Mon 9
// with its arrows, the columns of a year, quarter, month or week, and the tasks of the day beside the wheel. It draws
// three parts that the place it stands in puts where they belong: [head] (in the Daywheel's bar), [page] (instead of the
// Daywheel, above the day) and [tasks] (beside the hours, on a day). What the cards are is levels.ts; what a press on
// one does, the files and the Daywheel itself are the caller's (LevelHooks). No Obsidian; writes nothing.

import type { RawSheet } from '../xmind';
import type { MenuItem, MenuPoint } from '../core/platform';
import type { Status } from '../board/model';
import { type Level, childrenOf, daysLabel, levelOf, nextTo, pathLabel, pathTo, periodAt, periodLabel } from '../when';
import { button, part } from '../cards/dom';
import { drawTimeCard } from '../cards/timecard';
import { linkPress } from '../cards/title';
import { noteOf } from '../note';
import { type LevelCard, besideLabel, besides, dayTasks, levelPage, rangeLabel } from './levels';

export interface LevelHooks {
  /** The map as it is now, with its version: while both are the same, the cards are. [notes]: what to say under them (a file behind a door that cannot be read). Null: none. */
  read(): { sheet: RawSheet; version: number; notes: readonly string[] } | null;
  /** The Daywheel's today (with Sun/Night a day starts at 06:00). */
  today(): string;
  /** Show the Daywheel, on [day]; null: put it away, a page is shown instead. */
  day(day: string | null): void;
  /** Another level is shown now: kept on this device. */
  keep(level: Level): void;
  menu(items: MenuItem[], at: MenuPoint): void;
  /** The tick of card [id], which shows [status] now. */
  tick(id: string, status: Status): void;
  /** A press on card [id]: selects it. */
  press(id: string, e: PointerEvent): void;
  /** A double click on it: to its Node. */
  open(id: string): void;
  /** A click on a link in its title. */
  link(href: string, id: string | undefined): void;
  selected(): readonly string[];
  /** Colours of the main branches, by their order. */
  colours: string[];
}

/** A column shows this many cards, then "+ N more"; the list of any day of the week, beside a day's hours, fewer. */
const MOST = 20;
const MOST_BESIDE = 5;
const CARD = '[data-tcard]';

export class LevelScreen {
  readonly head: HTMLElement;
  readonly page: HTMLElement;
  readonly tasks: HTMLElement;
  /** The period shown. It opens on the one that holds today, and is kept nowhere: only its level is. */
  private at = '';
  /** Today when last looked at. */
  private day = '';
  /** What the cards were last made from; and the cards as text, so that a change elsewhere in the map leaves them alone. */
  private made: { sheet: RawSheet | null; version: number; at: string; day: string } | null = null;
  private drawn = '';
  /** The lists opened with "+ N more", by the period of their column. */
  private readonly whole = new Set<string>();
  private readonly nodes = new Set<string>();
  /** The day's file could not be read (the Daywheel says so). */
  private corrupt = false;
  /** The column of today is brought into view once the page can be measured. */
  private toCurrent = true;
  private readonly timer: number;

  constructor(doc: Document, private readonly first: Level, private readonly hooks: LevelHooks) {
    const el = (cls: string): HTMLElement => { const e = doc.createElement('div'); e.className = cls; return e; };
    this.head = el('fpl-head');
    this.page = el('fpl-page');
    this.tasks = el('fpl-tasks');
    for (const list of [this.page, this.tasks]) this.listen(list);
    this.timer = doc.defaultView!.setInterval(() => this.minute(), 60_000);
  }

  /** The level shown. */
  get level(): Level { return levelOf(this.at)!; }

  /** Draws it for the first time, on the period of today. (The Daywheel opens on today by itself.) */
  start(): void {
    this.day = this.hooks.today();
    this.at = periodAt(this.first, this.day);
    if (this.level !== 'day') this.hooks.day(null);
    this.drawHead();
    this.refresh();
  }

  close(): void { this.head.ownerDocument.defaultView?.clearInterval(this.timer); }

  /** Is Node [id] shown as a card? */
  has(id: string): boolean { return this.nodes.has(id); }

  /** The Daywheel shows [day] now: it went there by itself (the day before is over), or read its file again. */
  shown(day: string, corrupt: boolean): void {
    if (this.level !== 'day' || (day === this.at && corrupt === this.corrupt)) return;
    this.at = day;
    this.corrupt = corrupt;
    this.drawHead();
    this.refresh();
  }

  /** Another period is shown. */
  private go(to: string): void {
    const was = this.level;
    this.at = to;
    this.corrupt = false;
    this.whole.clear();
    this.toCurrent = true;
    if (this.level !== was) this.hooks.keep(this.level);
    this.hooks.day(this.level === 'day' ? to : null);
    this.drawHead();
    this.refresh();
    this.settle();
  }

  private minute(): void {
    const today = this.hooks.today();
    if (today === this.day) return;
    // The page that showed today goes on to the period that does (a day does so by itself: shown()).
    const follows = this.level !== 'day' && this.at === periodAt(this.level, this.day);
    this.day = today;
    const now = periodAt(this.level, today);
    if (follows && now !== this.at) this.go(now);
    else { this.drawHead(); this.refresh(); }
  }

  // ------------------------------------------------------------ drawing

  /** The path (each step goes there, the last lists its neighbours), its days, and ‹ Today ›. */
  private drawHead(): void {
    const { head, at } = this;
    head.replaceChildren();
    const path = part(head, 'fpl-path');
    const steps = pathTo(at);
    for (const key of steps) {
      if (key !== steps[0]) part(path, 'fpl-sep', '›').setAttribute('aria-hidden', 'true');
      const last = key === at;
      const step = this.press(path, pathLabel(key) + (last && this.corrupt ? ' ⚠' : ''), last ? () => this.list(step) : () => this.go(key));
      step.className = 'fpl-step';
      step.dataset.go = key;
      if (!last) { step.title = daysLabel(key); continue; }
      step.setAttribute('aria-haspopup', 'menu');
      step.setAttribute('aria-current', 'true');
    }
    const range = rangeLabel(at);
    if (range) part(head, 'fpl-range', range);
    const nav = part(head, 'fpl-nav');
    const arrow = (step: 1 | -1): void => {
      const b = this.press(nav, step === 1 ? '›' : '‹', () => this.go(nextTo(this.at, step)));
      b.className = 'fpl-arrow';
      b.setAttribute('aria-label', `${step === 1 ? 'Next' : 'Previous'} ${this.level}`);
      b.title = b.getAttribute('aria-label')!;
    };
    arrow(-1);
    const today = this.press(nav, 'Today', () => this.go(periodAt(this.level, this.hooks.today())));
    today.className = 'fpl-today';
    today.classList.toggle('is-today', at === periodAt(this.level, this.day));
    arrow(1);
  }

  /** A button that gives the keys back after a click (a later Enter would press it again). */
  private press(parent: HTMLElement, label: string, run: () => void): HTMLButtonElement {
    const b = button(parent, label, () => { b.blur(); run(); });
    return b;
  }

  /** The list under the last step: the periods beside this one. */
  private list(step: HTMLElement): void {
    const r = step.getBoundingClientRect();
    this.hooks.menu(besides(this.at).map((key) => ({ title: besideLabel(key), checked: key === this.at, onClick: () => this.go(key) })), { x: r.left, y: r.bottom });
  }

  /** The map was drawn: the cards are made again when what they show changed. */
  refresh(): void {
    const now = this.hooks.read();
    const was = this.made;
    if (was && was.sheet === (now?.sheet ?? null) && was.version === (now?.version ?? 0) && was.at === this.at && was.day === this.day) return;
    this.made = { sheet: now?.sheet ?? null, version: now?.version ?? 0, at: this.at, day: this.day };
    if (this.level === 'day') this.drawTasks(now);
    else this.drawPage(now);
    this.mark(this.hooks.selected());
  }

  /** Is what is drawn still [key] (then nothing is drawn)? Notes it when not. */
  private same(what: unknown): boolean {
    const key = JSON.stringify([this.at, this.day, [...this.whole], what], (k, v: unknown) => (k === 'subs' ? undefined : k === 'topic' ? [(v as { id: string }).id, noteOf(v as { id: string }).trim() !== ''] : k === 'folded' ? !!v : v));
    if (key === this.drawn) return true;
    this.drawn = key;
    return false;
  }

  private drawPage(now: ReturnType<LevelHooks['read']>): void {
    const columns = now ? levelPage(now.sheet, this.at, this.day) : [];
    if (this.same([columns, now?.notes])) return;
    this.nodes.clear();
    this.tasks.replaceChildren();
    const { page } = this;
    // The same page drawn again stays where it was scrolled.
    const left = page.dataset.at === this.at ? page.scrollLeft : 0;
    const tops = new Map(page.dataset.at === this.at ? [...page.querySelectorAll<HTMLElement>('.fpl-col')].map((c) => [c.dataset.col, c.lastElementChild!.scrollTop]) : []);
    page.dataset.at = this.at;
    page.replaceChildren();
    const row = part(page, 'fpl-cols');
    const lists: [HTMLElement, number][] = [];
    for (const c of columns) {
      const col = part(row, 'fpl-col');
      col.dataset.col = c.key;
      if (c.any) col.dataset.any = '';
      if (c.current) col.dataset.current = '';
      const head = part(col, 'fpl-colhead');
      // The name of a column goes into it; "Any time in …" is where we are already.
      const name = c.any ? part(head, 'fpl-colname', c.name) : this.press(head, c.name, () => this.go(c.key));
      if (!c.any) {
        name.className = 'fpl-colname';
        name.dataset.go = c.key;
        name.title = daysLabel(c.key);
        if (c.sub) part(name, 'fpl-colsub', c.sub);
      }
      if (c.cards.length) part(head, 'fpl-count', String(c.cards.length));
      const list = part(col, 'fpl-cards');
      // A long list ends in "+ N more": it opens the period, where they stand in columns; where there is none below, the rest shows.
      this.cards(list, c.cards, c.key, MOST, c.any || childrenOf(c.key).length === 0 ? null : () => this.go(c.key));
      lists.push([list, tops.get(c.key) ?? 0]);
    }
    if (columns.length && columns.every((c) => c.cards.length === 0)) part(page, 'fpl-empty', 'Nothing here yet. Right-click a Node and pick When.');
    for (const note of now?.notes ?? []) part(page, 'fpl-note', note);
    page.scrollLeft = left;
    for (const [list, top] of lists) if (top) list.scrollTop = top;
  }

  /** The tasks of the day over its hours, then the ones for any day of its week, paler. Nothing at all when there are none. */
  private drawTasks(now: ReturnType<LevelHooks['read']>): void {
    const { own, week } = now ? dayTasks(now.sheet, this.at, this.day) : { own: [], week: [] };
    if (this.same([own, week, now?.notes])) return;
    this.nodes.clear();
    this.page.replaceChildren();
    const { tasks } = this, key = periodAt('week', this.at);
    const top = tasks.dataset.at === this.at ? tasks.scrollTop : 0;
    tasks.dataset.at = this.at;
    tasks.replaceChildren();
    const group = (name: string, cards: LevelCard[], cls: string, most: number, of: string): void => {
      if (cards.length === 0) return;
      const box = part(tasks, 'fpl-group ' + cls);
      const head = part(box, 'fpl-colhead');
      part(head, 'fpl-colname', name);
      part(head, 'fpl-count', String(cards.length));
      this.cards(part(box, 'fpl-list'), cards, of, most, null);
    };
    group(this.at === this.day ? 'Today' : periodLabel(this.at), own, 'fpl-own', MOST, this.at);
    group(`Any day in ${periodLabel(key)}`, week, 'fpl-anyday', MOST_BESIDE, key);
    for (const note of now?.notes ?? []) part(tasks, 'fpl-note', note);
    tasks.scrollTop = top;
  }

  private cards(list: HTMLElement, cards: LevelCard[], of: string, most: number, more: (() => void) | null): void {
    const shown = this.whole.has(of) || cards.length <= most + 1 ? cards : cards.slice(0, most);
    for (const c of shown) {
      drawTimeCard(list, c, this.hooks.colours, (id, status) => this.hooks.tick(id, status));
      if (!c.card.folded) this.nodes.add(c.card.topic.id);
    }
    if (shown.length === cards.length) return;
    const b = this.press(list, `+ ${cards.length - shown.length} more`, more ?? (() => { this.whole.add(of); this.made = null; this.refresh(); }));
    b.className = 'fpl-more';
  }

  /** Marks the cards of the Nodes [selected]. */
  mark(selected: readonly string[]): void {
    const on = new Set(selected);
    for (const list of [this.page, this.tasks]) {
      for (const c of list.querySelectorAll<HTMLElement>(CARD)) {
        const value = String(on.has(c.dataset.tcard!));
        if (c.getAttribute('aria-pressed') !== value) c.setAttribute('aria-pressed', value);
      }
    }
  }

  /** The parts are on the page: a page newly shown and wider than its place has today's column in view. */
  settle(): void {
    if (!this.toCurrent || !this.page.isConnected || this.page.clientWidth === 0) return;
    this.toCurrent = false;
    const col = this.page.querySelector<HTMLElement>('.fpl-col[data-current]');
    if (!col) return;
    const right = col.offsetLeft + col.offsetWidth - this.page.clientWidth;
    if (right > this.page.scrollLeft) this.page.scrollLeft = right;
  }

  // ------------------------------------------------------------ presses

  private listen(list: HTMLElement): void {
    let link: ReturnType<typeof linkPress> | null = null;
    list.addEventListener('pointerdown', (e) => {
      const card = (e.target as Element).closest<HTMLElement>(CARD);
      link = linkPress(e);
      if (card && e.button === 0 && !(e.target as Element).closest('button')) this.hooks.press(card.dataset.tcard!, e);
    });
    list.addEventListener('click', (e) => {
      const at = e.target as Element, id = at.closest<HTMLElement>(CARD)?.dataset.tcard;
      const href = link?.(e) ?? null;
      link = null;
      if (at.closest('button')) return;
      if (href !== null) { if (e.detail <= 1) this.hooks.link(href, id); return; }
      if (id && e.detail === 2) this.hooks.open(id);
    });
  }
}
