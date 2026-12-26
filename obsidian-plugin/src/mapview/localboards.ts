// An in-place board is a space object (space/objects/object.ts): a Node drawn, in place of its subtree, as a measured
// board. This is its control (input, drags, the card editor, Nodes dropped in); its DOM is board/inplace.ts. What a board
// shows (its source) and what it is drawn for (its frame) are two Nodes here, one and the same for a board in place
// (board/frame.ts): a frame's id names its box, size, Display and session choices, the source's id its tasks. The owning
// map keeps the viewport and the keys. Selection, edits and undo go through the shared ViewHost. No document objects
// are kept between renders.
import { plainTitle } from '../note/words';
import { linkPress } from '../cards/title';
import { parentOf } from '../edit';
import type { Box, BranchPanels } from '../layout';
import { type RawSheet, type RawTopic, type TopicIndex, attached, findTopic, indexTopics } from '../xmind';
import type { Command, ViewHost } from '../viewhost';
import { toggle } from '../selection';
import { canTurnIntoBoard, isNoteAt, noteOf, noteText, restoreKept, splitBoard, turnIntoBoard } from '../note';
import { isViewBox } from '../viewbox';
import { cardTokens, openCardEditor, type CardEditorEffects } from '../space/cardeditor';
import { applyPicked } from '../viewmenu';
import type { WrittenTime } from '../whentake';
import { type Display, type LaneStyle, KANBAN_KEY, clampBoardWidth, closeBoard, displayOf, fieldShown, openBoard } from '../board/display';
import { multiSelectItem } from '../menuitems';
import { type Status, canBeBoard, isLane, isLeafTask, isReference, setManual, setStatus, setStatusFollowingTasks, statusOf, today } from '../board/model';
import { type Sprint, pinMap, sprintsOf } from '../sprint/model';
import { type Built, BuiltCache, nameOf } from '../space/builtcache';
import type { MenuEntry } from '../viewhost';
import type { BoxSwitch, ObjectKey } from '../space/objects/object';
import { laneMenu } from '../viewmenu';
import { writeCard } from '../board/cards';
import { DIRECT, addObjectCard, addSubtask, canDropAsLanes, canDropIntoBoard, canDropOnCard, canDropPicturesOnCard, canNestCard, dragOutCard, dragOutLane, dropAsLanes, dropIntoBoard, dropNodesIntoBoard, dropNodesOnCard, dropPicturesOnCard, moveObjectCard, nestCard, reorderLane, subtaskToCard } from '../board/objectcards';
import { childPicture, cropOf } from '../attach/free';
import { type Crop, isCropped } from '../attach/crop';
import { type TimeMark, timeMarks } from '../whenmarks';
import { dayOf } from '../core/days';
import { baseName } from '../attach/embed';
import { type Pictures, type PicturesOf, shownKey } from '../attach/shown';
import { BoardDrag, type Destination, type DragMarks, clearCells, holdToLift, markCell } from '../board/drag';
import { CardRest } from '../board/rest';
import { dragCorner } from '../board/cornerresize';
import { type Frames, DrawnCards, frameDisplay, isInPlace, openFrames, setFrameDisplay } from '../board/frame';
import { ViewBoxes, type ViewBoxEffects } from '../board/viewboxes';
import { type BoardPreference, buildBoard, laneWidth, type FoldAll } from '../board/inplace';
import { type PhonePreference, buildPhoneBoard } from '../board/phoneboard';
import type { SpaceObject } from '../space/objects/object';
import { type KeptLook, KeptPanels } from '../space/keptpanels';
import { holdsAny, panelsToMeasure } from '../space/panelfind';
import type { Ghost } from '../space/ghost';
import { type GhostSpec, readGhost } from '../space/ghostread';
import { type Joined, fileUnder } from '../joined';
import type { DoorJoin } from '../doorjoin';
import type { DoorWrites } from '../doorwrite';
import { behindDoor, boardScope, holdsDoor, homeBehind, rollsThroughDoor } from '../board/doorboard';
import { fileLabel } from '../door';
import { docOf, openOf } from '../dockey';
import { fileWith, titleFile } from '../store/fold';
import { showAs } from '../store/makedoc';

export type { LaneStyle };

export interface LocalBoardEffects extends CardEditorEffects, Omit<ViewBoxEffects, 'container'> {
  /** The Sprints of the master map while this file is behind one of its doors (sprint/outside.ts): their pins show on the cards. */
  outsideSprints?(): readonly Sprint[] | null;
  /** The Nodes, notes and panels as drawn now. */
  drawn(): Box[];
  /** Is Node [id] picked in a Gantt box beside the map? Its cards then have the pale edge. */
  pickedElsewhere?(id: string): boolean;
  /** Nothing waits to be brought on screen (an edit, a tap) any more. */
  cancelReveal(): void;
  /** The last tap is forgotten: the next one is no double tap. */
  forgetTap(): void;
  /** A floating object that changed shape keeps its top-left corner [corner] in the file: its saved centre moves (one undo step with the change). */
  keepCorner(sheet: RawSheet, id: string, corner: { x: number; y: number }): void;
  /** The screen shift that held board [id]'s corner (pin) goes: its corner is in the file now. */
  unpin(id: string): void;
  /** The board's own menu (its Node's right-click menu, or [own]) at [x], [y]: the board's ⋯ button. */
  boardMenu(id: string, x: number, y: number, own: MenuEntry[] | null, head: MenuEntry[]): void;
  /** Draw the map again and give it the keys. */
  redraw(): void;
  /** The vault's pictures: a card behind a door shows those of its own file. */
  pictures: PicturesOf;
  /** A desktop draws a board as columns; a phone (or tablet) as one list with a tick on each card (Kanban on a phone). */
  desktop: boolean;
  /** A phone tapped the text of card [id] in board [frame]: it is selected and its menu opens under it. [view]: that board is a box beside its branch. */
  openCard(id: string, frame: string, view: boolean): void;
  /** A board's top-left corner on the map now, and a call that keeps it there after the board changed size. */
  corner(id: string): { x: number; y: number } | null;
  pin(id: string, x: number, y: number): void;
  /** Is page element [at] part of the map's drawing (not a bar, a menu or an editor over it)? */
  onDrawing(at: Element): boolean;
  /** The map point (sheet coordinates) under client point ([x], [y]). */
  world(x: number, y: number): { x: number; y: number };
  /** How many of the root's branches go on the right, laid out without any board. */
  sides(): number | null;
  /** Shows picture [src] full screen (a picture card opened, ui/pictureview.ts). */
  show(src: string, alt: string, crop?: Crop): void;
  /**
   * A Sprint box under client point ([x], [y]) that takes card [id] (Sprint module M4): it marks its column and says
   * true; with [drop] the card is pinned there now (one undo step). The Sprint boxes live in their own module.
   */
  sprint(id: string, x: number, y: number, drop: boolean): boolean;
  /** The menu of the cards [ids] (mapview/menus.ts cardMenu, with the Sprints this file can add them to). [view]: the box beside the map they are in. */
  cardMenu(ids: string[], view?: string): MenuEntry[];
  /** This file's box sizes kept on the device and the device's look (G2); null when none are in use. */
  kept(): KeptLook | null;
  /** A kept size was wrong: lay the map out again soon (not during this draw). */
  keptWrong(): void;
  /** This file's joined read (LV4e part 2): a door on a board lists its file's tasks. Absent: boards draw this file only. */
  doors?(): DoorJoin | null;
  /** Writes a change made on the joined read to the files its Nodes live in (src/doorwrite.ts). */
  writes?(): DoorWrites | null;
  /** Opens file [path] at its Node [id] (a card behind a door opened). */
  openIn?(path: string, id: string): void;
  /** Says [message] (a change refused). */
  notice?(message: string): void;
}

/** A small board drawn the same way on every device of a kind: its size is part of the device's look for kept sizes (G2). */
const SAMPLE_ID = 'forma-sample-board';
function sampleBoard(): RawTopic {
  const card = (id: string, title: string, status: string, kids: RawTopic[] = []): RawTopic =>
    ({ id: `${SAMPLE_ID}-${id}`, title, formaTask: { status }, ...(kids.length ? { children: { attached: kids } } : {}) });
  return {
    id: SAMPLE_ID, title: 'Sample board', [KANBAN_KEY]: { open: true, grouping: 'all', style: 'left' },
    children: { attached: [
      { id: `${SAMPLE_ID}-a`, title: 'First lane', children: { attached: [
        card('a1', 'A card with a few words that wrap', 'wip', [card('a1s', 'A step', 'done'), card('a1t', 'Another step', 'backlog')]),
        card('a2', 'Done', 'done'),
      ] } },
      { id: `${SAMPLE_ID}-b`, title: 'Second lane', children: { attached: [card('b1', '**Bold** and ==marked==', 'backlog')] } },
    ] },
  };
}

/**
 * A board cell that map Nodes dragged in would land in: the board (its frame), the row, the column and the card after. A free
 * picture over the middle of a card goes into that card instead ([onto], F3b).
 */
export interface BoardDrop {
  frame: string; row: string; status: Status; before: string | null; onto?: string;
  /** Let go on the lane column: each Node is a new lane, before lane [before] (null: after the last). */
  lane?: true;
  /** Map Nodes resting on a card that has not lit up yet, over no cell that takes them: let go now, nothing happens (K1). */
  wait?: true;
}

/**
 * Where a card being written sits: over an existing card, or below the last card of a cell. [parent]: a subtask being
 * typed under that card (the editor opens over the card); it is in the file only once it has text. [frame]: the board it is
 * written in, since another board may draw the same card.
 */
type Place = { frame: string } & ({ id: string } | { parent: string } | { row: string; status: Status });

/** An open board as the file has it now: the map it is in, the Node it shows and its own Display choices. */
interface OpenBoard { root: RawTopic; source: RawTopic; display: Display }

/** What a board is built from: the Node it is drawn for and the Node it shows (one and the same for a board in place). */
interface Parts { frame: RawTopic; source: RawTopic }

const CARD = '[data-task],[data-sub]';
const idOf = (el: Element | null | undefined): string | undefined => {
  const card = el?.closest<HTMLElement>(CARD);
  return card?.dataset.task ?? card?.dataset.sub;
};
const LANE = '[data-lane-title]';
/** How a board's cells are marked during a drag: by its own card drag and by a map Node dragged in. */
const MARKS: Pick<DragMarks, 'card' | 'prefix' | 'add'> = { card: 'task', prefix: 'fk', add: '.fk-add' };
/** What a resize handle changes: the corner both, the right edge the width, the bottom edge the height. */
const axisOf = (handle: HTMLElement): 'both' | 'x' | 'y' =>
  handle.dataset.edge === 'right' ? 'x' : handle.dataset.edge === 'bottom' ? 'y' : 'both';
const frameOf = (el: Element | null | undefined): string | undefined =>
  el?.closest<HTMLElement>('[data-local-board]')?.dataset.localBoard;

/** A board as a layout built it: its element, its size, the keys it was drawn from, and the cards in it with their ids (to tell them what is selected). */
interface BuiltBoard extends Built {
  el: HTMLElement;
  /** The Node it shows: a file read again makes new objects, and the board is built again from them. */
  source: RawTopic;
  cards: [HTMLElement, string][];
  /** Its grey outline as built (G3). */
  ghost: Ghost | null;
}

/**
 * What a board's grey outline is made of zoomed far out (G3, docs/design/grey-boards.md, owner choice A): its name, the
 * column names with their dots, the lane names, the cells, each card with its title, and the lines between them (the title
 * bar's underline, the rows', a lane's colour strip, a cell's and a card's branch edge). The phone's list: its name, the
 * lane rows and each card row with its edge. Buttons and counts are left out (nothing can be read or pressed from far).
 */
const BOARD_GHOST: GhostSpec = {
  fills: '.fk-cell',
  cards: '.fk-task',
  words: '.fk-name, .fk-label > .fk-text, .fk-lanename, .fk-task > .fk-line .fk-text, .fk-pname, .fsp-title',
  dots: '.fk-label > .fk-dot',
  edges: [['.fk-bar', 'bottom'], ['.fk-row', 'top'], ['.fk-lane', 'left'], ['.fk-lane', 'right'], ['.fk-cell', 'top'], ['.fk-task', 'left'],
    ['.fkp-lane', 'left'], ['.fsp-card', 'left'], ['.fsp-card', 'bottom']],
};

/** What is opened and folded in each board, and how many main branches go right while one is open. */
interface BoardsShown { right: number | null; preferences: [string, BoardPreference][] }

export class LocalBoards implements SpaceObject<BoardDrop> {
  readonly kind = 'board';
  readonly field = KANBAN_KEY;
  readonly placement = 'in-place';

  // The boards drawn now, frame by frame, each with its source: formaKanban.open in the file, read again by every panels()
  // call, so undo, redo and a reopened file agree. [hidden] holds boards that navigation closed for now (reveal); the file
  // is not touched.
  private active = new Map<string, string>();
  /** The boxes beside a branch (Add view): what is theirs alone. */
  private readonly views: ViewBoxes;
  // The board the last press was in (null: on the map itself). A card drawn in several boards is dealt with in that one.
  private pressedIn: string | null = null;
  private readonly hidden = new Set<string>();
  private readonly preferences = new Map<string, BoardPreference>();
  // A phone's list: the lanes folded and the sections whose Done is open, this session only.
  private readonly phones = new Map<string, PhonePreference>();
  private right: number | null = null;
  private readonly elements = new Map<string, HTMLElement>();
  /** The cards of each board in [elements], with the Node each is for: their selected mark is set by every draw (I4). */
  private readonly marked = new Map<string, [HTMLElement, string][]>();
  // What the last layout built and measured for each board, used again while what it is drawn from is the same (Q4).
  private readonly built = new BuiltCache<BuiltBoard>();
  // The Sprint pins of the file, found once for a layout (the boards that are built need them; one that is reused does not).
  private pins: Map<string, string> | null = null;
  // The time labels of the map's Nodes, found once for a layout too.
  private times: Map<string, TimeMark> | null = null;
  // This file's joined read as the last layout found it (LV4e part 2): the boards with a door whose file is joined are
  // drawn from it, and a change to a Node behind a door is written to that Node's file. Null when none is joined.
  private join: Joined | null = null;
  // The boards last built from the joined read (a door in them has its file joined).
  private readonly throughBoards = new Set<string>();
  // Every card and subtask a visible board draws, with the boards that draw it. A board laid out with a size kept on the
  // device and not drawn yet draws none: the boards that hold what is selected are always built (panels).
  private readonly shown = new DrawnCards();
  // The boards the last layout measured (built or not): the ones drawn.
  private readonly laidOut = new Set<string>();
  // Sizes kept on the device (G2): a board with one is built only when it is drawn.
  private readonly kept: KeptPanels<Parts>;
  // How the sample board comes out on this device (part of its look), measured once, again after a style change.
  private sampled: string | null = null;
  private readonly drag: BoardDrag;
  // For the map drag in progress: may these Nodes go into that row of that board (dropAt)?
  private readonly dropFits = new Map<string, boolean>();
  private dragFrame = '';
  private dragged = false;
  // The card or subtask the current press began on, and whether the drag carries a subtask out of its card.
  private pressed: string | null = null;
  // The link in a card's title that the last press was on, for its click (cards/title.ts).
  private linkOf: ((click: MouseEvent) => string | null) | null = null;
  private dragSub = false;
  // For the card drag in progress: may the carried card go into that card (B2)? Keyed by both ids.
  private readonly nestFits = new Map<string, boolean>();
  // A map drag resting on a card (K1): the rest and its light, the drop the drag holds (the last dropAt answer; the
  // light turns it into a drop onto that card, since a still pointer asks nothing more), and the last pointer.
  private readonly mapRest = new CardRest(
    { set: (fn, ms) => window.setTimeout(fn, ms), clear: h => window.clearTimeout(h as number) },
    card => this.lightCard(card),
  );
  private restDrop: BoardDrop | null = null;
  private restPoint = { x: 0, y: 0 };
  // The board the rest is on.
  private restFrame = '';
  // A finger held on a subtask, not yet long enough to lift it.
  private stopHold: (() => void) | null = null;
  private closeEditor: ((save: boolean) => void) | null = null;
  // Ends a lane title drag in progress, whatever ended it.
  private stopLaneDrag: (() => void) | null = null;

  constructor(private readonly host: ViewHost, private readonly fx: LocalBoardEffects) {
    this.views = new ViewBoxes(host, fx);
    this.kept = new KeptPanels('board', () => fx.kept(), () => fx.container, () => fx.keptWrong(), (el, size) => readGhost(el, size, BOARD_GHOST));
    // Seen before anything handles the press, whatever button or finger. A press beside the drawing (a bar, an open card
    // editor) changes nothing: it acts on what is selected.
    fx.container.addEventListener('pointerdown', e => {
      const at = e.target as Element; // (a press inside the container is always on an element)
      if (fx.onDrawing(at)) this.pressedIn = frameOf(at) ?? null;
    }, true);
    this.drag = new BoardDrag(fx.container, (id, to) => this.move(id, to), {
      // A subtask inside a card is carried as a card is (B1): let go in a cell, it is a card there.
      ...MARKS, sub: 'sub', row: 'row', title: '.fk-text',
      cell: (source, hit, at) => {
        if (frameOf(hit) !== this.dragFrame) return null;
        // Over its own card a subtask stays where it is: a drop there changes nothing.
        if (source.dataset.sub && at.closest('[data-task]')?.contains(source)) return null;
        // A parent card takes the column it is dropped in (its manual status, Kanban PR 4). Under the board's own
        // Node it would become a lane, not a direct task, so it stays out of Direct tasks while lanes are shown.
        const row = hit.closest<HTMLElement>('[data-row]');
        // A subtask carried out of its card is new to every row.
        const from = source.dataset.sub ? undefined : source.closest<HTMLElement>('[data-row]')?.dataset.row;
        if (row?.dataset.row === DIRECT && from !== DIRECT && this.becomesLane(source)) return null;
        return hit;
      },
      // Resting on another card of this board, then let go: a subtask of that card (B2).
      nestTarget: (source, at, y) => this.nestTarget(source, at, y),
      nest: (id, onto) => this.nest(id, onto),
      // Let go on the map, not on a board or a Sprint box: the card becomes a plain Node there (drag-out).
      // (Not from a view box: the Node is on the map already.)
      outside: hit => this.landing(hit) !== undefined,
      out: (id, x, y) => this.dragOut(id, x, y),
      // Let go on a Sprint box: pinned to its Sprint with the column's status; the card stays on its board.
      // (Not a card behind a door: a Sprint box pins Nodes of this file; it is put in a Sprint from its own file or the box.)
      takes: (id, x, y) => !behindDoor(this.join, id) && this.fx.sprint(id, x, y, false),
      take: (id, x, y) => { if (!behindDoor(this.join, id)) this.toSprint(id, x, y); },
      // The press already moved the selection. Show it on the map too, whether or not the drop changes anything.
      ended: () => {
        this.dragged = true;
        this.fx.redraw();
      },
    });
  }

  /** A new file starts as a map. */
  reset(): void {
    this.closeEditor?.(false);
    this.drag.cancel();
    this.stopHold?.();
    this.stopLaneDrag?.();
    this.active.clear();
    this.views.reset();
    this.pressedIn = null;
    this.built.clear();
    this.kept.clear();
    this.laidOut.clear();
    this.hidden.clear();
    this.preferences.clear();
    this.phones.clear();
    this.elements.clear();
    this.marked.clear();
    this.shown.clear();
    this.throughBoards.clear();
    this.right = null;
  }

  shownAs(): BoardsShown {
    return { right: this.right, preferences: [...this.preferences].map(([id, p]) => [id, { expanded: new Map(p.expanded), references: new Map(p.references), displayOpen: false }]) };
  }

  /** (Without the Display choices: those are for changing the board.) */
  showAs({ right, preferences }: BoardsShown): void {
    this.right = right;
    for (const [id, p] of preferences) this.preferences.set(id, p);
  }

  /** The theme's fonts or styles changed: what was measured is out of date. */
  restyle(): void {
    this.built.clear();
    this.kept.clear();
    this.sampled = null;
  }

  /** What the kept sizes did on this screen (the speed report, smoke tests). */
  get keptStats(): KeptPanels<Parts>['stats'] { return this.kept.stats; }

  /** How a sample board comes out here (part of the device's look for kept sizes, G2): built and measured once. */
  sample(): string {
    if (this.sampled !== null) return this.sampled;
    const id = SAMPLE_ID;
    // The sample has no Sprint pins, whatever file is open (or none yet): its look is the device's only.
    const pins = this.pins, times = this.times;
    this.pins = new Map();
    this.times = new Map();
    let m: { size: { w: number; h: number } };
    try {
      [m] = this.kept.measureAll([sampleBoard()], (t) => this.build({ frame: t, source: t }, []), false, false);
    } finally {
      this.pins = pins;
      this.times = times;
    }
    this.preferences.delete(id);
    this.phones.delete(id);
    this.shown.forget(id);
    return this.sampled = `${m.size.w}x${m.size.h}`;
  }

  /** Boxes [ids] are about to be drawn: the boards among them laid out with a kept size are built, measured together and checked (G2). */
  willDraw(ids: readonly string[]): void {
    this.kept.buildDrawn(ids, (w, cards) => this.build(w.from, cards), (): [HTMLElement, string][] => [], (id, w, el, size, cards, ghost) => {
      this.elements.set(id, el);
      this.marked.set(id, cards);
      if (!this.busy()) this.built.put(id, { keys: [...w.keys], size, el, source: w.from.source, cards, ghost });
    });
  }

  /** The grey outline of board [id] as the last layout has it (built, used again or kept on the device), or null (G3). */
  ghost(id: string): Ghost | null {
    return this.laidOut.has(id) ? this.kept.ghost(id) : null;
  }

  columns(id: string): readonly number[] {
    if (!this.laidOut.has(id)) return [];
    if (!this.elements.has(id)) this.willDraw([id]);
    const el = this.elements.get(id);
    if (!el) return [];
    // (On the page already it is measured there, else hidden for a moment, as its size was.)
    const away = !el.isConnected;
    if (away) { el.style.visibility = 'hidden'; this.fx.container.appendChild(el); }
    const own = el.getBoundingClientRect(), zoom = own.width / Math.max(1, el.offsetWidth);
    const cells = [...el.querySelector('.fk-grid')?.children ?? []].map((c) => c.getBoundingClientRect());
    if (away) { el.remove(); el.style.visibility = ''; }
    return [...new Set(cells.map((c) => Math.round((c.left - own.left) / zoom)))];
  }

  /**
   * Something is going on in a board that changes its page elements apart from the build (a card or lane being carried, an
   * editor over a card, a finger held on a subtask, Nodes resting on a card): while it is, every board is built again.
   */
  busy(): boolean {
    return !!(this.closeEditor || this.drag.dragging || this.stopHold || this.stopLaneDrag || this.restDrop);
  }

  /** Is [id] drawn as a card or a subtask of a visible board? */
  shows(id: string | null): boolean {
    return !!id && this.shown.has(id);
  }

  drawsInside(id: string): boolean {
    return this.shown.has(id);
  }

  /**
   * A draw begins (I4): each card drawn shows whether it is selected now, whether the boards were laid out again or not. A
   * Node drawn in more than one place is selected where it was picked; its other cards have a pale edge ('other').
   */
  drawing(selected: readonly string[]): void {
    const views = [...this.active.keys()].some(frame => !isInPlace(this.active, frame));
    const onMap = views && selected.length > 0 ? new Set(this.fx.drawn().map(b => b.id)) : undefined;
    // Each selected Node with the board it was picked in (null: on the map itself).
    const on = new Map(selected.map(id => [id, onMap && this.asCard(id, onMap) ? this.frameFor(id) : null]));
    for (const [frame, cards] of this.marked) {
      for (const [el, card] of cards) {
        const value = !on.has(card) ? 'false' : !this.fx.pickedElsewhere?.(card) && (!onMap || on.get(card) === frame) ? 'true' : 'other';
        if (el.dataset.selected !== value) el.dataset.selected = value;
      }
    }
  }

  /** Is Node [id], which the map draws too, selected in a box beside the map? Its own box on the map then has a pale edge. */
  pickedInside(id: string): boolean {
    return this.pressedIn !== null && this.shown.inFrame(id, this.pressedIn) && !isInPlace(this.active, this.pressedIn);
  }

  /** Arrow keys walk the map: a step into a board stops at the board itself. A Node the map draws too is itself. */
  owners(ids: string[]): string[] {
    return [...new Set(ids.map(id => this.shown.inPlace(id, this.active) ?? (this.shown.has(id) && !this.onMap(id) ? this.frameFor(id)! : id)))];
  }

  /** The board that card [id] is dealt with in now, or null when none draws it. */
  private frameFor(id: string): string | null {
    return this.shown.pick(id, this.pressedIn, this.active);
  }

  /** Is Node [id] drawn on the map itself (a card of a view box may be)? */
  private onMap(id: string): boolean {
    return this.fx.drawn().some(b => b.id === id);
  }

  /**
   * Is [id] a card for the keys and the editor? A card in a view box may be a Node of the map too: it is a card when it was
   * pressed in the box, or when the map does not draw it (its branch is folded).
   */
  private asCard(id: string, onMap?: ReadonlySet<string>): boolean {
    if (!this.shown.has(id)) return false;
    return this.shown.inPlace(id, this.active) !== null || (this.pressedIn !== null && this.shown.inFrame(id, this.pressedIn)) || !(onMap ? onMap.has(id) : this.onMap(id));
  }

  /** Board [frame] as the file has it now; null when it is not open, or gone. */
  private board(frame: string): OpenBoard | null {
    const root = this.host.doc?.sheets[0].rootTopic;
    const source = this.active.get(frame);
    const at = root && source !== undefined ? findTopic(root, frame) : null;
    const t = root && source !== undefined ? findTopic(root, source) : null;
    return root && at && t ? { root, source: t, display: frameDisplay(at) } : null;
  }

  /** Is board [frame] beside its branch, so that a Node dragged on the map may be one of its own? */
  private within(frame: string): boolean {
    return this.active.has(frame) && !isInPlace(this.active, frame);
  }

  /** The Node that board [frame] shows. */
  private sourceOf(frame: string): string {
    return this.active.get(frame) ?? frame;
  }

  /**
   * A desktop right-click on a card or a lane title of a board (N7): it becomes the selection, unless it is in it already,
   * and the card's or lane's menu acts on the selection. A Sprint box is not a board (it has its own menu). A box beside a
   * branch has a menu of its own, for that box alone.
   */
  menuAt(b: Box | null, x: number, y: number): MenuEntry[] | null {
    const root = this.host.doc?.sheets[0].rootTopic;
    if (!b?.panel || !root) return null;
    const view = this.views.has(b.id) ? b.id : undefined;
    if (view !== undefined ? this.views.drawnElsewhere(view) : isViewBox(findTopic(root, b.id))) return null; // (their own kinds)
    const card = this.cardAt(x, y);
    const lane = card ? null : this.laneAt(x, y);
    const at = card ?? lane;
    if (!at) {
      if (view === undefined) return null;
      this.host.finishEditing?.(true);
      this.host.selected = view;
      return this.views.menu(root, view);
    }
    this.pressedIn = b.id;
    this.host.finishEditing?.(true);
    if (!this.host.selectedIds.includes(at)) this.host.selected = at;
    // A card or lane behind a door is changed in its own file: its menu opens it there (LV4e part 2).
    const home = homeBehind(this.join, at);
    if (home) {
      this.host.selected = at;
      return [{ title: `Open in ${fileLabel(home)}`, icon: 'map', cmd: { do: 'board-open', id: at } }];
    }
    return card ? this.fx.cardMenu(this.host.selectedIds, view) : laneMenu(root, this.host.selectedIds, view);
  }

  /** The phone's ⋮ on a box beside a branch: the box's own menu. While several are picked, only the way out: Remove view would delete them all. */
  moreMenu(id: string, multi: boolean): MenuEntry[] | null {
    const own = this.viewMenu(id);
    return own && multi ? [multiSelectItem(true)] : own;
  }

  /** The menu of box [id] beside a branch itself, whatever is in it (a Gantt one asks for it too); null for anything else. */
  viewMenu(id: string): MenuEntry[] | null {
    const root = this.host.doc?.sheets[0].rootTopic;
    return root && this.views.has(id) ? this.views.menu(root, id) : null;
  }

  /** Collapse all / Expand all of the board whose ⋯ was pressed last, for its menu entry. */
  private readonly folds = new Map<string, FoldAll>();

  /** The ⋯ of board [id]: a box beside a branch has its own menu, which is about that box alone. */
  private openMenu(id: string, x: number, y: number): void {
    const own = this.viewMenu(id);
    if (own) this.host.selected = id;
    const fold = this.folds.get(id);
    const head: MenuEntry[] = fold ? [{ title: fold.collapse ? 'Collapse all subtasks' : 'Expand all subtasks', icon: fold.collapse ? 'chevrons-down-up' : 'chevrons-up-down', cmd: { do: 'box-switch', id, key: 'fold-all' } }, '-'] : [];
    this.fx.boardMenu(id, x, y, own, head);
  }

  /** A box beside a branch is another look, not a Node: it is not cut, copied or duplicated, and nothing goes under it. */
  staysOut(id: string): boolean { return this.views.has(id); }

  /** It moves on its own: never into a branch, and lifted only with other boxes. */
  alone(id: string): boolean { return this.views.has(id); }

  /** The card or lane title under the mouse (the quick keys act on it). */
  nodeAt(x: number, y: number): string | null {
    return this.cardAt(x, y) ?? this.laneAt(x, y);
  }

  /** Display, for a board drawn now on a desktop (a phone's list has no choices). */
  switches(id: string): BoxSwitch[] {
    if (!this.fx.desktop || !this.active.has(id) || !this.laidOut.has(id)) return [];
    return [{ key: 'display', label: 'Display', icon: 'list-checks', on: this.preferences.get(id)?.displayOpen ?? false }];
  }

  /** The board's own commands (S5): Turn into Kanban and back (a Node, a Note Box), Split by line, and Add view. */
  run(c: Command): boolean {
    if (c.do === 'box-switch' && c.key === 'fold-all') {
      const fold = this.folds.get(c.id);
      if (!fold) return false;
      fold.press();
      return true;
    }
    if (c.do === 'box-switch') {
      const p = c.key === 'display' && this.active.has(c.id) ? this.preferences.get(c.id) : undefined;
      if (!p) return false;
      p.displayOpen = !p.displayOpen;
      this.fx.redraw();
      this.fx.revealSoon(); // (the choices are at the top of the board, which may be off screen)
      return true;
    }
    if (c.do === 'toggle-kanban') { if (!this.views.has(c.id)) this.act(c.id, true); }
    else if (c.do === 'add-view') this.views.add(c.id, c.as);
    else if (c.do === 'split-lines') this.splitLines(c.id, c.on);
    else if (c.do === 'board-open' && this.openBehind(c.id)) return true;
    else return false;
    return true;
  }

  /** Selects the board's own Node [id]. With [toggle] a Node becomes a board or a board a map branch again; a Note Box becomes a board (6b). */
  private act(id: string, toggle: boolean): void {
    this.host.finishEditing?.(true);
    this.fx.cancelReveal();
    this.fx.forgetTap();
    const boxes = this.fx.drawn();
    if (toggle && boxes.some(b => b.id === id && b.noteLines)) return this.noteToBoard(id);
    if (!boxes.some(b => b.id === id && !b.noteLines)) return;
    // Reference material is no board. Closing one that is open stays possible.
    const root = this.host.doc?.sheets[0].rootTopic;
    if (toggle && !boxes.some(b => b.id === id && b.panel) && (!root || !canBeBoard(root, findTopic(root, id)))) return;
    const before = boxes.find((b) => b.id === id);
    if (toggle) this.toggle(id, boxes);
    this.host.selected = id;
    this.fx.redraw();
    if (!toggle && before) this.fx.pin(id, before.x, before.y);
  }

  /**
   * Turn into Kanban on a Note Box (Kanban 6b): one note becomes one board, as one undo step. The board's top-left
   * corner is where the note's was: the new position is written in the same step, so a reopened file agrees.
   */
  private noteToBoard(id: string): void {
    const doc = this.host.doc;
    const before = this.fx.drawn().find((b) => b.id === id);
    if (!doc || !before || !canTurnIntoBoard(doc.sheets[0].rootTopic, id)) return;
    const corner = { x: before.x, y: before.y };
    const sheet = doc.sheets[0];
    this.host.change(() => {
      const t = findTopic(sheet.rootTopic, id);
      // (One that shows an .md goes on showing it: the same words as a board.)
      if (docOf(t) ? !showAs(sheet, t!, 'board') : !turnIntoBoard(sheet, id).length) return null;
      this.fx.keepCorner(sheet, id, corner);
      return id;
    });
    this.fx.unpin(id);
    this.host.selected = id;
    this.fx.redraw();
  }

  /**
   * Split by line on a board that came from a note (Kanban 6c): one undo step, the text unchanged, and the board's
   * top-left corner stays where it is seen (it gets taller or shorter with the number of cards).
   */
  private splitLines(id: string, on: boolean): void {
    const doc = this.host.doc;
    const before = this.fx.drawn().find((b) => b.id === id && b.panel);
    if (!doc || !before) return;
    const corner = { x: before.x, y: before.y };
    const sheet = doc.sheets[0];
    this.host.finishEditing?.(true);
    this.host.change(() => {
      if (!splitBoard(sheet, id, on).length) return null;
      this.fx.keepCorner(sheet, id, corner);
      return id;
    }, false, false, false);
    this.fx.unpin(id);
    this.host.selected = id;
    this.fx.redraw();
  }

  /** A card takes the Board's keys: Enter, Space and F2 edit it; Tab adds a subtask; / and the arrows mean nothing inside a board. */
  keyOn(id: string, key: string): ObjectKey | undefined {
    if (!this.asCard(id)) return undefined;
    if (['Enter', ' ', 'F2'].includes(key)) return 'edit';
    if (key === 'Tab') return 'subtask';
    return key === '/' || key.startsWith('Arrow') ? 'stop' : 'pass';
  }

  /** The card or subtask drawn at a point of the page. */
  cardAt(x: number, y: number): string | null {
    const hit = this.fx.container.ownerDocument.elementFromPoint(x, y);
    const id = this.fx.container.contains(hit) ? idOf(hit) : undefined;
    return id && this.shown.has(id) ? id : null;
  }

  /** The lane title drawn at a point of the page: the lane Node's id. */
  laneAt(x: number, y: number): string | null {
    const hit = this.fx.container.ownerDocument.elementFromPoint(x, y);
    const id = this.fx.container.contains(hit) ? hit?.closest<HTMLElement>(LANE)?.dataset.laneTitle : undefined;
    return id && this.shown.has(id) ? id : null;
  }

  /** Escape during a drag puts the card back. */
  cancelDrag(): boolean {
    this.stopLaneDrag?.();
    this.stopHold?.();
    const dragging = this.drag.dragging;
    this.drag.cancel();
    return dragging;
  }

  // Explicit navigation may expose a child through several nested boards.
  reveal(root: RawTopic, id: string): boolean {
    // The map is where it goes: what is selected next is a Node there, whatever board it was last pressed in.
    this.pressedIn = null;
    if (!this.active.size) return false;
    let changed = false;
    for (let at = parentOf(root, id); at && at.list !== 'detached'; at = parentOf(root, at.parent.id)) {
      if (this.active.delete(at.parent.id)) changed = true;
      this.hidden.add(at.parent.id);
      this.forget(at.parent.id);
    }
    return changed;
  }

  /** Was board [t] closed by that, so that its Nodes are drawn on the map for now? (It may have become a Gantt since.) */
  closedNow(t: RawTopic): boolean {
    return this.hidden.has(t.id) && displayOf(t).open;
  }

  // The file Board, undo and arrow keys can select a child hidden inside a panel.
  // Keep subsequent map commands on what is visible: its card, or else the board that owns it.
  // Detached branches are independent.
  visibleSelection(root: RawTopic, ids: string[], boxes: ReadonlyMap<string, Box>): string[] {
    if (!this.elements.size || ids.every(id => boxes.has(id) || this.shown.has(id))) return ids;
    const visible = ids.map(id => {
      if (this.shown.has(id)) return id;
      let at = parentOf(root, id);
      while (at && at.list !== 'detached') {
        const parent = at.parent.id;
        if (boxes.get(parent)?.panel) return this.active.has(parent) ? parent : id; // (a Gantt says itself what it shows)
        at = parentOf(root, parent);
      }
      return id;
    });
    return [...new Set(visible)];
  }

  /** Turns the Node into a board or back into branches, as one undo step. The file remembers it. */
  private toggle(id: string, boxes: Box[]): void {
    const root = this.host.doc?.sheets[0].rootTopic;
    const t = root ? findTopic(root, id) : null;
    if (!t) return;
    const on = !(this.active.has(id) && displayOf(t).open);
    if (on && !this.inPlaceOpen()) {
      const children = boxes.filter(b => b.depth === 1 && !b.floating && !b.sum);
      this.right = children.length ? children.filter(b => b.side === 1).length : null;
    }
    this.hidden.delete(id);
    this.host.finishEditing?.(true);
    // A new board has a lane for every Node under it (Lanes All). A board saved before that stays Auto, and so do
    // the ones that are closed and opened again with their choice still in the file.
    this.host.change(() => ((on ? openBoard(t) : closeBoard(t)) ? id : null), false, true);
    if (!on) this.forget(id);
  }

  /** Is a board drawn in place of a branch (view boxes float beside the tree, so they change nothing in it)? */
  private inPlaceOpen(): boolean {
    return [...this.active.keys()].some(frame => isInPlace(this.active, frame));
  }

  // One display choice of a board, as one undo step. The selection stays as it is.
  private show(frame: string, change: Partial<Display>): void {
    this.host.finishEditing?.(true);
    const was = this.fx.corner(frame);
    const write = (): string | null => {
      const root = this.host.doc?.sheets[0].rootTopic;
      const t = root ? findTopic(root, frame) : null;
      return t && setFrameDisplay(t, change) ? frame : null;
    };
    // (Folding a lane or a done list is what a look-only screen may do; the other choices are the board's own.)
    if (Object.keys(change).every((k) => k === 'folded' || k === 'doneOpen')) this.host.fold(write, true);
    else this.host.change(write, false, true);
    // A board that got taller or shorter keeps its corner, like a note box.
    if (was) this.fx.pin(frame, was.x, was.y);
  }

  // Would [card] be a lane, not a direct task, under its board's Node? (Lanes None: never.)
  private becomesLane(card: HTMLElement): boolean {
    const grouping = this.board(this.dragFrame)?.display.grouping ?? 'auto';
    if (grouping === 'none') return false;
    const root = this.drawnRoot();
    const id = idOf(card);
    const t = root && id ? findTopic(root, id) : null;
    return !t || isLane(t, grouping === 'all');
  }

  private forget(frame: string): void {
    this.elements.delete(frame);
    this.marked.delete(frame);
    this.built.drop(frame);
    this.kept.drop(frame);
    this.laidOut.delete(frame);
    this.shown.forget(frame);
  }

  // Only visible branches reach measure. A parent board simply masks nested modes.
  panels(): BranchPanels | undefined {
    this.elements.clear();
    this.marked.clear();
    this.shown.clear();
    this.laidOut.clear();
    // The file says which Nodes are boards. A Node that became Reference material (or sits under one) is no board,
    // though the file keeps the choice: unmarking it brings the board back.
    const root = this.host.doc?.sheets[0].rootTopic;
    const open = root ? openFrames(root, this.hidden) : new Map<string, string>();
    this.active = open;
    this.views.read(root);
    this.pins = null;
    this.times = null;
    // The joined read (a copy of the whole map) only when an open board holds a door.
    const doors = !!root && [...open.values()].some((id) => { const t = findTopic(root, id); return !!t && holdsDoor(t); });
    this.join = doors ? this.fx.doors?.()?.of(this.host.doc?.sheets[0]) ?? null : null;
    const frames = new Set(open.keys());
    this.built.keepOnly(frames);
    this.kept.keepOnly(frames);
    if ((!this.active.size && !this.views.anyLost) || !root) {
      this.right = null;
      return;
    }
    if (!this.inPlaceOpen()) this.right = null;
    else if (this.right === null) this.right = this.fx.sides();
    // Something going on in a board: every board is built again, one by one, as it is measured.
    if (this.busy()) this.kept.clear();
    const ready = this.busy() ? null : this.prepare(root, open);
    return {
      right: this.right,
      measure: t => {
        if (this.views.isLost(t.id)) return this.measureLost(t.id);
        if (!this.active.has(t.id)) return;
        const parts = this.partsOf(root, t);
        if (!parts) return;
        this.laidOut.add(t.id);
        // Laid out with the size this device kept (built when drawn), or used again or built now (its cards are known).
        const size = ready?.kept.get(t.id) ?? this.measureOne(parts, ready?.keys.get(t.id));
        // A box's place in the file is its top-left corner: it grows down and right.
        return this.views.has(t.id) ? { ...size, anchor: { w: 0, h: 0 } } : { ...size };
      },
    };
  }

  /** A box beside a branch that has no board to show: what it says. */
  private measureLost(id: string): ReturnType<BranchPanels['measure']> {
    this.laidOut.add(id);
    this.elements.set(id, this.views.lostElement(id)!);
    return { ...this.views.lostSize, anchor: { w: 0, h: 0 } };
  }

  /** The board drawn for Node [frame]: it and the Node it shows. */
  private partsOf(root: RawTopic, frame: RawTopic): Parts | null {
    const id = this.active.get(frame.id);
    const source = id === undefined ? null : id === frame.id ? frame : findTopic(root, id);
    return source && { frame, source };
  }

  /**
   * Before the layout asks: the sizes of the boards whose size this device kept, which are not built until they are drawn
   * (G2), unless what is selected is in them (their cards must be known now); the boards that are neither drawn from the
   * same things as last time (Q4) nor kept are built and measured together, in one layout of the page, ready for the layout
   * to use. Only a board the layout asks for tells what it draws (measureOne): one outside the branch shown stays silent.
   */
  private prepare(root: RawTopic, open: Frames): { kept: Map<string, { w: number; h: number }>; keys: Map<string, string[]> } {
    const kept = new Map<string, { w: number; h: number }>(), keysOf = new Map<string, string[]>();
    const selected = this.host.selectedIds;
    let index: TopicIndex | null = null;
    const todo: { t: Parts; keys: string[]; cards: [HTMLElement, string][]; plain: boolean }[] = [];
    for (const at of panelsToMeasure(root, (x) => open.has(x.id))) {
      const t = this.partsOf(root, at);
      if (!t) continue;
      const id = at.id;
      const keys = this.keysOf(t);
      keysOf.set(id, keys);
      if (this.built.holds(id, keys, e => e.source === t.source)) continue;
      const holds = selected.length > 0 && holdsAny(index ??= indexTopics(root), t.source.id, selected);
      // A board drawn through a door shows what other files hold: its size is not kept on the device.
      const through = boardScope(this.join, t.source) !== t.source;
      const size = holds || through ? undefined : this.kept.size(id, keys, t, (was) => was.source === t.source, () => keys.join('\u0000'));
      if (size) kept.set(id, size);
      else todo.push({ t, keys, cards: [], plain: this.untouched(id) && !through });
    }
    for (const { item, el, size, ghost } of this.kept.measureAll(todo, (x) => this.build(x.t, x.cards))) {
      this.built.put(item.t.frame.id, { keys: item.keys, size, el, source: item.t.source, cards: item.cards, ghost });
      // Only a board as a file opens it (nothing opened or folded in it this session) is kept on the device.
      if (item.plain) this.kept.put(() => item.keys.join('\u0000'), size, ghost);
    }
    // Built for measuring: what each draws is told when the layout asks for it.
    for (const x of todo) this.shown.forget(x.t.frame.id);
    return { kept, keys: keysOf };
  }

  /** Has nothing been opened, folded or shown in board [id] this session (a board as a file opens it)? */
  private untouched(id: string): boolean {
    const p = this.preferences.get(id), f = this.phones.get(id);
    return (!p || (p.expanded.size === 0 && p.references.size === 0 && !p.displayOpen)) && (!f || (f.folded.size === 0 && f.doneOpen.size === 0));
  }

  /** A board built by an earlier layout, used again: what it draws is told again (what is selected: by the draw, drawing). */
  private reuse(id: string, hit: BuiltBoard): { w: number; h: number } {
    for (const [, card] of hit.cards) this.shown.add(card, id);
    this.elements.set(id, hit.el);
    this.marked.set(id, hit.cards);
    return hit.size;
  }

  /** Board [t] as the layout asks for it: used again, or built and measured alone. [keys]: found already (prepare). */
  private measureOne(t: Parts, known?: string[]): { w: number; h: number } {
    const id = t.frame.id;
    // Drawn from the same things as last time: the element and its size are used again; only what is selected is told again.
    if (this.busy()) this.built.clear();
    const keys = known ?? this.keysOf(t);
    const hit = this.built.hit(id, keys, e => e.source === t.source);
    if (hit) {
      this.kept.shaped(id, hit.ghost);
      return this.reuse(id, hit);
    }
    const cards: [HTMLElement, string][] = [];
    const [{ el, size, ghost }] = this.kept.measureAll([t], (x) => this.build(x, cards));
    this.elements.set(id, el);
    this.marked.set(id, cards);
    this.kept.shaped(id, ghost);
    if (!this.busy()) this.built.put(id, { keys, size, el, source: t.source, cards, ghost });
    return size;
  }

  /** Does the press at [target] belong to a board (a card, a button)? Not with Ctrl down: that press is the map's. */
  ownsPress(target: EventTarget | null, ctrl: boolean): boolean {
    if (!(target instanceof Element)) return false;
    // A box with no board to show: only its button is its own.
    if (target.closest('.fk-lost')) return !!target.closest('button');
    if (!target.closest('[data-local-board]')) return false;
    // A phone's list scrolls and pans with the map: only its buttons (the ticks, the folds) are its own.
    if (!this.fx.desktop) return !!target.closest('button');
    // The title bar moves the board like any Node: the map takes a press on it, except on its buttons.
    if (target.closest('.fk-bar') && !target.closest('button, input, select, textarea, [contenteditable]')) return false;
    return !ctrl;
  }

  /**
   * A press on a card of a phone's list (not on its tick): the tap that lifts there opens the card's menu. The map asks at the
   * press and runs this at the lift; a finger that moves pans the map as anywhere.
   */
  tapAt(target: EventTarget | null): (() => void) | null {
    if (this.fx.desktop || !(target instanceof Element) || target.closest('button')) return null;
    const row = target.closest<HTMLElement>('.fsp-card[data-task]');
    const id = row?.dataset.task;
    // The small picture of a picture card opens full screen; the rest of the row is its menu (F3b).
    const thumb = target.closest<HTMLImageElement>('.fsp-thumb');
    if (thumb && id && this.shown.has(id)) return () => this.view(id);
    // A card behind a door opens its own file at it (as in the Sprint box).
    if (id && this.shown.has(id) && homeBehind(this.join, id)) return () => { this.openBehind(id); };
    const frame = frameOf(row);
    return row && id && frame !== undefined && this.shown.has(id) ? () => this.fx.openCard(id, frame, this.views.has(frame)) : null;
  }

  /** The boards the last layout measured are the ones drawn (built already, or built when drawn). */
  draws(box: Box): boolean {
    return !!box.panel && this.laidOut.has(box.id);
  }

  /**
   * A board's group holds the element built for it: kept while that element is the same one and still in the frame that
   * was drawn around it (a board built again, or not drawn yet, is drawn).
   */
  keyOf(box: Box): string | null {
    const body = this.elements.get(box.id);
    return body && body.parentElement?.localName === 'foreignObject' ? nameOf(body) : null;
  }

  draw(group: SVGGElement, _rect: SVGRectElement, box: Box): void {
    const frame = group.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
    for (const [key, value] of Object.entries({ x: box.x, y: box.y, width: box.w, height: box.h })) {
      frame.setAttribute(key, String(value));
    }
    // An empty cell opens under a card being carried: the board may grow past its measured size until the drop.
    frame.style.overflow = 'visible';
    group.appendChild(frame);
    // Laid out with the size this device kept and not built yet (willDraw was not told): built and checked now.
    if (!this.elements.has(box.id)) this.willDraw([box.id]);
    const body = this.elements.get(box.id);
    if (body) frame.appendChild(body);
  }

  // ------------------------------------------------------------- input

  /**
   * Everything a board is drawn from, as text: whether this is a desktop or a phone, the Node it shows with all under it (its
   * cards, their words, statuses and Display choices, a Sprint pin), what was opened or folded in it this session, which Sprints
   * are open (a pin is drawn for them), and whether the files of its picture cards are in the vault. What is selected is
   * not in it: a reused board is told that again (a selection is drawn as an outline, which does not change its size).
   */
  private keysOf({ frame, source }: Parts): string[] {
    const desktop = this.fx.desktop;
    // A board that has not been built yet has no choices of its own, which is the same as none made.
    const state = desktop
      ? ((p) => [[...(p?.expanded ?? [])], [...(p?.references ?? [])], p?.displayOpen ?? false])(this.preferences.get(frame.id))
      : ((p) => [[...(p?.folded ?? [])], [...(p?.doneOpen ?? [])]])(this.phones.get(frame.id));
    const sheet = this.host.doc?.sheets[0];
    // A board drawn through a door is built again when a file behind its doors changed.
    const drawn = boardScope(this.join, source);
    const through = drawn === source ? null : this.fx.doors?.()?.generation ?? 0;
    // (A board in place has its Display choices in [source]; a view box has its own.)
    const json = JSON.stringify([desktop, source, state, sheet ? sprintsOf(sheet) : null, through, ...(frame === source ? [] : [frameDisplay(frame)])]);
    // A file that comes, goes or loads later changes what its card shows: the board is built again then.
    const pictures: string[] = [];
    // The time labels as drawn: their words change with the day's year, and red with the time of a Node above the board.
    const times: string[] = [];
    const walk = (t: RawTopic): void => {
      const picture = childPicture(t);
      if (picture) pictures.push(shownKey([picture], this.picturesFor(t)));
      const time = this.timeOf(t.id);
      if (time) times.push(`${t.id}:${time.late ? '!' : ''}${time.text}`);
      for (const c of attached(t)) walk(c);
    };
    walk(drawn);
    return [json, pictures.join('|'), times.join('|')];
  }

  private timeOf(id: string): TimeMark | undefined {
    const sheet = this.join?.sheet ?? this.host.doc?.sheets[0];
    if (!sheet) return undefined;
    return (this.times ??= timeMarks(sheet.rootTopic, dayOf())).get(id);
  }

  /** The pictures as card [t] sees them: from the file it lives in (behind a door that is another one). */
  private picturesFor(t: RawTopic): Pictures {
    const j = this.join, root = this.host.doc?.sheets[0].rootTopic;
    // (A card whose words are in an .md: from there, on this map and behind a door.)
    return this.fx.pictures.of((j ? j.words.get(t.id) : root && titleFile(root, t.id)) ?? homeBehind(j, t.id));
  }

  /** The .md the title of Node [id] is in ([under]: its note and what is under it), as a board drawn through a door reads it; null when that is no .md. */
  mdOf(id: string, under = false): string | null {
    const j = this.join;
    return j && (under ? fileUnder(j, id) : j.words.get(id) ?? null);
  }

  private build({ frame, source: real }: Parts, cards: [HTMLElement, string][]): HTMLElement {
    // A door on the board lists the tasks of its file: drawn from the joined read (LV4e part 2).
    const source = boardScope(this.join, real);
    const id = frame.id, display = frameDisplay(frame);
    if (source === real) this.throughBoards.delete(id);
    else this.throughBoards.add(id);
    const selected = new Set(this.host.selectedIds);
    if (!this.fx.desktop) return this.buildPhone(id, source, display, selected, cards);
    const pins = this.pins ??= pinMap(this.join?.sheet ?? this.host.doc!.sheets[0], this.fx.outsideSprints?.() ?? undefined);
    if (!this.preferences.has(id)) this.preferences.set(id, { expanded: new Map(), references: new Map(), displayOpen: false });
    const root = buildBoard(this.fx.container.ownerDocument, id, source, this.preferences.get(id)!, display, {
      show: change => this.show(id, change),
      act: back => this.act(id, back),
      more: (x, y, fold) => {
        if (fold) this.folds.set(id, fold); else this.folds.delete(id);
        this.openMenu(id, x, y);
      },
      home: () => this.host.send({ do: 'board-open', id: source.id }),
      add: (row, status) => this.add({ frame: id, row, status }),
      auto: nodeId => this.auto(nodeId, id),
      tick: nodeId => this.tick(nodeId, id),
      restore: () => this.restore(source.id),
      pinned: nodeId => pins.has(nodeId),
      time: nodeId => this.timeOf(nodeId),
      pictures: t => this.picturesFor(t),
      card: (el, t) => {
        this.shown.add(t.id, id);
        el.dataset.selected = String(selected.has(t.id));
        cards.push([el, t.id]);
      },
    });
    root.addEventListener('pointerdown', e => this.press(e, id));
    root.addEventListener('click', e => this.click(e, id));
    return root;
  }

  // A phone's board (Kanban on a phone): one list. Only a tick is handled here; the text of a card is tapAt.
  private buildPhone(id: string, source: RawTopic, display: Display, selected: Set<string>, cards: [HTMLElement, string][]): HTMLElement {
    if (!this.phones.has(id)) this.phones.set(id, { folded: new Set(), doneOpen: new Set() });
    const root = buildPhoneBoard(this.fx.container.ownerDocument, id, source, this.phones.get(id)!, display, {
      card: (el, t) => {
        this.shown.add(t.id, id);
        el.dataset.selected = String(selected.has(t.id));
        cards.push([el, t.id]);
      },
      redraw: () => this.fx.redraw(),
      home: () => this.host.send({ do: 'board-open', id: source.id }),
      pictures: t => this.picturesFor(t),
      time: nodeId => this.timeOf(nodeId),
    });
    root.addEventListener('click', e => {
      const tick = (e.target as Element).closest<HTMLElement>('.fsp-tick');
      if (tick?.dataset.tick) this.tick(tick.dataset.tick, id);
    });
    return root;
  }

  // Back to Auto from a card's Manual mark: the status comes from the card's tasks again, as one undo step.
  private auto(id: string, frame: string): void {
    const j = this.through(id);
    if (j) return this.inFiles(j, this.boardOf(id, frame), (sh) => { const t = findTopic(sh.rootTopic, id); if (t) setManual(t, null); }, `${this.named(id)} → Auto`);
    this.host.finishEditing?.(true);
    this.host.change(() => {
      const root = this.host.doc?.sheets[0].rootTopic;
      const t = root ? findTopic(root, id) : null;
      return t && setManual(t, null) ? id : null;
    });
  }

  // The statuses whose lines are gone from the note's text come back as cards, as one undo step.
  private restore(id: string): void {
    this.host.finishEditing?.(true);
    this.host.change(() => {
      const sheet = this.host.doc?.sheets[0];
      return sheet ? restoreKept(sheet, id)[0] ?? null : null;
    });
  }

  /** Runs [change] (one undo step); the board [frame] keeps the top-left corner it had, whatever the change does to its height. */
  private keeping(frame: string | undefined, change: () => void): void {
    const was = frame ? this.fx.corner(frame) : null;
    change();
    if (frame && was) this.fx.pin(frame, was.x, was.y);
  }

  /** Board [frame] when it draws [id] as a card or a subtask (not as a lane), else undefined. */
  private boardOf(id: string, frame: string): string | undefined {
    return this.cardEl(id, frame) ? frame : undefined;
  }

  /** What the boards show: this file's joined read when one is (a door's tasks hang under it), else the file. Only read. */
  private drawnRoot(): RawTopic | undefined {
    return this.join?.sheet.rootTopic ?? this.host.doc?.sheets[0].rootTopic;
  }

  /**
   * The joined read when a change that reaches Nodes [ids] (a card, the row or card it goes to) touches one that lives in
   * a file behind a door: that change is written to the files its Nodes live in. Null: this file's own change, as before.
   */
  private through(...ids: (string | null | undefined)[]): Joined | null {
    const j = this.join;
    return j && this.fx.writes?.() && ids.some((id) => behindDoor(j, id)) ? j : null;
  }

  /**
   * The joined read when card [id] of board [frame] (drawn from it) is a door with its file joined, or has one somewhere
   * under it: its status rolls up through that door, and a move that sets its status by hand must compare with what the board shows,
   * so the move is made on the joined read too. Else null: this file's own move, at once, as before.
   */
  private drawnThrough(frame: string, id: string): Joined | null {
    const j = this.join, real = this.host.doc ? findTopic(this.host.doc.sheets[0].rootTopic, id) : null;
    return j && real && this.fx.writes?.() && this.throughBoards.has(frame) && (this.joinedDoor(id) || rollsThroughDoor(j, real)) ? j : null;
  }

  /**
   * [edit] on a copy of the joined read [j], written to the files its Nodes live in (src/doorwrite.ts: one undo step in
   * each file, Undo on the notice; a move from one file to another is refused, with a notice). [what] names it for the
   * notice. Board [frame] keeps its top-left corner.
   */
  private inFiles(j: Joined, frame: string | undefined, edit: (sheet: RawSheet) => unknown, what: string | (() => string), after?: () => void): void {
    const writes = this.fx.writes?.();
    if (!writes) return;
    // What is being typed goes in first; the joined read is then taken when the write runs, as the map and the files are
    // then (the one of the last layout may be older, and a write before it may still be waiting).
    this.host.finishEditing?.(true);
    const was = frame ? this.fx.corner(frame) : null;
    void writes.write(() => this.fx.doors?.()?.of(this.host.doc?.sheets[0]) ?? null, edit, what).then((ok) => { if (ok && frame && was) this.fx.pin(frame, was.x, was.y); if (ok) after?.(); });
  }

  /** The file a card made under Node [id] is written to, when that is one behind a door; undefined: this file. */
  private landsIn(id: string | null): string | undefined {
    const j = this.through(id);
    return j && id !== null ? j.home.get(id) : undefined;
  }

  /** "Dr J" (its first line), as a notice names a Node. */
  private named(id: string): string {
    const t = findTopic(this.drawnRoot() ?? { id: '', title: '' }, id);
    return `"${plainTitle(t?.title ?? '').split('\n')[0].trim() || 'Untitled'}"`;
  }

  /**
   * Is Node [id] a door of this file whose file is joined (its lane or card lists that file's tasks)? What is put there
   * from here would sit under the door in this file among that file's tasks: it is refused (doorIn says so).
   */
  private joinedDoor(id: string | null | undefined, source?: string): boolean {
    // A board's own row (DIRECT) is the Node it shows ([source]): on a board that is itself a door, it is that door.
    const node = id === DIRECT ? source : id;
    return !!node && !!this.join?.doors.some((d) => d.door === node && d.state === 'joined');
  }

  /** Refuses putting something into door [id]: its tasks are changed in its own file. Always true (refused). */
  private doorIn(id: string, source?: string): true {
    if (id === DIRECT && source) id = source;
    const path = this.join?.doors.find((d) => d.door === id)?.path;
    this.fx.notice?.(`Forma: ${this.named(id)} is a door: add or move its tasks in ${path ? fileLabel(path) : 'its file'} itself.`);
    return true;
  }

  /** Node [id] lives in a file behind a door: that file opens at it. False when it lives here. */
  private openBehind(id: string): boolean {
    const path = homeBehind(this.join, id);
    if (!path) return false;
    this.host.finishEditing?.(true);
    this.fx.openIn?.(path, id);
    return true;
  }

  // A click on a subtask's dot: Done, or back to Backlog. One undo step, and the selection stays as it is.
  private tick(id: string, frame: string): void {
    // A Node with tasks behind a door (a door on the board) shows their status: it has no dot of its own to tick.
    const shown = this.join ? findTopic(this.join.sheet.rootTopic, id) : null;
    if (shown && !isLeafTask(shown)) return;
    const j = this.through(id);
    if (j) {
      // Done or back to Backlog as the card is when the write runs (a second quick tick undoes the first).
      let to: Status = 'done';
      const named = this.named(id);
      return this.inFiles(j, this.boardOf(id, frame), (sh) => {
        const t = findTopic(sh.rootTopic, id);
        if (!t || !isLeafTask(t)) return;
        to = statusOf(t) === 'done' ? 'backlog' : 'done';
        setStatus(t, to, today());
      }, () => `${named} → ${to === 'done' ? 'Done' : 'Backlog'}`);
    }
    this.host.finishEditing?.(true);
    this.keeping(this.boardOf(id, frame), () => this.host.change(() => {
      const root = this.host.doc?.sheets[0].rootTopic;
      const t = root ? findTopic(root, id) : null;
      if (!t || !isLeafTask(t)) return null;
      // (A door that is a leaf here takes it by hand too: setStatusFollowingTasks, LV4e part 2.)
      return setStatusFollowingTasks(t, statusOf(t) === 'done' ? 'backlog' : 'done', today()) ? id : null;
    }, false, true));
  }

  // The map ignores a plain left press inside a board. Selection changes in place, so the pressed
  // card survives for a drag or a second click.
  private press(e: PointerEvent, frame: string): void {
    // A press may start a drag, a resize or an editor on this board: its next layout builds it again.
    this.built.drop(frame);
    this.dragged = false;
    this.pressed = null;
    this.linkOf = linkPress(e);
    this.nestFits.clear();
    const target = e.target as Element;
    // An open editor keeps the focus until the click, which saves it first.
    if (e.button !== 0 || e.ctrlKey || target.closest('button') || this.host.typing) return;
    // (A look-only screen picks a card here and nothing more: no corner is pulled, nothing is carried.)
    const corner = target.closest<HTMLElement>('.fk-resize, .fk-edge');
    if (corner && this.host.viewOnly) return;
    if (corner) return this.resizeDrag(e, frame, corner.closest<HTMLElement>('.fk-board')!, axisOf(corner));
    const laneEl = target.closest<HTMLElement>(LANE);
    if (laneEl && !e.shiftKey && !this.host.viewOnly) return this.laneDrag(e, frame, laneEl.dataset.laneTitle!);
    const id = idOf(target);
    if (!id) return;
    this.pressed = id;
    const cards = this.host.selectedIds.filter(x => this.shown.has(x));
    if (e.shiftKey) this.host.selectedIds = toggle(cards, id, true);
    else this.host.selected = id;
    this.drawing(this.host.selectedIds);
    this.fx.container.focus({ preventScroll: true });
    // A card is carried, and so is a subtask (out of its card, B1). Shift only selects.
    const card = target.closest<HTMLElement>(CARD)!;
    if (e.shiftKey || this.host.viewOnly) return;
    if (card.dataset.sub && e.pointerType === 'touch') return this.holdSub(e, frame, card);
    this.dragFrame = frame;
    this.dragSub = !!card.dataset.sub;
    this.drag.start(e, card);
  }

  // A finger lifts a subtask out of its card only after a hold (board/drag.ts holdToLift), as on the map: a swipe over
  // a card's list never pulls a subtask out.
  private holdSub(down: PointerEvent, frame: string, card: HTMLElement): void {
    this.stopHold?.();
    const stop = holdToLift(down, this.fx.container.ownerDocument, () => {
      this.stopHold = null;
      if (!card.isConnected) return;
      this.dragFrame = frame;
      this.dragSub = true;
      this.drag.start(down, card);
    });
    this.stopHold = () => { stop(); this.stopHold = null; };
  }

  // The corner dragged: the board's width and height, in the map's own px. The board follows the mouse at once (it may
  // grow past its frame until the drop); the file is written once, as one undo step. Escape puts it back. A height at
  // or under what the cards need is automatic again.
  // An edge changes one of the two (the right edge the width, the bottom edge the height); the other stays as it is.
  private resizeDrag(down: PointerEvent, frame: string, el: HTMLElement, axis: 'both' | 'x' | 'y'): void {
    const lanes = el.classList.contains('fk-grouped') && !el.classList.contains('fk-top');
    this.stopLaneDrag?.();
    this.stopLaneDrag = dragCorner(down, el, {
      axis,
      width: clampBoardWidth,
      wasSized: el.classList.contains('fk-sized'),
      sized: on => el.classList.toggle('fk-sized', on),
      widthChanged: width => { if (lanes) el.style.setProperty('--fk-lane', laneWidth(width)); },
      done: size => this.show(frame, axis === 'x' ? { width: size.width } : axis === 'y' ? { height: size.height } : size),
      stopped: () => { this.stopLaneDrag = null; },
    });
  }

  // A lane title dragged up or down: the lane Node moves among its siblings, so the map order follows. One undo step.
  // Nothing happens to the file until the drop; Escape or a drop outside the rows puts it back.
  private laneDrag(down: PointerEvent, frame: string, lane: string): void {
    const doc = this.fx.container.ownerDocument;
    let over: { id: string; after: boolean } | null = null, moving = false;
    // The lane carried over the map, outside every board: let go there and it is a board of its own (drag-out).
    let out: { x: number; y: number } | null = null, ghost: HTMLElement | undefined;
    const mark = (el: HTMLElement | null, after = false): void => {
      doc.querySelectorAll('.fk-lane-target').forEach(x => x.classList.remove('fk-lane-target'));
      if (!el) return;
      el.classList.add('fk-lane-target');
      el.dataset.after = String(after);
    };
    const move = (e: PointerEvent): void => {
      if (!moving && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 6) return;
      moving = true;
      if (!ghost) {
        ghost = doc.createElement('div');
        ghost.className = 'fk-ghost';
        ghost.textContent = doc.querySelector('[data-lane-title="' + lane + '"]')?.textContent ?? '';
        this.fx.container.appendChild(ghost);
      }
      ghost.style.transform = 'translate(' + (e.clientX + 12) + 'px,' + (e.clientY + 12) + 'px)';
      const hit = doc.elementFromPoint(e.clientX, e.clientY);
      const row = hit?.closest<HTMLElement>('[data-row]');
      const id = row?.dataset.row;
      if (!row || !id || id === DIRECT || id === lane || frameOf(row) !== frame) {
        over = null;
        out = hit && !hit.closest('[data-local-board],[data-local-gantt],[data-sprint-box]') && this.landing(hit, frame) !== undefined ? { x: e.clientX, y: e.clientY } : null;
        ghost.classList.toggle('fk-ghost-out', out !== null);
        return mark(null);
      }
      out = null;
      ghost.classList.remove('fk-ghost-out');
      const r = row.getBoundingClientRect();
      over = { id, after: e.clientY > r.top + r.height / 2 };
      mark(row, over.after);
    };
    const stop = (): void => {
      doc.removeEventListener('pointermove', move);
      doc.removeEventListener('pointerup', up);
      doc.removeEventListener('pointercancel', cancel);
      doc.removeEventListener('keydown', key, true);
      doc.defaultView?.removeEventListener('blur', cancel);
      this.stopLaneDrag = null;
      ghost?.remove();
      mark(null);
    };
    const cancel = (): void => {
      if (moving) this.dragged = true;
      over = null;
      out = null;
      moving = false;
      stop();
    };
    const up = (): void => {
      stop();
      if (!moving) return;
      this.dragged = true;
      const hit = over, leaving = out;
      if (leaving) return this.laneOut(frame, lane, leaving.x, leaving.y);
      if (hit) {
        const j = this.through(lane, hit.id);
        if (j) return this.inFiles(j, frame, (sh) => reorderLane(sh.rootTopic, this.sourceOf(frame), lane, hit.id, hit.after, this.board(frame)?.display), `${this.named(lane)} moved`);
        this.host.finishEditing?.(true);
        this.host.change(() => {
          const b = this.board(frame);
          return b && reorderLane(b.root, b.source.id, lane, hit.id, hit.after, b.display);
        }, false, true);
      }
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      cancel();
    };
    this.stopLaneDrag?.();
    this.stopLaneDrag = cancel;
    doc.addEventListener('pointercancel', cancel);
    doc.defaultView?.addEventListener('blur', cancel);
    doc.addEventListener('pointermove', move);
    doc.addEventListener('pointerup', up);
    doc.addEventListener('keydown', key, true);
  }

  private click(e: MouseEvent, frame: string): void {
    const target = e.target as Element;
    if (target.closest('button')) return;
    const handle = target.closest<HTMLElement>('.fk-resize, .fk-edge');
    if (handle) {
      // A double click on the corner is the automatic size again; on an edge, the automatic width or height.
      const axis = axisOf(handle);
      if (e.detail > 1) this.show(frame, axis === 'x' ? { width: null } : axis === 'y' ? { height: null } : { width: null, height: null });
      return;
    }
    if (this.dragged) {
      this.dragged = false;
      return;
    }
    const id = idOf(target);
    // A press that slid off its card is neither a click on the card nor on the board.
    if (this.pressed && id !== this.pressed) return this.fx.redraw();
    const typed = this.host.typing;
    this.host.finishEditing?.(true);
    // A link in a card's title opens, as one in a Node's title does; the second click of a double click does neither.
    const link = this.linkOf?.(e) ?? null;
    this.linkOf = null;
    if (link !== null) {
      this.fx.redraw();
      if (e.detail <= 1) this.fx.openLink(link, false, id);
      return;
    }
    if (!id || !(findTopic(this.host.doc!.sheets[0].rootTopic, id) || behindDoor(this.join, id))) return this.act(frame, false);
    if (typed) this.host.selected = id;
    this.fx.redraw();
    if (e.detail > 1 && this.host.selectedIds.length === 1) this.edit(id);
  }

  private move(id: string, to: Destination): void {
    const frame = this.dragFrame;
    const b = this.board(frame);
    if (!b) return;
    const { root, display } = b, source = b.source.id;
    // A card of a row changes column, order or row; a subtask let go in a cell leaves its card and is a card there (B1).
    const sub = this.dragSub;
    // A card of this file into a door's lane would sit under the door here, among its file's tasks.
    const lane = to.lane === DIRECT ? source : to.lane;
    // (A card of its own under the door here, at any depth, stays in this file: it may change column.)
    const door = lane ? findTopic(root, lane) : null;
    const under = !!door && id !== lane && findTopic(door, id) !== null;
    if (!behindDoor(this.join, id) && this.joinedDoor(lane) && !under) { this.doorIn(lane); return; }
    // A card behind a door (or a row or place there): written to the files the Nodes live in (LV4e part 2).
    const j = this.through(id, to.lane, to.before) ?? this.drawnThrough(frame, id);
    if (j) {
      return this.inFiles(j, frame, (sh) => sub ? subtaskToCard(sh.rootTopic, source, display.grouping, id, to.lane, to.status, to.before, display.subtasks)
        : moveObjectCard(sh.rootTopic, source, display.grouping, id, to.lane, to.status, to.before, display.subtasks), `${this.named(id)} moved`);
    }
    // A move that makes the board taller or shorter keeps its top-left corner, like a display choice does.
    const was = this.fx.corner(frame);
    let moved = false;
    this.host.change(() => {
      const next = sub ? subtaskToCard(root, source, display.grouping, id, to.lane, to.status, to.before, display.subtasks)
        : moveObjectCard(root, source, display.grouping, id, to.lane, to.status, to.before, display.subtasks);
      moved = next !== null && next !== undefined;
      return next;
    });
    if (moved && was) this.fx.pin(frame, was.x, was.y);
  }

  /**
   * The card under [at] that the carried [source] could become a subtask of (B2): the innermost card or subtask of the
   * same board, with the pointer off its top and bottom edges (up to 10 px each, where a drop puts the card before or
   * after it).
   */
  private nestTarget(source: HTMLElement, at: Element, y: number): HTMLElement | null {
    // Judged on what the board shows (a card behind a door too); the drop itself is checked where it is written.
    const root = this.drawnRoot();
    const from = idOf(source);
    const display = this.board(this.dragFrame)?.display;
    // A card that lists no subtasks (the Subtasks field off) would hide what is let go on it.
    if (!root || !from || !display || (display.subtasks === 'inside' && !fieldShown(display, 'subtasks'))) return null;
    // The innermost card under the pointer that takes it, going outwards: past a card that cannot (a picture, a file,
    // reference material) and past the before/after band at a card's top and bottom edge. Over the carried card itself
    // or the card it is in, nothing lights (that is its own place), and nothing outside either.
    const parent = parentOf(root, from)?.parent.id;
    for (let card = at.closest<HTMLElement>(CARD); card; card = card.parentElement?.closest<HTMLElement>(CARD) ?? null) {
      const id = idOf(card);
      if (!id || frameOf(card) !== this.dragFrame || id === from || id === parent || source.contains(card)) return null;
      const r = card.getBoundingClientRect();
      const edge = Math.min(r.height / 4, 10);
      if (y < r.top + edge || y > r.bottom - edge) continue;
      // Asked on every move: the answer is kept for the rest of this drag.
      const key = from + '|' + id;
      let fits = this.nestFits.get(key);
      if (fits === undefined) {
        fits = canNestCard(root, this.sourceOf(this.dragFrame), from, id, display.grouping);
        this.nestFits.set(key, fits);
      }
      if (fits) return card;
    }
    return null;
  }

  /** Card or subtask [id] let go on card [onto] after resting there: its subtask now, as one undo step; the board keeps its corner. */
  private nest(id: string, onto: string): void {
    const frame = this.dragFrame;
    const b = this.board(frame);
    if (!b) return;
    const { root, display: { grouping } } = b, source = b.source.id;
    if (this.joinedDoor(onto)) { this.doorIn(onto); return; }
    const j = this.through(id, onto) ?? this.drawnThrough(frame, onto);
    if (j) {
      // The card it goes into is drawn open, so the new subtask shows.
      this.preferences.get(frame)?.expanded.set(onto, true);
      return this.inFiles(j, frame, (sh) => nestCard(sh.rootTopic, source, id, onto, grouping), `${this.named(id)} moved into ${this.named(onto)}`);
    }
    this.intoCard(frame, onto, () => nestCard(root, source, id, onto, grouping));
  }

  /**
   * Something let go on card [onto] of board [frame] goes into it ([write], one undo step; [keepSelection] as for
   * ViewHost.change): the card is drawn open so the new subtask shows, and the board keeps its corner.
   */
  private intoCard(frame: string, onto: string, write: () => string | null, keepSelection = false): void {
    if (!this.active.has(frame)) return;
    const was = this.fx.corner(frame);
    let moved = false;
    const expanded = this.preferences.get(frame)?.expanded;
    const open = expanded?.get(onto);
    // The card it goes into is drawn open, so the new subtask shows (a subtask's own list starts folded). Set before the
    // change, which draws the board; put back if nothing moved.
    expanded?.set(onto, true);
    this.host.change(() => { const next = write(); moved = next !== null; return next; }, false, keepSelection);
    if (!moved) {
      if (open === undefined) expanded?.delete(onto);
      else expanded?.set(onto, open);
    }
    if (moved && was) this.fx.pin(frame, was.x, was.y);
  }

  /**
   * Where a card let go over [hit] lands off its board: null for the empty map, a Node's id to go under it, or
   * undefined when it does not leave (its own or another board, a Gantt, a Sprint box, a note box, anything that is not the
   * map's own picture, such as a toolbar icon). Nothing leaves a view box: its Nodes are on the map already.
   */
  private landing(hit: Element, frame = this.dragFrame): string | null | undefined {
    const map = this.elements.get(frame)?.closest('svg');
    const root = this.host.doc?.sheets[0].rootTopic;
    if (!map || !root || !isInPlace(this.active, frame) || hit.closest('svg') !== map || hit.closest('[data-local-board],[data-local-gantt],[data-sprint-box]')) return undefined;
    const id = hit.closest<SVGGElement>('g[data-id]')?.dataset.id;
    if (!id) return null;
    const t = findTopic(root, id);
    if (!t || this.active.has(id) || isNoteAt(root, id) || isViewBox(t)) return undefined;
    return id;
  }

  /**
   * A card let go on the map at client point ([x], [y]) becomes a plain Node there (floating, or under the Node it
   * was let go on), with its id, status, note and own tasks (owner's answer 2026-12-14). One undo step; the board
   * keeps its top-left corner.
   */
  private dragOut(id: string, x: number, y: number): void {
    const frame = this.dragFrame;
    const root = this.host.doc?.sheets[0].rootTopic;
    const hit = this.fx.container.ownerDocument.elementFromPoint(x, y);
    const land = hit ? this.landing(hit) : undefined;
    if (!root || !this.active.has(frame) || land === undefined) return;
    const source = this.sourceOf(frame);
    const at = this.fx.world(x, y);
    // A card behind a door cannot leave its file this way: the write refuses it and says so (Move to its own file, Bring back).
    const j = this.through(id);
    if (j) return this.inFiles(j, frame, (sh) => dragOutCard(sh.rootTopic, source, id, at, land), `${this.named(id)} moved`);
    const was = this.fx.corner(frame);
    let moved = false;
    // The change selects the new Node (only it: other selected cards stay where they are) and draws the map.
    this.host.change(() => { const next = dragOutCard(root, source, id, at, land); moved = next !== null; return next; });
    if (moved && was) this.fx.pin(frame, was.x, was.y);
  }

  /**
   * Lane [lane] let go on the map at client point ([x], [y]) becomes a board of its own there (floating, or under the
   * Node it was let go on), with its cards and their subtasks (owner's answer 2026-12-15). One undo step; the board it
   * left keeps its top-left corner.
   */
  private laneOut(frame: string, lane: string, x: number, y: number): void {
    const b = this.board(frame);
    const hit = this.fx.container.ownerDocument.elementFromPoint(x, y);
    const land = hit ? this.landing(hit, frame) : undefined;
    if (!b || land === undefined) return;
    const { root, display } = b, source = b.source.id;
    // A door's lane holds its file's tasks: taken out, they would leave that file (refused, as a move between files is).
    if (this.joinedDoor(lane)) { this.doorIn(lane); return; }
    const at = this.fx.world(x, y);
    const j = this.through(lane);
    if (j) return this.inFiles(j, frame, (sh) => dragOutLane(sh.rootTopic, source, lane, at, land, display), `${this.named(lane)} moved`);
    const was = this.fx.corner(frame);
    let moved = false;
    this.host.finishEditing?.(true);
    this.host.change(() => { const next = dragOutLane(root, source, lane, at, land, display); moved = next !== null; return next; });
    if (moved && was) this.fx.pin(frame, was.x, was.y);
  }

  /** Card [id] let go on a Sprint box at client point ([x], [y]): pinned there; its board keeps its top-left corner (the status may move the card). */
  private toSprint(id: string, x: number, y: number): void {
    const frame = this.dragFrame;
    const was = this.fx.corner(frame);
    if (this.fx.sprint(id, x, y, true) && was) this.fx.pin(frame, was.x, was.y);
  }

  /**
   * A map drag of the Nodes [ids] over client point ([x], [y]) (drag-in): the board cell they would land in, marked
   * as a card drag marks it; null over a board where they cannot land (its title bar, a refused row); undefined when
   * the point is on no board, so the map's own drop rules apply.
   */
  dropAt(ids: string[], x: number, y: number): BoardDrop | null | undefined {
    this.clearDropMarks();
    this.restPoint = { x, y };
    const hit = this.fx.container.ownerDocument.elementFromPoint(x, y);
    const frame = frameOf(hit);
    const root = this.host.doc?.sheets[0].rootTopic;
    // Off every board, or over the faded original of a board that is itself being dragged: the map's own rules.
    if (!hit || frame === undefined || (root && ids.some(id => { const d = findTopic(root, id); return !!d && !!findTopic(d, frame); }))) {
      this.rest(null, hit, x, y);
      return undefined;
    }
    const lane = this.laneDropAt(ids, hit, frame, y);
    // Resting on a card (K1): once it lights up, the Nodes let go there are its subtasks.
    const resting = lane === undefined ? this.cardDropAt(ids, hit, frame, y) : null;
    const lit = this.rest(resting, hit, x, y);
    if (lane !== undefined) return lane;
    if (lit) return this.restDrop = { frame, row: '', status: 'backlog', before: null, onto: lit };
    const cell = this.cellDropAt(ids, hit, frame, y);
    // While a rest runs the drag holds this drop, which the light makes one onto the card; over no cell that takes the
    // Nodes it is a drop that does nothing until then.
    this.restDrop = resting ? cell ?? { frame, row: '', status: 'backlog', before: null, wait: true } : null;
    return this.restDrop ?? cell;
  }

  /** The cell of board [frame] under [hit] that map Nodes [ids] would land in, marked; null where they cannot land. */
  private cellDropAt(ids: string[], hit: Element, frame: string, y: number): BoardDrop | null {
    const b = this.board(frame);
    const cell = hit.closest<HTMLElement>('[data-column]');
    const row = cell?.closest<HTMLElement>('[data-row]')?.dataset.row;
    if (!b || !cell || row === undefined || frameOf(cell) !== frame) return null;
    const { root, display } = b, source = b.source.id;
    // Not into a door's lane, nor a lane behind a door: that would move them from one file into another (LV4e part 2).
    if (this.joinedDoor(row, source) || behindDoor(this.join, row)) return null;
    // A Note Box comes in too, as the one card its text makes. The answer is kept for the rest of this drag: judging
    // a note means converting a copy of the file.
    const key = ids.join(',') + '|' + frame + '|' + row;
    const fits = this.dropFits.get(key) ?? canDropIntoBoard(root, source, display.grouping, ids, row, display.subtasks, true, this.within(frame));
    this.dropFits.set(key, fits);
    if (!fits) return null;
    const before = markCell(cell, y, MARKS);
    return { frame, row, status: cell.dataset.column as Status, before };
  }

  /**
   * The card under [hit] that the map Nodes [ids] could be let go on (K1): the innermost card or subtask of board
   * [frame] that takes them, going outwards, with the pointer off its top and bottom edges (up to 10 px each, where a
   * drop goes before or after it in its cell). None on a board that would not show them there (Subtasks hidden, or for a
   * Reference Node Hide Reference or Compact cards, which draw no Reference line): what is let go would seem to vanish.
   */
  private cardDropAt(ids: string[], hit: Element, frame: string, y: number): HTMLElement | null {
    const b = this.board(frame);
    if (!b) return null;
    const { root, display } = b, source = b.source.id;
    const hidden = ids.some(id => {
      const n = findTopic(root, id);
      return !!n && (isReference(n) ? display.hideReference || display.compact : display.subtasks === 'inside' && !fieldShown(display, 'subtasks'));
    });
    if (hidden) return null;
    for (let card = hit.closest<HTMLElement>(CARD); card; card = card.parentElement?.closest<HTMLElement>(CARD) ?? null) {
      const id = idOf(card);
      if (!id || frameOf(card) !== frame) return null;
      const r = card.getBoundingClientRect();
      const edge = Math.min(r.height / 4, 10);
      if (y < r.top + edge || y > r.bottom - edge) continue;
      // Not onto a door, nor a card behind one (LV4e part 2).
      if (this.joinedDoor(id) || behindDoor(this.join, id)) return null;
      // Asked on every move: the answer is kept for the rest of this drag.
      const key = ids.join(',') + '|' + frame + '|onto|' + id;
      const fits = this.dropFits.get(key) ?? canDropOnCard(root, source, display.grouping, ids, id, true, this.within(frame));
      this.dropFits.set(key, fits);
      if (fits) return card;
    }
    return null;
  }

  /**
   * The pointer is at ([x], [y]) over [hit], on card [card] that would take the dragged Nodes (null: none): the rest goes
   * on, and the card lit, if any, is marked again (every dropAt clears the marks). Returns the lit card's id.
   */
  private rest(card: HTMLElement | null, hit: Element | null, x: number, y: number): string | null {
    // The same card in another board is another card to rest on.
    const frame = frameOf(card) ?? (this.mapRest.lit ? frameOf(hit) : undefined);
    if (frame !== undefined && frame !== this.restFrame) {
      this.mapRest.stop();
      this.restFrame = frame;
    }
    const was = this.mapRest.lit;
    const wasEl = was ? this.cardEl(was, this.restFrame) : null;
    const onLit = !!wasEl && !!hit && wasEl.contains(hit) && (!card || wasEl.contains(card));
    const lit = this.mapRest.at(card ? idOf(card) ?? null : null, onLit, x, y);
    const el = lit ? this.cardEl(lit, this.restFrame) : null;
    if (el) this.markLit(el);
    return el ? lit : null;
  }

  /** The rest on card [card] is over: it lights up "Make subtask of …", and the drop the drag holds goes onto it. */
  private lightCard(card: string): boolean {
    const drop = this.restDrop;
    const el = drop ? this.cardEl(card, drop.frame) : null;
    const at = this.fx.container.ownerDocument.elementFromPoint(this.restPoint.x, this.restPoint.y);
    // The board may have been drawn again under a still pointer: the card must still be there, under it.
    if (!drop || !el || !at || !el.contains(at) || frameOf(el) !== drop.frame) return false;
    this.clearDropMarks();
    this.markLit(el);
    drop.onto = card;
    return true;
  }

  /** The page element of board [frame], when it is drawn. */
  private boardEl(frame: string): HTMLElement | null {
    return this.fx.container.querySelector<HTMLElement>(`[data-local-board="${CSS.escape(frame)}"]`);
  }

  /** The card or subtask [id] as board [frame] draws it. */
  private cardEl(id: string, frame: string): HTMLElement | null {
    const sel = CSS.escape(id);
    return this.boardEl(frame)?.querySelector<HTMLElement>(`[data-task="${sel}"], [data-sub="${sel}"]`) ?? null;
  }

  /** Card [el] lit: a drop there makes the dragged Nodes its subtasks (the same light as B2's). */
  private markLit(el: HTMLElement): void {
    el.classList.add(MARKS.prefix + '-onto');
    el.dataset.nest = 'Make subtask of ' + (el.querySelector('.fk-text')?.textContent?.trim() || 'Untitled');
  }

  /**
   * Map Nodes over the lane column of board [frame] (a board dragged back, most often; owner's answer 2026-12-15): the
   * new lane's place, marked as a lane drag marks it, above the lane under the pointer or below it in its lower half (on
   * Direct tasks: after the last lane). Null where they cannot be lanes; undefined off the lane column.
   */
  private laneDropAt(ids: string[], hit: Element, frame: string, y: number): BoardDrop | null | undefined {
    const laneEl = hit.closest<HTMLElement>('.fk-lane');
    const rowEl = laneEl?.closest<HTMLElement>('[data-row]');
    const id = rowEl?.dataset.row;
    if (!laneEl || !rowEl || id === undefined || frameOf(rowEl) !== frame) return undefined;
    const b = this.board(frame);
    // Not into a board that is a door, nor among lanes behind one (LV4e part 2).
    if (!b || this.joinedDoor(b.source.id)) return null;
    const r = laneEl.getBoundingClientRect();
    const after = id === DIRECT || y > r.top + r.height / 2;
    let before: string | null = id === DIRECT ? null : id;
    if (id !== DIRECT && after) {
      const rows = Array.from(rowEl.parentElement?.querySelectorAll<HTMLElement>(':scope > [data-row]') ?? []);
      const next = rows[rows.indexOf(rowEl) + 1]?.dataset.row;
      before = next === undefined || next === DIRECT ? null : next;
    }
    const key = ids.join(',') + '|' + frame + '|lane|' + before;
    const fits = this.dropFits.get(key) ?? canDropAsLanes(b.root, b.source.id, b.display.grouping, ids, before);
    this.dropFits.set(key, fits);
    if (!fits || behindDoor(this.join, before)) return null;
    rowEl.classList.add('fk-lane-target');
    // Direct tasks are drawn last: the line above them is after the last lane.
    rowEl.dataset.after = String(id !== DIRECT && after);
    return { frame, row: '', status: 'backlog', before, lane: true };
  }

  /**
   * The same for free pictures lifted alone (F3b): over a card's middle they go into that card, as its children;
   * over a cell anywhere else they are cards of that cell, as the Nodes of dropAt are. Null over a board where they
   * cannot go; undefined over no board.
   */
  pictureDropAt(ids: string[], x: number, y: number): BoardDrop | null | undefined {
    this.clearDropMarks();
    const hit = this.fx.container.ownerDocument.elementFromPoint(x, y);
    const frame = frameOf(hit);
    if (!hit || frame === undefined) return undefined;
    const b = this.board(frame);
    if (!b) return null;
    const { root, display } = b, source = b.source.id;
    // The innermost card under the pointer that takes pictures, going outwards (a picture inside a card is no target: its card is).
    for (let card = hit.closest<HTMLElement>(CARD); card; card = card.parentElement?.closest<HTMLElement>(CARD) ?? null) {
      const cardId = idOf(card);
      if (!cardId || frameOf(card) !== frame) break;
      if (this.joinedDoor(cardId) || behindDoor(this.join, cardId)) return null;
      const r = card.getBoundingClientRect();
      if (y > r.top + r.height / 4 && y < r.bottom - r.height / 4 && canDropPicturesOnCard(root, source, ids, cardId)) {
        card.classList.add(MARKS.prefix + '-onto');
        return { frame, row: '', status: 'backlog', before: null, onto: cardId };
      }
    }
    const cell = hit.closest<HTMLElement>('[data-column]');
    const row = cell?.closest<HTMLElement>('[data-row]')?.dataset.row;
    if (!cell || row === undefined || frameOf(cell) !== frame || this.joinedDoor(row, source) || behindDoor(this.join, row) || !canDropIntoBoard(root, source, display.grouping, ids, row, display.subtasks)) return null;
    const before = markCell(cell, y, MARKS);
    return { frame, row, status: cell.dataset.column as Status, before };
  }

  /** Lets go of free pictures [ids] on a card or in a cell (F3b): one undo step; the board keeps its top-left corner. */
  pictureDropIn(ids: string[], to: BoardDrop): void {
    this.clearDropMarks();
    const b = this.board(to.frame);
    if (!b) return;
    const { root, display } = b, source = b.source.id;
    const was = this.fx.corner(to.frame);
    let moved = false;
    this.host.change(() => {
      const next = to.onto ? dropPicturesOnCard(root, source, ids, to.onto)
        : dropIntoBoard(root, source, display.grouping, ids, to.row, to.status, to.before, display.subtasks);
      moved = next !== null;
      return next;
    }, false, true);
    if (moved && was) this.fx.pin(to.frame, was.x, was.y);
  }

  /** A map drag ended: its marks go, and what dropAt worked out for it. */
  endDrop(): void {
    this.dropFits.clear();
    this.mapRest.stop();
    this.restDrop = null;
    this.clearDropMarks();
  }

  /** The marks dropAt left, gone. */
  clearDropMarks(): void {
    clearCells(this.fx.container, MARKS.prefix, '[data-local-board]');
    this.fx.container.querySelectorAll<HTMLElement>('[data-local-board] [data-nest]').forEach(x => delete x.dataset.nest);
    this.fx.container.querySelectorAll<HTMLElement>('[data-local-board] .fk-lane-target').forEach(x => { x.classList.remove('fk-lane-target'); delete x.dataset.after; });
  }

  /**
   * Lets go of the map Nodes [ids] on a board cell (drag-in): a Note Box becomes one card first (its text read as a
   * tree). One undo step; the board keeps its top-left corner.
   */
  dropIn(ids: string[], to: BoardDrop): void {
    this.clearDropMarks();
    const b = this.board(to.frame);
    if (!b) return;
    const { root, display } = b, source = b.source.id;
    // Let go on a lit card: its subtasks (K1). Resting on a card that never lit, over no cell: nothing.
    const onto = to.onto;
    if (onto) {
      this.intoCard(to.frame, onto, () => dropNodesOnCard(this.host.doc!.sheets[0], source, display.grouping, ids, onto, this.within(to.frame)), true);
      return;
    }
    if (to.wait) return;
    const was = this.fx.corner(to.frame);
    let moved = false;
    // The dropped Nodes stay selected, as after a map drop (the map drag selected them).
    this.host.change(() => {
      const next = to.lane ? dropAsLanes(root, source, display.grouping, ids, to.before)
        : dropNodesIntoBoard(this.host.doc!.sheets[0], source, display.grouping, ids, to.row, to.status, to.before, display.subtasks, this.within(to.frame));
      moved = next !== null;
      return next;
    }, false, true);
    if (moved && was) this.fx.pin(to.frame, was.x, was.y);
  }

  // ----------------------------------------------------------- editing

  /** Opens the note editor over a card of a visible board. False when [id] is not such a card. */
  edit(id: string): boolean {
    // A phone's list has no card editor: a card is changed through its menu.
    if (!this.fx.desktop || !this.asCard(id)) return false;
    // A card behind a door is written in its own file: it opens there (as in the Sprint box).
    if (this.openBehind(id)) return true;
    // A picture card has no text to write: it opens full screen (F3b).
    if (this.view(id)) return true;
    if (this.host.viewOnly) return false;
    this.host.finishEditing?.(true);
    const frame = this.frameFor(id);
    if (frame !== null) this.write({ frame, id });
    return true;
  }

  /** Add subtask: opens an empty editor for a new child of the card [id]. False when [id] is not a card of a visible board. */
  addChild(id: string): boolean {
    if (this.host.viewOnly) return false;
    if (!this.fx.desktop) return false; // a phone's list has no card editor
    return this.addSubtask(id);
  }

  private addSubtask(id: string): boolean {
    const root = this.drawnRoot();
    if (!this.asCard(id) || childPicture(root ? findTopic(root, id) : null)) return false; // a picture has no subtasks
    if (this.joinedDoor(id)) return this.doorIn(id);
    this.host.finishEditing?.(true);
    const frame = this.frameFor(id);
    if (frame !== null) this.write({ frame, parent: id });
    return true;
  }

  /** Opens the picture of picture card [id] full screen. False when [id] is not a picture card. */
  private view(id: string): boolean {
    const root = this.host.doc?.sheets[0].rootTopic;
    const t = root ? findTopic(root, id) : null, e = childPicture(t);
    if (!e) return false;
    const src = this.fx.pictures.url(e.target), crop = cropOf(t);
    if (src) this.fx.show(src, baseName(e.target), isCropped(crop) ? crop : undefined);
    return true;
  }

  private add(place: { frame: string; row: string; status: Status }): void {
    const source = this.sourceOf(place.frame);
    if (this.joinedDoor(place.row, source)) { this.doorIn(place.row, source); return; }
    // Committing the previous draft rebuilds the cells. The new card is placed again by its ids.
    this.host.finishEditing?.(true);
    this.write(place);
  }

  private anchor(place: Place): HTMLElement | null {
    if ('id' in place || 'parent' in place) return this.cardEl('id' in place ? place.id : place.parent, place.frame);
    const rows = this.boardEl(place.frame)?.querySelectorAll<HTMLElement>('[data-row]');
    return Array.from(rows ?? []).find(el => el.dataset.row === place.row)
      ?.querySelector<HTMLElement>('[data-column="' + place.status + '"] .fk-add') ?? null;
  }

  // The editor floats over the board at the map's zoom (space/cardeditor.ts). A redraw replaces the board, never the
  // editor, and the board takes its new size only when the text is saved.
  private write(place: Place): void {
    const root = this.host.doc?.sheets[0].rootTopic;
    if (!root || this.closeEditor) return;
    const existing = 'id' in place ? findTopic(root, place.id) : null;
    if ('id' in place && !existing) return;
    // The note of a card that shows an .md is in that file, its title is where the card is: they are typed in one text.
    const above = 'id' in place ? undefined : 'parent' in place ? place.parent : place.row === DIRECT ? this.sourceOf(place.frame) : place.row;
    const behind = 'id' in place ? null : this.through(above!);
    const file = 'id' in place ? titleFile(root, place.id) : behind ? fileUnder(behind, above!) : fileWith(root, above!);
    const inner = existing && openOf(existing) ? docOf(existing)!.file : file;
    const text = existing ? noteText(existing) : '', title = existing?.title ?? '';
    const shown = inner === file ? undefined : { note: this.host.movedText(noteOf(existing!), inner, file), back: (note: string) => this.host.movedText(note, file, inner) };
    this.closeEditor = openCardEditor(this.host, this.fx, {
      initial: shown?.note ? `${title}\n${shown.note}` : text,
      anchor: () => this.anchor(place),
      closed: () => { this.closeEditor = null; },
      tokens: cardTokens(this.host, this.fx, 'id' in place ? place.id : null),
      self: 'id' in place ? place.id : undefined,
      under: above,
      lands: this.landsIn('parent' in place ? place.parent : 'row' in place ? (place.row === DIRECT ? this.sourceOf(place.frame) : place.row) : null),
      file,
      save: (text, picked) => {
        const now = this.host.doc?.sheets[0].rootTopic;
        if (!now) return;
        // What was picked from "#tag", "!1" and a time's words goes on the card with its text, in the same undo step.
        let written = null as WrittenTime | null;
        const pick = (r: RawTopic, id: string | null): void => {
          const t = id ? findTopic(r, id) : null;
          if (t) written = applyPicked(r, t, picked);
        };
        const tagged = (id: string | null): string | null => { pick(now, id); return id; };
        // The hour of a time typed here goes into the Daywheel once the card is written.
        const timed = (file?: string): void => this.host.timeWritten(written, file);
        // A new subtask of a card behind a door, or a new card in a row there, is made in that file (LV4e part 2).
        const j = 'parent' in place ? this.through(place.parent) : 'row' in place ? this.through(place.row) : null;
        if (j && 'parent' in place) {
          const file = j.home.get(place.parent);
          return this.inFiles(j, this.boardOf(place.parent, place.frame), (sh) => { const r = sh.rootTopic; pick(r, addSubtask(r, place.parent, text)); }, `Subtask added to ${this.named(place.parent)}`, () => timed(file));
        }
        if (j && 'row' in place) {
          const b = this.board(place.frame);
          if (!b) return;
          const { display } = b, source = b.source.id;
          const file = j.home.get(place.row);
          return this.inFiles(j, place.frame, (sh) => { const r = sh.rootTopic; pick(r, addObjectCard(r, source, display.grouping, place.row, place.status, text, display.subtasks)); }, `Card added to ${this.named(place.row)}`, () => timed(file));
        }
        // A card that gets longer, or a new one, makes the board taller: it keeps its top-left corner.
        if ('id' in place) this.keeping(this.boardOf(place.id, place.frame), () => this.host.change(() => tagged(writeCard(now, place.id, text, shown))));
        else if ('parent' in place) this.keeping(this.boardOf(place.parent, place.frame), () => this.host.change(() => tagged(addSubtask(now, place.parent, text))));
        else {
          const b = this.board(place.frame);
          if (!b) return;
          const { display } = b, source = b.source.id;
          this.keeping(place.frame, () => this.host.change(() => tagged(addObjectCard(now, source, display.grouping, place.row, place.status, text, display.subtasks))));
        }
        timed();
      },
    });
  }
}
