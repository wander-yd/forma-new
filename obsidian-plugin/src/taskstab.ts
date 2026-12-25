// The Tasks tab (docs/design/todoist-style.md §4, TD4: Today, TD5: Upcoming, TD6: No time and the saved filters): the tasks of every Forma file in one list. It is only
// another look at the Nodes: a file is read once per version (note/linkindex.ts), and a tick, a time, a priority or a tag
// goes to the file its Node lives in, through that file's one document, as one undo step there, with Undo on a notice
// (doorwrite.ts each). No Obsidian: what it needs of the app is given (obsidian/daywheel.ts).

import { type RawSheet, type RawTopic, findTopic } from './xmind';
import type { FormaIndex } from './note/linkindex';
import { DoorWrites } from './doorwrite';
import type { MapStore } from './store/mapstore';
import { isConflictCopy } from './store/saves';
import { priorityOn, statusOn, tagOn, timesOn } from './cardedits';
import { takesPriority, takesStatus, takesTags } from './takes';
import { takesWhen } from './whenmarks';
import { PRIORITY_HEAD, STATUS_HEAD, TAGS, WHEN_PICK, openInMapItem } from './menuitems';
import { PRIORITIES } from './board/priority';
import { STATUSES, STATUS_TITLES, type Status, rolledStatus, setStatusOver, today as dateNow } from './board/model';
import { type When, levelOf, oneDay, sameWhen, whenLabel, whenOf } from './when';
import { missed } from './planner/levels';
import { broughtTo, movedTo } from './planner/moves';
import type { SharedDays } from './planner/shareddays';
import type { Dialogs, MenuItem, MenuPoint } from './core/platform';
import { holdToLift } from './board/drag';
import { linkPress } from './cards/title';
import { button } from './cards/dom';
import { ensureNoteStyles } from './note/css';
import { bottomBarRoom } from './mapview/notepage';
import { WhenSheet, askWhen } from './mapview/whensheet';
import { openTagBox } from './mapview/tagbox';
import { tagRows } from './tagpick';
import { type FileTasks, tasksIn } from './tasks/read';
import { type TaskRow, type TodayPage, hoursOf, todayPage } from './tasks/today';
import { type ListLook, type Page, type TasksDone, type TasksLook, type UpcomingLook, ROW, TICK, drawList, drawPages, drawStrip, drawTasks, drawUpcoming, filterId, filterPage, listLook, markPages, weekStart } from './tasks/draw';
import { type ListSection, everyTask, filterSections, fitting, noTimeRows } from './tasks/filtered';
import { type FilterChange, type FilterStore, type SavedFilter, newFilterId } from './tasks/filters';
import { openFilterBox } from './mapview/filterbox';
import { type UpcomingSection, upcomingPage } from './tasks/upcoming';
import { dragRow } from './tasks/drag';
import type { KeyValue } from './space/viewmemory';

export interface TasksTabDeps {
  /** What the tab is drawn in: it scrolls inside it, and the When sheet stands in it. */
  root: HTMLElement;
  /** A phone or tablet: a round + to add, and a finger held on a row opens its menu. */
  phone: boolean;
  /** The one index of the vault's Forma files. */
  index: Pick<FormaIndex, 'tasksNow' | 'readTasks'>;
  /** The one document of each map file, shared with the tabs that show it. */
  stores: { open(path: string): Promise<MapStore>; release(store: MapStore): void };
  /** The days every Daywheel shows: the hours that have a task. */
  days: Pick<SharedDays, 'joined' | 'read' | 'watch'>;
  /** The saved filters. */
  filters: Pick<FilterStore, 'list' | 'read' | 'change' | 'watch'>;
  /** The Daywheel's today, and the hour its day begins at (6 with ☀ / ☾, else 0). */
  now(): { today: string; start: number };
  /** The tags of all files (the tag box offers them). */
  tags(): Promise<string[]>;
  notice(message: string): void;
  undoNotice(message: string, undo: () => void): void;
  menu(items: MenuItem[], at: MenuPoint): void;
  dialogs: Dialogs;
  /** Opens map file [path] at Node [id]. */
  open(path: string, id: string): void;
  /** A link in a title, written in file [from]. */
  link(href: string, from: string): void;
  /** Quick capture, with time [when] filled in. */
  capture(when?: When): void;
  /** What this device keeps: the page last looked at. */
  kept: KeyValue;
  colours: readonly string[];
}

/** What is known of a file: its tasks (null: it cannot be read) at [version]; [past]: what we wrote to it is newer than that version. */
interface Known { tasks: FileTasks | null; version: string | null; past?: string | null }

/** How often the list is drawn while files are read (ms). */
const DRAW_EVERY = 200;
/** A map that is typed in is saved again and again: read once it rests so long (ms). */
const REST = 400;
/** A file that could not be read (another program holds it for a moment) is read again after these times (ms); until then its tasks stay as they were. */
const RETRY = [1000, 5000, 20000];
/** A press that never ended here (let go outside the window) holds the list no longer than this (ms). */
const PRESS = 2000;
/** Where the page last looked at is kept (this device only). */
const PAGE_KEY = 'forma-tasks-page';

export class TasksTab {
  private readonly files = new Map<string, Known>();
  /** Goes up with each write to a file: a read that began before it is of an older file. */
  private readonly written = new Map<string, number>();
  private readonly writes: DoorWrites;
  private readonly sheet: WhenSheet;
  private readonly body: HTMLElement;
  /** How often each file could not be read, one time after another. */
  private readonly failed = new Map<string, number>();
  /** Files that were never read so far. */
  private reading = 0;
  private running: Promise<void> | null = null;
  private again = false;
  private soon = false;
  /** Ticked since the page was opened, with the status each had: they stay, struck through, where they were. */
  private readonly ticked = new Map<string, Status>();
  /** A status asked for that is not written yet: shown at once. */
  private readonly asked = new Map<string, Status>();
  private page: TodayPage = { overdue: [], today: [], week: [] };
  private day = '';
  /** The page shown. */
  private on: Page;
  /** Upcoming's sections, while it is shown. */
  private coming: UpcomingSection[] = [];
  /** The sections of No time or a filter, while it is shown. */
  private listed: ListSection[] = [];
  /** The saved filters have been looked for: a page of one that is not there is left. */
  private filtersRead = false;
  /** Said once that they cannot be read. */
  private filtersLost = false;
  /** The filters the list of pages was drawn with. */
  private pagesDrawn = '';
  /** The day whose week Upcoming's strip has, and a day gone to (drawn even when empty). */
  private at = '';
  private also: string | undefined;
  /** Upcoming is to be scrolled to this day once it is drawn. */
  private goTo: string | null = null;
  /** The days whose files were asked for, for their hours. */
  private readonly asks = new Set<string>();
  private readonly pages: HTMLElement;
  private readonly done: TasksDone;
  /** A row follows the mouse: the list stays as it is. */
  private drag: (() => void) | null = null;
  /** The press ended a drag: the click that follows opens nothing. */
  private dragged = false;
  /** What is on the screen: the same is not drawn again. */
  private drawn = '';
  /** A finger or the mouse is down on the list: a row must not go from under it. */
  private pressed = false;
  private waiting = false;
  /** The finger was held and opened the menu: the click that follows opens nothing. */
  private heldMenu = false;
  private touched = false;
  private stopHold: (() => void) | null = null;
  private link: ((click: MouseEvent) => string | null) | null = null;
  private readonly off: (() => void)[] = [];
  private closed = false;

  constructor(private readonly d: TasksTabDeps) {
    const doc = d.root.ownerDocument;
    this.writes = new DoorWrites({
      stores: d.stores,
      host: null,
      notice: (message) => d.notice(message),
      undoNotice: (message, undo) => d.undoNotice(message, undo),
      wrote: (path, sheet) => this.wrote(path, sheet),
      day: () => dateNow(),
      restartUndo: () => {},
    });
    ensureNoteStyles(doc); // (a formatted title; no map may be open)
    d.root.classList.add('ftd-tab');
    d.root.classList.toggle('ftd-phone', d.phone);
    d.root.tabIndex = -1;
    const last = d.kept.get(PAGE_KEY);
    this.on = last === 'upcoming' || last === 'none' || (typeof last === 'string' && last.startsWith('filter:')) ? last as Page : 'today';
    this.done = {
      move: () => this.moveToToday(), add: (when) => d.capture(when), go: (day) => this.go(day),
      edit: () => { const f = this.filter(); if (f) this.editFilter(f); },
      more: (at) => { const f = this.filter(); if (f) this.filterMenu(f, at); },
    };
    this.pages = d.root.appendChild(doc.createElement('nav'));
    this.pages.className = 'ftd-pages';
    this.pages.setAttribute('aria-label', 'Pages');
    this.body = d.root.appendChild(doc.createElement('div'));
    this.body.className = 'ftd-body';
    if (d.phone) {
      const plus = button(d.root, '+', () => d.capture(this.on === 'today' ? oneDay(this.d.now().today) : undefined));
      plus.className = 'ftd-plus';
      plus.setAttribute('aria-label', 'Add task');
    }
    this.sheet = new WhenSheet(d.root);
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement, name: K, f: (e: HTMLElementEventMap[K]) => void, capture = false): void => {
      el.addEventListener(name, f as EventListener, capture);
      this.off.push(() => el.removeEventListener(name, f as EventListener, capture));
    };
    on(this.body, 'pointerdown', (e) => this.press(e));
    on(this.body, 'click', (e) => this.click(e));
    // A filter in the list of pages: a right-click, or a finger held, opens its menu.
    on(this.pages, 'contextmenu', (e) => {
      const f = this.filterAt(e.target);
      if (!f) return;
      e.preventDefault();
      if (!(d.phone && this.touched)) this.filterMenu(f, { x: e.clientX, y: e.clientY });
    });
    on(this.pages, 'pointerdown', (e) => {
      this.heldMenu = false;
      this.touched = e.pointerType === 'touch';
      this.stopHold?.();
      this.stopHold = null;
      const f = d.phone && this.touched ? this.filterAt(e.target) : null;
      if (f) this.stopHold = holdToLift(e, doc, () => { this.stopHold = null; this.heldMenu = true; this.filterMenu(f, { x: e.clientX, y: e.clientY }); });
    });
    // (The click after a held finger does not also open the page.)
    on(this.pages, 'click', (e) => { if (this.heldMenu) { this.heldMenu = false; e.stopPropagation(); } }, true);
    on(this.body, 'scroll', () => this.follow());
    // (A link in a title would be dragged by the browser.)
    on(this.body, 'dragstart', (e) => e.preventDefault());
    on(this.body, 'contextmenu', (e) => {
      const r = this.rowAt(e.target);
      if (!r) return;
      e.preventDefault();
      // (On a phone the hold opened it already.)
      if (d.phone && this.touched) return;
      const box = (e.target as Element).getBoundingClientRect();
      this.menu(r, e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: box.left, y: box.bottom });
    });
    on(this.body, 'keydown', (e) => {
      const r = e.key === 'Enter' && (e.target as Element).matches('.ftd-title') ? this.rowAt(e.target) : null;
      if (r) { e.preventDefault(); this.open(r); }
    });
    this.off.push(d.days.watch(() => this.draw()), d.filters.watch(() => this.draw()));
  }

  private after(ms: number, f: () => void): void { (this.body.ownerDocument.defaultView ?? window).setTimeout(f, ms); }

  /** The tab is open or came back: a day file may have synced in too. */
  shown(): Promise<void> {
    // The phone's bottom bar may lie over the end of the list and the +.
    const room = this.d.phone ? bottomBarRoom(this.d.root) : null;
    this.d.root.style.setProperty('--ftd-room', `${room ?? 0}px`);
    this.asks.clear();
    void this.readDay();
    return this.refresh();
  }

  /** (watch tells of it; a day that cannot be read has no hours) */
  private readDay(): Promise<void> { return this.d.days.read(this.d.now().today).catch(() => {}); }

  /** A file of the vault changed while the tab is in sight. */
  changed(): void {
    if (this.soon) return;
    this.soon = true;
    this.after(REST, () => { this.soon = false; void this.refresh(); });
  }

  /** What is known is drawn, and what changed is read. */
  refresh(): Promise<void> {
    if (this.closed) return Promise.resolve();
    this.again = true;
    this.running ??= this.run().finally(() => { this.running = null; });
    return this.running;
  }

  private async run(): Promise<void> {
    while (this.again && !this.closed) {
      this.again = false;
      await this.pass().catch((e: unknown) => { this.d.notice(`Forma: could not read the tasks: ${(e as Error).message}`); });
    }
  }

  /** The saved filters, as their file has them now. */
  private async readFilters(): Promise<void> {
    try {
      await this.d.filters.read();
      this.filtersLost = false;
    } catch (e) {
      if (!this.filtersLost) this.d.notice(`Forma: could not read the filters: ${(e as Error).message}`);
      this.filtersLost = true;
    }
    this.filtersRead = true;
  }

  private async pass(): Promise<void> {
    await this.readFilters();
    const there = this.d.index.tasksNow().filter((f) => !isConflictCopy(f.path)); // (a copy goes into its map again)
    const paths = new Set(there.map((f) => f.path));
    for (const path of [...this.files.keys()]) if (!paths.has(path)) this.files.delete(path);
    const todo: string[] = [];
    for (const { path, version, tasks } of there) {
      const known = this.files.get(path);
      if (tasks === undefined) todo.push(path);
      // (What we wrote to it is newer than what the vault says it has.)
      else if (known?.past === undefined || known.past !== version) this.files.set(path, { tasks, version });
    }
    this.reading = todo.filter((p) => !this.files.has(p)).length;
    this.draw();
    const versions = new Map(there.map((f) => [f.path, f.version]));
    const writes = new Map(this.written);
    let last = Date.now();
    await this.d.index.readTasks(todo, (path, tasks) => {
      if (this.closed) return false;
      if (this.written.get(path) === writes.get(path)) {
        const wait = tasks ? undefined : RETRY[this.failed.get(path) ?? 0];
        if (tasks) this.failed.delete(path);
        else if (wait !== undefined) {
          this.failed.set(path, (this.failed.get(path) ?? 0) + 1);
          this.after(wait, () => void this.refresh());
        }
        const known = this.files.get(path);
        if (!known) this.reading--;
        if (wait === undefined || !known?.tasks) this.files.set(path, { tasks, version: versions.get(path)! });
      }
      if (Date.now() - last >= DRAW_EVERY) { this.draw(); last = Date.now(); }
      return !this.again; // (something changed meanwhile: what was read is kept, and the rest is asked for anew)
    });
    if (!this.again) this.reading = 0;
    this.draw();
  }

  /** File [path] was written from here: its Nodes as they are now. */
  private wrote(path: string, sheet: RawSheet): void {
    const known = this.files.get(path);
    this.files.set(path, { tasks: tasksIn(sheet), version: null, past: known ? known.past ?? known.version : undefined });
    this.written.set(path, (this.written.get(path) ?? 0) + 1);
    this.draw();
  }

  /** Midnight (06:00 with ☀ / ☾) may have passed: asked now and then. */
  look(): void { if (this.d.now().today !== this.day) this.draw(); }

  /** The tab is out of sight: what was ticked goes from the page. */
  left(): void {
    if (this.ticked.size === 0) return;
    this.ticked.clear();
    this.draw();
  }

  /** Waits for what was asked so far (tests). */
  async idle(): Promise<void> {
    await this.writes.idle();
    while (this.running) await this.running;
  }

  close(): void {
    this.closed = true;
    this.drag?.();
    this.stopHold?.();
    this.sheet.close();
    for (const f of this.off.splice(0)) f();
  }

  // ------------------------------------------------------------ the pages

  private show(page: Page): void {
    if (page === this.on) {
      this.draw();
      if (page === 'upcoming') this.go(this.d.now().today);
      else this.body.scrollTop = 0;
      return;
    }
    this.on = page;
    this.d.kept.set(PAGE_KEY, page);
    this.at = this.day;
    this.also = undefined;
    this.goTo = null;
    this.drawn = '';
    this.body.scrollTop = 0;
    this.draw();
    this.body.scrollTop = 0;
  }

  /** Upcoming goes to day [day]: it is drawn even when nothing is on it, and stands under the strip. */
  private go(day: string): void {
    const to = day < this.day ? this.day : day;
    this.at = to;
    this.also = to;
    this.goTo = to;
    this.draw();
  }

  private reveal(): void {
    const to = this.goTo;
    if (to === null) return;
    const section = this.body.querySelector<HTMLElement>(`.ftd-section[data-period="${to}"]`);
    if (!section) return;
    this.goTo = null;
    const top = this.body.querySelector<HTMLElement>('.ftd-top')?.offsetHeight ?? 0;
    this.body.scrollTop = to === this.day ? 0 : this.body.scrollTop + section.getBoundingClientRect().top - this.body.getBoundingClientRect().top - top;
    this.strip();
  }

  /** The strip's week follows the list as it scrolls. */
  private follow(): void {
    const top = this.body.querySelector<HTMLElement>('.ftd-top');
    if (this.on !== 'upcoming' || !top) return;
    const line = top.getBoundingClientRect().bottom + 2;
    let day = this.day;
    for (const section of this.body.querySelectorAll<HTMLElement>('.ftd-section')) {
      if (section.getBoundingClientRect().top > line) break;
      const key = section.dataset.period!;
      // (A larger period says no week.)
      if (levelOf(key) === 'day') day = key;
    }
    if (weekStart(day) === weekStart(this.at)) return;
    this.at = day;
    this.strip();
  }

  private strip(): void {
    const top = this.body.querySelector<HTMLElement>('.ftd-top');
    if (!top) return;
    const back = this.focusKept();
    drawStrip(top, this.at, this.day, this.done);
    back();
  }

  private draw(): void {
    if (this.closed) return;
    if (this.pressed) {
      if (!this.waiting) this.after(PRESS, () => { if (this.waiting) this.letGo(); });
      this.waiting = true;
      return;
    }
    this.waiting = false;
    // (Which filter the page is of is not known before they are read: nothing else is drawn in its place.)
    if (filterId(this.on) !== null && !this.filtersRead) return;
    const { today, start } = this.d.now();
    if (today !== this.day) {
      this.day = today;
      this.ticked.clear();
      this.asks.clear();
      this.at = today;
      this.also = undefined;
      void this.readDay();
    }
    const known = [...this.files].sort(([a], [b]) => (a < b ? -1 : 1));
    const files = known.flatMap(([path, k]) => (k.tasks ? [{ path, tasks: k.tasks }] : []));
    const hoursOn = (day: string): ReturnType<typeof hoursOf> => hoursOf(this.d.days.joined(day).hours, start);
    const filters = this.d.filters.list;
    if (filterId(this.on) !== null && this.filtersRead && !this.filter()) this.on = 'today';
    this.page = todayPage(files, today, hoursOn(today), this.ticked);
    this.coming = this.on === 'upcoming' ? upcomingPage(files, today, hoursOn, this.ticked, this.also) : [];
    const every = everyTask(files), noTime = noTimeRows(files, this.ticked, every), shown = this.filter();
    this.listed = this.on === 'none' ? [{ key: 'none', name: 'No time', rows: noTime }] : shown ? filterSections(files, today, hoursOn(today), this.ticked, shown.chips, every) : [];
    for (const r of [...this.page.overdue, ...this.page.today, ...this.page.week, ...this.coming.flatMap((s) => s.rows), ...this.listed.flatMap((s) => s.rows)]) {
      // One ticked here that is open again (Undo, or changed in its map) is a row like any other.
      if (r.status !== 'done' && !this.asked.has(r.key)) this.ticked.delete(r.key);
      r.status = this.asked.get(r.key) ?? r.status;
    }
    const open = (rows: readonly { key: string; status: Status }[]): number => rows.filter((r) => (this.asked.get(r.key) ?? r.status) !== 'done').length;
    this.drawFilterPages(filters);
    markPages(this.pages, this.on, new Map<Page, number>([
      ['today', open([...this.page.overdue, ...this.page.today])], ['none', open(noTime)],
      // (Only counted: the rows of a filter are made for the page shown.)
      ...filters.map((f) => [filterPage(f.id), open(fitting(every, today, this.ticked, f.chips))] as const),
    ]));
    // The hours of the other days that have rows: asked once, and drawn when they are read (days.watch).
    for (const s of this.coming) {
      if (s.level !== 'day' || s.rows.length === 0 || this.asks.has(s.key)) continue;
      this.asks.add(s.key);
      void this.d.days.read(s.key).catch(() => {});
    }
    const reading = this.reading, lost = known.filter(([, k]) => k.tasks === null).map(([path]) => path);
    const look: TasksLook | UpcomingLook | ListLook = this.on === 'today' ? { page: this.page, today, reading, lost }
      : this.on === 'upcoming' ? { sections: this.coming, today, reading, lost }
        : listLook(this.filter(), this.listed, { today, reading, lost });
    const key = JSON.stringify([this.on, look]);
    if (key === this.drawn) { this.reveal(); return; }
    this.drawn = key;
    const top = this.body.scrollTop, back = this.focusKept();
    this.body.replaceChildren();
    this.body.classList.toggle('is-upcoming', this.on === 'upcoming');
    if ('chips' in look) drawList(this.body, look, this.d.colours, this.done);
    else if ('sections' in look) drawUpcoming(this.body, look, this.at, this.d.colours, this.done);
    else drawTasks(this.body, look, this.d.colours, this.done);
    this.body.scrollTop = top;
    this.reveal();
    back();
  }

  /** The keyboard keeps its place: what returns puts it on the same control of the list as drawn anew. */
  private focusKept(): () => void {
    const at = this.body.ownerDocument.activeElement;
    if (!at || !this.body.contains(at)) return () => {};
    // A control of a row goes with its row; another is told by its words and its section or day.
    const spot = (el: Element): string => {
      const row = el.closest<HTMLElement>(ROW)?.dataset.row;
      return [el.className.split(' ')[0], ...(row === undefined ? [el.getAttribute('aria-label') ?? el.textContent ?? '', el.closest<HTMLElement>('[data-period]')?.dataset.period ?? ''] : [row])].join('\n');
    };
    const was = spot(at);
    return () => {
      if (at.isConnected) return;
      ([...this.body.querySelectorAll<HTMLElement>('button, [tabindex]')].find((el) => spot(el) === was) ?? this.d.root).focus({ preventScroll: true });
    };
  }

  /** The rows of the page shown. */
  private rows(): TaskRow[] {
    if (this.on === 'today') return [...this.page.overdue, ...this.page.today, ...this.page.week];
    return (this.on === 'upcoming' ? this.coming : this.listed).flatMap((s) => s.rows);
  }

  // ------------------------------------------------------------ the saved filters

  /** The filter of the page shown. */
  private filter(): SavedFilter | null { return this.d.filters.list.find((f) => f.id === filterId(this.on)) ?? null; }

  private filterAt(target: EventTarget | null): SavedFilter | null {
    const page = (target as Element | null)?.closest<HTMLElement>('.ftd-page')?.dataset.page;
    return page ? this.d.filters.list.find((f) => filterPage(f.id) === page) ?? null : null;
  }

  /** The list of pages is drawn anew when the filters are others; it stays scrolled, and the keyboard keeps its place. */
  private drawFilterPages(filters: readonly SavedFilter[]): void {
    const names = JSON.stringify(filters.map((f) => [f.id, f.name]));
    if (names === this.pagesDrawn) return;
    this.pagesDrawn = names;
    const left = this.pages.scrollLeft, top = this.pages.scrollTop, at = (this.pages.ownerDocument.activeElement as HTMLElement | null)?.closest<HTMLElement>('.ftd-page')?.dataset.page;
    drawPages(this.pages, filters, { show: (page) => this.show(page), newFilter: () => this.newFilter() });
    this.pages.scrollLeft = left;
    this.pages.scrollTop = top;
    if (at) this.pages.querySelector<HTMLElement>(`.ftd-page[data-page="${at}"]`)?.focus({ preventScroll: true });
  }

  private changeFilters(change: FilterChange, then?: (was: Awaited<ReturnType<FilterStore['change']>>) => void): void {
    void this.d.filters.change(change).then(
      (was) => { if (this.closed) return; then?.(was); this.draw(); },
      (e: unknown) => this.d.notice(`Forma: could not save: ${(e as Error).message}`),
    );
  }

  private newFilter(): void {
    const id = newFilterId();
    openFilterBox(this.d.root.ownerDocument, {
      title: 'New filter', name: '', chips: [], tags: () => this.d.tags(),
      save: (name, chips) => this.changeFilters({ do: 'put', id, name, chips }, () => this.show(filterPage(id))),
    });
  }

  private editFilter(f: SavedFilter): void {
    openFilterBox(this.d.root.ownerDocument, {
      title: 'Edit filter', name: f.name, chips: f.chips, tags: () => this.d.tags(),
      save: (name, chips) => this.changeFilters({ do: 'put', id: f.id, name, chips }),
    });
  }

  /** Delete takes away only the filter, never a task; Undo brings it back to its place. */
  private filterMenu(f: SavedFilter, at: MenuPoint): void {
    const list = this.d.filters.list, i = list.findIndex((x) => x.id === f.id);
    this.d.menu([
      { title: 'Edit…', icon: 'pencil', onClick: () => this.editFilter(f) },
      ...(i > 0 ? [{ title: 'Move up', icon: 'arrow-up', onClick: () => this.changeFilters({ do: 'move', id: f.id, by: -1 }) }] : []),
      ...(i < list.length - 1 ? [{ title: 'Move down', icon: 'arrow-down', onClick: () => this.changeFilters({ do: 'move', id: f.id, by: 1 }) }] : []),
      { separator: true },
      {
        title: 'Delete filter', icon: 'trash-2',
        onClick: () => this.changeFilters({ do: 'remove', id: f.id }, (was) => {
          if (was) this.d.undoNotice(`Forma: deleted the filter "${f.name}".`, () => this.changeFilters({ do: 'restore', filter: was.filter, at: was.at }));
        }),
      },
    ], at);
  }

  private rowAt(target: EventTarget | null): TaskRow | null {
    const key = (target as Element | null)?.closest<HTMLElement>(ROW)?.dataset.row;
    return key === undefined ? null : this.rows().find((r) => r.key === key) ?? null;
  }

  // ------------------------------------------------------------ presses

  private letGo(): void {
    if (this.drag) return;
    this.pressed = false;
    if (this.waiting) this.draw();
  }

  private press(e: PointerEvent): void {
    this.pressed = true;
    this.heldMenu = false;
    this.dragged = false;
    this.touched = e.pointerType === 'touch';
    // (Anywhere: the finger may lift outside the list. The click comes right after the lift and must find its row.)
    const doc = this.body.ownerDocument, ends = ['pointerup', 'pointercancel'] as const;
    const up = (): void => { for (const name of ends) doc.removeEventListener(name, up, true); this.after(0, () => this.letGo()); };
    for (const name of ends) doc.addEventListener(name, up, true);
    this.link = linkPress(e);
    this.stopHold?.();
    this.stopHold = null;
    const r = this.d.phone && this.touched ? this.rowAt(e.target) : null;
    if (r) this.stopHold = holdToLift(e, this.body.ownerDocument, () => { this.stopHold = null; this.heldMenu = true; this.menu(r, { x: e.clientX, y: e.clientY }); });
    this.lift(e);
  }

  /** With the mouse a row of Upcoming can be dragged to another day. */
  private lift(e: PointerEvent): void {
    this.drag?.();
    const target = e.target as Element, row = target.closest<HTMLElement>(ROW);
    if (this.on !== 'upcoming' || e.pointerType !== 'mouse' || e.button !== 0 || !row || target.closest(TICK)) return;
    const r = this.rowAt(target);
    if (!r || !r.task.takes.when) return;
    const from = row.closest<HTMLElement>('.ftd-section')?.dataset.period;
    const to = (period: string): When | null => {
      if (period === from) return null;
      const when = movedTo(r.task.when, period, levelOf(period) !== 'day');
      return when && !sameWhen(when, r.task.when) ? when : null;
    };
    this.drag = dragRow(e, {
      root: this.d.root, body: this.body, row,
      over: () => this.body.querySelector<HTMLElement>('.ftd-top'),
      can: (period) => to(period) !== null,
      lift: () => { this.dragged = true; },
      drop: (period) => { const when = to(period); if (when) this.setTime(r, when); },
      // (The list held still while the row was carried: the press is over.)
      end: () => { this.drag = null; this.after(0, () => this.letGo()); },
    });
  }

  private click(e: MouseEvent): void {
    // (A click made by the keyboard has no press before it.)
    const link = e.detail === 0 ? null : this.link;
    this.link = null;
    const r = this.rowAt(e.target);
    if (!r) return;
    if (this.dragged) { this.dragged = false; return; }
    if (this.heldMenu) { this.heldMenu = false; return; }
    if ((e.target as Element).closest(TICK)) { this.tick(r); return; }
    const href = link?.(e) ?? null;
    if (href !== null) { e.preventDefault(); this.d.link(href, r.file); return; }
    // (On a computer only the title goes to the Node; a finger may hit the whole row.)
    if (this.d.phone || (e.target as Element).closest('.ftd-title')) this.open(r);
  }

  private open(r: TaskRow): void { this.d.open(r.file, r.task.note ?? r.task.id); }

  private menu(r: TaskRow, at: MenuPoint): void {
    const { task: t } = r, open = openInMapItem(t.id);
    const items: MenuItem[] = [
      ...(t.takes.when ? [{ title: WHEN_PICK.title, icon: WHEN_PICK.icon, onClick: () => this.pick(r) }] : []),
      ...(t.takes.priority ? [{
        ...PRIORITY_HEAD,
        items: [...PRIORITIES, 0 as const].map((p) => ({ title: p ? `Priority ${p}` : 'No priority', checked: t.priority === p, onClick: () => this.write(r, takesPriority, (sheet) => priorityOn(sheet.rootTopic, [t.id], p), p ? `P${p}` : 'No priority') })),
      }] : []),
      ...(t.takes.status ? [{ ...STATUS_HEAD, items: STATUSES.map((s) => ({ title: STATUS_TITLES[s], checked: r.status === s, onClick: () => this.setStatus(r, s) })) }] : []),
      ...(t.takes.tags ? [{ title: TAGS.title, icon: TAGS.icon, onClick: () => { void this.tagBox(r); } }] : []),
    ];
    if (items.length > 0) items.push({ separator: true });
    items.push({ title: open.title, icon: open.icon, onClick: () => this.open(r) });
    this.d.menu(items, at);
    this.letGo(); // (the menu may keep the end of the press to itself)
  }

  private pick(r: TaskRow): void {
    const current = r.task.when;
    askWhen({ sheet: this.d.phone ? this.sheet : null, dialogs: this.d.dialogs, root: this.d.root }, `When · ${r.task.title}`, {
      current, timed: current !== null, today: this.day,
      pick: (when) => { if (!sameWhen(when, current)) this.setTime(r, when); },
    });
  }

  private async tagBox(r: TaskRow): Promise<void> {
    let store: MapStore;
    try { store = await this.d.stores.open(r.file); } catch (e) { this.d.notice(`Forma: could not read ${r.file}: ${(e as Error).message}`); return; }
    if (this.closed) { this.d.stores.release(store); return; }
    let others: string[] = [], again = (): void => {};
    openTagBox(this.d.root.ownerDocument, {
      rows: (query) => {
        const root = store.doc.sheets[0].rootTopic, t = findTopic(root, r.task.id);
        return t ? tagRows(root, [t], others, query) : [];
      },
      toggle: (name, on) => { void this.write(r, takesTags, (sheet) => tagOn(sheet.rootTopic, [r.task.id], name, on), on ? `#${name}` : `without #${name}`).then(() => again()); },
      loaded: (refresh) => {
        again = refresh;
        void this.d.tags().then((names) => { others = names; refresh(); }, () => {});
      },
      onClose: () => { again = () => {}; this.d.stores.release(store); this.d.root.focus({ preventScroll: true }); },
    });
  }

  // ------------------------------------------------------------ what is written

  /** [edit] on the file of [r], whose Node [takes] it (else it changed meanwhile, and that is told); [what]: what became of it, for the notice. */
  private write(r: TaskRow, takes: (root: RawTopic, t: RawTopic | null) => boolean, edit: (sheet: RawSheet) => boolean, what: string): Promise<boolean> {
    return this.each([r.file], (sheet) => edit(sheet) || (takes(sheet.rootTopic, findTopic(sheet.rootTopic, r.task.id)) && 'same'), () => `"${r.task.title}" → ${what}`);
  }

  private each(files: string[], edit: (sheet: RawSheet, path: string) => boolean | 'same', what: () => string): Promise<boolean> {
    return this.writes.each(files, edit, what).then((done) => { if (done.length < files.length) this.changed(); return done.length > 0; }, (e: unknown) => { this.d.notice(`Forma: could not save: ${(e as Error).message}`); return false; });
  }

  /** A tick, or one taken back: a Node ticked here gets the status it had. */
  private tick(r: TaskRow): void { this.setStatus(r, r.status === 'done' ? this.ticked.get(r.key) ?? 'backlog' : 'done'); }

  private setStatus(r: TaskRow, to: Status): void {
    const { auto, task: { id, title, roll } } = r;
    // Backlog on a door is none by hand (board/model.ts): it goes by the tasks in its file again.
    const status = to === 'backlog' && auto && roll?.door && roll.kids.length === 0 ? auto : to;
    if (r.status === status) {
      if (status !== to) this.d.notice(`Forma: "${title}" goes by the tasks in its file.`);
      return;
    }
    if (status === 'done') this.ticked.set(r.key, r.status);
    this.asked.set(r.key, status);
    // (The press that asked for it may still be down: drawn when it is over.)
    this.draw();
    const edit = ({ rootTopic: root }: RawSheet): boolean => {
      const t = auto ? findTopic(root, id) : null;
      return auto && t && takesStatus(root, t) ? setStatusOver(t, status, auto, dateNow()) : statusOn(root, [id], status, dateNow());
    };
    void this.write(r, takesStatus, edit, STATUS_TITLES[status]).then(() => {
      if (this.asked.get(r.key) === status) this.asked.delete(r.key);
      this.draw();
    });
  }

  private setTime(r: TaskRow, when: When | null): void {
    void this.write(r, takesWhen, (sheet) => timesOn(sheet.rootTopic, new Map([[r.task.id, when]])), when ? whenLabel(when, this.day) : 'No time');
  }

  /** What is late goes to today, in all its files at once; days with an end stay as long. Looked at again as it is written: one done or moved meanwhile stays. */
  private moveToToday(): void {
    const today = this.day, open = this.page.overdue.filter((r) => r.status !== 'done');
    // (Whether a door is done is not known before every file is read.)
    const whole = this.reading === 0 && [...this.files.values()].every((k) => k.tasks !== null);
    const late = whole ? open : open.filter((r) => !r.task.roll);
    if (late.length < open.length) this.d.notice(`Forma: not every file is read, so what stands for another file was not moved: ${open.filter((r) => r.task.roll).map((r) => `"${r.task.title}"`).join(', ')}.`);
    if (late.length === 0) return;
    const byFile = new Map<string, TaskRow[]>();
    for (const r of late) byFile.set(r.file, [...(byFile.get(r.file) ?? []), r]);
    let moved: TaskRow[] = [];
    const edit = (sheet: RawSheet, path: string): boolean => {
      const root = sheet.rootTopic, times = new Map<string, When>();
      for (const r of byFile.get(path)!) {
        const t = findTopic(root, r.task.id), when = t && whenOf(t);
        // (Whether one with a door in it is done, only the list knows.)
        if (t && when && missed(when, today, today) && (r.task.roll || rolledStatus(t) !== 'done')) times.set(r.task.id, broughtTo(when, today, today));
      }
      if (!timesOn(root, times)) return false;
      moved = [...moved, ...byFile.get(path)!.filter((r) => times.has(r.task.id))];
      return true;
    };
    void this.each([...byFile.keys()], edit, () => `${moved.length === 1 ? `"${moved[0].task.title}"` : `${moved.length} Nodes`} → ${whenLabel({ start: today, end: today }, today)}`);
  }
}

