// Daywheel boxes in the Forma space (docs/design/planner-levels.md, B1): a floating Node of the master map drawn as a
// whole Daywheel (src/planner/app.ts), beside the map, the boards and the Sprint boxes. The Daywheel itself comes from the
// app around the map (ScreenShell.daywheel), which gives every Daywheel the same shared days (planner/shareddays.ts), so
// the tab and the boxes never save over each other. An edit of a day changes no map file and draws no map.
//
// The Daywheel of a box is made when the box is first drawn and kept, with everything open in it, while the box is in
// the file; its element is only moved into a new frame when the map draws the box again.
//
// On a desktop the time levels are around it (B2, planner/levelscreen.ts): a year, a quarter, a month and a week with the
// tasks of the map, and on a day its tasks beside the hours. Their cards are Nodes: a press selects the Node, a right-click
// has its menu, and the keys are the map's. The day keeps what it had: its presses and keys are its own.
//
// The levels are columns or a wheel with a list (B3w): each box keeps its own look in the file.
// A phone has the levels as one list (B4): nothing is carried there, and a finger held on a card picks its time.
//
// A card carried to another column gets the time of it (B3), and so does a Node of the map let go on one (dropAt, dropIn).
// On a day, one card or Node let go on an hour (of the list or the wheel) is put into that hour (B5, planner/hourput.ts);
// a phone picks the hour in the sheet a card opens.
//
// Add view > Daywheel (docs/design/add-view.md, V5) is the same box beside a branch, in any Forma file: a view box
// (board/branchview.ts) whose cards are that branch's Nodes only, with the branch's name over it. A day's hours are the
// same in every Daywheel.
import type { Box, BranchPanels } from '../layout';
import type { Command, MenuEntry, ViewHost } from '../viewhost';
import type { BoxSwitch, ObjectKey, SpaceObject } from '../space/objects/object';
import type { DaywheelMaker, DaywheelScreen } from '../planner/platform';
import { nameOf } from '../space/builtcache';
import { DELETE } from '../menuitems';
import { NOT_SHARED } from '../viewonly';
import { LOOK_WORDS, sourceName, viewBoxes, viewDaywheel, viewLook, viewProblem, viewSource } from '../board/branchview';
import { holdsDoor } from '../board/doorboard';
import { branchIds } from '../planner/levels';
import { button, part as child } from '../cards/dom';
import { dragResize } from '../ui/resize-drag';
import { LevelScreen, type LevelSession } from '../planner/levelscreen';
import { type TaskSource, drawHourChoices, hourTasks, putInHour } from '../planner/hourput';
import { hourPut } from '../planner/moves';
import type { WhenExtra } from '../ui/whenpicker';
import { wikiHref } from '../note/wikilink';
import { BoardDrag, holdToLift } from '../board/drag';
import type { When } from '../when';
import { levelFor, withLevel } from '../planner/levelkeep';
import { timeCardMenu } from '../sprint/menu';
import type { Sprint } from '../sprint/model';
import type { Status } from '../board/model';
import { type RawSheet, type RawTopic, findTopic } from '../xmind';
import type { MenuItem, MenuPoint } from '../core/platform';
import type { KeyValue } from '../space/viewmemory';
import { toggle } from '../selection';
import { DAYWHEEL_BOX_KEY, type DaywheelBoxInfo, type DaywheelLook, DAYWHEEL_SIZE, clampDaywheelSize, daywheelBoxInfo, daywheelBoxes, isWide } from '../planner/box';

export interface DaywheelBoxEffects {
  /** The space the map fills. */
  container: HTMLElement;
  desktop: boolean;
  /** Is the open file the master map? Daywheel boxes are drawn only there, as Sprint boxes are. */
  master(): boolean;
  /** Makes a Daywheel (ScreenShell.daywheel); left out in an app that has none: a box is then a plain Node. */
  make?: DaywheelMaker;
  /** Tells [f] when the map comes to the front again. Returns the way to stop. */
  onFront(f: () => void): () => void;
  /** Where the right-click on blank space was, in map units; null when none. */
  here(): { x: number; y: number } | null;
  /** Draw the map again and give it the keys. */
  redraw(): void;
  /** A box's switches changed without a draw (its level, Add cards): the top bar shows them again. */
  barChanged(): void;
  /** Text is being typed in a box: bring it on screen in a moment (a phone's keyboard covers half of it). */
  revealTyped(): void;
  /** Colours of the main branches, by their order. */
  colours: string[];
  /** The map with the files behind its doors, its version, and what to say of files that cannot be read. */
  read(): { sheet: RawSheet; version: number; notes: readonly string[] } | null;
  /** Nodes [ids] get [status], in the files they live in. */
  setStatus(ids: string[], status: Status): void;
  /** Each Node of [times] gets its time, in the file it lives in. */
  setTimes(times: ReadonlyMap<string, When | null>): void;
  /** The When window (a sheet on a phone) over the Nodes [ids] of the tree [root] gives now; [apply] writes what was picked. */
  whenPick(root: () => RawTopic | null, ids: string[], apply: (when: When | null) => void, first?: WhenExtra): void;
  /** The Forma file Node [id] lives in. */
  homeOf(id: string): string;
  /** A look-only screen of a shared copy (sharing, S2): the days are not in it, so each box is a grey box that says so. */
  notShared?: boolean;
  /** Goes to Node [id] on the map (or in its own file, behind a door). */
  open(id: string): void;
  openLink(href: string, from: string | undefined): void;
  /** The Sprints for the cards' menu. */
  sprints(): Sprint[] | null;
  menu(items: MenuItem[], at: MenuPoint): void;
  /** The menu of view box [id] itself (Open in map, Remove view); null when it is none. */
  viewMenu(id: string): MenuEntry[] | null;
  /** The ⋯ in the head of box [id] was pressed, at a point of the page: its own menu. */
  viewDots(id: string, x: number, y: number): void;
  /** This device's store: the level each box was left on. */
  kept: KeyValue;
}

/** A box's position is its top-left corner. */
const CORNER = { w: 0, h: 0 };
/** What inside a box takes a press itself; the rest (the bar with the date, the edge) selects and moves the box. */
const CONTROLS = 'button,input,select,.fpw-cell,.pl-holder,.pl-list,.pl-dock,.pl-tools,.pl-viewpanel,.pl-tpl-strip';
/** The time levels in it: their cards and buttons take their presses too, but the keys stay the map's. */
const LEVELS = '.fpl-head,.fpl-page,.fpl-tasks,.fdw-name';
const CARD = '[data-tcard]';
/** The edges and the corner, too; but resizing is a step of the map, so after it the keys are the map's. */
const HANDLES = '.fdw-resize,.fdw-edge';
const OWN = `${CONTROLS},${HANDLES},.ft-card`;
/** What scrolls by itself inside a box. */
const SCROLLS = '.pl-list,.pl-viewpanel,.pl-tpl-strip,.fpl-scroll,.fpl-cards,.fpl-tasks,.fpl-calany,.fpl-calweeks,.fpl-dots';
const LEVEL_KEY = 'forma-daywheel-levels';
/** A box this wide has room for names in its calendar (styles.css .fpl-cal); a narrower one has dots. */
const NAMES_FROM = 520;
const LOOK_ICONS: Record<DaywheelLook, string> = { columns: 'kanban', wheel: 'circle-dot', calendar: 'calendar' };
/** The height of the row with the branch's name over a view box (styles.css .fdw-name has the same numbers). */
const NAME = { desktop: 32, phone: 44 };

/** A box of the file as laid out; [view]: it stands beside a branch and shows that one. */
interface Here extends DaywheelBoxInfo { view: { of: string; name: string } | null }

/** What an event is on, as a part of the page (null: the page itself). */
const partOf = (t: EventTarget | null): Element | null => ((t as Node | null)?.instanceOf?.(Element) ? (t as Element) : null);

/** A box on the map with its Daywheel. */
interface Shown {
  el: HTMLElement;
  app: DaywheelScreen;
  /** The time levels around it. */
  levels: LevelScreen;
  /** How far its lists were scrolled when last on the page (a box out of sight is taken off it). */
  tops: Map<Element, { top: number; left: number }>;
  stop(): void;
}

/** Nodes carried over a box: the times they get when they are let go. [hour]: the one Node goes into that hour of box [box]. */
export interface TimeDrop { times: Map<string, When>; hour?: { box: string; hour: number } }

export class DaywheelBoxes implements SpaceObject<TimeDrop> {
  readonly kind = 'daywheel';
  readonly field = DAYWHEEL_BOX_KEY;
  readonly placement = 'floating';

  /** The boxes of the file as last laid out. */
  private boxes = new Map<string, Here>();
  /** The Daywheels made for them. */
  private readonly shown = new Map<string, Shown>();
  /** The box being worked in: pressed or typed in last, and nothing else since. Keys are its own, not the map's. */
  private inUse: string | null = null;
  /**
   * The last press in a box, read before the Daywheel hears it: where it was (a phone's tap on the wheel needs the point),
   * and whose it is. The wheel is drawn again at a press, so by the time the map asks, the part pressed is off the page.
   */
  private pressed: { x: number; y: number; target: EventTarget | null; own: boolean } = { x: 0, y: 0, target: null, own: false };
  private stopResize: (() => void) | null = null;
  /**
   * The cards picked in a box, while they stay selected: their Nodes are on the map too (and may be cards of a board), so
   * what a key does, and whether they stay selected when the map does not show them, depends on where they were picked.
   */
  private picked = new Set<string>();
  /** The cards being carried (the map's own drag carries its Nodes: dropAt), and what a drop where they are now does. */
  private readonly drag: BoardDrag;
  private carried: string[] = [];
  private drop: TimeDrop | null = null;
  /** A drag has just ended: the click that follows is not one on the card. */
  private dragged = false;
  /** A finger held on a card, not yet long enough to lift it. */
  private stopHold: (() => void) | null = null;

  constructor(private readonly host: ViewHost, private readonly fx: DaywheelBoxEffects) {
    this.drag = new BoardDrag(fx.container, () => {}, {
      card: 'tcard', row: 'col', prefix: 'fs', title: '.fs-title', add: '.fs-add', ordered: false,
      cell: () => null, // (the columns of the boards and Sprint boxes are not for these cards)
      takes: (_id, x, y) => (this.drop = this.dropAt(this.carried, x, y) ?? null) !== null,
      take: () => { if (this.drop) this.dropIn(this.carried, this.drop); },
      list: (x, y) => this.at(x, y)?.closest<HTMLElement>('.fdw .pl-list, .fdw .fpl-calweeks, .fdw .fpl-calany, .fdw .fpl-dots') ?? null,
      // (Only over the columns: beside them, the list of Add cards is not their edge.)
      scroller: (x, y) => this.at(x, y)?.closest<HTMLElement>('.fpl-scroll') ?? null,
      started: () => { for (const { levels } of this.shown.values()) levels.hold(true); },
      ended: () => {
        this.dragged = true;
        this.endDrop();
        for (const { levels } of this.shown.values()) levels.hold(false);
        this.fx.redraw();
      },
    });
    fx.container.addEventListener('pointerdown', (e) => { if (!partOf(e.target)?.closest(CARD)) this.picked.clear(); }, true);
  }

  /** Can a box be put here: the master map, on a desktop, in an app that has the Daywheel. */
  get canAdd(): boolean { return this.fx.desktop && this.canView && this.fx.master(); }

  /** Can one be put beside a branch (Add view), in any file, desktop or phone: in an app that has the Daywheel. */
  get canView(): boolean { return !!this.fx.make; }

  // ------------------------------------------------------------ the layout and the drawing

  panels(): BranchPanels | undefined {
    this.boxes.clear();
    const sheet = this.host.doc?.sheets[0];
    if (sheet && (this.fx.make || this.fx.notShared)) {
      if (this.fx.master()) for (const t of daywheelBoxes(sheet)) this.boxes.set(t.id, { ...daywheelBoxInfo(t)!, view: null });
      const root = sheet.rootTopic;
      // (A view box with nothing to show says why: board/viewboxes.ts.)
      for (const t of viewBoxes(root)) {
        if (viewLook(t) !== 'daywheel' || viewProblem(root, t) !== null) continue;
        this.boxes.set(t.id, { ...viewDaywheel(t), view: { of: viewSource(t)!, name: sourceName(root, t) } });
      }
    }
    for (const [id, shown] of [...this.shown]) {
      const view = this.boxes.get(id)?.view;
      if (!this.boxes.has(id)) this.close(id);
      else if (view) this.named(shown.el, view.name);
    }
    if (this.boxes.size === 0) return undefined;
    return {
      right: null,
      measure: (t) => {
        const b = this.boxes.get(t.id);
        return b && { w: b.width, h: b.height, anchor: CORNER };
      },
    };
  }

  draws(b: Box): boolean { return !!b.panel && this.boxes.has(b.id); }

  /** The group holds the box's element: kept while it is still in the frame drawn around it (its size is the group's own). */
  keyOf(b: Box): string | null {
    const el = this.shown.get(b.id)?.el;
    return el && el.parentElement?.localName === 'foreignObject' ? nameOf(el) : null;
  }

  draw(group: SVGGElement, _rect: SVGRectElement, b: Box): void {
    if (this.fx.notShared) { this.drawNotShared(group, b); return; }
    const shown = this.shown.get(b.id) ?? this.make(b.id), { el } = shown;
    this.size(el, b.w, b.h);
    const frame = group.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
    for (const [key, value] of Object.entries({ x: b.x, y: b.y, width: b.w, height: b.h })) frame.setAttribute(key, String(value));
    frame.style.overflow = 'visible';
    // Moving the element to its new frame scrolls its list to the top and takes the caret out of it: placed() puts both back.
    const typed = el.isConnected ? el.ownerDocument.activeElement : null;
    if (el.isConnected) for (const list of el.querySelectorAll(SCROLLS)) shown.tops.set(list, { top: list.scrollTop, left: list.scrollLeft });
    this.lost.set(b.id, typed?.instanceOf(HTMLInputElement) && el.contains(typed) ? typed : null);
    frame.appendChild(el);
    group.appendChild(frame);
  }

  private drawNotShared(group: SVGGElement, b: Box): void {
    const make = (name: string, attrs: Record<string, string | number>): SVGElement => {
      const el = group.ownerDocument.createElementNS('http://www.w3.org/2000/svg', name);
      for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
      group.appendChild(el);
      return el;
    };
    make('rect', { class: 'forma-not-shared', x: b.x, y: b.y, width: b.w, height: b.h, rx: 12, fill: 'var(--forma-background-secondary, #eee)', stroke: 'var(--forma-background-modifier-border, #ccc)' });
    make('text', { x: b.x + b.w / 2, y: b.y + b.h / 2, 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': 14, fill: 'var(--forma-text-muted, #888)' }).textContent = NOT_SHARED;
  }

  /** The boxes whose element was moved, which loses how far its lists were scrolled and the caret: the text box being typed in, if any. */
  private readonly lost = new Map<string, HTMLInputElement | null>();

  /** The map was drawn, or box [only] was added to it: a list goes back to where it was scrolled, the caret to its text. */
  placed(only?: string): void {
    for (const [id, input] of this.lost) {
      const shown = this.shown.get(id);
      if (only !== undefined && id !== only) continue;
      if (!shown?.el.isConnected) continue; // (not on the page yet)
      this.lost.delete(id);
      for (const [list, was] of shown.tops) {
        if (!list.isConnected) { shown.tops.delete(list); continue; } // (its page was drawn again)
        list.scrollTop = was.top;
        list.scrollLeft = was.left;
      }
      if (input?.isConnected) input.focus({ preventScroll: true });
      shown.levels.settle();
    }
  }

  /** The cards follow the map: made again here when what they show changed, before the page does. */
  willDraw(ids: readonly string[]): void {
    for (const id of ids) this.shown.get(id)?.levels.refresh();
  }

  drawing(selected: readonly string[]): void {
    this.endDrop(); // (a board's card may have been carried over a box, and let go of with Escape)
    for (const id of this.picked) if (!selected.includes(id)) this.picked.delete(id);
    for (const { levels } of this.shown.values()) levels.mark(selected);
  }

  drawsInside(id: string): boolean {
    for (const { levels } of this.shown.values()) if (levels?.has(id)) return true;
    return false;
  }

  private size(el: HTMLElement, w: number, h: number): void {
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
    const name = el.classList.contains('has-name') ? NAME[this.fx.desktop ? 'desktop' : 'phone'] : 0;
    el.style.setProperty('--pl-box-h', `${h - name}px`);
    el.classList.toggle('is-wide', isWide(w, h));
  }

  /** How the boxes start on a screen that shows them as another does. */
  private startAs: ReadonlyMap<string, LevelSession> = new Map();
  shownAs(): ReadonlyMap<string, LevelSession> { return new Map([...this.shown].map(([id, { levels }]) => [id, levels.session])); }
  showAs(as: ReadonlyMap<string, LevelSession>): void { this.startAs = as; }

  private make(id: string): Shown {
    const doc = this.fx.container.ownerDocument;
    const part = (cls: string, to: HTMLElement): HTMLElement => {
      const p = doc.createElement('div');
      p.className = cls;
      to.appendChild(p);
      return p;
    };
    const el = doc.createElement('div');
    el.className = this.fx.desktop ? 'fdw' : 'fdw fdw-phone';
    el.dataset.daywheelBox = id;
    const view = this.boxes.get(id)?.view;
    if (view) this.nameRow(id, el, view.name);
    const root = part('fdw-view', el);
    root.tabIndex = -1; // (takes the focus from the map or a text box when the wheel is pressed)
    const on = this.listen(id, el, root);
    const levels = this.makeLevels(id, doc, root, () => app);
    const links = hourTasks(this.tasks(id), (day, hours) => levels.timed(day, hours));
    const app = this.fx.make!(root, {
      levels: { head: levels.head, tasks: levels.tasks, page: levels.page, shown: (day, corrupt) => levels.shown(day, corrupt), links },
      active: () => this.inUse === id && this.visible() && !root.classList.contains('is-level'),
      onShow: (f) => {
        const front = this.fx.onFront(f);
        const seen = (): void => { if (doc.visibilityState === 'visible' && this.visible()) f(); };
        doc.addEventListener('visibilitychange', seen);
        return () => { front(); doc.removeEventListener('visibilitychange', seen); };
      },
    });
    if (this.fx.desktop) {
      for (const edge of ['right', 'bottom']) part('fdw-edge', el).dataset.edge = edge;
      part('fdw-resize', el);
    }
    const shown: Shown = { el, app, levels, tops: new Map(), stop: on };
    this.shown.set(id, shown);
    const as = this.startAs.get(id), opened = app.open();
    levels.start(as);
    if (as && levels.level === 'day') void opened.then(() => app.go(as.at));
    return shown;
  }

  /** The time levels of box [id], on the level this device left it on. [app]: its Daywheel, made right after. */
  private makeLevels(id: string, doc: Document, root: HTMLElement, app: () => DaywheelScreen): LevelScreen {
    root.classList.add('has-levels');
    // A view of a branch is there to see its tasks: it opens on the month, not on a day of hours.
    const first = this.boxes.get(id)?.view ? 'month' : 'day';
    return new LevelScreen(doc, levelFor(this.fx.kept.get(LEVEL_KEY), id, first), {
      list: !this.fx.desktop,
      dots: () => !this.fx.desktop || (this.boxes.get(id)?.width ?? DAYWHEEL_SIZE.width) < NAMES_FROM,
      // (A box beside a branch has its ⋯ beside the branch's name, over the Daywheel.)
      more: this.fx.desktop && !this.boxes.get(id)?.view ? (x, y) => this.fx.viewDots(id, x, y) : undefined,
      read: () => this.read(id),
      day: (day) => {
        const typed = doc.activeElement;
        // What is typed in a row is kept (as when it is left by a press) before the row goes out of sight.
        if (day === null && typed?.instanceOf(HTMLInputElement) && root.contains(typed)) this.fx.container.focus({ preventScroll: true });
        root.classList.toggle('is-level', day === null);
        if (day !== null) void app().go(day);
      },
      today: () => app().today(),
      look: () => this.boxes.get(id)?.look ?? 'columns',
      setLook: (look) => { this.host.setDaywheelBoxLook(id, look); },
      keep: (level) => this.fx.kept.set(LEVEL_KEY, withLevel(this.fx.kept.get(LEVEL_KEY), id, level)),
      changed: () => this.fx.barChanged(),
      menu: (items, at) => this.fx.menu(items, at),
      tick: (node, status) => this.fx.setStatus([node], status === 'done' ? 'backlog' : 'done'),
      press: (node, e, el) => this.press(id, node, e, el),
      click: (node, e) => {
        const was = this.dragged;
        this.dragged = false;
        // A plain click on one of several selected cards picks just that one (the press kept them, for a drag).
        if (was || e.shiftKey || e.ctrlKey || e.metaKey || this.host.selectedIds.length < 2) return;
        this.pick(node);
      },
      setTimes: (times) => this.fx.setTimes(times),
      pick: (node) => this.pickTime(id, node),
      giveKeys: () => this.fx.container.focus({ preventScroll: true }),
      open: (node) => this.fx.open(node),
      link: (href, node) => this.fx.openLink(href, node),
      selected: () => this.host.selectedIds,
      colours: this.fx.colours,
    });
  }

  /** The row over a view box: the branch it shows, as a way to it on the map, what this look is, and on a desktop the box's ⋯. */
  private nameRow(id: string, el: HTMLElement, name: string): void {
    el.classList.add('has-name');
    const row = child(el, 'fdw-name');
    const go = button(row, name, () => { go.blur(); const of = this.boxes.get(id)?.view?.of; if (of) this.fx.open(of); });
    go.className = 'fdw-home';
    go.title = 'Go to it on the map';
    child(row, 'fdw-viewkind', `· ${LOOK_WORDS.daywheel.box}`);
    if (!this.fx.desktop) return;
    const dots = button(row, '⋯', () => { dots.blur(); const r = dots.getBoundingClientRect(); this.fx.viewDots(id, r.left, r.bottom); });
    dots.className = 'fdw-dots';
    dots.setAttribute('aria-label', 'View menu');
  }

  /** The branch may be called otherwise now. */
  private named(el: HTMLElement, name: string): void {
    const go = el.querySelector<HTMLElement>('.fdw-home');
    if (go && go.textContent !== name) go.textContent = name;
  }

  /** What box [id] reads: the map, and for a view box only the Nodes of its branch. */
  private read(id: string): ReturnType<DaywheelBoxEffects['read']> & { only?: ReadonlySet<string> | null } | null {
    const view = this.boxes.get(id)?.view;
    const now = this.fx.read();
    if (!view || !now) return now;
    const root = now.sheet.rootTopic;
    // In the master map the files behind doors are read too. Elsewhere they are not: said, so nothing seems to be missing.
    const master = this.fx.master();
    // (Asked at every draw and every move of a drag over the box: the branch is walked once for a state of the map.)
    let scope = this.scopes.get(id);
    if (!scope || scope.sheet !== now.sheet || scope.version !== now.version || scope.of !== view.of) {
      const source = master ? null : findTopic(root, view.of);
      scope = { sheet: now.sheet, version: now.version, of: view.of, only: branchIds(root, view.of), shut: !!source && holdsDoor(source) };
      this.scopes.set(id, scope);
    }
    const notes = master ? now.notes : scope.shut ? ['Tasks behind ↘ are shown only in the master map.'] : [];
    return { ...now, only: scope.only, notes };
  }

  /** The Nodes of each view box's branch, for the state of the map they were read from; [shut]: a door in it is not followed here. */
  private readonly scopes = new Map<string, { sheet: RawSheet; version: number; of: string; only: ReadonlySet<string> | null; shut: boolean }>();

  /** Card [node] is the one selected, and was picked here. */
  private pick(node: string): void {
    this.host.selected = node;
    this.picked = new Set([node]);
    this.fx.redraw();
  }

  /** The time of card [node] of box [id] is picked, over the joined read: it may live in a file behind a door. */
  private pickTime(id: string, node: string): void {
    this.pick(node);
    this.fx.whenPick(() => this.fx.read()?.sheet.rootTopic ?? null, [node], (when) => this.fx.setTimes(new Map([[node, when]])), this.hourChoices(id, node));
  }

  /** The map the hours of box [id] are linked to. */
  private tasks(id: string): TaskSource {
    return {
      root: () => this.fx.read()?.sheet.rootTopic ?? null,
      fileOf: (node) => this.fx.homeOf(node),
      setTimes: (times) => this.fx.setTimes(times),
      setStatus: (ids, status) => { this.fx.setStatus(ids, status); this.fx.container.focus({ preventScroll: true }); },
      go: (node, file) => {
        const root = this.fx.read()?.sheet.rootTopic;
        if (root && findTopic(root, node)) this.fx.open(node);
        else this.fx.openLink(wikiHref(`${file}#^${node}`), undefined);
      },
      alive: () => this.shown.has(id),
    };
  }

  /** The hours in the sheet of card [node] of box [id] (a phone): only for a card of the day that box shows. */
  private hourChoices(id: string, node: string): WhenExtra | undefined {
    const shown = this.shown.get(id);
    if (this.fx.desktop || !shown || shown.levels.level !== 'day' || !shown.levels.has(node)) return undefined;
    const { app, levels } = shown, root = this.fx.read()?.sheet.rootTopic, hours = app.listHours();
    if (!root || hours.length === 0 || !hourPut(root, node, levels.period)) return undefined;
    return (el, close) => drawHourChoices(el, hours, node, (hour) => {
      close();
      putInHour(app, this.tasks(id), node, hour, levels.period);
    });
  }

  /** A press on card [node] of box [id], drawn as [el]: it is selected (Shift or Ctrl adds), and a drag from there carries what is. */
  private press(id: string, node: string, e: PointerEvent, el: HTMLElement | null): void {
    this.dragged = false;
    const levels = this.shown.get(id)?.levels;
    // Several cards picked are cards of this box, as in a Sprint box.
    const mine = this.host.selectedIds.filter((s) => levels?.has(s));
    const many = e.shiftKey || e.ctrlKey || e.metaKey;
    if (many) this.host.selectedIds = toggle(mine, node, true);
    // One of several selected: they stay so, it may be the start of a drag of all of them.
    else if (!mine.includes(node) || mine.length !== this.host.selectedIds.length) this.host.selected = node;
    this.picked = new Set(this.host.selectedIds);
    this.fx.redraw();
    if (many || !el || !levels) return;
    // A phone carries no card (it plans with When): a finger held on one opens its time.
    if (!this.fx.desktop) {
      this.stopHold?.();
      this.stopHold = e.pointerType === 'touch' ? holdToLift(e, el.ownerDocument, () => { this.stopHold = null; this.pickTime(id, node); }) : null;
      return;
    }
    // (Drawn again, when the press ended a title being typed on the map.)
    const lift = (): void => {
      const card = el.isConnected ? el : levels.card(node);
      if (!card) return;
      this.carried = [...this.host.selectedIds];
      this.drag.start(e, card);
    };
    // A finger scrolls the list; it lifts a card after a hold, as on a board.
    this.stopHold?.();
    this.stopHold = null;
    if (e.pointerType === 'touch') this.stopHold = holdToLift(e, el.ownerDocument, () => { this.stopHold = null; lift(); });
    else lift();
  }

  /** What is drawn at a point of the page, when it is of this map. */
  private at(x: number, y: number): Element | null {
    const hit = this.fx.container.ownerDocument.elementFromPoint(x, y);
    return hit && this.fx.container.contains(hit) ? hit : null;
  }

  /** The time levels of the box that [at] is in. */
  private levelsAt(at: Element | null): LevelScreen | null {
    const id = at?.closest<HTMLElement>('.fdw')?.dataset.daywheelBox;
    return (id && this.shown.get(id)?.levels) || null;
  }

  /**
   * Nodes [ids] over a box: the times a drop there gives them, its column marked, or the hour one Node goes into; null
   * where they cannot go. (On a phone the box takes none.)
   */
  dropAt(ids: string[], x: number, y: number): TimeDrop | null | undefined {
    for (const { levels } of this.shown.values()) levels.endDrop();
    const at = this.fx.desktop ? this.at(x, y) : null;
    const box = at?.closest<HTMLElement>('.fdw')?.dataset.daywheelBox;
    const shown = box ? this.shown.get(box) : undefined;
    const hour = shown && shown.levels.level === 'day' && ids.length === 1 ? shown.app.hourUnder(x, y) : null;
    // A view of one branch takes only its own Nodes into an hour, as into a column (the hours are every Daywheel's).
    const now = hour === null ? null : this.read(box!);
    const root = !now || (now.only && !now.only.has(ids[0])) ? null : now.sheet.rootTopic;
    const put = root ? hourPut(root, ids[0], shown!.levels.period) : null;
    this.markHour(put ? box! : null, put ? hour : null);
    if (put) return { times: new Map(put.time ? [[ids[0], put.time]] : []), hour: { box: box!, hour: hour! } };
    if (!at || !shown) return undefined;
    const times = shown.levels.dropAt(ids, at, x);
    return times && { times };
  }

  private markHour(box: string | null, hour: number | null): void {
    for (const [id, { app }] of this.shown) app.markHour(id === box ? hour : null);
  }

  endDrop(): void {
    for (const { levels } of this.shown.values()) levels.endDrop();
    this.markHour(null, null);
  }

  dropIn(ids: string[], to: TimeDrop): void {
    if (!to.hour) { this.fx.setTimes(to.times); return; }
    const { box, hour } = to.hour, shown = this.shown.get(box);
    this.markHour(null, null);
    if (!shown || !putInHour(shown.app, this.tasks(box), ids[0], hour, shown.levels.period)) return;
    // The last thing changed is the day: its ↶ and Ctrl+Z take it back (with the time the task got).
    shown.el.querySelector<HTMLElement>('.fdw-view')?.focus({ preventScroll: true });
  }

  /** Card [id] of a board carried over a box, as dropAt; with [drop] it is let go there: it gets the time and stays on its board. */
  timeCard(id: string, x: number, y: number, drop: boolean): boolean {
    const to = this.dropAt([id], x, y);
    if (!to) return false;
    if (drop) { this.endDrop(); this.dropIn([id], to); }
    return true;
  }

  /** What a box hears of the page: presses in it and beside it, text typed in it, its handles. Returns the way to stop. */
  private listen(id: string, el: HTMLElement, root: HTMLElement): () => void {
    const doc = el.ownerDocument;
    const undo: (() => void)[] = [];
    const inLevels = (t: EventTarget | null): boolean => partOf(t)?.closest(LEVELS) != null || root.classList.contains('is-level');
    const on = <E extends Event>(t: EventTarget, type: string, f: (e: E) => void, o: AddEventListenerOptions = {}): void => {
      t.addEventListener(type, f as EventListener, o);
      undo.push(() => t.removeEventListener(type, f as EventListener, o));
    };
    on<PointerEvent>(el, 'pointerdown', (e) => {
      const own = partOf(e.target)?.closest(OWN) != null;
      this.pressed = { x: e.clientX, y: e.clientY, target: e.target, own };
      // The time levels never have the keys: a press on them (any button) gives them to the map.
      if (inLevels(e.target)) this.fx.container.focus({ preventScroll: true });
      if (!own || e.button !== 0) return;
      // A title or a note being typed on the map ends, as a press anywhere else on the map ends it.
      this.host.finishEditing?.(true);
      if (inLevels(e.target)) return;
      if (partOf(e.target)?.closest(HANDLES)) this.fx.container.focus({ preventScroll: true });
      else if (!partOf(e.target)?.instanceOf(HTMLInputElement)) root.focus({ preventScroll: true });
    }, { capture: true });
    // (The page would then give the focus to what was pressed.)
    on<MouseEvent>(el, 'mousedown', (e) => { if (inLevels(e.target) && !partOf(e.target)?.closest('select')) e.preventDefault(); });
    // The keys are the box's while it was the last thing used; a press or the focus anywhere else gives them back.
    const used = (e: Event): void => {
      const at = partOf(e.target);
      if (at && el.contains(at) && !inLevels(at) && (e.type === 'focusin' || at.closest(CONTROLS) !== null)) this.inUse = id;
      else if (this.inUse === id) this.inUse = null;
    };
    on(doc, 'pointerdown', used, { capture: true });
    on(doc, 'focusin', used, { capture: true });
    on<KeyboardEvent>(doc, 'keydown', (e) => {
      if (e.key !== 'Escape' || e.isComposing || this.inUse !== id || !this.visible()) return;
      // Escape leaves the box: the map has the keys again. (What was typed is kept, as when it is left by a press.)
      e.preventDefault();
      e.stopPropagation();
      this.fx.container.focus({ preventScroll: true });
    }, { capture: true });
    // A paste here is not for the map (text pasted in a row stays in the row).
    for (const type of ['copy', 'cut', 'paste']) on(el, type, (e) => e.stopPropagation());
    // The wheel of the mouse over the list or a panel scrolls that (with Ctrl it zooms the map, as anywhere).
    on<WheelEvent>(el, 'wheel', (e) => {
      if (e.ctrlKey || e.metaKey) return;
      const up = Math.abs(e.deltaY) >= Math.abs(e.deltaX);
      // (A list in a page that is wider than the box: up and down is the list's, sideways the page's.)
      for (let list = partOf(e.target)?.closest(SCROLLS); list && el.contains(list); list = list.parentElement?.closest(SCROLLS)) {
        if (up ? list.scrollHeight > list.clientHeight : list.scrollWidth > list.clientWidth) { e.stopPropagation(); return; }
      }
    }, { passive: true });
    if (!this.fx.desktop) on(el, 'focusin', () => this.fx.revealTyped());
    on(el, 'scroll', (e) => {
      const list = partOf(e.target);
      if (list?.matches(SCROLLS) && el.isConnected && !this.lost.has(id)) this.shown.get(id)?.tops.set(list, { top: list.scrollTop, left: list.scrollLeft });
    }, { capture: true, passive: true });
    // They scroll under a finger by themselves: the map (and the app's side panels) must not hear that touch.
    // (Not while it carries a card: the map then keeps the list from scrolling away with it.)
    for (const type of ['touchstart', 'touchmove']) on(el, type, (e) => { if (!this.drag.holding && partOf(e.target)?.closest(SCROLLS)) e.stopPropagation(); }, { passive: true });
    on<PointerEvent>(el, 'pointerdown', (e) => {
      const handle = partOf(e.target)?.closest<HTMLElement>(HANDLES);
      if (handle && e.button === 0) this.resize(e, id, el, handle.dataset.edge);
    });
    on<MouseEvent>(el, 'dblclick', (e) => {
      if (partOf(e.target)?.closest(HANDLES)) this.host.setDaywheelBoxSize(id, null); // the size of a new box
    });
    return () => { for (const f of undo) f(); };
  }

  /** Is the map on screen (an app's tab behind another is not)? */
  private visible(): boolean { return this.fx.container.offsetParent !== null; }

  // The corner or an edge dragged: the box follows, the size is written once, at the drop (one undo step).
  private resize(down: PointerEvent, id: string, el: HTMLElement, edge: string | undefined): void {
    this.stopResize?.();
    const from = { width: el.offsetWidth, height: el.offsetHeight };
    let to = from;
    this.stopResize = dragResize(el.ownerDocument, down, {
      zoom: el.getBoundingClientRect().width / el.offsetWidth || 1,
      move: ({ dx, dy }) => {
        to = clampDaywheelSize(from.width + (edge === 'bottom' ? 0 : dx), from.height + (edge === 'right' ? 0 : dy));
        this.size(el, to.width, to.height);
      },
      end: ({ commit, moved }) => {
        this.stopResize = null;
        if (!moved) return;
        if (!commit || !this.host.setDaywheelBoxSize(id, to)) this.size(el, from.width, from.height);
      },
    });
  }

  private close(id: string): void {
    const s = this.shown.get(id);
    if (!s) return;
    this.shown.delete(id);
    this.lost.delete(id);
    this.scopes.delete(id);
    if (this.inUse === id) this.inUse = null;
    s.levels.close();
    s.app.close();
    s.stop();
    s.el.remove();
  }

  /** A new file, or the map closes: every Daywheel in it stops (what was typed is saved). */
  reset(): void {
    this.cancelDrag();
    for (const id of [...this.shown.keys()]) this.close(id);
    this.boxes.clear();
  }

  /** A box being resized is not laid out from the file meanwhile. */
  busy(): boolean { return this.stopResize !== null; }

  cancelDrag(): boolean {
    const on = this.stopResize !== null || this.drag.dragging;
    this.stopResize?.();
    this.stopHold?.();
    this.stopHold = null;
    this.drag.cancel();
    return on;
  }

  // ------------------------------------------------------------ presses, keys and menus

  /**
   * On a desktop the wheel, the list and the buttons take their own presses. On a phone the wheel does only while a tool
   * is picked (the colour or the text tool): without one a finger on it moves the map, or it would be a trap that fills
   * the screen, and a tap still picks an hour (tapAt).
   */
  ownsPress(target: EventTarget | null): boolean {
    return target !== null && target === this.pressed.target && this.pressed.own;
  }

  tapAt(target: EventTarget | null): (() => void) | null {
    if (this.fx.desktop || this.ownsPress(target)) return null;
    const id = partOf(target)?.closest<HTMLElement>('.fdw')?.dataset.daywheelBox;
    const app = id ? this.shown.get(id)?.app : undefined;
    const { x, y } = this.pressed;
    return app?.onWheel(x, y) ? () => app.tap(x, y) : null;
  }

  hasKeys(): boolean { return this.inUse !== null && this.visible(); }

  /** Where text is being typed in a box, on the page. */
  typedAt(): DOMRect | null {
    const a = this.fx.container.ownerDocument.activeElement;
    return a?.instanceOf(HTMLInputElement) && a.closest('.fdw') && this.fx.container.contains(a) ? a.getBoundingClientRect() : null;
  }

  alone(id: string): boolean { return this.boxes.has(id); }
  staysOut(id: string): boolean { return this.boxes.has(id); }

  /** The card (its Node) under a point of the page: the quick keys act on it. */
  nodeAt(x: number, y: number): string | null {
    const hit = this.fx.container.ownerDocument.elementFromPoint(x, y);
    const card = hit && this.fx.container.contains(hit) ? hit.closest<HTMLElement>(`.fdw ${CARD}`) : null;
    return card?.dataset.tcard ?? null;
  }

  picks(id: string): boolean { return this.picked.has(id) && this.drawsInside(id); }

  /** To a Node on the map (Open in map, a double click, search): from there on it is the map's. */
  reveal(): boolean {
    this.picked.clear();
    return false;
  }

  /** Tab and Enter would make a Node on the map, far away: a card here takes neither. */
  keyOn(id: string, key: string): ObjectKey | undefined {
    return (key === 'Tab' || key === 'Enter') && this.picks(id) ? 'stop' : undefined;
  }

  /** On a card: what the map offers for its Node. Elsewhere the box's own: Delete takes the box away; the days stay in their files. */
  menuAt(b: Box | null, x: number, y: number): MenuEntry[] | null {
    if (!b || !this.boxes.has(b.id)) return null;
    this.host.finishEditing?.(true);
    const card = this.nodeAt(x, y), root = this.fx.read()?.sheet.rootTopic;
    if (card && root) {
      const inBox = this.shown.get(b.id)?.levels;
      if (!this.host.selectedIds.includes(card)) this.host.selected = card;
      this.host.selectedIds = this.host.selectedIds.filter((id) => inBox?.has(id));
      this.picked = new Set(this.host.selectedIds);
      return timeCardMenu(root, this.host.selectedIds, this.fx.sprints());
    }
    this.host.selected = b.id;
    return this.fx.viewMenu(b.id) ?? [DELETE];
  }

  moreMenu(id: string): MenuEntry[] | null { return this.boxes.has(id) ? [DELETE] : null; }

  /** Columns / Wheel and Add cards, as above the levels: a day has neither. */
  switches(id: string): BoxSwitch[] {
    const levels = this.fx.desktop ? this.shown.get(id)?.levels : undefined;
    if (!levels || levels.level === 'day') return [];
    return [
      ...levels.looks.map(({ look, name, on }) => ({ key: `look:${look}`, label: name, icon: LOOK_ICONS[look], on })),
      { key: 'add-cards', label: 'Add cards', icon: 'plus', on: levels.addOpen },
    ];
  }

  run(c: Command): boolean {
    if (c.do === 'box-switch') {
      const levels = this.shown.get(c.id)?.levels;
      if (!levels) return false;
      if (c.key === 'add-cards') { levels.toggleAdd(); this.fx.barChanged(); }
      else {
        const picked = levels.looks.find(({ look }) => c.key === `look:${look}`);
        if (!picked) return false;
        levels.choose(picked.look);
      }
      return true;
    }
    if (c.do !== 'daywheel-new') return false;
    const at = this.fx.here();
    if (at && this.canAdd && this.host.addDaywheelBox(at)) this.fx.redraw();
    return true;
  }
}
