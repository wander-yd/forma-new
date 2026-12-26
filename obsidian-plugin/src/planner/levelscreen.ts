// The time levels around a Daywheel (docs/design/planner-levels.md §4, step B2): the path 2027 › Q3 › August › W2 › Mon 9
// with its arrows, the columns of a year, quarter, month or week, and the tasks of the day beside the wheel. It draws
// three parts that the place it stands in puts where they belong: [head] (in the Daywheel's bar), [page] (instead of the
// Daywheel, above the day) and [tasks] (beside the hours, on a day). What the cards are is levels.ts; what a press on
// one does, the files and the Daywheel itself are the caller's (LevelHooks). No Obsidian; writes nothing.
//
// Planning (step B3): Nodes carried over it land in a column (dropAt says where, and what their times become: moves.ts),
// "+ Add cards" lists the Nodes with no time beside the columns, and the page of now says what was not done before it.
// The times are given to the caller, which writes them.
//
// A page has two looks (step B3w), with a switch in its head: columns, or a wheel (levelwheel.ts) with the same columns as
// one list beside it. The list leaves out the empty ones: the wheel has a place for each. A month has a third, the
// calendar (calendar.ts, drawn by calendardraw.ts): with names in a box on a computer, with dots and the list of one day
// where there is little room.

import { MORE_HEAD } from '../menuitems';
import type { RawSheet } from '../xmind';
import type { MenuItem, MenuPoint } from '../core/platform';
import type { Status } from '../board/model';
import { type Level, type When, childrenOf, daysLabel, levelOf, nextTo, pathLabel, pathTo, periodAt, periodLabel, whenLabel, whenOf } from '../when';
import { button, part } from '../cards/dom';
import { drawTimeCard } from '../cards/timecard';
import { linkPress } from '../cards/title';
import { noteOf } from '../note';
import { drawAddCards } from '../cards/addcards';
import { type CandidateFilter, NO_FILTER, usableFilter } from '../sprint/cards';
import { type LevelCard, type LeftOver, besideLabel, besides, dayTasks, hoursLabel, leftOver, levelPage, rangeLabel, untimedCards } from './levels';
import { type Grabbed, broughtTo, movedTo, movesTo } from './moves';
import { renderLevelWheel } from './levelwheel';
import { type CalendarPage, calendarPage } from './calendar';
import { drawCalendar, drawDots } from './calendardraw';
import type { DaywheelLook } from './box';

export interface LevelHooks {
  /** The map as it is now, with its version: while both are the same, the cards are. [notes]: what to say under them (a file behind a door that cannot be read). Null: none. */
  read(): { sheet: RawSheet; version: number; notes: readonly string[]; only?: ReadonlySet<string> | null } | null;
  /** The Daywheel's today (with Sun/Night a day starts at 06:00). */
  today(): string;
  /** Show the Daywheel, on [day]; null: put it away, a page is shown instead. */
  day(day: string | null): void;
  /** Another level is shown now: kept on this device. */
  keep(level: Level): void;
  /** Another level is drawn, or Add cards was opened or closed: what shows the box's switches outside it is out of date. */
  changed?(): void;
  /** A box's ⋯ was pressed on a level above the day (a day has the Daywheel's own), its corner at [x], [y] (px in the page). */
  more?(x: number, y: number): void;
  /** How the levels above the day are drawn, and another choice of it (the caller keeps it, and draws again). */
  look(): DaywheelLook;
  /** A calendar has dots here, and a list of one day under it: a phone, the Daywheel tab, a narrow box. */
  dots?(): boolean;
  setLook(look: DaywheelLook): void;
  menu(items: MenuItem[], at: MenuPoint): void;
  /** The tick of card [id], which shows [status] now. */
  tick(id: string, status: Status): void;
  /** A press on card [id], drawn as [el]: selects it, and may carry it ([el] null: a pale copy, which stays). */
  press(id: string, e: PointerEvent, el: HTMLElement | null): void;
  /** A click on it, after the press. */
  click(id: string, e: MouseEvent): void;
  /** Nodes get these times, in the files they live in. */
  setTimes(times: ReadonlyMap<string, When>): void;
  /** The window that picks a time, for card [id]. */
  pick(id: string): void;
  /** The keys go to the map again (a list to choose from had them). */
  giveKeys(): void;
  /** A double click on it: to its Node. */
  open(id: string): void;
  /** A click on a link in its title. */
  link(href: string, id: string | undefined): void;
  selected(): readonly string[];
  /** Colours of the main branches, by their order. */
  colours: string[];
  /**
   * A phone (step B4): the columns are one list, one under the other, each folded but "Any time in …" and the one of now;
   * no Add cards (a phone plans with When).
   */
  list?: boolean;
  /** Cards and Nodes can be carried into a column here (false: the Daywheel tab). */
  drags?: boolean;
}

/** A column shows this many cards, then "+ N more"; the list of any day of the week, beside a day's hours, fewer. */
const MOST = 20;
const MOST_BESIDE = 5;
const CARD = '[data-tcard]';
/** Where carried Nodes would land. */
const OVER = 'fpl-over';
/** The key of the Add cards list among the lists opened with "+ N more", and of the list of what was not done. */
const ADD = 'add', LEFT = 'left';
/** Two presses in one place within this time (ms, px) are a double click. */
const DOUBLE_MS = 500, DOUBLE_PX = 10;
const LOOKS: readonly [DaywheelLook, string][] = [['columns', 'Columns'], ['wheel', 'Wheel'], ['calendar', 'Calendar']];

/**
 * The day of a calendar on which the card under the pointer was taken hold of, while the press lasts. Of no one screen:
 * it may be let go on another box's calendar.
 */
let grabbed: Grabbed | null = null;

/** What a level screen shows for this session only. */
export interface LevelSession { at: string; whole: string[]; pick?: DayPick | null }
/** The day of a small calendar that was pressed, and the month it was pressed on. */
export interface DayPick { month: string; day: string }

export class LevelScreen {
  readonly head: HTMLElement;
  readonly page: HTMLElement;
  readonly tasks: HTMLElement;
  /** The period shown. It opens on the one that holds today, and is kept nowhere: only its level is. */
  private at = '';
  /** Today when last looked at. */
  private day = '';
  /** The look last drawn. */
  private look: DaywheelLook = 'columns';
  /** A calendar was last drawn with dots. */
  private dots = false;
  private picked: DayPick | null = null;
  /** What the cards were last made from; and the cards as text, so that a change elsewhere in the map leaves them alone. */
  private made: { sheet: RawSheet | null; version: number; at: string; day: string; notes: string } | null = null;
  private drawn = '';
  /** The lists opened with "+ N more", by the period of their column. */
  private readonly whole = new Set<string>();
  /** A phone's list: the parts opened or closed by hand, by their period. */
  private readonly folds = new Map<string, boolean>();
  private readonly nodes = new Set<string>();
  /** The column each card stands in (not the pale copies). */
  private readonly standsIn = new Map<string, string>();
  /** What was not done before this page is listed; the Add cards column is open, with its filter. This session only. */
  private leftOpen = false;
  private adding = false;
  private filter: CandidateFilter = NO_FILTER;
  /** Cards are carried over it: what is drawn stays until they are let go. */
  private held = false;
  /** The hours each task has on the day the Daywheel shows: its card says them. */
  private hours: { day: string; by: ReadonlyMap<string, number[]>; key: string } | null = null;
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

  /** Can the page shown be a calendar. */
  private get hasCalendar(): boolean { return this.level === 'month'; }

  /** The look the page shown has: the chosen one, but columns for a calendar where there is none. */
  private get drawnLook(): DaywheelLook { return this.look === 'calendar' && !this.hasCalendar ? 'columns' : this.look; }

  /** The looks the page shown can have, and which it has. */
  get looks(): { look: DaywheelLook; name: string; on: boolean }[] {
    return LOOKS.filter(([look]) => look !== 'calendar' || this.hasCalendar)
      .map(([look, name]) => ({ look, name: look === 'columns' && this.hooks.list ? 'List' : name, on: look === this.drawnLook }));
  }

  /** A look was pressed. The one shown already changes nothing: a chosen calendar is not lost on a page that has none. */
  choose(look: DaywheelLook): void {
    if (look !== this.drawnLook) this.hooks.setLook(look);
  }

  /** What is shown for now, for another screen that shows the same ([start]): the period, and the lists opened whole. */
  get session(): LevelSession { return { at: this.at, whole: [...this.whole], pick: this.picked }; }

  /** Draws it for the first time, on the period of today, or as [as] says. (The Daywheel opens on today by itself: another day it has to be told.) */
  start(as?: LevelSession): void {
    this.day = this.hooks.today();
    this.at = as && levelOf(as.at) !== 'day' ? as.at : periodAt(as ? 'day' : this.first, this.day);
    for (const key of as?.whole ?? []) this.whole.add(key);
    this.picked = as?.pick ?? null;
    this.look = this.hooks.look();
    this.dots = !!this.hooks.dots?.();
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

  /** The period shown: on the day level, its day. */
  get period(): string { return this.at; }

  /** The Daywheel says which hours each task has on [day]. */
  timed(day: string, by: ReadonlyMap<string, number[]>): void {
    const key = JSON.stringify([day, [...by]]);
    if (this.hours?.key === key) return;
    this.hours = { day, by, key };
    if (day === this.at) this.redo();
  }

  /** Is the column of Nodes with no time open? */
  get addOpen(): boolean { return this.adding; }

  /** Opens or closes it. */
  toggleAdd(): void {
    this.adding = !this.adding;
    this.drawHead();
    this.redo();
  }

  /** Another period is shown. */
  private go(to: string): void {
    const was = this.level;
    this.at = to;
    this.corrupt = false;
    this.whole.clear();
    this.folds.clear();
    this.leftOpen = false;
    this.toCurrent = true;
    if (this.level !== was) this.hooks.keep(this.level);
    this.hooks.day(this.level === 'day' ? to : null);
    this.drawHead();
    this.refresh();
    this.settle();
    if (this.level !== was) this.hooks.changed?.();
  }

  private minute(): void {
    const today = this.hooks.today();
    if (today === this.day || this.held) return;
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
    // (A calendar has more days than the month, each with its number.)
    const range = this.drawnLook === 'calendar' ? '' : rangeLabel(at);
    if (range) part(head, 'fpl-range', range);
    const nav = part(head, 'fpl-nav');
    if (this.level !== 'day') {
      const looks = part(nav, 'fpl-looks');
      for (const { look, name, on } of this.looks) this.press(looks, name, () => this.choose(look)).setAttribute('aria-pressed', String(on));
    }
    if (this.level !== 'day' && !this.hooks.list) {
      const add = this.press(nav, '+ Add cards', () => { this.toggleAdd(); this.hooks.changed?.(); });
      add.className = 'fpl-add';
      add.title = 'The Nodes that have no time yet';
      add.setAttribute('aria-pressed', String(this.adding));
    }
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
    if (this.level !== 'day' && this.hooks.more) {
      const more = this.press(nav, '⋯', () => { const r = more.getBoundingClientRect(); this.hooks.more!(r.left, r.bottom + 2); });
      more.className = 'fpl-more-box';
      more.title = MORE_HEAD.title;
      more.setAttribute('aria-label', MORE_HEAD.title);
    }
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

  /** Drawn again although the map is the same: something was opened or closed here. */
  private redo(): void {
    this.made = null;
    this.refresh();
  }

  /** The map was drawn: the cards are made again when what they show changed. */
  refresh(): void {
    if (this.held) return;
    const now = this.hooks.read(), look = this.hooks.look(), dots = !!this.hooks.dots?.();
    // (A box made narrower or wider: its calendar has dots, or names.)
    const turned = look !== this.look || (dots !== this.dots && look === 'calendar');
    this.dots = dots;
    if (turned) {
      this.look = look;
      this.made = null;
      this.toCurrent = true;
      this.drawHead();
    }
    // (A door's file found lost changes only what is said: the sheet stays the map's own.)
    const was = this.made, notes = now?.notes.join('\n') ?? '';
    if (was && was.sheet === (now?.sheet ?? null) && was.version === (now?.version ?? 0) && was.at === this.at && was.day === this.day && was.notes === notes) return;
    this.made = { sheet: now?.sheet ?? null, version: now?.version ?? 0, at: this.at, day: this.day, notes };
    if (this.level === 'day') this.drawTasks(now);
    else this.drawPage(now);
    this.mark(this.hooks.selected());
    if (turned) this.settle();
  }

  /** Is what is drawn still [key] (then nothing is drawn)? Notes it when not. */
  private same(what: unknown): boolean {
    const key = JSON.stringify([this.at, this.day, this.look, this.dots, this.picked, [...this.whole], [...this.folds], this.leftOpen, what], (k, v: unknown) => (k === 'subs' ? undefined : k === 'topic' ? [(v as { id: string }).id, noteOf(v as { id: string }).trim() !== ''] : k === 'folded' ? !!v : v));
    if (key === this.drawn) return true;
    this.drawn = key;
    return false;
  }

  private drawPage(now: ReturnType<LevelHooks['read']>): void {
    const columns = now ? levelPage(now.sheet, this.at, this.day, now.only) : [];
    const left = now && leftOver(now.sheet, this.at, this.day, now.only);
    const here = new Set(columns.flatMap((c) => c.cards.map((k) => k.card.topic.id)));
    const untimed = now && this.adding ? untimedCards(now.sheet, usableFilter(now.sheet, this.filter), here, now.only) : null;
    const look = this.drawnLook;
    const calendar = now && look === 'calendar' ? calendarPage(now.sheet, this.at, this.day, now.only) : null;
    if (this.same([calendar ?? columns, left, untimed, this.filter, now?.notes])) return;
    this.clear();
    this.tasks.replaceChildren();
    const { page } = this, wheel = look === 'wheel';
    // The same page drawn again stays where it was scrolled.
    const stays = page.dataset.at === this.at && page.dataset.look === look;
    const pane = stays ? page.querySelector('.fpl-scroll') : null;
    const was = { left: pane?.scrollLeft ?? 0, top: pane?.scrollTop ?? 0 };
    const tops = new Map(stays ? [...page.querySelectorAll<HTMLElement>('[data-list]')].map((l) => [l.dataset.list, l.scrollTop]) : []);
    page.dataset.at = this.at;
    page.dataset.look = look;
    page.classList.toggle('is-list', !!this.hooks.list);
    page.replaceChildren();
    if (left) this.drawLeft(page, left);
    const body = part(page, 'fpl-body');
    if (now && untimed) this.drawAdd(body, now.sheet, untimed);
    if (wheel && columns.length) part(body, 'fpw').innerHTML = renderLevelWheel(this.at, columns, this.day);
    const scroll = part(body, 'fpl-scroll');
    if (calendar) this.drawMonth(scroll, calendar);
    const row = calendar ? null : part(scroll, 'fpl-cols');
    for (const c of row ? columns : []) {
      if (wheel && c.cards.length === 0) continue;
      const col = part(row!, 'fpl-col');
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
      // A phone's list folds (the wheel's list shows everything, its pieces go into a period): the count opens and closes.
      if (this.hooks.list && !wheel) {
        if (c.cards.length === 0) continue;
        const open = this.folds.get(c.key) ?? (c.any || !!c.current);
        const done = c.cards.filter((k) => k.card.status === 'done').length;
        const fold = this.press(head, done === c.cards.length ? `${done} done` : String(c.cards.length), () => { this.folds.set(c.key, !open); this.redo(); });
        fold.className = 'fpl-fold';
        fold.setAttribute('aria-expanded', String(open));
        fold.setAttribute('aria-label', `${open ? 'Hide' : 'Show'} ${c.name}`);
        if (!open) continue;
      } else if (c.cards.length) part(head, 'fpl-count', String(c.cards.length));
      const list = part(col, 'fpl-cards');
      list.dataset.list = c.key;
      for (const k of c.cards) if (!k.shadow) this.standsIn.set(k.card.topic.id, c.key);
      // A long list ends in "+ N more": it opens the period, where they stand in columns; where there is none below, the rest shows.
      this.cards(list, c.cards, c.key, MOST, c.any || childrenOf(c.key).length === 0 ? null : () => this.go(c.key));
    }
    if (columns.length && here.size === 0 && !calendar) {
      const how = this.hooks.list ? 'Give a Node a time with When.' : this.hooks.drags === false ? 'Press + Add cards, or give a Node a time with When.' : `Drag a Node ${wheel ? 'onto the wheel' : 'into a column'}, or press + Add cards.`;
      part(scroll, 'fpl-empty', `Nothing here yet. ${how}`);
    }
    for (const note of now?.notes ?? []) part(page, 'fpl-note', note);
    scroll.scrollLeft = was.left;
    scroll.scrollTop = was.top;
    for (const list of page.querySelectorAll<HTMLElement>('[data-list]')) { const top = tops.get(list.dataset.list); if (top) list.scrollTop = top; }
  }

  /** The day a small calendar lists: the one pressed on this month, or today, or the 1st. */
  private listedDay(month: CalendarPage): string {
    const days = month.weeks.flatMap((w) => w.days.map((d) => d.day));
    if (this.picked?.month === this.at && days.includes(this.picked.day)) return this.picked.day;
    return this.day.startsWith(this.at) ? this.day : `${this.at}-01`;
  }

  /** The calendar of a month: names in its cells, or dots and one day's list. A day or a week goes in. */
  private drawMonth(parent: HTMLElement, month: CalendarPage): void {
    for (const g of month.groups) for (const k of g.cards) this.standsIn.set(k.card.topic.id, g.key);
    // (Days that go on stand in no one day: a drop asks whether their days change.)
    const listed = this.dots ? this.listedDay(month) : null;
    for (const d of month.weeks.flatMap((w) => w.days)) {
      const stand = listed === null ? d.cards : d.day === listed ? d.own : [];
      for (const k of stand) this.standsIn.set(k.card.topic.id, d.day);
    }
    const hooks = {
      card: (into: HTMLElement, c: LevelCard) => {
        const el = drawTimeCard(into, c, this.hooks.colours, (id, status) => this.hooks.tick(id, status));
        if (c.time?.late) el.dataset.late = '';
        if (!c.card.folded) this.nodes.add(c.card.topic.id);
      },
      into: (into: HTMLElement, label: string, key: string) => {
        const b = button(into, label, () => {});
        b.title = pathTo(key).map(pathLabel).join(' › ');
        b.addEventListener('click', (e) => {
          b.blur();
          this.go(key);
          if (this.level === 'day') this.spare(e);
        });
        return b;
      },
    };
    if (listed === null) drawCalendar(parent, month, hooks);
    else {
      const drags = !this.hooks.list && this.hooks.drags !== false;
      drawDots(parent, month, listed, { ...hooks, pick: (day) => { this.picked = { month: this.at, day }; this.redo(); } }, drags);
    }
  }

  /** Nothing is drawn any more. */
  private clear(): void {
    this.nodes.clear();
    this.standsIn.clear();
  }

  /** "3 not done from July · Show", and when opened the cards, each with a button that brings it to this page and one that picks another time. */
  private drawLeft(parent: HTMLElement, left: LeftOver): void {
    const box = part(parent, 'fpl-left');
    const line = part(box, 'fpl-leftline');
    part(line, 'fpl-lefttext', `${left.cards.length} not done from ${left.from}`);
    const show = this.press(line, this.leftOpen ? 'Hide' : 'Show', () => { this.leftOpen = !this.leftOpen; this.redo(); });
    show.setAttribute('aria-expanded', String(this.leftOpen));
    if (!this.leftOpen) return;
    const here = this.level === 'day' ? 'today' : whenLabel({ in: this.at }, this.day);
    const bring = (cards: LevelCard[]): void => this.hooks.setTimes(new Map(cards.map(({ card }) => [card.topic.id, broughtTo(whenOf(card.topic)!, this.at, this.day)])));
    if (left.cards.length > 1) this.press(line, `Move all to ${here}`, () => bring(left.cards)).className = 'fpl-leftall';
    const list = part(box, 'fpl-cards');
    list.dataset.list = LEFT;
    this.cards(list, left.cards, LEFT, MOST, null, (row, c) => {
      const to = this.press(row, `→ ${here}`, () => bring([c]));
      const next = broughtTo(whenOf(c.card.topic)!, this.at, this.day);
      to.title = `Move to ${whenLabel(next, this.day)}`;
      this.press(row, 'Pick…', () => this.hooks.pick(c.card.topic.id));
    });
  }

  /** The Add cards column: the Nodes with no time, to carry into a column, or with + into "Any time in …". */
  private drawAdd(parent: HTMLElement, sheet: RawSheet, untimed: LevelCard[]): void {
    const { side, list } = drawAddCards(parent, sheet, this.filter, {
      cards: () => untimed.map((c) => c.card),
      list: (into, _cards, add) => this.cards(into, untimed, ADD, MOST, null, undefined, (id) => add([id])),
      filter: (next) => { this.filter = next; this.whole.delete(ADD); this.hooks.giveKeys(); this.redo(); },
      add: (ids) => this.hooks.setTimes(new Map(ids.map((id) => [id, movedTo(null, this.at, true)!]))),
    });
    side.style.width = '';
    list.style.maxHeight = '';
    list.classList.add('fpl-cards');
    list.dataset.list = ADD;
  }

  /** The tasks of the day over its hours, then the ones for any day of its week, paler. Nothing at all when there are none. */
  private drawTasks(now: ReturnType<LevelHooks['read']>): void {
    const tasksNow = now ? dayTasks(now.sheet, this.at, this.day, now.only) : { own: [], week: [] };
    // A task that has hours today says them, before what else the card says of its time.
    const hours = this.hours?.day === this.at ? this.hours.by : null;
    const withHours = (c: LevelCard): LevelCard => {
      const of = hours?.get(c.card.topic.id);
      return of ? { ...c, time: { text: [hoursLabel(of), c.time?.text].filter(Boolean).join(' · '), late: c.time?.late ?? false } } : c;
    };
    const own = tasksNow.own.map(withHours), week = tasksNow.week.map(withHours);
    const left = now && leftOver(now.sheet, this.at, this.day, now.only);
    if (this.same([own, week, left, now?.notes])) return;
    this.clear();
    this.page.replaceChildren();
    const { tasks } = this, key = periodAt('week', this.at);
    const top = tasks.dataset.at === this.at ? tasks.scrollTop : 0;
    tasks.dataset.at = this.at;
    tasks.replaceChildren();
    if (left) this.drawLeft(tasks, left);
    const group = (name: string, cards: LevelCard[], cls: string, most: number, of: string): void => {
      if (cards.length === 0) return;
      const box = part(tasks, 'fpl-group ' + cls);
      box.dataset.col = of;
      for (const c of cards) this.standsIn.set(c.card.topic.id, of);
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

  /** [cards] in [list], the first [most] of them and "+ N more" ([more]: what that does instead of showing the rest). [beside] draws in the row of each card; [add] gives it a +. */
  private cards(list: HTMLElement, cards: LevelCard[], of: string, most: number, more: (() => void) | null, beside?: (row: HTMLElement, c: LevelCard) => void, add?: (id: string) => void): void {
    const shown = this.whole.has(of) || cards.length <= most + 1 ? cards : cards.slice(0, most);
    for (const c of shown) {
      const row = beside ? part(list, 'fpl-row') : list;
      drawTimeCard(row, c, this.hooks.colours, (id, status) => this.hooks.tick(id, status), add);
      beside?.(row, c);
      if (!c.card.folded) this.nodes.add(c.card.topic.id);
    }
    if (shown.length === cards.length) return;
    const b = this.press(list, `+ ${cards.length - shown.length} more`, more ?? (() => { this.whole.add(of); this.redo(); }));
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
    const scroll = this.page.querySelector<HTMLElement>('.fpl-scroll');
    if (!this.toCurrent || !scroll?.isConnected || scroll.clientWidth === 0) return;
    this.toCurrent = false;
    if (this.look === 'wheel') return; // (one list, from its start: the wheel shows where today is)
    // A calendar lower than its weeks has the week of today in view too.
    const week = this.page.querySelector<HTMLElement>('.fpl-calday[data-current]')?.parentElement;
    const weeks = week?.parentElement;
    if (week && weeks) {
      const under = week.offsetTop + week.offsetHeight - weeks.clientHeight;
      if (under > weeks.scrollTop) weeks.scrollTop = under;
    }
    const col = this.page.querySelector<HTMLElement>('.fpl-col[data-current], .fpl-calday[data-current]');
    if (!col) return;
    const right = col.offsetLeft + col.offsetWidth - scroll.clientWidth;
    if (right > scroll.scrollLeft) scroll.scrollLeft = right;
  }

  // ------------------------------------------------------------ Nodes carried over it

  /** The day of the calendar at client x [x] in the week that [at] is in: what a bar lies over. */
  private calendarDay(at: Element, x: number): HTMLElement | null {
    const week = at.closest('.fpl-calweek');
    return [...(week?.querySelectorAll<HTMLElement>('.fpl-calday') ?? [])].find((c) => {
      const r = c.getBoundingClientRect();
      return x >= r.left && x < r.right;
    }) ?? null;
  }

  /**
   * Nodes [ids] carried over [at], a part of this screen or of the Daywheel under it, at client x [x]: the times they get when they are let
   * go there, with the column (or the piece of the wheel) marked; null (and no mark) where they cannot go or nothing would change. A day is one place
   * (the wheel and the hours), beside its list for any day of the week.
   */
  dropAt(ids: readonly string[], at: Element, x: number): Map<string, When> | null {
    this.endDrop();
    const now = this.hooks.read(), root = now?.sheet.rootTopic;
    // A view of one branch takes only the Nodes of that branch: one from elsewhere would not be seen here.
    if (now?.only && ids.some((id) => !now.only!.has(id))) return null;
    const col = at.closest<HTMLElement | SVGElement>('[data-col]') ?? (at.closest('.fpl-calbar') ? this.calendarDay(at, x) : null);
    const el = col ?? (this.level === 'day' && !at.closest('.fdw-name,.pl-bar,.fpl-left') ? this.tasks.parentElement : null);
    if (!root || !el) return null;
    const key = col?.dataset.col ?? this.at;
    const any = this.level === 'day' ? key !== this.at : key === this.at || col?.dataset.any !== undefined;
    const times = movesTo(root, ids, key, any, (id) => this.standsIn.get(id), grabbed);
    if (!times) return null;
    this.over = el;
    el.classList.add(OVER);
    return times;
  }

  private over: Element | null = null;

  endDrop(): void {
    this.over?.classList.remove(OVER);
    this.over = null;
  }

  /** Its cards are being carried ([on]), or are not any more: meanwhile it is not drawn again under them. */
  hold(on: boolean): void {
    this.held = on;
    if (!on) this.refresh();
  }

  /** Card [id] as drawn now. */
  card(id: string): HTMLElement | null {
    for (const list of [this.page, this.tasks]) {
      const el = list.querySelector<HTMLElement>(`[data-tcard="${CSS.escape(id)}"]:not([data-shadow])`);
      if (el) return el;
    }
    return null;
  }

  // ------------------------------------------------------------ presses

  /**
   * A click at [e] opened a day, and its hours came under the mouse: a second press of a double click there is not for
   * them (with the colour tool on it would paint one).
   */
  private spare(e: MouseEvent): void {
    const doc = this.page.ownerDocument;
    const press = (p: PointerEvent): void => {
      stop();
      if (Math.hypot(p.clientX - e.clientX, p.clientY - e.clientY) < DOUBLE_PX) p.stopPropagation();
    };
    const timer = doc.defaultView!.setTimeout(() => stop(), DOUBLE_MS);
    const stop = (): void => {
      doc.defaultView?.clearTimeout(timer);
      doc.removeEventListener('pointerdown', press, true);
    };
    doc.addEventListener('pointerdown', press, true);
  }

  /** Notes the day of a calendar that [card] was pressed on, until the press ends. */
  private grab(card: HTMLElement, e: PointerEvent): void {
    // (In the list under a small calendar, the day listed is the one it is held by.)
    const day = card.closest('.fpl-calweek') ? this.calendarDay(card, e.clientX)?.dataset.col : card.closest<HTMLElement>('.fpl-daylist')?.dataset.day;
    grabbed = day ? { id: card.dataset.tcard!, day } : null;
    const win = card.ownerDocument.defaultView;
    if (!day || !win) return;
    // (After whoever lets the card go has asked where it went.)
    const done = (): void => {
      win.removeEventListener('pointerup', done, true);
      win.removeEventListener('pointercancel', done, true);
      win.setTimeout(() => { if (grabbed?.day === day) grabbed = null; });
    };
    win.addEventListener('pointerup', done, true);
    win.addEventListener('pointercancel', done, true);
  }

  private listen(list: HTMLElement): void {
    let link: ReturnType<typeof linkPress> | null = null;
    let down = { x: 0, y: 0 };
    list.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY };
      const card = (e.target as Element).closest<HTMLElement>(CARD);
      link = linkPress(e);
      if (card && e.button === 0 && !(e.target as Element).closest('button')) {
        this.grab(card, e);
        this.hooks.press(card.dataset.tcard!, e, 'shadow' in card.dataset ? null : card);
      }
    });
    list.addEventListener('click', (e) => {
      const at = e.target as Element, id = at.closest<HTMLElement>(CARD)?.dataset.tcard;
      const href = link?.(e) ?? null;
      link = null;
      if (at.closest('button')) return;
      // A piece of the wheel goes in, as the name of a column does. Not twice for a double click (another piece is there
      // by then), nor at the end of a drag: a piece is large.
      const to = at.closest<SVGElement>('.fpw-cell')?.dataset.go;
      if (to) {
        if (e.detail > 1 || Math.hypot(e.clientX - down.x, e.clientY - down.y) >= DOUBLE_PX) return;
        this.go(to);
        if (this.level === 'day') this.spare(e);
        return;
      }
      if (href !== null) { if (e.detail <= 1) this.hooks.link(href, id); return; }
      if (id && e.detail === 2) this.hooks.open(id);
      else if (id) this.hooks.click(id, e);
    });
  }
}
