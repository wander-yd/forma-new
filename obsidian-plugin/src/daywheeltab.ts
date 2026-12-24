// The time levels of the Daywheel tab (docs/design/planner-levels.md §5, step B4): the same path from the year to the day
// as a Daywheel box has, outside any map. It reads the Master map through the file's one document (store/registry.ts), with
// the files behind its doors hung under them, and follows every change of them. What it writes (a tick, a time) goes to the
// file the Node lives in, as one undo step of that file, with Undo on a notice (doorwrite.ts, with no view): the tab has no
// Ctrl+Z of the map. No Obsidian: what it needs from the app is given (obsidian/daywheel.ts).

import { type RawSheet, findTopic } from './xmind';
import { type Joined, joinDoors, joinNotes } from './joined';
import { type DoorSource, DoorSheets } from './doorsheets';
import { DoorWrites } from './doorwrite';
import type { MapStore, StoreView } from './store/mapstore';
import { statusOn, timesOn } from './cardedits';
import { WHEN_PICK, openInMapItem } from './menuitems';
import { STATUS_TITLES, type Status, today } from './board/model';
import { type When, sameWhen, whenLabel, whenOf } from './when';
import { takesWhen } from './whenmarks';
import { plainTitle } from './note/words';
import { dayOf } from './core/days';
import type { Dialogs, MenuItem, MenuPoint } from './core/platform';
import type { KeyValue } from './space/viewmemory';
import { LevelScreen } from './planner/levelscreen';
import { levelFor, withLevel } from './planner/levelkeep';
import type { DaywheelLevels, DaywheelScreen } from './planner/platform';
import type { DaywheelLook } from './planner/box';
import { BoardDrag, holdToLift } from './board/drag';
import { type TaskSource, drawHourChoices, hourTasks, putInHour } from './planner/hourput';
import { hourPut } from './planner/moves';
import { drawWhenPicker, type WhenExtra, type WhenPickerOptions } from './ui/whenpicker';
import { WhenSheet } from './mapview/whensheet';

export interface DaywheelTabDeps {
  /** What the Daywheel is drawn in: the When sheet stands in it, and it takes the keys. */
  root: HTMLElement;
  /** A phone or tablet: one list, and a finger held on a card picks its time. */
  phone: boolean;
  /** The vault path of the Master map ('' when none is picked). */
  master(): string;
  exists(path: string): boolean;
  /** The one document of each map file, shared with the tabs that show it. */
  stores: { open(path: string): Promise<MapStore>; release(store: MapStore): void };
  /** The reads of the files behind the doors. */
  index: DoorSource;
  /** Waits so many ms (doorsheets.ts). */
  later?(ms: number): Promise<void>;
  notice(message: string): void;
  undoNotice(message: string, undo: () => void): void;
  menu(items: MenuItem[], at: MenuPoint): void;
  dialogs: Dialogs;
  /** Opens map file [path] at Node [id]. */
  open(path: string, id: string): void;
  /** A link in a card's title, written in file [from]. */
  link(href: string, from: string): void;
  /** This device's store: the level and the look the tab was left on. */
  kept: KeyValue;
  colours: string[];
}

const LEVEL_KEY = 'forma-daywheel-levels', LOOK_KEY = 'forma-daywheel-tab-look';
/** The tab's own entry in the kept levels (a box has its Node's id). */
const TAB = 'tab';
const NO_MASTER = 'Pick your Master map in the Forma settings to see its tasks here.';
const EMPTY: RawSheet = { id: 'none', rootTopic: { id: 'none', title: '' } };
const CARD = '[data-tcard]';

export class DaywheelTabLevels {
  private readonly screen: LevelScreen;
  /** The Master map's document, held while the tab is open. */
  private held: { path: string; store: MapStore } | null = null;
  /** One at a time: what asked last is what is held. */
  private holding: Promise<void> = Promise.resolve();
  private readonly doors: DoorSheets;
  private readonly writes: DoorWrites;
  private readonly sheet: WhenSheet;
  /** Moves with every change of the Master map. */
  private changes = 0;
  /** The joined read as last made, and the counts it was made at. */
  private made: { changes: number; generation: number; joined: Joined; version: number } | null = null;
  private version = 0;
  /** The Master map that could not be read: told once, and said on the pages until it can be. */
  private failed: string | null = null;
  private selected: string | null = null;
  private stopHold: (() => void) | null = null;
  /** A card of a day carried onto an hour (a computer: the columns take none). */
  private readonly drag: BoardDrag;
  private readonly off: (() => void)[] = [];
  private closed = false;
  /** What the Master map's document tells: drawn again after an edit anywhere, or a newer file. */
  private readonly view: StoreView = { typing: false, settle: () => {}, changed: () => this.changed() };

  /** [app]: the Daywheel the levels stand around, made with [levels] right after this. */
  constructor(private readonly d: DaywheelTabDeps, private readonly app: () => DaywheelScreen) {
    this.doors = new DoorSheets(d.index, () => this.screen.refresh(), d.later);
    this.writes = new DoorWrites({
      stores: d.stores,
      host: null,
      notice: (message) => d.notice(message),
      undoNotice: (message, undo) => d.undoNotice(message, undo),
      wrote: (path, sheet) => this.doors.wrote(path, sheet),
      day: () => today(),
      restartUndo: () => {},
    });
    d.root.classList.add('pl-tab', 'has-levels');
    d.root.classList.toggle('pl-phone', d.phone);
    this.sheet = new WhenSheet(d.root);
    this.drag = new BoardDrag(d.root, () => {}, {
      card: 'tcard', row: 'col', prefix: 'fs', title: '.fs-title', add: '.fs-add', ordered: false,
      cell: () => null,
      takes: (_id, x, y) => { const hour = this.app().hourUnder(x, y); this.app().markHour(hour); return hour !== null; },
      take: (id, x, y) => { const hour = this.app().hourUnder(x, y); if (hour !== null) this.put(id, hour); },
      list: (x, y) => d.root.ownerDocument.elementFromPoint(x, y)?.closest<HTMLElement>('.pl-list') ?? null,
      started: () => this.screen.hold(true),
      ended: () => { this.app().markHour(null); this.screen.hold(false); },
    });
    this.screen = new LevelScreen(d.root.ownerDocument, levelFor(d.kept.get(LEVEL_KEY), TAB), {
      list: d.phone,
      drags: false,
      read: () => this.read(),
      day: (day) => {
        d.root.classList.toggle('is-level', day === null);
        if (day !== null) void this.app().go(day);
      },
      today: () => this.app().today(),
      look: () => this.look(),
      setLook: (look) => { d.kept.set(LOOK_KEY, look); this.screen.refresh(); },
      keep: (level) => d.kept.set(LEVEL_KEY, withLevel(d.kept.get(LEVEL_KEY), TAB, level)),
      menu: (items, at) => d.menu(items, at),
      tick: (node, status) => this.setStatus([node], status === 'done' ? 'backlog' : 'done'),
      press: (node, e, el) => this.press(node, e, el),
      click: () => {},
      setTimes: (times) => this.setTimes(times),
      pick: (node) => this.pick(node),
      giveKeys: () => d.root.focus({ preventScroll: true }),
      open: (node) => this.openNode(node),
      link: (href, node) => d.link(href, (node && (this.joined()?.words.get(node) ?? this.homeOf(node))) || d.master()),
      selected: () => (this.selected ? [this.selected] : []),
      colours: d.colours,
    });
    // (A right-click, or the system's own for a finger held: on a phone the hold opens the time instead, press.)
    const menu = (e: MouseEvent): void => {
      const card = (e.target as Element).closest<HTMLElement>(CARD);
      if (!card) return;
      e.preventDefault();
      if (!d.phone) this.cardMenu(card.dataset.tcard!, card.dataset.status, { x: e.clientX, y: e.clientY });
    };
    // While a finger carries a card, the list it was lifted from must not scroll away with it (the browser would take the touch).
    const still = (e: TouchEvent): void => { if (this.drag.holding) e.preventDefault(); };
    d.root.addEventListener('touchmove', still, { passive: false });
    this.off.push(() => d.root.removeEventListener('touchmove', still));
    for (const list of [this.screen.page, this.screen.tasks]) {
      list.addEventListener('contextmenu', menu);
      this.off.push(() => list.removeEventListener('contextmenu', menu));
    }
  }

  /** What the Daywheel is made with (DaywheelPlatform.levels). */
  get levels(): DaywheelLevels {
    const s = this.screen;
    return { head: s.head, tasks: s.tasks, page: s.page, shown: (day, corrupt) => s.shown(day, corrupt), links: hourTasks(this.tasks(), (day, hours) => s.timed(day, hours)) };
  }

  /** The tasks hours are linked to: the Master map with the files behind its doors. */
  private tasks(): TaskSource {
    return {
      root: () => this.joined()?.sheet.rootTopic ?? null,
      fileOf: (id) => this.homeOf(id) ?? this.d.master(),
      setTimes: (times) => this.setTimes(times),
      setStatus: (ids, status) => this.setStatus(ids, status),
      go: (id, file) => this.d.open(this.homeOf(id) ?? file, id),
      alive: () => !this.closed,
    };
  }

  private put(id: string, hour: number): void {
    putInHour(this.app(), this.tasks(), id, hour, this.screen.period);
  }

  /** Is a year, quarter, month or week shown, and not a day? */
  get away(): boolean { return this.screen.level !== 'day'; }

  /** The Daywheel is open: the levels draw, and the Master map is read. */
  start(): Promise<void> {
    this.screen.start();
    return this.refresh();
  }

  /** The tab came back, or a file of the vault changed: the Master map may be another now, and the files behind it newer. */
  refresh(): Promise<void> {
    this.holding = this.holding.then(() => this.hold()).then(() => {
      if (this.closed) return;
      if (this.held) void this.doors.refresh({ path: this.held.path, sheet: this.held.store.doc.sheets[0] });
      this.screen.refresh();
      this.screen.settle();
    }).catch((e: unknown) => { this.d.notice(`Forma: could not read ${this.d.master()}: ${(e as Error).message}`); });
    return this.holding;
  }

  /** Waits for what was asked so far (tests). */
  idle(): Promise<void> { return this.holding.then(() => this.writes.idle()); }

  close(): void {
    this.closed = true;
    this.stopHold?.();
    this.drag.cancel();
    this.sheet.close();
    this.screen.close();
    this.doors.close();
    for (const f of this.off.splice(0)) f();
    this.let_go();
  }

  private let_go(): void {
    if (!this.held) return;
    this.held.store.detach(this.view);
    this.d.stores.release(this.held.store);
    this.held = null;
    this.made = null;
  }

  /** Holds the document of the Master map as it is picked now. */
  private async hold(): Promise<void> {
    const path = this.d.master();
    if (this.closed) return;
    if (this.held && (this.held.path !== path || !this.d.exists(path))) this.let_go();
    if (this.failed && (this.failed !== path || !this.d.exists(path))) this.failed = null;
    if (this.held || !path || !this.d.exists(path)) return;
    let store: MapStore;
    try {
      store = await this.d.stores.open(path);
    } catch (e) {
      // (Every change of a file of the vault asks again: a half-synced file is told once.)
      if (this.failed !== path) this.d.notice(`Forma: could not read ${path}: ${(e as Error).message}`);
      this.failed = path;
      return;
    }
    this.failed = null;
    if (this.closed) { this.d.stores.release(store); return; }
    store.attach(this.view);
    this.held = { path, store };
    this.changes++;
  }

  /** The Master map was changed (here, in a tab of it, or by another device). */
  private changed(): void {
    this.changes++;
    if (this.held) void this.doors.refresh({ path: this.held.path, sheet: this.held.store.doc.sheets[0] });
    this.screen.refresh();
  }

  private joined(): Joined | null {
    const h = this.held;
    if (!h) return null;
    const { changes, made } = this, { generation } = this.doors;
    if (made && made.changes === changes && made.generation === generation) return made.joined;
    const master = { path: h.path, sheet: h.store.doc.sheets[0] };
    const joined = joinDoors(master, this.doors.read);
    this.made = { changes, generation, joined, version: ++this.version };
    // A file not read yet is read in the background; the page is drawn again when it comes.
    if (joined.doors.some((x) => x.state === 'unread')) void this.doors.refresh(master);
    return joined;
  }

  private read(): { sheet: RawSheet; version: number; notes: readonly string[] } | null {
    const joined = this.joined();
    if (joined) return { sheet: joined.sheet, version: this.made!.version, notes: joinNotes(joined) };
    const picked = this.d.master();
    if (picked && picked === this.failed && this.away) return { sheet: EMPTY, version: -1, notes: [`${picked} cannot be read: its tasks are not shown.`] };
    // (Picked and not read yet: nothing for a moment. A day keeps to itself when there is no Master map.)
    if ((picked && this.d.exists(picked)) || !this.away) return null;
    return { sheet: EMPTY, version: 0, notes: [NO_MASTER] };
  }

  private look(): DaywheelLook { return this.d.kept.get(LOOK_KEY) === 'wheel' ? 'wheel' : 'columns'; }

  // ------------------------------------------------------------ what is written

  private named(ids: readonly string[]): string {
    if (ids.length !== 1) return `${ids.length} Nodes`;
    const root = this.made?.joined.sheet.rootTopic;
    const t = root && findTopic(root, ids[0]);
    return `"${plainTitle(t?.title ?? '').split('\n')[0].trim() || 'Untitled'}"`;
  }

  private write(edit: (sheet: RawSheet) => unknown, what: string): void {
    void this.writes.write(() => this.joined(), edit, what).catch((e: unknown) => { this.d.notice(`Forma: could not save: ${(e as Error).message}`); });
  }

  private setStatus(ids: string[], status: Status): void {
    this.write((sh) => statusOn(sh.rootTopic, ids, status, today()), `${this.named(ids)} → ${STATUS_TITLES[status]}`);
  }

  private setTimes(times: ReadonlyMap<string, When | null>): void {
    const day = dayOf();
    const said = new Set([...times.values()].map((w) => (w ? whenLabel(w, day) : 'No time')));
    this.write((sh) => timesOn(sh.rootTopic, times), `${this.named([...times.keys()])} ${said.size === 1 ? `→ ${[...said][0]}` : 'moved'}`);
  }

  // ------------------------------------------------------------ presses and menus

  private select(id: string): void {
    this.selected = id;
    this.screen.mark([id]);
  }

  private press(id: string, e: PointerEvent, el: HTMLElement | null): void {
    this.select(id);
    this.stopHold?.();
    this.stopHold = null;
    if (!el) return;
    const touch = e.pointerType === 'touch';
    if (this.d.phone) {
      if (touch) this.stopHold = holdToLift(e, el.ownerDocument, () => { this.stopHold = null; this.pick(id); });
      return;
    }
    // A computer carries a card of a day to an hour (a finger lifts it after a hold, as in a box).
    if (this.screen.level !== 'day') return;
    const lift = (): void => { const card = el.isConnected ? el : this.screen.card(id); if (card) this.drag.start(e, card); };
    if (touch) this.stopHold = holdToLift(e, el.ownerDocument, () => { this.stopHold = null; lift(); });
    else lift();
  }

  private homeOf(id: string): string | null { return this.joined()?.home.get(id) ?? null; }

  private openNode(id: string): void {
    const path = this.homeOf(id);
    if (path) this.d.open(path, id);
  }

  /** [now]: the status the card shows (a Node with tasks under it shows theirs). */
  private cardMenu(id: string, now: string | undefined, at: MenuPoint): void {
    this.select(id);
    const items: MenuItem[] = (['backlog', 'wip', 'done'] as const).map((s) => ({ title: STATUS_TITLES[s], checked: now === s, onClick: () => this.setStatus([id], s) }));
    const open = openInMapItem(id);
    items.push(
      { separator: true },
      { title: WHEN_PICK.title, icon: WHEN_PICK.icon, onClick: () => this.pick(id) },
      { title: open.title, icon: open.icon, onClick: () => this.openNode(id) },
    );
    this.d.menu(items, at);
  }

  /** The hours in the sheet of card [id]: only for a card of the day shown. */
  private hourChoices(id: string): WhenExtra | undefined {
    const root = this.joined()?.sheet.rootTopic;
    if (!root || this.screen.level !== 'day' || !this.screen.has(id)) return undefined;
    const hours = this.app().listHours();
    if (hours.length === 0 || !hourPut(root, id, this.screen.period)) return undefined;
    return (el, close) => drawHourChoices(el, hours, id, (hour) => { close(); this.put(id, hour); });
  }

  /** The window (a sheet on a phone) that picks the time of Node [id]. */
  private pick(id: string): void {
    const root = this.joined()?.sheet.rootTopic, t = root && findTopic(root, id);
    if (!root || !t || !takesWhen(root, t)) { this.d.notice('Forma: this one takes no time.'); return; }
    const current = whenOf(t);
    const title = `When · ${plainTitle(t.title ?? '').split('\n')[0] || 'Untitled'}`;
    const options: WhenPickerOptions = {
      current,
      timed: current !== null,
      today: dayOf(),
      pick: (when) => { if (!sameWhen(when, current)) this.setTimes(new Map([[id, when]])); },
    };
    if (this.d.phone) { this.sheet.open(title, options, this.hourChoices(id)); return; }
    void this.d.dialogs.open({ title, build: (el, close) => { drawWhenPicker(el, { ...options, pick: (when) => { close(); options.pick(when); } }); return () => this.d.root.focus({ preventScroll: true }); } });
  }
}
