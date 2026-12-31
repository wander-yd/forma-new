// Sprint boxes in the Forma space (docs/design/sprint-module.md, M1): each Sprint of the master map can have one box, a
// floating Node drawn as a measured part of the map, like an in-place board. The box shows the Sprint's name, days, how
// many cards are done, its goal and its cards in Backlog / WIP / Done; a drag between columns sets the status. The map
// keeps the viewport, the keys and the right-click menus; every edit is one ViewHost.change. Nothing is kept between
// renders but the elements the last layout measured. A Sprint box is a floating space object (space/objects/object.ts):
// it keeps its top-left corner and moves only on its own. On a phone (M5) it is one list: the cards under each other,
// grouped by status, a tick on each; nothing is planned or dragged there.
import { plainTitle } from '../note/words';
import { linkPress } from '../cards/title';
import type { Box, BranchPanels } from '../layout';
import type { Dialogs } from '../core/platform';
import type { Pan } from '../space/viewport';
import { type RawSheet, type RawTopic, type TopicIndex, findTopic, indexTopics } from '../xmind';
import type { Command, ViewHost } from '../viewhost';
import { toggle } from '../selection';
import { type Status, STATUSES, STATUS_TITLES, today } from '../board/model';
import { BoardDrag, type DragMarks, clearCells, holdToLift, markCell } from '../board/drag';
import { fieldShown } from '../board/display';
import { addSubtask } from '../board/objectcards';
import { parentOf } from '../edit';
import { type CardEditorEffects, cardTokens, openCardEditor } from '../space/cardeditor';
import { applyPicked } from '../viewmenu';
import type { WrittenTime } from '../whentake';
import { canDropOnSprintCard, canTakeOutSubtask, cardIdOf, dropOnSprintCard, takeOutSubtask } from '../sprint/subtasks';
import { canMakeLane, canMoveIntoLane, canNestInBox, laneToCard, makeLane, moveIntoLane, nestInBox } from '../sprint/lanemoves';
import { CardRest } from '../board/rest';
import { dragCorner } from '../board/cornerresize';
import { button, part } from '../cards/dom';
import { progressText } from '../cards/badges';
import { type TimeMark, timeMarks } from '../whenmarks';
import { type When, whenLabel } from '../when';
import { dayOf } from '../core/days';
import { type SprintBox, FOLDED_WIDTH, SPRINT_BOX_KEY, boxDisplay, boxInfo, boxOfSprint, clampBoxHeight, clampBoxWidth, laneOrder, sprintBoxes } from '../sprint/box';
import { type BoxRow, type CandidateFilter, CARDS_ROW, NO_FILTER, candidateGroups, candidates, type SprintCard, type SprintColumns, rangeText, sprintBoxRows, sprintColumns, pinnedCards, foldAll, sprintTally, waitingFor } from '../sprint/cards';
import { type Sprint, nextSprintName, openSprints, weekOf } from '../sprint/model';
import { endPlan, recordOf, recordText } from '../sprint/end';
import { canDropOnSprint, dropOnSprint } from '../sprint/drop';
import { type SubContext, drawSprintCard, drawSprintRecord } from '../cards/sprintcard';
import { drawDisplayPanel, type PanelRow } from '../cards/displaypanel';
import { drawPhoneCard } from '../cards/phonecard';
import { PHONE_WIDTH, groupTitle, phoneGroups, phonePan, tickedStatus } from '../sprint/phonelist';
import { type FindTerm, type FoundCard, findCards, findColumns, findRows, findTerms } from '../sprint/find';
import { type FindField, openFindField } from '../ui/findfield';
import { takesStatus } from '../takes';
import { ADD_COLUMN, ADD_EXTRA, drawAddCards } from '../cards/addcards';
import { drawPhoneWaiting, drawWaitingLine } from '../cards/waitline';
import type { BoxSwitch, ObjectKey, SpaceObject } from '../space/objects/object';
import { type Built, BuiltCache, nameOf } from '../space/builtcache';
import { type KeptLook, KeptPanels } from '../space/keptpanels';
import type { Typing } from '../space/maplayout';
import type { Ghost } from '../space/ghost';
import { type GhostSpec, readGhost } from '../space/ghostread';
import { sprintBelow, sprintMayShow } from '../space/panelfind';
import { hashKey } from '../store/devicesizes';
import { sprintReads } from '../sprint/reads';
import { type Joined, fileUnder, joinDoors, joinNotes } from '../joined';
import { fileWith } from '../store/fold';
import type { DoorSheets } from '../doorsheets';
import type { DoorWrites } from '../doorwrite';
import { autoOn, pinOn, priorityOn, statusOn, tagOn, timesOn, whenOn } from '../cardedits';
import { doorsIn } from '../door';
import type { MenuEntry } from '../viewhost';
import { sprintCardMenu } from '../sprint/menu';
import { masterMapPath } from '../sprint/master';
import { cardsBehindDoors, goneNotice } from '../sprint/doorgone';
import { openSprintDialog } from '../sprint/sprintdialog';
import { openEndSprintDialog } from '../sprint/endsprintdialog';
import { MORE_HEAD } from '../menuitems';

export interface SprintBoxEffects extends CardEditorEffects {
  /** A desktop draws the box as columns; a phone (or tablet) as one list with ticks (M5). */
  desktop: boolean;
  /** Is the open file the master map? Sprints live there, and only there are boxes drawn. */
  master(): boolean;
  /** Colours of the main branches, by their order. */
  colours: string[];
  /** Draw the map again and give it the keys. */
  redraw(): void;
  /** Draw the map again (the keys stay where they are). */
  render(): void;
  /** What draws the New Sprint and End Sprint windows (core/platform.ts). */
  dialogs(): Dialogs;
  /** Says something to the person (a notice). */
  notice(message: string): void;
  /** This file's box sizes kept on the device and the device's look (G2); null when none are in use. */
  kept(): KeptLook | null;
  /** A kept size was wrong: lay the map out again soon (not during this draw). */
  keptWrong(): void;
  /** The Nodes, notes and panels as drawn now. */
  drawn(): Box[];
  /** Where the right-click on blank space was, in map units (New Sprint here…, Show Sprint ▸); null when none. */
  here(): { x: number; y: number } | null;
  /** Bring the selected Node on screen in a moment (explicit navigation). */
  revealSoon(): void;
  /**
   * The phone's Show Sprint: the view leaves what it showed for the box. The note page closes (and forgets where to go
   * back to), nothing waits to be brought on screen, the last blank tap is forgotten.
   */
  leave(): void;
  /** The view's width in px. */
  viewWidth(): number;
  /** The view jumps to [pan] (no animation). */
  jumpTo(pan: Pan): void;
  /** Select Node [id] on the map and bring it on screen. */
  openMap(id: string): void;
  /** The files behind the doors of the master map, read for the joined read (LV4b); null when none are read (a shell without them). */
  doors: DoorSheets | null;
  /** The master map's Sprints while this file is behind one of its doors (sprint/outside.ts): the menus' Add to Sprint puts a Node in them. */
  outsideSprints?: () => readonly Sprint[] | null;
  /** Writes a change on the joined read to the files its Nodes live in (LV4c); null in a shell without other files. */
  writes: DoorWrites | null;
  /** Opens map file [path] at its Node [id] (a card behind a door opened in its own file). */
  openIn(path: string, id: string): void;
  /** The tag box for Nodes [ids] read in [root] (now); [toggle] gives a tag to all of them or takes it from all. */
  tagBox(root: () => RawTopic | null, ids: string[], toggle: (name: string, on: boolean) => void): void;
  /** The Pick window for the time of Nodes [ids] (planner A2); [apply] writes what was picked (null: No time). */
  whenPick(root: () => RawTopic | null, ids: string[], apply: (when: When | null) => void): void;
  /** Puts [text] on the clipboard. */
  copy(text: string): void;
  /** A phone tapped the text of card [id]: its note opens as a page, else the Node is selected. */
  openCard(id: string): void;
  /**
   * The Node or note box being typed in while the map is laid out, if any, and its words as saved: the typed text is in
   * the file only during that layout (render.ts withTyped), and the file is not changed until the typing ends.
   */
  typing?(): Typing | null;
  /** The menu of Sprint box [b] itself (mapview/menus.ts topicMenu for a Sprint box: End Sprint…, Delete). */
  boxMenu(b: Box): MenuEntry[];
  /** Show [entries] as a menu with its corner at [x], [y] (the box's ⋯ button). */
  openMenu(entries: MenuEntry[], x: number, y: number): void;
}

/** A box's position is its top-left corner: it grows down and right and never moves by itself. */
const CORNER = { w: 0, h: 0 };
/**
 * With the Add cards column open the box is wider by the column, on its left: its right edge and top stay, so the
 * stored corner is the shut box's. (A position is the centre of its anchor: this anchor puts the corner one column left.)
 */
const WITH_COLUMN = { w: 2 * ADD_EXTRA, h: 0 };
/** The width of a box with no width set (styles.css). */
const DEFAULT_WIDTH = 720;
const FIND_LABEL = 'Find a card';

/** How the tasks of card [c] are drawn: one kept for a task under it shows the tasks found, whatever was folded. */
function shownFor(ctx: SubContext, c: FoundCard): SubContext {
  if (!c.opened) return ctx;
  return {
    ...ctx,
    display: { ...ctx.display, showDone: true },
    expanded: new Map([...c.opened].map((id) => [id, true])),
    foldedCards: [],
    allShown: new Set([c.topic.id, ...c.opened]),
    locked: true,
  };
}
const CARD = '[data-scard]';
/** A card, or a subtask drawn on one (S-3): what a press selects and carries, and what a carried one can rest on. */
const ITEM = '[data-sub],[data-scard],[data-slane]';
/**
 * The Node id of the card, subtask or lane name at [el] (the innermost: a subtask on a card is itself). A lane (SL1) is a card
 * drawn as the name of a row: it is picked, has its menu and is carried by its name (SL2).
 */
const idOf = (el: Element | null | undefined): string | undefined => {
  const item = el?.closest<HTMLElement>(ITEM);
  return item?.dataset.sub ?? item?.dataset.scard ?? item?.dataset.slane;
};
/**
 * How a box's cells are marked during a drag: by its own card drag and by Nodes or cards dragged onto it (M4). A box
 * sorts its cards (priority, then map order), so a drop lights up the column and marks no slot between cards.
 */
const MARKS: Pick<DragMarks, 'card' | 'prefix' | 'add' | 'ordered'> = { card: 'scard', prefix: 'fs', add: '.fs-add', ordered: false };
const boxOf = (el: Element | null | undefined): string | undefined => el?.closest<HTMLElement>('[data-sprint-box]')?.dataset.sprintBox;
/** The key of the row [el] is in (a lane's is "lane:" and its id); null for the column titles above the rows, or a box with no rows. */
const rowOf = (el: Element | null | undefined): string | null => el?.closest<HTMLElement>('[data-area]')?.dataset.area ?? null;
const LANE = 'lane:';
/** The lane a row key names, or null for a row that is no lane. */
const laneOfRow = (key: string | null): string | null => key?.startsWith(LANE) ? key.slice(LANE.length) : null;
/** Where a card let go in the lane column goes: the marks it leaves (SL2). */
const LANE_MARKS = ['fsb-lanedrop', 'fsb-lanedrop-before', 'fsb-lanedrop-after'];
/** A spot in the lane column: the box, and the lane the new one goes before (null: after the last). */
interface LaneSpot { box: string; before: string | null }

/**
 * Where Nodes dragged onto a Sprint box would go: its Sprint, and the column under the pointer (their new status). Or,
 * after a rest on a card that lit up (K2), [onto]: that card or subtask, whose subtasks they become. [wait]: resting on
 * a card that has not lit yet, over no column that takes them: a drop there does nothing.
 */
export interface SprintDrop { sprint: string; status: Status; onto?: string; wait?: boolean }

/** What a resize handle changes: the corner both, the right edge the width, the bottom edge the height. */
const axisOf = (handle: HTMLElement): 'both' | 'x' | 'y' =>
  handle.dataset.edge === 'right' ? 'x' : handle.dataset.edge === 'bottom' ? 'y' : 'both';

/** What a box drew that the box's own tables and its selection marks need: filled while it is built, kept with it (Q4). */
interface Drawn {
  cards: string[]; subs: string[]; lanes: string[]; laneTasks: string[];
  /** Each lane drawn, with the key of the row it goes back to as a card (SL2). */
  laneHome: [string, string][];
  /** The elements that show what is selected, with the Node each is for, and the attribute that shows it. */
  marks: [HTMLElement, string, string][];
}

/** An empty record of what a box draws, filled while it is built. */
/** What is folded or found in the boxes for this session, for another screen over the same map. */
interface SprintsShown { subs: ReadonlyMap<string, boolean>; whole: ReadonlySet<string>; finds: ReadonlyMap<string, string> }

const traced = (): Drawn => ({ cards: [], subs: [], lanes: [], laneTasks: [], laneHome: [], marks: [] });

/** A box as a layout built it: its element and size, what it was drawn from (the sheet and the Node: its buttons read them), and what it drew. */
interface BuiltBox extends Built {
  el: HTMLElement;
  sheet: RawSheet;
  topic: RawTopic;
  drawn: Drawn;
  /** Its grey outline as built (G3). */
  ghost: Ghost | null;
}

/**
 * What a Sprint box's grey outline is made of zoomed far out (G3, docs/design/grey-boards.md, owner choice A): its name,
 * the columns with their names and coloured dots, each card with its words and its branch edge, the lanes and the lines
 * between rows; on the phone its list rows. A list that scrolls shows only what is in sight in it.
 */
const SPRINT_GHOST: GhostSpec = {
  fills: '.fs-col, .fsb-side',
  cards: '.fs-card',
  words: '.fs-name, .fs-label, .fs-title, .fsb-lanename, .fsp-title, .fsp-grouptitle, .fsb-waittext, .fsp-waittext, .fsp-waittitle',
  beforeDots: '.fs-label',
  edges: [['.fs-card', 'left'], ['.fsb-row', 'top'], ['.fsb-lane', 'left'], ['.fsb-lane', 'right'], ['.fsp-card', 'left'], ['.fsp-card', 'bottom']],
  clips: '.fsb-list',
};

export class SprintBoxes implements SpaceObject<SprintDrop> {
  readonly kind = 'sprint';
  readonly field = SPRINT_BOX_KEY;
  readonly placement = 'floating';

  /** (Not what is open to change a box: Add cards, Display.) */
  shownAs(): SprintsShown { return { subs: new Map(this.subOpen), whole: new Set(this.subAll), finds: new Map(this.finds) }; }
  showAs({ subs, whole, finds }: SprintsShown): void {
    subs.forEach((open, id) => this.subOpen.set(id, open));
    whole.forEach((id) => this.subAll.add(id));
    finds.forEach((words, id) => this.finds.set(id, words));
  }

  /** The boxes the last layout drew, by their Node's id. */
  private boxes = new Map<string, SprintBox>();
  /** The master map's joined read as last made (LV4b), kept while neither the map nor the files behind its doors changed. */
  private join: { key: string; joined: Joined } | null = null;
  /** The joined read the boxes draw from now: set when a file is joined through a door, else null (they draw from the file itself). */
  private through: Joined | null = null;
  /** Grey words under each box about the files behind doors (cannot be read, still being read, Nodes in two files). */
  private notes: string[] = [];
  /**
   * What was selected just before the map's own view made its part of a command (its change takes off the selection what
   * is not in this file: the cards behind doors). Kept until the command has run (LV4c).
   */
  private selBefore: string[] | null = null;
  private readonly elements = new Map<string, HTMLElement>();
  /** The marks of what is selected in each box in [elements] (Drawn.marks): set again by every draw (I4). */
  private readonly marked = new Map<string, Drawn['marks']>();
  /** What the last layout built and measured for each box, used again while what it is drawn from is the same (Q4). */
  private readonly built = new BuiltCache<BuiltBox>();
  /** While a Node is typed in (set by each prepare): that Node, its saved words, and the boxes keyed on the file as saved. */
  // The time labels of the file's Nodes, found once for a layout.
  private times: Map<string, TimeMark> | null = null;
  private savedFor: { typed: RawTopic; saved: Readonly<Record<string, unknown>>; ids: Set<string> } | null = null;
  /** What the box being built draws. */
  private trace: Drawn | null = null;
  /** Sizes kept on the device (G2): a box with one is built only when it is drawn. What it is built from waits with it. */
  private readonly kept: KeptPanels<{ sheet: RawSheet; box: SprintBox; open: Sprint[] }>;
  /** Every card a drawn box shows, with the box that shows it. A Node can be a card in one box only (one Sprint). */
  private readonly cards = new Map<string, string>();
  /** Every subtask the cards of a desktop box list, with the box (S-3). */
  private readonly subsShown = new Map<string, string>();
  /** The cards drawn as lanes (the name of a row) in the boxes the last layout drew (they are in [cards] too), and the tasks of a lane drawn as its cards. */
  private readonly lanes = new Set<string>();
  private readonly laneTasks = new Set<string>();
  private readonly drag: BoardDrag;
  private dragBox: string | null = null;
  /** The drag carries a subtask (out of its card into a column, or onto another card), not cards. */
  private dragSub = false;
  /** The drag carries a lane by its name (SL2). */
  private dragLane = false;
  /**
   * What a drop in the cell last approved does with the carried [id] and the cell's status (a status change, a pin in
   * another box, out of a lane, into a lane, a lane back to a card). Set each time the drag asks about a cell, so the
   * drop runs the answer for the cell it is let go in.
   */
  private action: ((id: string, status: Status) => void) | null = null;
  /** A card or subtask of [dragBox] is carried (the box shows its New lane strip); off before the drag's last redraw. */
  private carrying = false;
  /** The spot of the lane column the drag was last over (SL2), or null. */
  private spot: LaneSpot | null = null;
  /** For the drag in progress: may the carried one be let go in the lane column? (Keyed by id.) */
  private readonly laneFits = new Map<string, boolean>();
  /** Each lane drawn now, with the key of the row its card goes back to among the plain cards ("Cards", or its own area's row). */
  private readonly laneHome = new Map<string, string>();
  /** For the drag in progress: may the carried card or subtask go into that one? Keyed by both ids. */
  private readonly nestFits = new Map<string, boolean>();
  /** For the Nodes dragged over the box (K2): may they go into that card or subtask? Keyed by both. */
  private readonly dropFits = new Map<string, boolean>();
  /**
   * Map Nodes resting on a card (K2): the rest and its light, the drop the drag holds (the last dropAt answer; the light
   * turns it into a drop onto that card, since a still pointer asks nothing more), and the last pointer.
   */
  private readonly mapRest = new CardRest(
    { set: (fn, ms) => window.setTimeout(fn, ms), clear: (h) => window.clearTimeout(h as number) },
    (card) => this.lightCard(card),
  );
  private restDrop: SprintDrop | null = null;
  private restPoint = { x: 0, y: 0 };
  /** A finger held on a subtask, not yet long enough to lift it. */
  private stopHold: (() => void) | null = null;
  /** The editor of a new subtask, while it is open. */
  private closeEditor: ((save: boolean) => void) | null = null;
  /**
   * The card or subtask last picked in a box (pressed, right-clicked, or just made there). A Sprint card's Node is on the
   * map too: Tab and Add subtask belong to the box only while the selection is what was picked in it.
   */
  private picked: string | null = null;
  /** A drag or a corner resize has just ended: the click that follows it is not a pick. */
  private dragged = false;
  private pressed: string | null = null;
  // The link in a card's title that the last press was on, for its click (cards/title.ts).
  private linkOf: ((click: MouseEvent) => string | null) | null = null;
  private stopResize: (() => void) | null = null;
  // This session only (nothing is written to the file): which boxes have their Add cards column open, the filter of
  // each, and how far its list is scrolled.
  private readonly adding = new Set<string>();
  private readonly filters = new Map<string, CandidateFilter>();
  private readonly listTop = new Map<string, number>();
  /** The boxes whose Someday group of Add cards was opened by hand. */
  private readonly somedayOpen = new Set<string>();
  /** A phone: the boxes whose Done group is open. */
  private readonly doneOpen = new Set<string>();
  /** A phone: the boxes whose line of Nodes not in the Sprint shows their names. */
  private readonly waitOpen = new Set<string>();
  /** The tasks folded or opened by hand (this session only, like the filters). Whether a list's "N done" line is open is in the file (Display). */
  private readonly subOpen = new Map<string, boolean>();
  /** The cards whose long list shows every line (the "+N" line was clicked), this session. */
  private readonly subAll = new Set<string>();
  /** The boxes whose Display panel is open (this session only; the choices are in the file). */
  private readonly displayOpen = new Set<string>();
  /** Collapse all / Expand all of each desktop box drawn (its ⋯ offers it). */
  private readonly folds = new Map<string, () => { collapse: boolean; press(): void } | null>();
  /** The boxes whose find line is open, with the words typed in it (this session only; only the drawing follows them). */
  private readonly finds = new Map<string, string>();
  /** The tasks added while words were typed: they show although they may not have the words. Forgotten when the words change. */
  private readonly madeWhileFinding = new Set<string>();
  /** The words typed in the find line of each box's Add cards column. */
  private readonly addFinds = new Map<string, string>();
  /** The text box over a find line, while words are typed there. */
  private finder: (FindField & { box: string }) | null = null;
  /** How the cards of each box are drawn (its Display choices and what a click on a task does), made once for each layout. */
  private readonly subCtx = new Map<string, SubContext>();

  constructor(private readonly host: ViewHost, private readonly fx: SprintBoxEffects) {
    this.kept = new KeptPanels('sprint', () => fx.kept(), () => fx.container, () => fx.keptWrong(), (el, size) => readGhost(el, size, SPRINT_GHOST));
    this.drag = new BoardDrag(fx.container, (id, to) => {
      const act = this.action;
      this.action = null;
      act?.(id, to.status);
    }, {
      // A subtask on a card is carried as a card is (S-3): let go in a column of its box, it is a card there. A lane is
      // carried by its name (SL2).
      ...MARKS, sub: 'sub', lane: 'slane', row: 'srow', title: '.fs-title,.fs-subtitle,.fsb-lanename',
      cell: (source, hit, at) => {
        this.action = null;
        return this.cellFor(source, hit, at);
      },
      // The lane column (a row's name, or the New lane strip of a box with no rows): the carried one is a lane there (SL2).
      // The spot is kept as the drag asks: the drop comes after the drag has ended and the box is drawn again.
      takes: (id, x, y) => (this.spot = this.laneSpot(id, x, y)) !== null,
      take: (id) => this.toLane(id),
      // Resting on another card or subtask of this box, then let go: a subtask of that one (as on a board, B2).
      nestTarget: (source, at) => this.nestTarget(source, at),
      nest: (id, onto) => this.nest(id, onto),
      started: () => {
        // A card or subtask may become a lane: a box with no rows shows its New lane strip.
        this.carrying = !this.dragLane;
        if (this.carrying) this.boxEl(this.dragBox)?.classList.add('fsb-carrying');
      },
      ended: () => {
        // The drop, if any, runs right after this (its [action] or [spot] was worked out before).
        this.dragged = true;
        this.carrying = false;
        // A box built once is used again while nothing changes: the strip's mark comes off the element itself.
        this.fx.container.querySelectorAll('.fsb-carrying').forEach((el) => el.classList.remove('fsb-carrying'));
        for (const el of this.elements.values()) el.classList.remove('fsb-carrying');
        this.laneFits.clear();
        this.fx.redraw();
      },
    });
    // The map's own part of a command takes the cards behind doors off the selection: what it was is kept for the rest of
    // the command (the same task; it is forgotten after).
    host.bus.on('moved', () => this.finder?.place());
    host.bus.on('change', () => {
      if (this.selBefore) return;
      this.selBefore = [...host.selectedIds];
      queueMicrotask(() => { this.selBefore = null; });
    });
    // A press anywhere but on a box: what is selected next is the map's.
    fx.container.addEventListener('pointerdown', (e) => { if (!boxOf(e.target as Element | null)) this.picked = null; }, true);
  }

  /** A new file: nothing drawn. */
  reset(): void {
    this.drag.cancel();
    this.stopResize?.();
    this.stopHold?.();
    this.boxes.clear();
    this.elements.clear();
    this.marked.clear();
    this.built.clear();
    this.kept.clear();
    this.cards.clear();
    this.subsShown.clear();
    this.lanes.clear();
    this.laneTasks.clear();
    this.laneHome.clear();
    this.nestFits.clear();
    this.laneFits.clear();
    this.action = null;
    this.spot = null;
    this.carrying = false;
    this.endDrop();
    this.picked = null;
    this.adding.clear();
    this.filters.clear();
    this.listTop.clear();
    this.somedayOpen.clear();
    this.doneOpen.clear();
    this.waitOpen.clear();
    this.subOpen.clear();
    this.subAll.clear();
    this.displayOpen.clear();
    this.finder?.close();
    this.finds.clear();
    this.folds.clear();
    this.addFinds.clear();
    this.madeWhileFinding.clear();
    this.subCtx.clear();
  }

  /** The theme's fonts or styles changed: what was measured is out of date. */
  restyle(): void {
    this.built.clear();
    this.kept.clear();
  }

  /** What the kept sizes did on this screen (the speed report, smoke tests). */
  get keptStats(): KeptPanels<unknown>['stats'] { return this.kept.stats; }

  /** Boxes [ids] are about to be drawn: the Sprint boxes among them laid out with a kept size are built, measured together and checked (G2). */
  willDraw(ids: readonly string[]): void {
    this.kept.buildDrawn(ids, (w, d) => this.buildTraced(w.from.sheet, w.from.box, w.from.open, d), traced, (id, w, el, size, d, ghost) => {
      this.elements.set(id, el);
      this.remember(d, id);
      if (!this.busy()) this.built.put(id, { keys: [...w.keys], size, el, sheet: w.from.sheet, topic: w.from.box.topic, drawn: d, ghost });
    });
  }

  /** The grey outline of Sprint box [id] as the last layout has it (built, used again or kept on the device), or null (G3). */
  ghost(id: string): Ghost | null {
    return this.boxes.has(id) ? this.kept.ghost(id) : null;
  }

  /**
   * Something is going on in a box that changes its page elements apart from the build (a card being carried, a corner being
   * dragged, an editor over a card, a finger held on a subtask, Nodes resting on a card): while it is, every box is built again.
   */
  busy(): boolean {
    return !!(this.closeEditor || this.drag.dragging || this.stopResize || this.stopHold || this.restDrop);
  }

  /** How the cards of [box] are drawn now: its Display choices, from the file. A tick is the same status edit as a drag to another column. */
  private subs(box: SprintBox, sheet: RawSheet): SubContext {
    const display = boxDisplay(box.info);
    return {
      display,
      expanded: this.subOpen,
      foldedCards: box.info.foldedCards,
      allShown: this.subAll,
      time: (id) => (this.times ??= timeMarks(sheet.rootTopic, dayOf())).get(id),
      hooks: {
        tick: (id, status) => this.setStatus([id], tickedStatus(status)),
        // The "N done" line of a list: open or closed, kept in the file like the board's.
        fold: (parent) => {
          // Read at the click, not when the box was drawn: two clicks before a redraw both count.
          const now = boxInfo(box.topic)?.doneOpen ?? [];
          this.host.setSprintBoxDisplay(box.topic.id, { doneOpen: now.includes(parent) ? now.filter((x) => x !== parent) : [...now, parent] });
        },
        open: (id, open) => { this.subOpen.set(id, open); this.fx.redraw(); },
        more: (parent) => { this.subAll.add(parent); this.fx.redraw(); },
        less: (parent) => { this.subAll.delete(parent); this.fx.redraw(); },
        // A card's whole list folded: its id in the file, like the "N done" line. Read at the click, like fold.
        foldCard: (id, fold) => {
          // Ids of cards no longer in this Sprint (deleted, moved) are dropped as it is written. A card that is only out
          // of sight (a folded Done group or row, a search) is still in it and stays folded.
          const info = boxInfo(box.topic);
          const inSprint = new Set(Object.values(sprintColumns(sheet, box.sprint.id, info?.laneCards)).flat().map((c) => c.topic.id));
          const now = (info?.foldedCards ?? []).filter((x) => x !== id && inSprint.has(x));
          this.host.setSprintBoxDisplay(box.topic.id, { foldedCards: fold ? [...now, id] : now });
        },
      },
    };
  }

  /** Does box [id] show its Add cards column? Only a Sprint that has not ended takes cards. */
  private adds(box: SprintBox): boolean {
    return !box.sprint.ended && this.adding.has(box.topic.id);
  }

  drawsInside(id: string): boolean {
    return this.cards.has(id) || this.subsShown.has(id) || this.lanes.has(id) || this.laneTasks.has(id);
  }

  /** A draw begins (I4): what each box drawn marks as selected follows the selection now, laid out again or not. */
  drawing(selected: readonly string[]): void {
    const on = new Set(selected);
    for (const marks of this.marked.values()) {
      for (const [el, node, attr] of marks) {
        const value = String(on.has(node));
        const name = attr === 'selected' ? 'data-selected' : attr;
        if (el.getAttribute(name) !== value) el.setAttribute(name, value);
      }
    }
  }

  /** Is the box Node [id] drawn as a Sprint box now? */
  has(id: string | null | undefined): boolean {
    return !!id && this.boxes.has(id);
  }

  // ------------------------------------------------------------ the Sprint commands (S5)

  /** Show Sprint and End Sprint, from a menu, the phone's Sprint button or a box. */
  run(c: Command): boolean {
    if (c.do === 'box-switch' && (c.key === 'find' || c.key === 'fold-all')) {
      if (!this.has(c.id)) return false;
      if (c.key === 'find') this.openFind(c.id, false);
      else this.folds.get(c.id)?.()?.press();
    }
    else if (c.do === 'box-switch') {
      const flip = c.key === 'display' ? () => this.toggleDisplay(c.id) : c.key === 'add-cards' ? () => this.toggleAdd(c.id) : null;
      if (!flip || !this.has(c.id)) return false;
      flip();
      this.fx.revealSoon(); // (what it opens is at the top or the left of the box, which may be off screen)
    }
    else if (c.do === 'sprint-show') this.show(c.id, c.here);
    else if (c.do === 'sprint-end') this.askEnd(c.id);
    else if (c.do === 'board-open' && this.behindDoor(c.id)) this.openIn(c.id);
    else return this.runBehind(c);
    return true;
  }

  /**
   * A card's menu (or a bar's button) on selected cards that live behind doors (LV4c): the map's own view has done its part
   * (the selected Nodes of this file); the rest is written to the files they live in. False when none is selected.
   */
  private runBehind(c: Command): boolean {
    const selected = this.selectedAtCommand();
    const ids = selected.filter((id) => this.behindDoor(id));
    if (ids.length === 0) return false;
    const day = today(), named = this.named(ids);
    switch (c.do) {
      case 'status': this.write(ids, (sh) => statusOn(sh.rootTopic, ids, c.status, day), `${named} → ${STATUS_TITLES[c.status]}`); return true;
      case 'auto': this.write(ids, (sh) => autoOn(sh.rootTopic, ids), `${named} → Auto`); return true;
      case 'priority': this.write(ids, (sh) => priorityOn(sh.rootTopic, ids, c.priority), `${named} → ${c.priority ? `Priority ${c.priority}` : 'No priority'}`); return true;
      case 'when': this.write(ids, (sh) => whenOn(sh.rootTopic, ids, c.when), `${named} → ${c.when ? whenLabel(c.when, day) : 'No time'}`); return true;
      case 'sprint-pin': this.write(ids, (sh) => pinOn(sh, ids, c.sprint), `${named} ${c.sprint ? 'added to the Sprint' : 'taken off the Sprint'}`); return true;
      // The tag box is this command's only (the map's view has none): it tags every selected Node, here and behind doors.
      case 'tags': {
        const all = [...selected];
        const name = this.named(all);
        this.fx.tagBox(() => this.readNow()?.rootTopic ?? null, all, (tag, on) => this.write(all, (sh) => tagOn(sh.rootTopic, all, tag, on), `${name} ${on ? 'tagged' : 'untagged'} ${tag}`));
        return true;
      }
      // As the tag box: the picker is this command's only, and what it picks goes to every selected Node, here and behind doors.
      case 'when-pick': {
        const all = [...selected];
        const name = this.named(all);
        this.fx.whenPick(() => this.readNow()?.rootTopic ?? null, all, (when) => this.write(all, (sh) => whenOn(sh.rootTopic, all, when), `${name} → ${when ? whenLabel(when, today()) : 'No time'}`));
        return true;
      }
      default: return false;
    }
  }

  /**
   * The Sprints for the menus' Add to Sprint: the ones open in this file (the master map's), or the master map's while
   * this file is behind one of its doors (LV4d); null for any other file.
   */
  forMenu(): Sprint[] | null {
    const doc = this.host.doc;
    if (doc && this.fx.master()) return openSprints(doc.sheets[0]);
    const outside = this.fx.outsideSprints?.();
    return outside ? [...outside] : null;
  }

  /** Is there a Sprint box to show: the master map, a Sprint that runs. A phone shows it too (a list, M5). */
  get canShow(): boolean {
    const doc = this.host.doc;
    return !!doc && this.fx.master() && openSprints(doc.sheets[0]).length > 0;
  }

  /** How many cards the Sprint boxes of this space show that live in files behind doors. */
  fromOtherFiles(): number {
    const doc = this.host.doc, j = this.through;
    return doc && j ? sprintBoxes(doc.sheets[0]).reduce((n, b) => n + pinnedCards(j.sheet, b.sprint.id).filter((c) => this.behindDoor(c.topic.id)).length, 0) : 0;
  }

  /**
   * The New Sprint window (command, and the menu when there is no Sprint yet). Sprints live in the master map. The new
   * Sprint's box goes where the right-click was with [here] (New Sprint here…), else beside the other boxes; the view
   * then moves to it.
   */
  askNew(pin: boolean, here = false): void {
    const doc = this.host.doc;
    if (!doc) return;
    if (!this.fx.master()) {
      this.fx.notice(masterMapPath() === ''
        ? 'Forma: pick your Master map in the settings first. Sprints live there.'
        : `Forma: Sprints live in your Master map (${masterMapPath()}). Open it to make one.`);
      return;
    }
    const week = weekOf(today());
    // The Nodes selected now, not when Create is pressed: the map stays alive behind the window.
    const pinIds = pin ? [...this.host.selectedIds] : [];
    // Where the box goes is decided now too: the right-click spot, or beside the boxes as the map is now.
    // A phone draws no box (yet): the Sprint is made without one, and Show Sprint on a desktop puts it in.
    const spot = this.fx.here();
    const at = !this.fx.desktop ? undefined : here && spot ? { ...spot } : this.newBoxCorner();
    openSprintDialog(this.fx.dialogs(), {
      start: week.start, end: week.end, namePlaceholder: nextSprintName(doc.sheets[0]),
      onSubmit: (input) => {
        if (this.host.doc !== doc) return 'The file changed. Close this window and try again.';
        const r = this.host.createSprint(input, pinIds, today(), at);
        if ('sprint' in r) {
          if (!here && at) this.show(r.sprint.id);
          return null;
        }
        return r.error === 'dates' ? 'The end day is before the start day, or a day is not a real date.'
          : 'A Sprint is running and the next one is made already.';
      },
    });
  }

  /**
   * Show Sprint: the view moves to the box of Sprint [id] (the one that runs when left out) and selects it. A Sprint with
   * no box gets one first, as one undo step: where the right-click was with [here], else beside the other boxes.
   */
  show(id?: string, here = false): void {
    const doc = this.host.doc;
    if (!doc || !this.fx.master()) return;
    const sheet = doc.sheets[0];
    const sprint = id ?? openSprints(sheet)[0]?.id;
    if (!sprint) return;
    this.host.finishEditing?.(true);
    const box = boxOfSprint(sheet, sprint);
    if (!this.fx.desktop) {
      // A phone: the view goes to the box, zoomed so the list is as wide as the screen. A Sprint with no box gets one (one undo step).
      if (!box && !this.host.addSprintBox(sprint, this.newBoxCorner())) return;
      this.goTo(sprint);
      return;
    }
    if (box) {
      this.host.selected = box.id;
      this.fx.render();
    } else {
      const spot = this.fx.here();
      const at = here && spot ? { ...spot } : this.newBoxCorner();
      if (!this.host.addSprintBox(sprint, at)) return;
    }
    if (!here) this.fx.revealSoon();
  }

  /** The phone's Show Sprint: nothing selected, the view jumps to box of Sprint [id] with its width filling the screen (docs/design/sprint-module.md, M5). */
  private goTo(id: string): void {
    const doc = this.host.doc;
    const node = doc ? boxOfSprint(doc.sheets[0], id) : null;
    if (!node) return;
    this.fx.leave();
    this.host.selectedIds = [];
    this.fx.render();
    const b = this.fx.drawn().find((x) => x.id === node.id);
    const W = this.fx.viewWidth();
    if (!b || W <= 0) return;
    this.fx.jumpTo(phonePan(b, W));
    this.fx.render();
  }

  /**
   * Where a new Sprint box goes when no spot was picked: to the right of the rightmost box, level with its top; with no
   * box yet, to the right of everything on the map, level with the central Node's top.
   */
  private newBoxCorner(): { x: number; y: number } {
    const drawn = this.fx.drawn();
    const boxes = drawn.filter((b) => this.has(b.id));
    const gap = 40;
    if (boxes.length) {
      const last = boxes.reduce((a, b) => (b.x + b.w > a.x + a.w ? b : a));
      return { x: last.x + last.w + gap, y: last.y };
    }
    const root = drawn.find((b) => b.depth === 0 && !b.floating);
    const right = drawn.length ? Math.max(...drawn.map((b) => b.x + b.w)) : 0;
    return { x: right + 2 * gap, y: root?.y ?? 0 };
  }

  /**
   * The End Sprint window: what was done, and where each card that is not done goes (src/sprint/end.ts). Cards behind
   * doors are in it (the joined read); ending writes each file its part (doorwrite.ts endSprint), the files behind
   * doors first and this map last, and is no undo step then (design §4.3).
   */
  private askEnd(id: string): void {
    const doc = this.host.doc;
    const joined = this.through;
    const plan = doc ? endPlan(joined?.sheet ?? doc.sheets[0], id, today()) : null;
    if (!plan) return;
    openEndSprintDialog(this.fx.dialogs(), {
      plan,
      onSubmit: (input) => {
        if (this.host.doc !== doc) return 'The file changed. Close this window and try again.';
        const writes = this.fx.writes;
        const now = this.through;
        if (now && writes) {
          const r = writes.endSprint(now, id, input, today());
          if ('run' in r) return null;
          return r.error === 'next' ? 'The next Sprint could not be made.' : r.error === 'files' ? 'A card would have to go from one file to another.' : 'This Sprint is not the one that runs.';
        }
        const r = this.host.endSprint(id, input);
        if ('ended' in r) return null;
        return r.error === 'next' ? 'The next Sprint could not be made.' : 'This Sprint is not the one that runs.';
      },
    });
  }

  /** The ids of the boxes drawn now. */
  get ids(): string[] {
    return [...this.boxes.keys()];
  }

  /** Is Node [id] drawn as a card in a box? */
  shows(id: string | null | undefined): boolean {
    return !!id && this.cards.has(id);
  }

  /**
   * A desktop right-click on a Sprint box (N7). On a card: Status, Priority, Remove from Sprint and Open in map, acting on
   * the selected cards of this box only. Elsewhere on the box: the box's own menu (End Sprint…, Delete), on the box alone.
   */
  menuAt(b: Box | null, x: number, y: number): MenuEntry[] | null {
    // The cards' menus read what the box reads: a card behind a door is in the joined read (LV4c), not in this file.
    const root = this.readNow()?.rootTopic;
    if (!b || !root || !this.has(b.id)) return null;
    this.host.finishEditing?.(true);
    // A subtask: its own menu, for it alone (Status, Priority, Add subtask, Open in map).
    const sub = this.subAt(x, y);
    if (sub) {
      this.host.selected = sub;
      this.picked = sub;
      return sprintCardMenu(root, [sub], { add: this.takesSubtask(sub), subtask: true });
    }
    const at = this.cardAt(x, y);
    if (at) {
      if (!this.host.selectedIds.includes(at.card)) this.host.selected = at.card;
      this.host.selectedIds = this.host.selectedIds.filter((id) => this.boxOfCard(id) === at.box);
      this.picked = at.card;
      const ids = this.host.selectedIds;
      // A task of a lane is a card of its row: no pin of its own to remove, and it is no lane itself (it is under one).
      if (ids.every((id) => this.laneTasks.has(id))) return sprintCardMenu(root, ids, { add: this.takesSubtask(at.card), subtask: true });
      // Show as lane / Show as card for what is selected: cards all, or lanes all (a mix has neither).
      // (Not for a card behind a door: the box's lanes are written by Node in this file; deviation LV4c.)
      const asLane = ids.every((id) => !this.lanes.has(id) && !this.laneTasks.has(id)), asCard = ids.every((id) => this.lanes.has(id));
      const lane = (asLane || asCard) && !ids.some((id) => this.behindDoor(id)) ? { box: at.box, ids: [...ids], on: asLane } : undefined;
      return sprintCardMenu(root, ids, { add: this.takesSubtask(at.card), lane });
    }
    this.host.selected = b.id;
    return this.fx.boxMenu(b);
  }

  /** The Display panel's rows for lanes: Lanes (None / By area), and Lane style while rows are drawn. */
  private laneRows(id: string, info: { lanes: boolean; style: string }, drawn: boolean): PanelRow[] {
    const rows: PanelRow[] = [{ label: 'Lanes', items: [
      { name: 'None', on: !info.lanes && !drawn, pick: () => { if (info.lanes) this.host.setSprintBoxLanes(id, false); } },
      { name: 'By area', on: info.lanes, pick: () => { if (!info.lanes) this.host.setSprintBoxLanes(id, true); } },
    ] }];
    if (drawn) rows.push({ label: 'Lane style', items: [
      { name: 'Left column', on: info.style !== 'top', pick: () => this.host.setSprintBoxStyle(id, 'left') },
      { name: 'Top bar', on: info.style === 'top', pick: () => this.host.setSprintBoxStyle(id, 'top') },
    ] });
    return rows;
  }

  /** The subtask or card under the mouse (the quick keys act on it). */
  nodeAt(x: number, y: number): string | null {
    return this.subAt(x, y) ?? this.cardAt(x, y)?.card ?? null;
  }

  /** Add cards and Display, as in the box's head: an ended Sprint's record takes no cards and has nothing to choose. */
  switches(id: string): BoxSwitch[] {
    const box = this.fx.desktop ? this.boxes.get(id) : undefined;
    if (!box || box.sprint.ended) return [];
    return [
      { key: 'add-cards', label: 'Add cards', icon: 'plus', on: this.adds(box) },
      { key: 'display', label: 'Display', icon: 'list-checks', on: this.displayOpen.has(id) },
    ];
  }

  /** One box per Sprint: a box is never cut, copied, duplicated or pasted into, nor moved by a Node's menu. */
  staysOut(id: string): boolean {
    return this.has(id);
  }

  /** The box that shows Node [id] as a card, or null. */
  boxOfCard(id: string): string | null {
    return this.cards.get(id) ?? null;
  }

  /** The card drawn at a point of the page, with its box. */
  cardAt(x: number, y: number): { card: string; box: string } | null {
    const hit = this.fx.container.ownerDocument.elementFromPoint(x, y);
    if (!hit || !this.fx.container.contains(hit)) return null;
    const el = hit.closest<HTMLElement>(CARD + ',[data-slane]');
    const card = el?.dataset.scard ?? el?.dataset.slane;
    const box = boxOf(hit);
    return card && box && this.cards.get(card) === box ? { card, box } : null;
  }

  /** The subtask drawn at a point of the page, on a card of a desktop box. */
  private subAt(x: number, y: number): string | null {
    const hit = this.fx.container.ownerDocument.elementFromPoint(x, y);
    if (!hit || !this.fx.container.contains(hit) || !this.fx.desktop) return null;
    const row = hit.closest<HTMLElement>('[data-sub]');
    const id = row?.dataset.sub;
    return id && boxOf(row) && this.subsShown.get(id) === boxOf(row) ? id : null;
  }

  // ------------------------------------------------------------- subtasks (S-3)

  /** Is card or subtask [id] drawn in a desktop box and picked there, so that Add subtask is the box's? (A picture or file Node is never a card.) */
  private takesSubtask(id: string): boolean {
    return this.fx.desktop && (this.cards.has(id) || this.subsShown.has(id)) && id === this.picked && this.host.selected === id;
  }

  /** Tab on a card or subtask picked in a desktop box adds a subtask to it; every other key, and Tab on the map, is the map's. */
  keyOn(id: string, key: string): ObjectKey | undefined {
    return key === 'Tab' && this.takesSubtask(id) ? 'subtask' : undefined;
  }

  /**
   * Add subtask (Tab, or the menu) on card or subtask [id]: an empty editor over it; what is typed becomes its new last
   * subtask, in Backlog, as one undo step (nothing is made when nothing is typed). False when this box does not draw it.
   */
  addChild(id: string): boolean {
    if (this.host.viewOnly || !this.takesSubtask(id)) return false;
    this.host.finishEditing?.(true);
    if (this.closeEditor || !(this.cards.has(id) || this.subsShown.has(id))) return true;
    this.closeEditor = openCardEditor(this.host, this.fx, {
      initial: '',
      anchor: () => this.itemEl(id),
      closed: () => { this.closeEditor = null; },
      tokens: cardTokens(this.host, this.fx, null), // a new subtask: no Node yet
      lands: this.behindDoor(id) ? this.through!.home.get(id) : undefined,
      file: this.behindDoor(id) ? fileUnder(this.through!, id) : fileWith(this.host.doc!.sheets[0].rootTopic, id),
      under: id,
      save: (text, picked) => {
        const root = this.host.doc?.sheets[0].rootTopic;
        if (!root) return;
        // The list it goes into shows, even if it was folded by hand.
        this.subOpen.set(id, true);
        this.showWholeList(id);
        // "#tag", "!1" and a time's words typed in it go on the new subtask; its hour into the Daywheel once it is written.
        let written = null as WrittenTime | null;
        const file = this.behindDoor(id) ? this.through!.home.get(id) : undefined;
        const add = (r: RawTopic): string | null => {
          const made = addSubtask(r, id, text);
          const t = made ? findTopic(r, made) : null;
          if (t) written = applyPicked(r, t, picked);
          if (made) this.madeWhileFinding.add(made);
          return made;
        };
        this.change([id], () => {
          let made: string | null = null;
          this.host.change(() => (made = add(root)));
          if (made) this.picked = made;
          this.host.timeWritten(written);
        }, (sh) => add(sh.rootTopic), `Subtask added to ${this.named([id])}`, () => this.host.timeWritten(written, file));
      },
    });
    return true;
  }

  /** The element of card or subtask [id] in a Sprint box (a board may draw the same Node too). */
  private itemEl(id: string): HTMLElement | null {
    return Array.from(this.fx.container.querySelectorAll<HTMLElement>(ITEM)).find((el) => idOf(el) === id && boxOf(el) !== undefined) ?? null;
  }

  /** The drawn element of box [id], if it is drawn now. */
  private boxEl(id: string | null): HTMLElement | null {
    return id ? this.fx.container.querySelector<HTMLElement>(`[data-sprint-box="${CSS.escape(id)}"]`) : null;
  }

  /**
   * Where the carried [source] may be let go: the cell [hit] (under [at]) when it takes it, null when not. Each answer
   * sets what the drop does there ([action]).
   * - In another box, a card or lane is pinned to that box's Sprint (M4); a subtask stays in its box.
   * - In its own row, a card changes column (a subtask leaves its card: S-3).
   * - In a lane's row, a card, task or lane goes under that lane's Node, a task of it (SL2).
   * - A task of a lane among the plain cards ("Cards", or the lane's own area) leaves the lane, beside it in the map.
   * - A lane in a cell of the plain cards, or on a column's title, is a card again with that status; the map stays.
   * With rows by area a card stays in its branch's row otherwise. What would change the tree takes one carried card only.
   */
  private cellFor(source: HTMLElement, hit: HTMLElement, at: Element): HTMLElement | null {
    // Asked of what the box reads (a card behind a door too); the drop is made in the files the Nodes live in.
    const to = boxOf(hit), id = idOf(source), sheet = this.readNow();
    if (!id || !to || !sheet) return null;
    if (to !== this.dragBox) {
      const box = this.boxes.get(to), ids = this.carried(id);
      if (this.dragSub || !box || !canDropOnSprint(sheet, ids, box.sprint.id)) return null;
      const sprint = box.sprint.id;
      this.action = (_x, status) => this.change(ids, () => this.host.dropOnSprint(ids, sprint, status), (sh) => dropOnSprint(sh, ids, sprint, status, today()), `${this.named(ids)} → ${box.sprint.name}`);
      return hit;
    }
    const box = this.boxes.get(to);
    if (!box) return null;
    const boxId = box.topic.id, sprint = box.sprint.id;
    const from = rowOf(source), dest = rowOf(hit);
    const intoLane = laneOfRow(dest);
    const one = this.dragSub || this.carried(id).length === 1;
    // Into a lane's row: a task of that lane (its own row too for a subtask, which is under one of the lane's tasks).
    if (intoLane && one && (dest !== from || this.dragSub)) {
      if (at.closest(CARD)?.contains(source) || !canMoveIntoLane(sheet, boxId, id, intoLane)) return null;
      this.action = (x, status) => this.treeEdit(x, (sh) => moveIntoLane(sh, boxId, x, intoLane, status), [intoLane]);
      return hit;
    }
    if (this.dragLane) {
      const lane = laneOfRow(from);
      if (!one || !lane || dest === from || (dest !== null && !this.goesHome(lane, dest))) return null;
      this.action = (x, status) => this.treeEdit(x, (sh) => laneToCard(sh, boxId, x, status));
      return hit;
    }
    // Leaving a lane for the plain cards: beside the lane in the map (a task of a lane, or a subtask on one of its cards).
    const fromLane = laneOfRow(from);
    if (fromLane && dest !== null && dest !== from && one && this.goesHome(fromLane, dest)) {
      if (!canTakeOutSubtask(sheet, id, sprint)) return null;
      this.action = (x, status) => this.treeEdit(x, (sh) => takeOutSubtask(sh, x, sprint, status));
      return hit;
    }
    if (dest !== from) return null;
    if (this.dragSub) {
      // Out of its card into a column of its own row, not over its own card, which holds it already.
      if (at.closest(CARD)?.contains(source) || !canTakeOutSubtask(sheet, id, sprint)) return null;
      this.action = (x, status) => this.treeEdit(x, (sh) => takeOutSubtask(sh, x, sprint, status));
      return hit;
    }
    const ids = this.carried(id);
    this.action = (_x, status) => this.setStatus(ids, status);
    return hit;
  }

  /** May lane [lane]'s card go back to the plain cards of row [key] ("Cards", or its own area's row)? */
  private goesHome(lane: string, key: string): boolean {
    return key === CARDS_ROW || this.laneHome.get(lane) === key;
  }

  /**
   * One edit of the tree from a drag in a box, as one undo step: the moved Node is selected and picked in the box. [run]
   * changes the sheet it is given; [also]: the other Nodes it is about (where [id] goes), which may live behind a door.
   */
  private treeEdit(id: string, run: (sheet: RawSheet) => string | null, also: readonly string[] = []): void {
    this.change([id, ...also], () => {
      this.host.change(() => run(this.host.doc!.sheets[0]));
      if (this.host.selected === id) this.picked = id;
    }, run, `${this.named([id])} moved`);
  }

  // ------------------------------------------------------------- the lane column (SL2)

  /**
   * The spot of the lane column under client point ([x], [y]) where carried [id] would be a lane, marked; null (and no
   * mark) when there is none or it would change nothing. The column is the rows' names (the corner above them too, in a
   * Left column box) and, in a box with no rows, the New lane strip shown during a drag. Over a lane's name the upper
   * half is before it, the lower half after it; over another row's name, before the next lane down.
   */
  private laneSpot(id: string, x: number, y: number): LaneSpot | null {
    this.fx.container.querySelectorAll('.' + LANE_MARKS[0]).forEach((el) => el.classList.remove(...LANE_MARKS));
    const hit = this.fx.container.ownerDocument.elementFromPoint(x, y);
    const zone = hit?.closest<HTMLElement>('.fsb-lane,.fsb-lane-corner,.fsb-newlane');
    const boxId = boxOf(zone), sheet = this.readNow(), box = boxId ? this.boxes.get(boxId) : undefined;
    // A card behind a door is no lane of the box (its lanes are this map's Nodes; deviation LV4c).
    if (!zone || !box || !sheet || boxId !== this.dragBox || this.behindDoor(id) || (!this.dragSub && this.carried(id).length > 1)) return null;
    let fits = this.laneFits.get(id);
    if (fits === undefined) {
      fits = canMakeLane(sheet, box.topic.id, id);
      this.laneFits.set(id, fits);
    }
    if (!fits) return null;
    let before: string | null = null, mark = 'fsb-lanedrop-before';
    const rows = Array.from(this.boxEl(boxId)?.querySelectorAll<HTMLElement>('.fsb-row') ?? []);
    const nextLane = (from: number): string | null => {
      for (const r of rows.slice(from)) {
        const lane = laneOfRow(r.dataset.area ?? null);
        if (lane && lane !== id) return lane;
      }
      return null;
    };
    if (zone.classList.contains('fsb-lane-corner')) before = nextLane(0);
    else if (zone.classList.contains('fsb-lane')) {
      const row = zone.closest<HTMLElement>('.fsb-row');
      const i = row ? rows.indexOf(row) : -1;
      const lane = laneOfRow(row?.dataset.area ?? null);
      const r = zone.getBoundingClientRect();
      if (lane && y < r.top + r.height / 2) before = lane;
      else {
        before = nextLane(i + 1);
        mark = 'fsb-lanedrop-after';
      }
    }
    // A lane let go where it is: nothing to do, nothing marked.
    const now = box.info.laneCards;
    if (now.includes(id) && JSON.stringify(laneOrder(now, id, before)) === JSON.stringify(now)) return null;
    zone.classList.add(LANE_MARKS[0], ...(zone.classList.contains('fsb-lane') ? [mark] : []));
    return { box: box.topic.id, before };
  }

  /** Carried [id] let go in the lane column, at the spot the drag was last over: a lane there, as one undo step. */
  private toLane(id: string): void {
    const spot = this.spot;
    this.spot = null;
    if (!spot || !this.host.doc || this.behindDoor(id)) return;
    this.treeEdit(id, (sh) => makeLane(sh, spot.box, id, spot.before));
  }

  /**
   * The card or subtask under [at] that the carried [source] could go into: the innermost one of the same box that
   * takes it, going outwards. Over the carried one itself or the Node it is under, nothing lights (that is its place).
   */
  private nestTarget(source: HTMLElement, at: Element): HTMLElement | null {
    const sheet = this.readNow();
    const box = this.dragBox ? this.boxes.get(this.dragBox) : undefined;
    const from = idOf(source);
    // Cards that list no subtasks (the Subtasks field off) would hide what is let go on them.
    if (!sheet || !box || !from || !fieldShown(boxDisplay(box.info), 'subtasks')) return null;
    // One card goes into another, not several: with more selected, the drag only moves them between columns.
    if (!this.dragSub && this.carried(from).length > 1) return null;
    const parent = parentOf(sheet.rootTopic, from)?.parent.id;
    for (let el = at.closest<HTMLElement>(ITEM); el; el = el.parentElement?.closest<HTMLElement>(ITEM) ?? null) {
      const id = idOf(el);
      if (!id || boxOf(el) !== this.dragBox || id === from || id === parent || source.contains(el)) return null;
      // A lane's name is the lane column: what is carried there becomes a lane or changes place, it does not go into
      // the lane (that is a drop in one of the lane's cells). A pause while aiming moves nothing in the map.
      if (el.dataset.slane) return null;
      // Asked on every move: the answer is kept for the rest of this drag.
      const key = from + '|' + id;
      let fits = this.nestFits.get(key);
      if (fits === undefined) {
        fits = canNestInBox(sheet, box.topic.id, from, id);
        this.nestFits.set(key, fits);
      }
      if (fits) return el;
    }
    return null;
  }

  /** A task is added to, or let go on, [id]: its card shows the whole list, so the task is not hidden behind a "+N". */
  private showWholeList(id: string): void {
    // From the file, not the page: the task may not be drawn (its list closed or cut).
    const boxId = this.cards.get(id) ?? this.subsShown.get(id), sprint = boxId ? this.boxes.get(boxId)?.sprint.id : undefined, sheet = this.readNow();
    const card = sprint && sheet ? cardIdOf(sheet, id, sprint) : null;
    if (card) this.subAll.add(card);
  }

  /** Card or subtask [id] let go on [onto] after resting there: its last subtask now, as one undo step. */
  private nest(id: string, onto: string): void {
    const box = this.dragBox ? this.boxes.get(this.dragBox) : undefined;
    if (!box || !this.host.doc) return;
    // The list it goes into shows; put back if nothing moved (behind a door: it shows once the file is written).
    const was = this.subOpen.get(onto);
    this.subOpen.set(onto, true);
    this.showWholeList(onto);
    let moved = false;
    const boxId = box.topic.id;
    this.change([id, onto], () => {
      const sheet = this.host.doc!.sheets[0];
      this.host.change(() => { const next = nestInBox(sheet, boxId, id, onto); moved = next !== null; return next; });
    }, (sh) => (moved = nestInBox(sh, boxId, id, onto) !== null), `${this.named([id])} moved`);
    if (moved) { this.picked = id; return; }
    if (this.behindDoor(id) || this.behindDoor(onto)) return;
    if (was === undefined) this.subOpen.delete(onto);
    else this.subOpen.set(onto, was);
  }

  /** A Sprint box moves on its own: never into a branch, and lifted only with other boxes. */
  alone(id: string): boolean {
    return this.has(id);
  }

  /** The boxes the last layout measured (panels) are the ones drawn. */
  draws(b: Box): boolean {
    return !!b.panel && this.has(b.id);
  }

  /**
   * Does the press at [target] belong to a box's own controls (a card, a button, the corner), not to the map? Ctrl or
   * not: the rest of the box selects or moves it like a Node.
   */
  ownsPress(target: EventTarget | null): boolean {
    if (!(target instanceof Element) || !boxOf(target)) return false;
    // A phone's list scrolls and pans with the map: only its buttons (the ticks, the fold) are its own.
    if (!this.fx.desktop) return !!target.closest('button');
    return !!target.closest(CARD + ',[data-slane],button,select,input,.fsb-resize,.fsb-edge,.fsb-side');
  }

  /**
   * A press on a card of a phone's list (not on its tick): the tap that lifts there opens the card, its note as a page, else
   * the Node selected. The map asks at the press and runs this at the lift; a finger that moves pans the map as anywhere.
   */
  tapAt(target: EventTarget | null): (() => void) | null {
    if (this.fx.desktop || !(target instanceof Element) || !boxOf(target) || target.closest('button')) return null;
    // The line of Nodes not in the Sprint opens its names; a name goes to its Node (in its own file behind a door).
    if (target.closest('.fsp-waithead')) {
      const box = boxOf(target)!;
      return () => { if (!this.waitOpen.delete(box)) this.waitOpen.add(box); this.fx.redraw(); };
    }
    const waiting = target.closest<HTMLElement>('.fsp-waitname')?.dataset.wait;
    if (waiting) return () => { if (this.behindDoor(waiting)) this.openIn(waiting); else this.fx.openMap(waiting); };
    const id = target.closest<HTMLElement>('.fsp-card')?.dataset.scard;
    if (!id || this.cards.get(id) !== boxOf(target)) return null;
    return () => { if (this.behindDoor(id)) this.openIn(id); else this.fx.openCard(id); };
  }

  /** Escape during a drag puts the card back. */
  cancelDrag(): boolean {
    this.stopHold?.();
    const dragging = this.drag.dragging;
    this.drag.cancel();
    return dragging;
  }

  /** The cards a drag of card [id] carries: a card that is part of the selection takes the other selected cards of its box with it, as Status does. */
  private carried(id: string): string[] {
    const ids = this.selectedCards(this.dragBox);
    return ids.includes(id) ? ids : [id];
  }

  // ------------------------------------------------------------- dropping onto a box (M4)

  /**
   * Nodes [ids] dragged from the map or a board over client point ([x], [y]): the Sprint and column they would be
   * pinned in, marked as a card drag marks it; null over a box that does not take them (its title, an ended Sprint's
   * record, Nodes that cannot be pinned there); undefined on no box, so the drag's own rules apply.
   */
  dropAt(ids: string[], x: number, y: number): SprintDrop | null | undefined {
    this.clearDropMarks();
    this.restPoint = { x, y };
    const hit = this.fx.container.ownerDocument.elementFromPoint(x, y);
    const id = boxOf(hit);
    if (!hit || !id || !this.fx.container.contains(hit)) {
      this.rest(null, hit, x, y);
      this.restDrop = null;
      return undefined;
    }
    // Resting on a card or subtask (K2): once it lights up, the Nodes let go there are its subtasks.
    const resting = this.cardDropAt(ids, hit, id);
    const lit = this.rest(resting, hit, x, y);
    if (lit) return this.restDrop = { sprint: this.boxes.get(id)!.sprint.id, status: 'backlog', onto: lit };
    const to = this.columnDropAt(ids, hit, id, y);
    // While a rest runs the drag holds this drop, which the light makes one onto the card; over no column that takes the
    // Nodes it is a drop that does nothing until then.
    this.restDrop = resting ? to ?? { sprint: this.boxes.get(id)!.sprint.id, status: 'backlog', wait: true } : null;
    return this.restDrop ?? to;
  }

  /** The column of box [id] under [hit] that Nodes [ids] would be pinned in, marked; null where they cannot be. */
  private columnDropAt(ids: string[], hit: Element, id: string, y: number): SprintDrop | null {
    const box = this.boxes.get(id), sheet = this.readNow();
    const cell = hit.closest<HTMLElement>('[data-column]');
    if (!box || !sheet || !cell || boxOf(cell) !== id || !canDropOnSprint(sheet, ids, box.sprint.id)) return null;
    markCell(cell, y, MARKS);
    return { sprint: box.sprint.id, status: cell.dataset.column as Status };
  }

  /**
   * The card or subtask of box [id] under [hit] that Nodes [ids] could be let go on (K2): the innermost one that takes
   * them, going outwards. None on a box whose cards list no subtasks (the Subtasks field off): what is let go would
   * seem to vanish.
   */
  private cardDropAt(ids: string[], hit: Element, id: string): HTMLElement | null {
    const box = this.boxes.get(id), sheet = this.readNow();
    if (!box || !sheet || !this.fx.desktop || !fieldShown(boxDisplay(box.info), 'subtasks')) return null;
    for (let el = hit.closest<HTMLElement>(ITEM); el; el = el.parentElement?.closest<HTMLElement>(ITEM) ?? null) {
      const card = idOf(el);
      if (!card || boxOf(el) !== id) return null;
      // Asked on every move: the answer is kept for the rest of this drag.
      const key = ids.join(',') + '|' + card;
      let fits = this.dropFits.get(key);
      if (fits === undefined) {
        fits = canDropOnSprintCard(sheet, ids, card, box.sprint.id, true);
        this.dropFits.set(key, fits);
      }
      if (fits) return el;
    }
    return null;
  }

  /**
   * The pointer is at ([x], [y]) over [hit], on card [card] that would take the dragged Nodes (null: none): the rest goes
   * on, and the card lit, if any, is marked again (every dropAt clears the marks). Returns the lit card's id.
   */
  private rest(card: HTMLElement | null, hit: Element | null, x: number, y: number): string | null {
    const was = this.mapRest.lit;
    const wasEl = was ? this.cardEl(was) : null;
    const onLit = !!wasEl && !!hit && wasEl.contains(hit) && (!card || wasEl.contains(card));
    const lit = this.mapRest.at(card ? idOf(card) ?? null : null, onLit, x, y);
    const el = lit ? this.cardEl(lit) : null;
    if (el) this.markLit(el);
    return el ? lit : null;
  }

  /** The rest on card [card] is over: it lights up "Make subtask of …", and the drop the drag holds goes onto it. */
  private lightCard(card: string): boolean {
    const drop = this.restDrop;
    const el = this.cardEl(card);
    const at = this.fx.container.ownerDocument.elementFromPoint(this.restPoint.x, this.restPoint.y);
    // The box may have been drawn again under a still pointer: the card must still be there, under it.
    if (!drop || !el || !at || !el.contains(at) || this.boxes.get(boxOf(el) ?? '')?.sprint.id !== drop.sprint) return false;
    this.clearDropMarks();
    this.markLit(el);
    drop.onto = card;
    return true;
  }

  /** The card or subtask [id] as a drawn box shows it. */
  private cardEl(id: string): HTMLElement | null {
    const sel = CSS.escape(id);
    return this.fx.container.querySelector<HTMLElement>(`[data-sprint-box] [data-scard="${sel}"], [data-sprint-box] [data-sub="${sel}"]`);
  }

  /** Card [el] lit: a drop there makes the dragged Nodes its subtasks (the same light as a card drag's rest). */
  private markLit(el: HTMLElement): void {
    el.classList.add(MARKS.prefix + '-onto');
    el.dataset.nest = 'Make subtask of ' + (el.querySelector('.fs-title,.fs-subtitle,.fsb-lanename')?.textContent?.trim() || 'Untitled');
  }

  /**
   * A card of an in-place board carried to window point ([x], [y]) (the board's own drag, not a Node drag): true when
   * a box there takes it, which marks its column; with [drop] it is pinned there now (one undo step).
   */
  pinCard(id: string, x: number, y: number, drop: boolean): boolean {
    const to = this.pinTarget(id, x, y);
    if (!drop || !to) return !!to;
    return this.dropIn([id], to);
  }

  /** The column of a box under window point ([x], [y]) that a board's card would be pinned in, marked (no rest on cards: that is for Node drags). */
  private pinTarget(id: string, x: number, y: number): SprintDrop | null {
    this.clearDropMarks();
    const hit = this.fx.container.ownerDocument.elementFromPoint(x, y);
    const box = hit ? boxOf(hit) : undefined;
    if (!hit || !box || !this.fx.container.contains(hit)) return null;
    return this.columnDropAt([id], hit, box, y);
  }

  /** The marks dropAt left, gone. */
  clearDropMarks(): void {
    clearCells(this.fx.container, MARKS.prefix, '[data-sprint-box]');
    this.fx.container.querySelectorAll<HTMLElement>('[data-sprint-box] [data-nest]').forEach((x) => delete x.dataset.nest);
  }

  /** A drag ended: the marks of dropAt go, and what it worked out. */
  endDrop(): void {
    this.dropFits.clear();
    this.mapRest.stop();
    this.restDrop = null;
    this.clearDropMarks();
  }

  /**
   * Lets go of Nodes [ids] on a box: pinned to its Sprint with the column's status, one undo step, nothing moves; or, on
   * a card that lit up (K2), made its subtasks (a Note Box first becomes the card its text makes). The selection stays.
   */
  dropIn(ids: string[], to: SprintDrop): boolean {
    this.clearDropMarks();
    if (to.wait) return false;
    if (to.onto) return this.dropOnto(ids, to.sprint, to.onto);
    return this.host.dropOnSprint(ids, to.sprint, to.status);
  }

  /** Nodes [ids] let go on card or subtask [onto] of Sprint [sprint]'s box: its last subtasks, as one undo step. */
  private dropOnto(ids: string[], sprint: string, onto: string): boolean {
    if (!this.host.doc) return false;
    // The list they go into shows, whole; put back if nothing moved.
    const was = this.subOpen.get(onto);
    this.subOpen.set(onto, true);
    this.showWholeList(onto);
    let moved = false;
    // A card behind a door: Nodes of this map cannot go into another file (refused there, with a notice).
    if (this.behindDoor(onto)) {
      this.write([...ids, onto], (sh) => dropOnSprintCard(sh, ids, onto, sprint), `${this.named(ids)} moved`);
      return false;
    }
    this.host.change(() => { moved = dropOnSprintCard(this.host.doc!.sheets[0], ids, onto, sprint) !== null; return moved ? this.host.selected ?? '' : null; }, false, true);
    if (!moved) {
      if (was === undefined) this.subOpen.delete(onto);
      else this.subOpen.set(onto, was);
    }
    return moved;
  }

  /** The selected Nodes that are cards of box [box]. */
  private selectedCards(box: string | null): string[] {
    return this.host.selectedIds.filter((id) => box !== null && this.cards.get(id) === box);
  }

  /** The selected Nodes that are cards or subtasks of box [box]. */
  private selectedIn(box: string): string[] {
    return this.host.selectedIds.filter((id) => (this.cards.get(id) ?? this.subsShown.get(id)) === box);
  }

  // ------------------------------------------------------------- layout

  /**
   * What the boxes read: [file], the open master map, with the files behind its doors hung under the doors (src/joined.ts,
   * LV4b), when any is; else [file] itself. The joined read is a frozen copy that is never saved: the boxes only draw from it,
   * and everything they change they change in [file] (this.host.doc), where a Node behind a door is not (it is read only).
   */
  private readSheet(file: RawSheet): RawSheet {
    this.through = null;
    this.notes = [];
    const doors = this.fx.doors;
    if (!doors || doorsIn(file.rootTopic).length === 0) { this.join = null; return file; }
    const master = { path: masterMapPath(), sheet: file };
    // The same joined read while the map and the files behind its doors are the same (the boxes keep what they built from it).
    const key = `${doors.generation}\n${JSON.stringify(file)}`;
    if (this.join?.key !== key) this.join = { key, joined: joinDoors(master, doors.read) };
    const joined = this.join.joined;
    // A file not read yet is read in the background; the map is drawn again when it comes.
    if (joined.doors.some((d) => d.state === 'unread')) void doors.refresh(master);
    this.notes = joinNotes(joined);
    if (joined.files.length < 2) return file;
    this.through = joined;
    return joined.sheet;
  }

  /**
   * Nodes [ids] are about to go, or a door among them stops being one: the notice that says how many Sprint cards behind
   * doors this takes out of the boxes (the pins stay in their files, LV4d), for the caller to show once it happened; null
   * when none, or when no files are joined through doors.
   */
  doorsGoing(ids: readonly string[]): string | null {
    const j = this.through;
    return j ? goneNotice(cardsBehindDoors(j, ids)) : null;
  }

  /**
   * Other files changed (the vault told): the files behind the doors of the master map are looked at again; the map is
   * drawn again when one changed. With no Sprint box too: the Daywheel boxes read them from here.
   */
  refreshDoors(): void {
    const file = this.host.doc?.sheets[0];
    if (!file || !this.fx.master() || !this.fx.doors) return;
    void this.fx.doors.refresh({ path: masterMapPath(), sheet: file });
  }

  /** Does Node [id] live in a file behind a door (not in the master map)? A change to it is written there (LV4c). */
  behindDoor(id: string): boolean {
    const j = this.through;
    const at = j?.home.get(id);
    return !!j && at !== undefined && at !== j.files[0];
  }

  /** The file Node [id] lives in, when files are joined through doors. */
  homeOf(id: string): string | undefined { return this.through?.home.get(id); }

  /** The .md the title of Node [id] is in ([under]: its note and what is under it), as the boxes read it; null when that is no .md. */
  mdOf(id: string, under = false): string | null {
    const j = this.through;
    return j && (under ? fileUnder(j, id) : j.words.get(id) ?? null);
  }

  /** The sheet the boxes read now: the joined read when files are joined through doors, else this file's (only read here). */
  readNow(): RawSheet | undefined {
    return this.through?.sheet ?? this.host.doc?.sheets[0];
  }

  /** What is said about the files behind doors, under what is drawn from them (the Daywheel box says it too). */
  get doorNotes(): readonly string[] { return this.notes; }

  /**
   * Makes a change from a box (LV4c). When every Node in [ids] lives in this file: [onMap], as before (one undo step of
   * this map). Else [joined] runs on a copy of the joined read, and what it changed is written to the files the Nodes live
   * in (doorwrite.ts: a move between files is refused; a change in another file has Undo on its notice). [what] names it.
   */
  private change(ids: readonly string[], onMap: () => unknown, joined: (sheet: RawSheet) => unknown, what: string, after?: () => void): void {
    const j = this.through, writes = this.fx.writes;
    if (!j || !writes || !ids.some((id) => this.behindDoor(id))) { onMap(); return; }
    this.write(ids, joined, what, after);
  }

  /** [joined] on a copy of the joined read, written to the files of the Nodes it changed (see change). */
  private write(_ids: readonly string[], joined: (sheet: RawSheet) => unknown, what: string, after?: () => void): void {
    const j = this.through, writes = this.fx.writes;
    if (j && writes) void writes.write(j, joined, what).then((ok) => { if (ok) after?.(); });
  }

  /** Cards [ids] get [status] (a tick, a drag to a column), in the files they live in. */
  setStatus(ids: string[], status: Status): void {
    this.change(ids, () => this.host.setStatusOf(ids, status), (sh) => statusOn(sh.rootTopic, ids, status, today()), `${this.named(ids)} → ${STATUS_TITLES[status]}`);
  }

  /** Each card of [times] gets its own time (the time levels: a drag to a column), in the files they live in. */
  setTimes(times: ReadonlyMap<string, When | null>): void {
    const ids = [...times.keys()], day = today();
    const said = new Set([...times.values()].map((when) => (when ? whenLabel(when, day) : 'No time')));
    this.change(ids, () => this.host.setTimes(times), (sh) => timesOn(sh.rootTopic, times), `${this.named(ids)} ${said.size === 1 ? `→ ${[...said][0]}` : 'moved'}`);
  }

  /** "Dr J" for one card, "3 cards" for more: what a notice calls them. */
  private named(ids: readonly string[]): string {
    if (ids.length !== 1) return `${ids.length} cards`;
    const t = findTopic(this.readNow()?.rootTopic ?? { id: '' }, ids[0]);
    return `"${plainTitle(t?.title ?? '').split('\n')[0].trim() || 'Untitled'}"`;
  }

  /** Card [id] lives behind a door: its own file opens at it (a double click, Open in map, a phone's tap). */
  openIn(id: string): void {
    const path = this.through?.home.get(id);
    if (path) this.fx.openIn(path, id);
  }

  /** The selected Nodes as they were when the command began (see selBefore). */
  private selectedAtCommand(): string[] {
    return this.selBefore ?? this.host.selectedIds;
  }


  /** The boxes to draw, measured, for layoutTree. Undefined when none (a phone, a file that is not the master map). */
  panels(): BranchPanels | undefined {
    this.elements.clear();
    this.marked.clear();
    this.cards.clear();
    this.subsShown.clear();
    this.lanes.clear();
    this.laneTasks.clear();
    this.laneHome.clear();
    this.boxes.clear();
    const file = this.host.doc?.sheets[0];
    if (!file || !this.fx.master()) { this.through = null; return; }
    const sheet = this.readSheet(file);
    for (const b of sprintBoxes(sheet)) this.boxes.set(b.topic.id, b);
    // A box that is gone (deleted, or its file changed) keeps no session state.
    for (const id of [...this.adding, ...this.filters.keys(), ...this.listTop.keys(), ...this.doneOpen, ...this.finds.keys(), ...this.addFinds.keys(), ...this.somedayOpen, ...this.waitOpen]) if (!this.boxes.has(id)) { this.waitOpen.delete(id); this.adding.delete(id); this.filters.delete(id); this.listTop.delete(id); this.doneOpen.delete(id); this.finds.delete(id); this.addFinds.delete(id); this.somedayOpen.delete(id); }
    if (this.finder && !this.boxes.has(this.finder.box)) this.finder.close();
    if (this.boxes.size === 0) {
      this.built.clear();
      this.kept.clear();
      return;
    }
    this.subCtx.clear();
    for (const b of this.boxes.values()) this.subCtx.set(b.topic.id, this.subs(b, sheet));
    const ids = new Set(this.boxes.keys());
    this.built.keepOnly(ids);
    this.kept.keepOnly(ids);
    const open = openSprints(sheet);
    // Something going on in a box: every box is built again, as it is measured.
    if (this.busy()) {
      this.built.clear();
      this.kept.clear();
    }
    this.savedFor = null; // (prepare sets it again)
    this.times = null;
    const ready = this.busy() ? null : this.prepare(sheet, open);
    // Without ready keys (something going on in a box) each box asks what it reads: one walk of the map for all of them.
    let reading: Map<string, string> | null = null;
    const readingNow = (): Map<string, string> => (reading ??= sprintReads(sheet, [...this.boxes.values()].filter((b) => !this.adds(b)).map((b) => b.sprint.id)));
    return {
      right: null,
      measure: (t) => {
        const box = this.boxes.get(t.id);
        if (!box) return;
        // Laid out with the size this device kept (built when drawn), or used again or built now (what it draws is known).
        const size = ready?.kept.get(t.id) ?? this.measureOne(sheet, box, open, ready?.keys.get(t.id), readingNow);
        return { ...size, anchor: this.fx.desktop && this.adds(box) ? WITH_COLUMN : CORNER };
      },
    };
  }

  /** What a box is drawn from: what it reads of the file ([reads]) and this session's choices for it. */
  private keysOf(box: SprintBox, open: Sprint[], reads: () => string): string[] {
    return [reads(), this.stateKey(box, open)];
  }

  /**
   * What box [box] reads of the file, as text (sprint/reads.ts): its Sprint, the cards pinned to it with all that is under
   * them and the words above them, and its own settings. A box with its Add cards column open lists Nodes that are no card
   * yet: it reads the whole file. [found]: what all the boxes read, found together in one walk of the map (the file
   * as saved while a Node is typed in, as the caller says); without it the walk is for this box alone.
   */
  private readsOf(sheet: RawSheet, box: SprintBox, found?: Map<string, string>): string {
    // (A joined read is never turned into text: the map and the files behind its doors, as they were read, stand for it.)
    if (this.adds(box)) return this.through && this.join ? this.join.key : JSON.stringify(sheet);
    const text = (found ?? sprintReads(sheet, [box.sprint.id])).get(box.sprint.id) ?? sprintReads(sheet, [box.sprint.id]).get(box.sprint.id)!;
    return text + '\n' + JSON.stringify(box.info);
  }

  /**
   * Before the layout asks: the sizes of the boxes whose size this device kept, which are not built until they are drawn
   * (G2), unless they may draw what is selected (what they draw must be known now); the boxes that are neither drawn from
   * the same things as last time (Q4) nor kept are built and measured together, in one layout of the page, ready for the
   * layout to use. Only a box the layout asks for tells what it draws (measureOne): with one branch shown, none does.
   */
  private prepare(sheet: RawSheet, open: Sprint[]): { kept: Map<string, { w: number; h: number }>; keys: Map<string, string[]> } {
    const kept = new Map<string, { w: number; h: number }>(), keysOf = new Map<string, string[]>();
    const selected = this.host.selectedIds;
    // Found once, and only when something is selected or typed in: each Node by its id and where it hangs.
    let index: TopicIndex | null = null;
    // A Node or note box being typed in: its text in the file changes at every letter (for the layout only). A box that
    // does not show it is drawn from the file as saved (N2): the same key as before the typing, so the letters, and the
    // start and end of the typing, do not build it again, and a size kept on the device still serves.
    const typing = this.fx.typing?.() ?? null;
    const typed = typing ? (index ??= indexTopics(sheet.rootTopic)).topics.get(typing.id) ?? null : null;
    // The saved words go back in their places; a field the typing took out (the last tag, an emptied note) would come back
    // at the end of the Node and the file would not read as saved: then every box is drawn from the file as it is now.
    // (Not from a joined read: its copy of the Node cannot be changed, so while a Node is typed in with files joined every box is drawn from the file as it is now.)
    const asSavedOk = !!typed && !this.through && inPlace(typed, typing!.saved);
    this.savedFor = asSavedOk ? { typed: typed!, saved: typing!.saved, ids: new Set() } : null;
    // What the boxes read, found in one walk of the map: as it is now, and (while typing) as saved.
    const sprintIds = [...this.boxes.values()].filter((b) => !this.adds(b)).map((b) => b.sprint.id);
    let now: Map<string, string> | null = null, was: Map<string, string> | null = null;
    const found = (asSaved: boolean): Map<string, string> => (asSaved ? (was ??= withSaved(typed!, typing!.saved, () => sprintReads(sheet, sprintIds))) : (now ??= sprintReads(sheet, sprintIds)));
    const todo: { box: SprintBox; keys: string[]; drawn: Drawn; plain: boolean }[] = [];
    for (const box of this.boxes.values()) {
      const id = box.topic.id;
      // The box shows the Node typed in: it is the box, a card or under one (a subtask), or above a card (the card's path
      // shows its title). A box with its Add column, a filter or Display open lists other Nodes too: it counts as showing it.
      const shows = !!typed && (typed.id === id || !this.untouched(box) || sprintMayShow(index!, box.sprint.id, [typed.id]) || sprintBelow(typed, box.sprint.id));
      const asSaved = asSavedOk && !shows;
      if (asSaved) this.savedFor!.ids.add(id);
      const keys = this.keysOf(box, open, () => this.readsOf(sheet, box, found(asSaved)));
      keysOf.set(id, keys);
      // Its buttons read the file's Nodes when pressed: a box built from other objects (a file read again) is built again.
      if (this.built.holds(id, keys, (e) => e.sheet === sheet && e.topic === box.topic)) continue;
      // The box itself or a card it may show is selected: built now, so what it draws is known (the keys, the menus).
      const holds = selected.length > 0 && (selected.includes(id) || sprintMayShow(index ??= indexTopics(sheet.rootTopic), box.sprint.id, selected));
      // Two boxes may be drawn from the same file and choices: the device keeps each by its own Node too.
      const key = (): string => `${id}|${hashKey(keys[0])}|${keys[1]}`;
      // Any other box, while a Node is typed in, is drawn from a file that is not as saved: no size kept on the device is
      // used or kept, and the one it was laid out with (not built yet) is forgotten, so the draw builds it from the typed text.
      const live = !!typed && !asSaved;
      if (live) this.kept.drop(id);
      const size = holds || live ? undefined : this.kept.size(id, keys, { sheet, box, open }, (was) => was.sheet === sheet && was.box.topic === box.topic, key);
      if (size) kept.set(id, size);
      else todo.push({ box, keys, drawn: traced(), plain: !live && this.untouched(box) });
    }
    for (const { item, el, size, ghost } of this.kept.measureAll(todo, (x) => this.buildFrom(sheet, x.box, open, x.drawn))) {
      const id = item.box.topic.id;
      this.built.put(id, { keys: item.keys, size, el, sheet, topic: item.box.topic, drawn: item.drawn, ghost });
      // Only a box as a file opens it (nothing opened, folded or filtered in it this session) is kept on the device.
      if (item.plain) this.kept.put(() => `${id}|${hashKey(item.keys[0])}|${item.keys[1]}`, size, ghost);
    }
    return { kept, keys: keysOf };
  }

  /** Has nothing been opened, folded, filtered or shown in box [box] this session (a box as a file opens it)? */
  private untouched(box: SprintBox): boolean {
    const id = box.topic.id;
    return !this.adds(box) && !this.filters.has(id) && !this.displayOpen.has(id) && !this.doneOpen.has(id) && !this.finds.has(id) && !this.addFinds.has(id) && !this.somedayOpen.has(id) && !this.waitOpen.has(id) && this.subOpen.size === 0 && this.subAll.size === 0;
  }

  /** A box built by an earlier layout, used again: what it draws is told again (what is selected: by the draw, drawing). */
  private reuse(id: string, hit: BuiltBox): { w: number; h: number } {
    this.elements.set(id, hit.el);
    this.remember(hit.drawn, id);
    return hit.size;
  }

  /** Builds box [box] and notes what it draws in [drawn]. */
  private buildTraced(sheet: RawSheet, box: SprintBox, open: Sprint[], drawn: Drawn): HTMLElement {
    this.trace = drawn;
    try {
      return this.fx.desktop ? this.build(sheet, box, open, new Set(this.host.selectedIds)) : this.buildPhone(sheet, box, new Set(this.host.selectedIds));
    } finally { this.trace = null; }
  }

  /** Box [box] as the layout asks for it: used again, or built and measured alone. [known]: its keys, found already (prepare). */
  private measureOne(sheet: RawSheet, box: SprintBox, open: Sprint[], known?: string[], reading?: () => Map<string, string>): { w: number; h: number } {
    const id = box.topic.id;
    if (this.busy()) this.built.clear();
    const keys = known ?? this.keysOf(box, open, () => this.readsOf(sheet, box, reading?.()));
    // Its buttons read the file's Nodes when pressed: a box built from other objects (a file read again) is built again.
    const hit = this.built.hit(id, keys, (e) => e.sheet === sheet && e.topic === box.topic);
    if (hit) {
      this.kept.shaped(id, hit.ghost);
      return this.reuse(id, hit);
    }
    const drawn = traced();
    const [{ el, size, ghost }] = this.kept.measureAll([box], (b) => this.buildFrom(sheet, b, open, drawn));
    this.elements.set(id, el);
    this.remember(drawn, id);
    this.kept.shaped(id, ghost);
    if (!this.busy()) this.built.put(id, { keys, size, el, sheet, topic: box.topic, drawn, ghost });
    return size;
  }

  /**
   * Builds box [box] (buildTraced); one keyed on the file as saved while a Node is typed in (prepare) is built from the file
   * as saved, so what it shows matches its key whatever it reads.
   */
  private buildFrom(sheet: RawSheet, box: SprintBox, open: Sprint[], drawn: Drawn): HTMLElement {
    const s = this.savedFor;
    return s && s.ids.has(box.topic.id) ? withSaved(s.typed, s.saved, () => this.buildTraced(sheet, box, open, drawn)) : this.buildTraced(sheet, box, open, drawn);
  }

  /** What a box is drawn from besides the file: this session's choices for it (its Add cards column, Display panel, folds), the day, and desktop or phone. */
  private stateKey(box: SprintBox, open: Sprint[]): string {
    const id = box.topic.id;
    return JSON.stringify([
      this.fx.desktop, this.adds(box), this.filters.get(id) ?? null, this.displayOpen.has(id), this.doneOpen.has(id),
      this.finds.get(id) ?? null, this.addFinds.get(id) ?? null, this.somedayOpen.has(id), this.waitOpen.has(id),
      [...this.subOpen], [...this.subAll], open[0]?.id ?? null, today(), this.notes,
    ]);
  }

  /** The tables of what is drawn where (cards, subtasks, lanes) take what a box drew. */
  private remember(d: Drawn, box: string): void {
    this.marked.set(box, d.marks);
    for (const id of d.cards) this.cards.set(id, box);
    for (const id of d.subs) this.subsShown.set(id, box);
    for (const id of d.lanes) this.lanes.add(id);
    for (const id of d.laneTasks) this.laneTasks.add(id);
    for (const [id, key] of d.laneHome) this.laneHome.set(id, key);
  }

  /**
   * A Sprint box's group holds the element built for it: kept while that element is the same one and still in the frame
   * that was drawn around it (a box built again, or not drawn yet, is drawn). A kept box keeps its scrolled list without being told.
   */
  keyOf(box: Box): string | null {
    const body = this.elements.get(box.id);
    return body && body.parentElement?.localName === 'foreignObject' ? nameOf(body) : null;
  }

  draw(group: SVGGElement, _rect: SVGRectElement, box: Box): void {
    // Laid out with the size this device kept and not built yet (willDraw was not told): built and checked now.
    if (!this.elements.has(box.id)) this.willDraw([box.id]);
    const body = this.elements.get(box.id);
    if (!body) return;
    const frame = group.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
    for (const [key, value] of Object.entries({ x: box.x, y: box.y, width: box.w, height: box.h })) frame.setAttribute(key, String(value));
    frame.style.overflow = 'visible';
    frame.appendChild(body);
    group.appendChild(frame);
    // A list scrolled before a redraw stays where it was: the group is not on the page yet, where a list cannot scroll,
    // so placed() puts it back once the map is drawn.
  }

  /**
   * The map was drawn, or the group of box [only] added to it: each Add cards list on the page (or only that box's) is
   * scrolled where it was. A box built again moves its list into a new frame, which loses its scroll (review of I2,
   * finding 2). Only lists that were scrolled are read (a read of scrollTop lays the page out).
   */
  placed(only?: string): void {
    for (const [id, top] of this.listTop) {
      if (only !== undefined && id !== only) continue;
      const list = this.elements.get(id)?.querySelector<HTMLElement>('.fsb-list');
      if (list?.isConnected && list.scrollTop !== top) list.scrollTop = top;
    }
    this.finder?.place();
  }

  // ------------------------------------------------------------- drawing

  private build(sheet: RawSheet, box: SprintBox, open: Sprint[], selected: Set<string>): HTMLElement {
    const doc = this.fx.container.ownerDocument;
    const el = doc.createElement('div');
    el.className = 'fsb';
    const id = box.topic.id, sprint = box.sprint;
    el.dataset.sprintBox = id;
    el.dataset.sprint = sprint.id;
    const adds = this.adds(box);
    const record = sprint.ended ? recordOf(sheet, sprint.id) : null;
    // An ended Sprint is a record card, folded until opened (▸): a card's width, no corner.
    const folded = !!record && !box.info.open;
    // The width set by the corner is the columns' own: the Add cards column comes on top of it.
    // Its record is a list, not columns: folded or opened it is a card's width whatever width the Sprint box had, so it
    // never grows over the box of the Sprint that follows it (placed a card's width on). It has no corner.
    if (record) el.style.width = FOLDED_WIDTH + 'px';
    else if (box.info.width !== null || adds) el.style.width = (box.info.width ?? DEFAULT_WIDTH) + (adds ? ADD_EXTRA : 0) + 'px';
    if (box.info.height !== null && !record) el.style.minHeight = box.info.height + 'px';
    if (folded) el.classList.add('fsb-folded');
    if (box.info.compact && !record) el.classList.add('fsb-compact');
    if (this.carrying && this.dragBox === id) el.classList.add('fsb-carrying');
    const head = part(el, 'fsb-head');
    const title = part(head, 'fs-titleline');
    if (record) {
      const fold = button(title, folded ? '▸' : '▾', () => this.host.setSprintBoxOpen(id, folded));
      fold.dataset.look = '';
      fold.className = 'fsb-fold';
      fold.setAttribute('aria-expanded', String(!folded));
      fold.setAttribute('aria-label', folded ? 'Show what this Sprint held' : 'Fold');
    }
    part(title, 'fs-name', sprint.name);
    // What kind of box it is, unless its name says so ("Sprint 12"): UI review 2, T2.
    if (!/sprint/i.test(sprint.name)) part(title, 'fs-kind', 'Sprint');
    part(title, 'fs-range', rangeText(sprint));
    const body = folded ? null : part(el, 'fsb-body');
    if (body) body.style.gap = ADD_COLUMN.gap + 'px';
    const main = body ? part(body, 'fsb-main') : null;
    if (record) {
      const count = part(title, 'fs-tally', `${record.done.length} of ${record.total} done`);
      count.dataset.tally = `${record.done.length}/${record.total}`;
      const copy = button(title, 'Copy', () => { const t = recordText(sheet, sprint.id); if (t) this.fx.copy(t); });
      copy.className = 'fs-copy forma-boxbtn';
      copy.dataset.look = '';
      if (sprint.goal && !folded) part(head, 'fs-goal', 'Goal: ' + sprint.goal);
      part(head, 'fs-late', `Ended ${sprint.ended}.`);
      if (main) this.drawRecord(main, record);
    } else if (body && main) {
      const tally = sprintTally(sheet, sprint.id, box.info.laneCards);
      const count = part(title, 'fs-tally', `${tally.done} of ${tally.total} done`);
      count.dataset.tally = `${tally.done}/${tally.total}`;
      // Only the Sprint that runs can end: the one made ahead waits for its turn.
      if (open[0]?.id === sprint.id) button(title, 'End Sprint', () => this.askEnd(sprint.id)).className = 'fs-end forma-boxbtn';
      else part(title, 'fsb-next', 'Next');
      const add = button(title, 'Add cards', () => this.toggleAdd(id));
      add.className = 'fsb-add forma-boxbtn';
      add.setAttribute('aria-pressed', String(adds));
      add.title = 'Cards that can be added to this Sprint';
      // The rows are drawn (Lanes By area, or a card shown as a lane): their names go in a column on the left, or in a bar above each row.
      const byRows = sprintBoxRows(sheet, sprint.id, box.info.laneCards, box.info.lanes);
      const display = button(title, 'Display', () => this.toggleDisplay(id));
      display.className = 'fsb-display forma-boxbtn';
      display.setAttribute('aria-pressed', String(this.displayOpen.has(id)));
      display.title = 'What the box shows';
      const more: HTMLButtonElement = button(title, '⋯', () => {
        const target = this.fx.drawn().find((d) => d.id === id);
        if (!target) return;
        const r = more.getBoundingClientRect();
        this.host.finishEditing?.(true);
        this.host.selected = id;
        this.fx.render();
        this.fx.openMenu([...this.headEntries(id), ...this.fx.boxMenu(target)], r.left, r.bottom + 2);
      });
      more.className = 'fsb-more forma-boxbtn';
      more.dataset.look = '';
      more.title = MORE_HEAD.title;
      more.setAttribute('aria-label', MORE_HEAD.title);
      if (sprint.goal) part(head, 'fs-goal', 'Goal: ' + sprint.goal);
      if (this.finds.has(id)) this.findLine(head, id, false);
      // Find a card and Collapse all are in the box's ⋯.
      this.folds.set(id, this.foldAll(sheet, box));
      // What a card shows: the board's Display choices that Sprint cards have, kept in the box (one undo step each).
      if (this.displayOpen.has(id)) drawDisplayPanel(head, boxDisplay(box.info), { fields: ['subtasks', 'priority', 'progress', 'tags', 'when'], subtasks: false, done: true, extra: this.laneRows(id, box.info, byRows.length > 0) }, (change) => this.host.setSprintBoxDisplay(id, change));
      if (open[0]?.id === sprint.id && sprint.end < today()) part(head, 'fs-late', 'Past its end date.');
      if (adds) this.drawAdd(body, sheet, box);
      const waiting = waitingFor(sheet, sprint.id);
      if (waiting) drawWaitingLine(main, waiting, (ids) => this.addToSprint(ids, sprint));
      this.drawColumns(main, sheet, box, sprint, selected);
    }
    if (!record) {
      // The right and bottom edges resize one way (thin strips in the padding), the corner both.
      for (const edge of ['right', 'bottom'] as const) {
        const strip = part(el, 'fsb-edge');
        strip.dataset.edge = edge;
        strip.title = edge === 'right' ? 'Drag to change the width. Double-click: automatic width.' : 'Drag to change the height. Double-click: automatic height.';
      }
      const corner = part(el, 'fsb-resize');
      corner.title = 'Drag to resize. Double-click: automatic size.';
    }
    this.drawNotes(el);
    el.addEventListener('pointerdown', (e) => this.press(e, id, el));
    el.addEventListener('click', (e) => this.click(e, id));
    return el;
  }

  /**
   * The phone's box (M5): one column the width of a phone. The title row (name, days, how many are done, the goal), then the
   * cards by status, WIP first and Done folded into one line; a Sprint that ended is its record card, as on a desktop.
   * No End Sprint, Add cards, rows or corner: planning is for a desktop.
   */
  private buildPhone(sheet: RawSheet, box: SprintBox, selected: Set<string>): HTMLElement {
    const doc = this.fx.container.ownerDocument;
    const el = doc.createElement('div');
    el.className = 'fsb fsb-phone';
    const id = box.topic.id, sprint = box.sprint;
    el.dataset.sprintBox = id;
    el.dataset.sprint = sprint.id;
    el.style.width = PHONE_WIDTH + 'px';
    const record = sprint.ended ? recordOf(sheet, sprint.id) : null;
    const folded = !!record && !box.info.open;
    if (folded) el.classList.add('fsb-folded');
    const head = part(el, 'fsb-head');
    const title = part(head, 'fs-titleline');
    if (record) {
      const fold = button(title, folded ? '▸' : '▾', () => this.host.setSprintBoxOpen(id, folded));
      fold.dataset.look = '';
      fold.className = 'fsb-fold';
      fold.setAttribute('aria-expanded', String(!folded));
      fold.setAttribute('aria-label', folded ? 'Show what this Sprint held' : 'Fold');
    }
    part(title, 'fs-name', sprint.name);
    part(title, 'fs-range', rangeText(sprint));
    const tally = record ? { done: record.done.length, total: record.total } : sprintTally(sheet, sprint.id, box.info.laneCards);
    const count = part(title, 'fs-tally', `${tally.done} of ${tally.total} done`);
    count.dataset.tally = `${tally.done}/${tally.total}`;
    if (sprint.goal && !folded) part(head, 'fs-goal', 'Goal: ' + sprint.goal);
    if (record) {
      part(head, 'fs-late', `Ended ${sprint.ended}.`);
      if (!folded) this.drawRecord(part(el, 'fsb-body'), record);
    } else {
      this.findButton(title, id);
      if (this.finds.has(id)) this.findLine(head, id, false);
      this.foldAllButton(head, sheet, box);
      const waiting = waitingFor(sheet, sprint.id);
      if (waiting) drawPhoneWaiting(el, waiting, this.waitOpen.has(id));
      const list = part(el, 'fsp-list');
      const terms = this.terms(this.finds, id), searching = terms.length > 0;
      // While words are typed, what was found in Done shows too.
      const groups = phoneGroups(findColumns(sprintColumns(sheet, sprint.id, box.info.laneCards), terms, this.madeWhileFinding), searching || this.doneOpen.has(id));
      if (groups.length === 0) part(list, 'fsp-empty', searching ? 'No card matches.' : 'No cards yet.');
      const root = sheet.rootTopic, subs = this.subCtx.get(id)!;
      for (const g of groups) {
        const head = part(list, 'fsp-group');
        head.dataset.status = g.status;
        // Done is one line that opens and folds; WIP and Backlog are only a heading.
        if (g.status === 'done') {
          const b = button(head, groupTitle(g), () => this.toggleDone(id));
          b.dataset.look = '';
          b.className = 'fsp-done';
          b.setAttribute('aria-expanded', String(g.shown));
          b.disabled = searching;
        } else part(head, 'fsp-grouptitle', groupTitle(g));
        if (!g.shown) continue;
        for (const c of g.cards) {
          const card = drawPhoneCard(list, c, this.fx.colours, !c.folded && takesStatus(root, c.topic), shownFor(subs, c));
          card.setAttribute('aria-current', String(selected.has(c.topic.id)));
          this.trace?.marks.push([card, c.topic.id, 'aria-current']);
          this.trace?.cards.push(c.topic.id);
        }
      }
    }
    this.drawNotes(el);
    el.addEventListener('click', (e) => this.phoneClick(e));
    return el;
  }

  /** Grey words at the foot of a box about the files behind doors: ones that cannot be read, ones still being read (LV4b). */
  private drawNotes(el: HTMLElement): void {
    for (const note of this.notes) part(el, 'fsb-notes', note);
  }

  private toggleDone(id: string): void {
    if (!this.doneOpen.delete(id)) this.doneOpen.add(id);
    this.fx.redraw();
  }

  /** A tap on a tick of the phone's list: Done, or back to Backlog when it was done. One undo step. (The text of a card opens it: tapAt.) */
  private phoneClick(e: MouseEvent): void {
    const tick = (e.target as Element).closest<HTMLElement>('.fsp-tick');
    const id = tick?.dataset.tick, status = tick?.closest<HTMLElement>('.fsp-card')?.dataset.status as Status | undefined;
    if (id && status) this.setStatus([id], tickedStatus(status));
  }

  // ------------------------------------------------------------- finding a card (docs/design/search.md, "Inside a Sprint box")

  private terms(words: ReadonlyMap<string, string>, box: string): FindTerm[] {
    return findTerms(words.get(box) ?? '');
  }

  /** The magnifier in the title row (a phone): it opens the find line under it, with the keys in it. */
  private findButton(title: HTMLElement, id: string): void {
    const b = button(title, '', () => this.openFind(id, false));
    b.dataset.look = '';
    b.className = 'fsb-find forma-boxbtn';
    b.title = 'Find a card in this Sprint';
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', String(this.finds.has(id)));
  }

  /**
   * "Collapse all" / "Expand all": the fold each card has, for every card at once, as one undo step. Which of the two it
   * is now and doing it; null when the cards list no tasks (Display) and while words are searched for (the list shows what was found).
   */
  private foldAll(sheet: RawSheet, box: SprintBox): () => { collapse: boolean; press(): void } | null {
    const id = box.topic.id;
    // Read from the file when asked, not when the box was drawn, like a card's own fold.
    const next = () => {
      if (!fieldShown(boxDisplay(box.info), 'subtasks') || this.terms(this.finds, id).length > 0) return null;
      const info = boxInfo(box.topic);
      return info && foldAll(Object.values(sprintColumns(sheet, box.sprint.id, info.laneCards)).flat(), info.foldedCards);
    };
    return () => {
      const now = next();
      return now && { collapse: now.collapse, press: () => { const at = next()?.next; if (at) this.host.setSprintBoxDisplay(id, { foldedCards: at }); } };
    };
  }

  /** A phone's button for it, at the top right under the title row (which has no room for it). */
  private foldAllButton(head: HTMLElement, sheet: RawSheet, box: SprintBox): void {
    const fold = this.foldAll(sheet, box)();
    if (!fold) return;
    const b = button(part(head, 'fsb-tools'), fold.collapse ? 'Collapse all' : 'Expand all', () => fold.press());
    b.dataset.look = '';
    b.className = 'fsb-foldall forma-boxbtn';
    b.title = (fold.collapse ? 'Collapse' : 'Expand') + ' the subtasks of every card';
  }

  /** What a desktop box's head has no button for, over the box's own menu under its ⋯. */
  private headEntries(id: string): MenuEntry[] {
    const fold = this.folds.get(id)?.();
    const m: MenuEntry[] = [{ title: 'Find a card', icon: 'search', cmd: { do: 'box-switch', id, key: 'find' } }];
    if (fold) m.push({ title: fold.collapse ? 'Collapse all subtasks' : 'Expand all subtasks', icon: fold.collapse ? 'chevrons-down-up' : 'chevrons-up-down', cmd: { do: 'box-switch', id, key: 'fold-all' } });
    return [...m, '-'];
  }

  /** The line with the words (the text box floats over it while they are typed) and its ✕. [add]: the Add cards column's. */
  private findLine(parent: HTMLElement, id: string, add: boolean): void {
    const query = (add ? this.addFinds : this.finds).get(id) ?? '';
    const line = part(parent, 'fsb-findline');
    const words = button(line, query || FIND_LABEL, () => this.openFind(id, add));
    words.dataset.look = '';
    words.className = query ? 'fsb-findwords' : 'fsb-findwords fsb-findempty';
    if (query || !add) {
      const x = button(line, '✕', () => this.endFind(id, add));
      x.dataset.look = '';
      x.className = 'fsb-findx';
      x.setAttribute('aria-label', add ? 'Clear the words' : 'Close the search');
    }
  }

  private openFind(id: string, add: boolean): void {
    this.finder?.close();
    this.host.finishEditing?.(true);
    const words = add ? this.addFinds : this.finds;
    if (!add && !words.has(id)) {
      words.set(id, '');
      this.fx.render();
    }
    const opened = openFindField({
      container: this.fx.container,
      anchor: () => this.elements.get(id)?.querySelector<HTMLElement>(add ? '.fsb-side .fsb-findwords' : '.fsb-head .fsb-findwords') ?? null,
      value: words.get(id) ?? '',
      label: FIND_LABEL,
      change: (text) => {
        if ((words.get(id) ?? '') === text) return;
        words.set(id, text);
        this.madeWhileFinding.clear();
        if (add) this.listTop.delete(id);
        // Drawn again without giving the keys to the map: they stay in the text box.
        this.fx.render();
      },
      cancel: () => this.endFind(id, add),
      closed: () => { this.finder = null; },
    });
    this.finder = { ...opened, box: id };
  }

  /** The words are taken away: every card shows again (the box's find line closes with them). */
  private endFind(id: string, add: boolean): void {
    this.finder?.close();
    (add ? this.addFinds : this.finds).delete(id);
    if (add) this.listTop.delete(id);
    this.fx.redraw();
  }

  private toggleDisplay(id: string): void {
    if (!this.displayOpen.delete(id)) this.displayOpen.add(id);
    this.fx.redraw();
  }

  private toggleAdd(id: string): void {
    if (!this.adding.delete(id)) this.adding.add(id);
    this.fx.redraw();
  }

  /** The Add cards column, left of the columns: the candidates of this Sprint, with this box's filter, grouped by priority. */
  private drawAdd(body: HTMLElement, sheet: RawSheet, box: SprintBox): void {
    const id = box.topic.id;
    // The cards whose When has no day in this Sprint: they show their time, which is why they are last in their group.
    const outside = new Set<string>();
    const { side, list } = drawAddCards(body, sheet, this.filters.get(id) ?? NO_FILTER, {
      cards: (filter) => findCards(candidates(sheet, box.sprint.id, filter), this.terms(this.addFinds, id)),
      list: (into, cards, add) => {
        for (const card of cards) {
          const time = outside.has(card.topic.id) ? (this.times ??= timeMarks(sheet.rootTopic, dayOf())).get(card.topic.id) : undefined;
          drawSprintCard(into, card, this.fx.colours, () => add([card.topic.id]), undefined, time);
        }
      },
      // Someday (P3) is folded until opened, and open while P3 is filtered for or words are typed: what is found shows.
      groups: (cards) => candidateGroups(sheet, box.sprint.id, cards).map((g) => {
        for (const card of g.outside) outside.add(card);
        const asked = !!this.filters.get(id)?.priorities.includes(3) || this.terms(this.addFinds, id).length > 0;
        const folds = g.priority === 3 && !asked;
        const toggle = () => {
          if (!this.somedayOpen.delete(id)) this.somedayOpen.add(id);
          this.fx.redraw();
        };
        return { priority: g.priority, name: g.name, cards: g.cards, add: g.add, open: !folds || this.somedayOpen.has(id), toggle: folds ? toggle : undefined };
      }),
      find: (parent) => this.findLine(parent, id, true),
      filter: (next) => {
        this.filters.set(id, next);
        this.listTop.delete(id);
        this.fx.redraw();
      },
      add: (ids) => this.addToSprint(ids, box.sprint),
    });
    body.insertBefore(side, body.firstChild);
    list.addEventListener('scroll', () => this.listTop.set(id, list.scrollTop));
    // A wheel over a list that can scroll that way scrolls it, not the map (a pinch or Ctrl+wheel still zooms).
    list.addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.metaKey || e.deltaY === 0) return;
      const more = e.deltaY > 0 ? list.scrollTop + list.clientHeight < list.scrollHeight - 1 : list.scrollTop > 0;
      if (more) e.stopPropagation();
    });
  }

  /**
   * Pins Nodes [ids] to [sprint] (Add cards, the box's line): one undo step; a Node behind a door is pinned in its own file
   * (LV4c). The button pressed is gone with the redraw, so the map takes the keys: Ctrl+Z takes the Add back. Not while
   * words are typed in a find line: the keys stay with them.
   */
  private addToSprint(ids: string[], sprint: Sprint): void {
    this.change(ids, () => this.host.pinNodes(ids, sprint.id), (sh) => pinOn(sh, ids, sprint.id), `${this.named(ids)} added to ${sprint.name}`);
    if (!this.finder) this.fx.redraw();
  }

  private drawColumns(el: HTMLElement, sheet: RawSheet, box: SprintBox, sprint: Sprint, selected: Set<string>): void {
    const id = box.topic.id;
    const rows = sprintBoxRows(sheet, sprint.id, box.info.laneCards, box.info.lanes);
    const terms = this.terms(this.finds, id);
    if (rows.length > 0) return this.drawRows(el, findRows(rows, terms, this.madeWhileFinding), box, selected, terms.length > 0);
    const columns = findColumns(sprintColumns(sheet, sprint.id), terms, this.madeWhileFinding);
    // Shown only while a card of this box is carried: let go there, it is the box's first lane (SL2).
    part(el, 'fsb-newlane', 'New lane').title = 'Let go here: this card becomes a row of the box, its tasks the cards of the row';
    const grid = part(el, 'fs-cols fsb-cols');
    grid.dataset.srow = id;
    for (const status of STATUSES) {
      const col = part(grid, 'fs-col');
      col.dataset.column = status;
      const label = part(col, 'fs-label');
      label.dataset.status = status;
      part(label, 'fs-labeltext', STATUS_TITLES[status]);
      part(label, 'fb-count', String(columns[status].length));
      for (const card of columns[status]) this.drawCard(col, card, id, selected);
      part(col, 'fs-add');
    }
    if (terms.length > 0 && STATUSES.every((status) => columns[status].length === 0)) part(el, 'fsb-none', 'No card matches.');
  }

  // Rows (Rows by area, and cards shown as lanes, SL1): the three column titles once, then one row for each lane and each
  // main branch that has cards. Its name is a column on the left as in an in-place board's Left column, or (Top bar) a bar
  // above the row with an arrow that folds the row away. The cards are those of the plain columns; only where they sit differs.
  private drawRows(el: HTMLElement, rows: BoxRow[], box: SprintBox, selected: Set<string>, searching: boolean): void {
    const id = box.topic.id;
    const top = box.info.style === 'top';
    const total: SprintColumns = { backlog: [], wip: [], done: [] };
    for (const r of rows) for (const status of STATUSES) total[status].push(...r.columns[status]);
    if (top) el.classList.add('fsb-top');
    const heads = part(el, 'fsb-rows-grid fsb-rowheads');
    // A title is a cell of its column for what is dropped onto the box (M4), as the titles inside columns are; a
    // card of this box dragged there stays in its own row (it has no area).
    heads.dataset.srow = id;
    part(heads, 'fsb-lane-corner');
    for (const status of STATUSES) {
      const label = part(heads, 'fs-label');
      label.dataset.status = status;
      label.dataset.column = status;
      part(label, 'fs-labeltext', STATUS_TITLES[status]);
      part(label, 'fb-count', String(total[status].length));
    }
    for (const r of rows) {
      const grid = part(el, 'fsb-rows-grid fsb-row');
      grid.dataset.srow = id;
      grid.dataset.area = r.key;
      // While words are typed, a folded row with a match shows too (nothing is written; its arrow waits).
      const folded = top && !searching && box.info.foldedRows.includes(r.key);
      const name = part(grid, 'fsb-lane');
      name.title = r.title;
      if (top) {
        // The arrow folds the row away; the Nodes under it are not touched.
        const fold = button(name, folded ? '▸' : '▾', () => {
          const now = boxInfo(box.topic)?.foldedRows ?? [];
          this.host.setSprintBoxFoldedRows(id, folded ? now.filter((x) => x !== r.key) : [...now, r.key]);
        });
        fold.className = 'fsb-rowfold';
        fold.dataset.look = '';
        fold.disabled = searching;
        fold.setAttribute('aria-expanded', String(!folded));
        fold.setAttribute('aria-label', (folded ? 'Unfold ' : 'Fold ') + r.title);
      }
      part(name, 'fsb-lanename', r.title);
      if (r.lane) {
        // A lane is a card of the Sprint drawn as the name of its row: picked and given its menu like a card, with the Progress of its tasks.
        const lane = r.lane;
        name.dataset.slane = lane.topic.id;
        name.dataset.selected = String(selected.has(lane.topic.id));
        this.trace?.marks.push([name, lane.topic.id, 'selected']);
        name.dataset.status = lane.status;
        name.style.setProperty('--fs-color', lane.area >= 0 ? this.fx.colours[lane.area % this.fx.colours.length] : '#929ba9');
        if (lane.progress) part(name, 'fsb-laneprogress', progressText(lane.progress));
        this.trace?.cards.push(lane.topic.id);
        this.trace?.lanes.push(lane.topic.id);
        // As a card again it goes to the row of cards, or to its own area's row (rows by area).
        this.trace?.laneHome.push([lane.topic.id, box.info.lanes ? lane.areaId ?? '~floating' : CARDS_ROW]);
      }
      if (folded) continue;
      for (const status of STATUSES) {
        const col = part(grid, 'fs-col');
        col.dataset.column = status;
        for (const card of r.columns[status]) {
          if (r.lane) this.trace?.laneTasks.push(card.topic.id);
          this.drawCard(col, card, id, selected);
        }
        part(col, 'fs-add');
      }
    }
    if (searching && rows.length === 0) part(el, 'fsb-none', 'No card matches.');
  }

  private drawCard(parent: HTMLElement, c: SprintCard, box: string, selected: Set<string>): void {
    const ctx = this.subCtx.get(box);
    const card = drawSprintCard(parent, c, this.fx.colours, undefined, ctx && shownFor(ctx, c));
    card.setAttribute('aria-pressed', String(selected.has(c.topic.id)));
    this.trace?.marks.push([card, c.topic.id, 'aria-pressed']);
    this.trace?.cards.push(c.topic.id);
    card.querySelectorAll<HTMLElement>('[data-sub]').forEach((row) => {
      this.trace?.subs.push(row.dataset.sub!);
      row.dataset.selected = String(selected.has(row.dataset.sub!));
      this.trace?.marks.push([row, row.dataset.sub!, 'selected']);
    });
  }

  /** An ended Sprint: what it held when it ended (folding it into a record card comes with M3). */
  private drawRecord(el: HTMLElement, r: NonNullable<ReturnType<typeof recordOf>>): void {
    drawSprintRecord(el, r, 'fs-record fsb-record');
  }

  // ------------------------------------------------------------- input

  // A left press on a card or one of its subtasks selects it (Shift or Ctrl adds) and may start a drag: a card to another
  // column, a subtask out of its card into a column, either onto another card (S-3); on the corner it resizes. Anywhere
  // else in the box the map takes the press: it selects the box, or moves it when dragged.
  private press(e: PointerEvent, box: string, el: HTMLElement): void {
    // A press may start a drag, a resize or an editor on this box: its next layout builds it again.
    this.built.drop(box);
    this.dragged = false;
    this.pressed = null;
    this.linkOf = linkPress(e);
    this.nestFits.clear();
    if (!this.fx.desktop) return;
    const target = e.target as Element;
    if (e.button !== 0 || target.closest('button,select,input') || this.host.typing) return;
    const handle = target.closest<HTMLElement>('.fsb-resize, .fsb-edge');
    if (handle && this.host.viewOnly) return;
    if (handle) return this.resizeDrag(e, box, el, axisOf(handle));
    const item = target.closest<HTMLElement>(ITEM);
    const id = idOf(item);
    if (!item || !id || boxOf(item) !== box) return;
    this.pressed = id;
    this.picked = id;
    const mine = this.selectedIn(box);
    if (e.shiftKey || e.ctrlKey || e.metaKey) this.host.selectedIds = toggle(mine, id, true);
    // A press on a card that is already selected keeps the selection: it may be the start of a drag of all of them.
    else if (!this.host.selectedIds.includes(id) || mine.length !== this.host.selectedIds.length) this.host.selected = id;
    const ids = new Set(this.host.selectedIds);
    this.fx.container.querySelectorAll<HTMLElement>(CARD).forEach((c) => c.setAttribute('aria-pressed', String(ids.has(c.dataset.scard!))));
    this.fx.container.querySelectorAll<HTMLElement>('[data-sprint-box] [data-sub]').forEach((c) => { c.dataset.selected = String(ids.has(c.dataset.sub!)); });
    this.fx.container.querySelectorAll<HTMLElement>('[data-sprint-box] [data-slane]').forEach((c) => { c.dataset.selected = String(ids.has(c.dataset.slane!)); });
    this.fx.container.focus({ preventScroll: true });
    // (A look-only screen picks a card here and nothing more: nothing is carried.)
    if (e.shiftKey || e.ctrlKey || e.metaKey || this.host.viewOnly) return;
    this.dragBox = box;
    this.dragSub = !!item.dataset.sub;
    this.dragLane = !!item.dataset.slane;
    this.action = null;
    this.spot = null;
    this.laneFits.clear();
    // A finger lifts a subtask only after a hold, as on a board: a swipe over a card's list pulls nothing out.
    if (this.dragSub && e.pointerType === 'touch') {
      this.stopHold?.();
      const stop = holdToLift(e, this.fx.container.ownerDocument, () => {
        this.stopHold = null;
        if (item.isConnected) this.drag.start(e, item);
      });
      this.stopHold = () => { stop(); this.stopHold = null; };
      return;
    }
    this.drag.start(e, item);
  }

  private click(e: MouseEvent, box: string): void {
    const target = e.target as Element;
    if (target.closest('button,select,input')) return;
    const handle = target.closest<HTMLElement>('.fsb-resize, .fsb-edge');
    if (handle) {
      // A double click on the corner is the automatic size again; on an edge, the automatic width or height.
      const axis = axisOf(handle), info = this.boxes.get(box)?.info;
      if (e.detail > 1) this.host.setSprintBoxSize(box, axis === 'y' ? info?.width ?? null : null, axis === 'x' ? info?.height ?? null : null);
      return;
    }
    const id = idOf(target);
    // A link in a card's title opens, as one in a Node's title does (a card to add has no [id] but may have one).
    const link = this.linkOf?.(e) ?? null;
    this.linkOf = null;
    if (!id) {
      if (link !== null && e.detail <= 1) this.fx.openLink(link, false, target.closest<HTMLElement>('[data-cand]')?.dataset.cand);
      return;
    }
    if (this.dragged) {
      this.dragged = false;
      return;
    }
    // A press that slid off its card is no click on it.
    if (this.pressed !== id) return this.fx.redraw();
    if (link !== null) {
      // (The second click of a double click does neither: no second tab, and the card is not opened on the map.)
      this.fx.redraw();
      if (e.detail <= 1) this.fx.openLink(link, false, id);
      return;
    }
    // A plain click on one of several selected cards picks just that one (the press kept them, for a drag).
    if (!(e.shiftKey || e.ctrlKey || e.metaKey) && this.host.selectedIds.length > 1) this.host.selected = id;
    if (e.detail > 1) return this.behindDoor(id) ? this.openIn(id) : this.fx.openMap(id);
    this.fx.redraw();
  }

  // The corner dragged (mapview/cornerresize.ts, shared with the in-place boards): the size is written once, at the drop.
  private resizeDrag(down: PointerEvent, box: string, el: HTMLElement, axis: 'both' | 'x' | 'y'): void {
    this.stopResize?.();
    // An edge changes one of the two: the other stays what the file has.
    const saved = this.boxes.get(box)?.info;
    // With the Add cards column open the box is a column wider than its saved width: the drag keeps that apart.
    const extra = el.querySelector('.fsb-side') ? ADD_EXTRA : 0;
    this.stopResize = dragCorner(down, el, {
      axis,
      wasSized: saved?.height != null,
      width: (n) => clampBoxWidth(n - extra) + extra,
      height: clampBoxHeight,
      done: (size) => {
        this.dragged = true;
        const width = axis === 'y' ? saved?.width ?? null : size.width - extra;
        const height = axis === 'x' ? saved?.height ?? null : size.height;
        if (!this.host.setSprintBoxSize(box, width, height)) this.fx.redraw();
      },
      stopped: () => { this.stopResize = null; },
    });
  }
}

/** Can [saved] go back into [t] with every field in its place (none of them was taken out by the typing)? */
function inPlace(t: RawTopic, saved: Readonly<Record<string, unknown>>): boolean {
  return Object.keys(saved).every((k) => k in t || saved[k] === undefined);
}

/**
 * Runs [f] with the words of [t] as saved ([saved]: title, note, tags), and puts the typed ones back after. A field keeps
 * its place in the topic, so the file is written as before; JSON leaves out a field that is undefined.
 */
function withSaved<T>(t: RawTopic, saved: Readonly<Record<string, unknown>>, f: () => T): T {
  const r = t as Record<string, unknown>;
  const fields = Object.keys(saved);
  const had = fields.map((k) => k in r), was = fields.map((k) => r[k]);
  for (const k of fields) if (k in r || saved[k] !== undefined) r[k] = saved[k];
  try {
    return f();
  } finally {
    fields.forEach((k, i) => {
      if (had[i]) r[k] = was[i];
      else delete r[k];
    });
  }
}
