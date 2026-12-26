// The pointers on the map: one finger or the mouse (a tap, a double tap, a pan, a 300 ms hold or a mouse drag that
// lifts a Node or draws a selection box, a border drag), two fingers (pinch and pan), the wheel, the right button and
// its menu, and the mouse hovering over a note. Moved out of view.ts (refactor R7d, docs/design/code-architecture.md).
//
// This tells the gestures apart and says what each one means; it asks the view for the rest through [GesturesSurface].
// It moves the map only by asking the viewport (space/viewport.ts), never writes the document's tree itself (a tap
// changes the selection; a drop is space/nodedrag.ts, a new width space/widthdrag.ts, typing space/editing.ts), reads
// what a press began on through [PressTargets] (the view knows its elements), and has no Obsidian in it. Its timers
// (the hold, the scrolling near an edge) are the surface's, so a test can run them.

import type { Box } from '../layout';
import { foldButton, hitFoldButton, FOLD_R, UNFOLD_R } from '../fold';
import { hiddenMarkAt } from './hidemark';
import { DragGesture, MAP_LONG_PRESS_MS, edgeScroll, wheelAction, RESIZE_TOLERANCE_MOUSE, RESIZE_TOLERANCE_TOUCH } from '../drag';
import { BlankTap, DOUBLE_TAP_MS, isDoubleBlankTap } from '../newnote';
import { toggle, addRange, boxHits, boxMode, boxSelection, spanned, BoxMode } from '../selection';
import { onMark, onMarkTouch } from './notemark';
import { onDoor, onDoorTouch } from './doormark';
import { gripHeight, gripShown, onGrip, onHandle } from './objects/notegeometry';
import type { ViewHost } from '../viewhost';
import type { Editing } from './editing';
import type { NodeDrag } from './nodedrag';
import { type Boundaries, pullCursor } from './boundaries';
import type { Connectors } from './connectors';
import { FRAME } from '../treeframes';
import type { Viewport } from './viewport';
import type { WidthDrag } from './widthdrag';

const TAP_SLOP = 10; // px a finger may move and still count as a tap

interface Point { x: number; y: number }

/** What a press, a wheel or a touch began on, read from the page. */
export interface PressTargets {
  /** A place where text is typed (a title's text box, the note editor or its link box): the map leaves it alone. */
  typing(target: EventTarget | null): boolean;
  /** A text box, which scrolls its own long text with the wheel. */
  textBox(target: EventTarget | null): boolean;
  /**
   * A control of a space object (space/objects/: a card, a button, a corner) that a main-button press, with [ctrl] down
   * or not, began on: the click is the object's own. The rest of an object selects or moves it like a Node.
   */
  inObject(target: EventTarget | null, ctrl: boolean): boolean;
  /** The link (its target) in a drawn note or Node title that the press is on, if any. */
  link(target: EventTarget | null): string | null;
  /** The Node or note whose drawing holds [target] (its id), if any: whose link a press on a link is. */
  owner?(target: EventTarget | null): string | null;
  /** The video or audio card in a drawn note that the press is on, if any. */
  play(target: EventTarget | null): HTMLElement | null;
  /** The box of a PDF's page written in a note or a Node's title, under [target], if any. */
  page?(target: EventTarget | null): HTMLElement | null;
  /**
   * What a tap that lifts where the press began does, when the press is on a space object's own content that is not a
   * control (a card of a phone's Sprint list): the object's action, or null. Asked at the press, because the pointer is
   * taken by the view after it. The tap runs it and does nothing else; a press that moves still pans the map.
   */
  object?(target: EventTarget | null): (() => void) | null;
  /**
   * What a finger that sets off sideways moves where the press began (the time of a Gantt), by map px, instead of the
   * map; or null. Asked at the press.
   */
  swipe?(target: EventTarget | null): ((dx: number) => void) | null;
}

/** What the gestures ask of the view. */
export interface GesturesSurface {
  /** The open document and its selection (viewhost.ts). */
  readonly host: ViewHost;
  /** Where the map is on screen, and the only thing that moves it. */
  readonly viewport: Pick<Viewport, 'tx' | 'ty' | 'scale' | 'toWorld' | 'panBy' | 'zoomAt' | 'pinch' | 'cancelReveal'>;
  /** The page's timers (its window): the hold that lifts a Node, the frames of the scrolling near an edge. */
  readonly timers: {
    setTimeout(f: () => void, ms: number): number;
    clearTimeout(id: number): void;
    requestAnimationFrame(f: () => void): number;
    cancelAnimationFrame(id: number): void;
  };
  /** The time now (ms), for the pause between a right button going up and its menu event. */
  now(): number;
  /** A phone or tablet: no grip on a note, a hold lifts, the first tap on a note only selects it. */
  mobile(): boolean;
  /** The boxes as drawn now. */
  boxes(): readonly Box[];
  /** Where the map's drawing is in the window, and its size. */
  viewRect(): { left: number; top: number; width: number; height: number };
  /** The height of the view (a wheel that scrolls by pages). */
  viewHeight(): number;
  /** The view takes the keys, and keeps pointer [pointerId] until it is up, wherever it goes. */
  capture(pointerId: number): void;
  /** The mouse cursor over the map ('' for the usual one). */
  cursor(css: string): void;
  /** Draws the map and its chrome again. [onlySelection]: only what is selected or hovered changed (I4). */
  render(onlySelection?: boolean): void;
  updateChrome(): void;
  /** Asks the viewport to show the selected note in a moment (reason 'navigate'). */
  revealSoon(): void;
  /** What a press began on. */
  readonly targets: PressTargets;
  /** The phone's ⋮ menu is open, or was a moment ago: map taps belong to the menu. */
  menuBusy(): boolean;
  /** The right-click menu for what is under the pointer of [e]. */
  showMenu(e: MouseEvent): void;
  /** Folds or unfolds what is selected (a tap on a fold button). */
  toggleFold(): void;
  /** The "✓ N" under Node [id] was tapped: what Hide Done or a filter hides right under it shows (space/hidemark.ts). */
  showHidden?(id: string): void;
  /** A link in a note was tapped; [from]: that note. */
  openLink(href: string, newTab: boolean, from: string): void;
  /** A video or audio card in a note was tapped: it plays over the card. */
  play(card: HTMLElement): void;
  /** The phone's note page: is it open, and on which note. */
  readonly notePage: { readonly isOpen: boolean; readonly id: string | null };
  /** Opens note [id] as a page (a phone reads a note there first). */
  openNotePage(id: string): void;
  /** A desktop clicked the page icon of Node [id]: its note window stays open and is typed in (NP4). */
  editNodeNote?(id: string): void;
  /** Opens the file a door leads to (mapview/doors.ts), in this tab; absent where there are no doors. */
  openDoor?(id: string): void;
  /** A free picture (space/objects/): is Node [id] one, and open it full screen. [tappedAgain]: a finger tapped the picture picked in the title of the selected Node [id]; true when that opened it. */
  readonly picture?: { is(id: string): boolean; open(id: string): void; tappedAgain?(id: string): boolean };
  /** PDF pages written in notes and titles: the one pressed is picked, and one is read full screen. */
  readonly pdfPage?: { pick(el: HTMLElement): void; open(el: HTMLElement): void };
  /** Typing on the map (space/editing.ts): which press opens an edit is decided here. */
  readonly editing: Pick<Editing, 'preview' | 'start' | 'newNoteAt'>;
  /** The rectangle of a selection box being dragged (mapview/selectbox.ts), once the view is open. */
  selectBox(): { show(a: Point, b: Point): void; hide(): void } | null;
  /** Nodes lifted and dropped (space/nodedrag.ts). */
  readonly lift: Pick<NodeDrag, 'active' | 'can' | 'start' | 'move' | 'end'>;
  /** A selected Node's border dragged (space/widthdrag.ts). */
  readonly width: Pick<WidthDrag, 'active' | 'edgeAt' | 'start' | 'move' | 'end'>;
  /** The free frames that are wholly in a selection box. Absent: there are none. */
  framesIn?(area: { x: number; y: number; w: number; h: number }): string[];
  /** The boundaries (space/boundaries.ts): touched at their name or edge, never inside. Absent: there are none to touch. */
  readonly boundaries?: Pick<Boundaries, 'pick' | 'selected' | 'at' | 'select' | 'rename' | 'fold' | 'pulling' | 'startPull' | 'movePull' | 'endPull' | 'carry'>;
  /** The lines between things (space/connectors.ts): made from the dot, touched where no Node is. Absent: there are none to touch. */
  readonly connectors?: Pick<Connectors, 'selected' | 'at' | 'select' | 'rename' | 'grabAt' | 'pulling' | 'carrying' | 'pressed' | 'startPull' | 'movePull' | 'endPull' | 'picking' | 'pickAt' | 'hoverPick'>;
}

export class Gestures {
  private pointers = new Map<number, Point>();
  /** Two fingers: where they were when the pinch was last measured from. */
  private pinch: { startDist: number; startScale: number; midX: number; midY: number } | null = null;
  private downAt: { x: number; y: number; t: number } | null = null;
  /** The link in a note that the press began on, if any: a tap on it opens it. */
  private downLink: string | null = null;
  /** The video or audio card (in a note, or in a Node's title) that the press began on, if any: a tap on it plays it. */
  private downPlay: HTMLElement | null = null;
  /** The PDF page in a note or a Node's title that the press began on, if any. */
  private downPage: HTMLElement | null = null;
  /** What a tap does where the press began, when that is a space object's own content (a card of a list), if anything. */
  private downObject: (() => void) | null = null;
  /** What a finger moving sideways moves where the press began, if anything; [on]: it set off sideways and is moving it. */
  private downSwipe: { move: (dx: number) => void; on: boolean } | null = null;
  /** Where the last tap on the map landed (screen), for placing the menu. */
  private tapPoint: Point | null = null;
  /** The last tap on a Node, for a double tap; [link]: it opened a link of the Node's title (desktop). */
  private lastTap: { id: string; t: number; link?: boolean } | null = null;
  /** The Node or note that holds the link or the card the press began on (null: none). */
  private downLinkOwner: string | null = null;
  /** The boundary whose Nodes the press would carry (it began on its name or edge). */
  private downBoundary: string | null = null;
  /** The last tap on a boundary's name, for a double tap (it is typed then). */
  private lastNameTap: { key: string; t: number } | null = null;
  /** The last tap on a connector, for a double tap (its words are typed then). */
  private lastLineTap: { key: string; t: number } | null = null;
  /** The last tap on empty space, to tell a double tap (a new note) from two single ones. */
  private lastBlankTap: BlankTap | null = null;
  /** The one-finger (or mouse) gesture in progress: tap, pan or drag. */
  private press: DragGesture | null = null;
  private holdTimer = 0;
  /**
   * A selection box being dragged (Xmind: a lift on empty canvas). [start]: where it began, on the map;
   * [original]: the selection then; [mode]: how the box combines with it.
   */
  private boxSel: { start: Point; original: string[]; mode: BoxMode } | null = null;
  /** Ctrl / Cmd / Shift as the press began (a box with one of them adds to the selection). */
  private pressKeys = { ctrl: false, meta: false, shift: false };
  /** When a right mouse button last went up: its context menu event follows at once on Windows. */
  private rightUpAt = 0;
  /** Mac Ctrl+click opened the menu on the press; its button-up must not also select or toggle. */
  private ctrlMenuOpened = false;
  /** Last pointer position during a drag (view pixels), for edge scrolling. */
  private dragPointer: Point | null = null;
  private scrollFrame = 0;
  /** The note box under the mouse (its grip and outline show, like OneNote's). */
  private hover: string | null = null;
  /** A gesture was ended by Escape or the menu while the button is still down: the pointer does nothing until it is up. */
  private ended = false;

  /** Where empty space was last tapped, in view pixels (for the blank menu). The paste tool clears it. */
  blankTapAt: Point | null = null;
  /** Xmind's floatingPoint: last tapped empty spot, sheet coords (root centre = 0,0). A paste and a new box go there. */
  floatingPoint: Point | null = null;

  constructor(private readonly view: GesturesSurface) {}

  // ------------------------------------------------------------ what the view reads

  /** Fingers or a mouse button are down on the map. */
  get pressing(): boolean { return this.pointers.size > 0; }
  /** Where the last tap on the map landed (view pixels), for placing the selection menu. */
  get lastTapPoint(): Point | null { return this.tapPoint; }
  /** The note box under the mouse, if any. */
  get hoverId(): string | null { return this.hover; }

  /** The next tap on a Node is a first tap, whatever the last one was (a board was just opened or closed there). */
  forgetTap(): void { this.lastTap = null; }

  /** Something else takes the screen (the Board): what is in progress ends, undone, and nothing is pressed or hovered. */
  leave(): void {
    this.cancelPress();
    this.pointers.clear();
    this.lastTap = null;
    this.lastNameTap = null;
    this.lastLineTap = null;
    this.hover = null;
    this.ended = false;
  }

  /** Another file opens (or none): [leave], and nothing the last file was tapped on is remembered. */
  reset(): void {
    this.leave();
    this.downAt = null;
    this.downLink = null;
    this.downPlay = null;
    this.downPage = null;
    this.downObject = null;
    this.downSwipe = null;
    this.tapPoint = null;
    this.lastBlankTap = null;
    this.blankTapAt = null;
    this.floatingPoint = null;
    this.ctrlMenuOpened = false;
    this.dragPointer = null;
    this.view.timers.cancelAnimationFrame(this.scrollFrame);
  }

  /**
   * Escape: a lifted Node goes back, a dragged border goes back, a selection box goes and the selection it began with
   * returns. Letting go afterwards changes nothing. False when none of these is running.
   */
  escape(): boolean {
    const v = this.view;
    const pulling = !!v.boundaries?.pulling, connecting = !!v.connectors?.pulling;
    if (!v.lift.active && !v.width.active && !this.boxSel && !pulling && !connecting) return false;
    v.timers.clearTimeout(this.holdTimer);
    this.press = null;
    this.downAt = null;
    this.ended = true;
    if (v.lift.active) this.endDrag(false);
    if (v.width.active) v.width.end(false);
    if (pulling) v.boundaries!.endPull(false);
    if (connecting) this.endConnect(false);
    if (this.boxSel) {
      const original = this.boxSel.original;
      this.endBox();
      v.host.selectedIds = original;
      v.render(true);
    }
    return true;
  }

  /** The mouse left the map ([pressed]: a button is down, the map still has the pointer): its hover outline goes. */
  pointerLeave(pressed: boolean): void {
    if (pressed || this.pointers.size > 0 || this.hover === null) return;
    this.hover = null;
    this.view.render(true);
  }

  /** The point of [e] in view pixels. */
  local(e: { clientX: number; clientY: number }): Point {
    const r = this.view.viewRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /** The box at the view point [p], if any. */
  hit(p: Point): Box | null {
    const { x, y } = this.view.viewport.toWorld(p);
    const boxes = this.view.boxes();
    const inside = boxes.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (inside) return inside;
    // A shown note's grip sits just above it.
    const gh = gripHeight(this.view.viewport.scale, this.view.mobile());
    return boxes.find((b) => b.noteLines && this.gripShown(b)
      && x >= b.x && x <= b.x + b.w && y >= b.y - gh && y < b.y) ?? null;
  }

  /** A note's grip shows when it is selected or hovered, never on a phone (see notebox.gripShown). */
  gripShown(b: Box): boolean {
    return !this.view.host.viewOnly && gripShown(b, this.view.host.selected, this.hover, this.view.mobile());
  }

  /** Is the view point [p] on a note's grip? */
  private onGrip(b: Box, p: Point): boolean {
    return onGrip(b, this.view.viewport.toWorld(p).y);
  }

  // ------------------------------------------------------------ the events (the view registers them)

  down(e: PointerEvent): void {
    const v = this.view, host = v.host;
    v.viewport.cancelReveal();
    host.bus.emit('press');
    if (v.targets.typing(e.target)) return;
    // Let an object's own controls receive the click without starting a map drag or edit.
    if (e.button === 0 && v.targets.inObject(e.target, e.ctrlKey)) {
      e.preventDefault();
      return;
    }
    // On the phone, a tap on a menu item can reach the map too; as a tap on
    // empty space it would clear the selection the item acts on.
    if (v.menuBusy()) return;
    v.capture(e.pointerId);
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size === 1) {
      this.ended = false;
      this.ctrlMenuOpened = false; // a new press: a stale flag (lost button-up) never eats this click
      const scale = v.viewport.scale;
      // Connect to… waits for a tap: until then a press only moves the view, whatever it is on.
      if (v.connectors?.picking) {
        this.downAt = { ...p, t: e.timeStamp };
        this.downLink = null;
        this.downPlay = null;
        this.downPage = null;
        this.downObject = null;
        this.downSwipe = null;
        this.press = new DragGesture(null, p, e.pointerType === 'touch', false, true);
        return;
      }
      // A selected topic's side border resizes it, at once (Xmind: quick lifting).
      const sel = v.boxes().find((b) => b.id === host.selected);
      const tol = e.pointerType === 'touch' ? RESIZE_TOLERANCE_TOUCH : RESIZE_TOLERANCE_MOUSE;
      const w = v.viewport.toWorld(p);
      // The fold button sits just outside the edge: on it, it wins.
      const fb = sel ? foldButton(sel, true, scale) : null;
      const onFold = fb !== null && Math.hypot(w.x - fb.cx, w.y - fb.cy) <= (fb.folded ? UNFOLD_R : FOLD_R) * 1.5;
      // On a phone a note's width changes only by its round handle: its edges are too easy to catch by mistake.
      // The handle shows only on a lone selected note that is not being edited; another topic under it wins.
      const handleOnly = v.mobile() && !!sel?.noteLines;
      const handleLive = !!sel && host.selectedIds.length === 1 && v.editing.preview?.id !== sel.id
        && onHandle(sel, w, scale) && [null, sel.id].includes(this.hit(p)?.id ?? null);
      const edge = !sel || host.viewOnly || onFold || !(e.pointerType === 'touch' || e.button === 0) ? null // only the main button resizes
        : handleOnly ? (handleLive ? 'right' : null)
        : v.width.edgeAt(sel, w, tol);
      if (sel && edge) {
        this.downAt = null;
        v.width.start(sel, edge, p);
        return;
      }
      // A selected boundary's round handle: its end follows, at once.
      const finger = e.pointerType === 'touch', main = finger || e.button === 0;
      const over = this.hit(p);
      // The dot under the selected thing, or an end of the selected line: a line follows the pointer, at once. So does the
      // selected line itself, which bends; let go where it was pressed, that was a click on it.
      const grab = main && !e.ctrlKey && !e.metaKey && !e.shiftKey ? v.connectors?.grabAt(w, finger, over) : null;
      if (grab) {
        this.downAt = grab === 'bend' ? { ...p, t: e.timeStamp } : null;
        this.downLink = null;
        this.downPlay = null;
        this.downPage = null;
        this.downObject = null;
        this.downSwipe = null;
        host.finishEditing?.(true);
        v.connectors!.startPull(grab, p, finger);
        return;
      }
      const onBound = main && !host.multiMode && !e.ctrlKey && !e.metaKey && !e.shiftKey ? v.boundaries?.at(w, finger) ?? null : null;
      // (A Node beside it stays as easy to press as ever: there only the drawn circle is the handle.)
      if (onBound?.handle && !host.viewOnly && (!over || Math.hypot(w.x - onBound.handle.x, w.y - onBound.handle.y) <= FRAME.handle)) {
        this.downAt = null;
        v.boundaries!.startPull(onBound.frame, onBound.handle, p, finger);
        return;
      }
      this.downAt = { ...p, t: e.timeStamp };
      this.downLink = v.targets.link(e.target);
      this.downPlay = v.targets.play(e.target);
      this.downPage = v.targets.page?.(e.target) ?? null;
      this.downLinkOwner = this.downLink === null && this.downPlay === null ? null : v.targets.owner?.(e.target) ?? null;
      this.downObject = v.targets.object?.(e.target) ?? null;
      const swipe = v.targets.swipe?.(e.target);
      this.downSwipe = swipe ? { move: swipe, on: false } : null;
      // On a desktop a note moves only by its grip (it drags at once); pressing its middle pans the map, and a
      // click there edits. On a phone or tablet there is no grip: any finger, pen or mouse holds a note anywhere
      // for 300 ms to lift it, as it does a topic.
      const hb = over;
      const byGrip = !!hb && this.gripShown(hb) && this.onGrip(hb, p);
      const phone = v.mobile();
      // Empty space: a left-drag with a mouse, or a 300 ms hold with a finger, draws a selection box; the
      // right and middle mouse buttons only pan.
      const panOnly = e.pointerType !== 'touch' && e.button !== 0;
      // A boundary's name or edge, where no Node is: a mouse carries its Nodes from there. A finger only by the name of the
      // selected one: a finger sliding over a boundary moves the map.
      // (The selected free frame by all of its line: it may have no name. Not from the bracket of a summary: that selects the summary's Node.)
      const byBound = !host.viewOnly && !hb && onBound && !onBound.frame.sum && (finger ? (onBound.part === 'name' || onBound.frame.free) && v.boundaries!.selected?.key === onBound.frame.key : true) ? onBound.frame.key : null;
      this.downBoundary = byBound;
      const touch = (finger || phone) && !byGrip && byBound === null;
      // (A look-only space lifts nothing: a press on a Node or a box moves the view.)
      const lift = host.viewOnly ? null : byBound ?? (hb?.noteLines && !byGrip && !phone ? null : hb?.id ?? null);
      const press = new DragGesture(lift, p, touch, !hb && byBound === null, panOnly);
      this.press = press;
      this.pressKeys = { ctrl: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey };
      v.timers.clearTimeout(this.holdTimer);
      if (press.touch && (press.topicId || press.box)) {
        this.holdTimer = v.timers.setTimeout(() => {
          if (this.press !== press || this.pointers.size !== 1 || !press.hold()) return;
          if (press.topicId) this.startDrag(press.topicId, press.start);
          else this.startBox(press.start);
        }, MAP_LONG_PRESS_MS);
      }
    } else if (this.pointers.size === 2) {
      this.downAt = null; // a pinch is never a tap
      this.cancelPress();
      this.startPinch();
    }
  }

  /** Records where the two fingers on the screen are now; a pinch is measured from here. */
  private startPinch(): void {
    const [a, b] = [...this.pointers.values()];
    this.pinch = {
      startDist: Math.hypot(a.x - b.x, a.y - b.y),
      startScale: this.view.viewport.scale,
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
  }

  move(e: PointerEvent): void {
    const v = this.view;
    const prev = this.pointers.get(e.pointerId);
    if (!prev) {
      if (e.pointerType === 'mouse') this.hoverCursor(this.local(e));
      return;
    }
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    if (this.ended) return; // Escape ended it: the button is still down, but nothing follows
    if (v.width.active && this.pointers.size === 1) {
      v.width.move(p);
      return;
    }
    if (v.boundaries?.pulling && this.pointers.size === 1) {
      v.boundaries.movePull(p);
      return;
    }
    if (v.connectors?.pulling && this.pointers.size === 1) {
      v.connectors.movePull(p);
      if (!v.connectors.carrying) return; // (a press that slips a little; near an edge the map must not run away under it)
      if (!this.dragPointer) this.scrollFrame = v.timers.requestAnimationFrame(() => this.edgeScrollFrame());
      this.dragPointer = { ...p };
      return;
    }
    if (this.pointers.size === 1 && this.press) {
      const mode = this.press.move(p);
      if (mode === 'drag') {
        if (!v.lift.active) this.startDrag(this.press.topicId!, this.press.start);
        this.moveDrag(p);
        return;
      }
      if (mode === 'box') {
        if (!this.boxSel) this.startBox(this.press.start);
        this.moveBox(p);
        return;
      }
      // Holding still on a topic or empty space may become a drag or a box: don't nudge the map yet.
      if (mode === 'pending' && (this.press.topicId || this.press.box)) return;
      if (mode === 'pan' && this.downSwipe && this.swipe(this.downSwipe, this.press.start, prev, p)) return;
    }
    if (this.pointers.size === 1) {
      if (this.downAt && Math.hypot(p.x - this.downAt.x, p.y - this.downAt.y) > TAP_SLOP) {
        this.downAt = null;
      }
      v.viewport.panBy(p.x - prev.x, p.y - prev.y);
    } else if (this.pointers.size === 2 && this.pinch) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      // Two fingers moving together also pan.
      v.viewport.pinch({ x: this.pinch.midX, y: this.pinch.midY }, mid, (this.pinch.startScale * dist) / this.pinch.startDist);
      this.pinch.midX = mid.x;
      this.pinch.midY = mid.y;
    }
  }

  /**
   * The press moves the map or, when it set off sideways on a part that takes that, that part: which one is settled as it
   * starts to move and holds until the finger is up. True when the move was the part's.
   */
  private swipe(s: { move: (dx: number) => void; on: boolean }, start: Point, prev: Point, p: Point): boolean {
    if (!s.on) {
      if (Math.abs(p.x - start.x) <= Math.abs(p.y - start.y)) {
        this.downSwipe = null;
        return false;
      }
      s.on = true;
      this.downAt = null; // not a tap
    }
    s.move((p.x - prev.x) / this.view.viewport.scale);
    return true;
  }

  /** A pointer is up, or (with [cancelled]) was taken away by the system: nothing it began is written. */
  up(e: PointerEvent, cancelled = false): void {
    const v = this.view;
    if (!this.pointers.has(e.pointerId)) return; // its pointerdown was ignored
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    // A third finger came and went: the two left start a new pinch from where they are, not from where they were.
    else if (this.pointers.size === 2) this.startPinch();
    if (this.pointers.size === 0) {
      v.timers.clearTimeout(this.holdTimer);
      const press = this.press;
      this.press = null;
      if (this.ended || this.ctrlMenuOpened) {
        // Escape or the menu ended it while the button was down: nothing is dropped, set or tapped.
        this.ended = false;
        this.ctrlMenuOpened = false;
        this.downAt = null;
        if (v.lift.active) this.endDrag(false);
        if (this.boxSel) this.endBox();
        if (v.width.active) v.width.end(false);
        if (v.boundaries?.pulling) v.boundaries.endPull(false);
        if (v.connectors?.pulling) this.endConnect(false);
        v.updateChrome();
        return;
      }
      if (e.pointerType !== 'touch' && e.button === 2) {
        this.rightUpAt = v.now();
        // A right-click that did not move opens the menu; one that moved panned the map.
        if (!cancelled && !v.mobile() && press?.mode === 'pending') {
          this.downAt = null;
          v.updateChrome();
          v.showMenu(e);
          return;
        }
      }
      if (this.boxSel) {
        this.downAt = null;
        this.endBox();
        return;
      }
      if (v.width.active) {
        this.downAt = null;
        v.width.end(!cancelled);
        return;
      }
      if (v.boundaries?.pulling) {
        this.downAt = null;
        v.boundaries.endPull(!cancelled);
        return;
      }
      if (v.connectors?.pulling) {
        const click = v.connectors.pressed;
        this.endConnect(!cancelled);
        if (!click) { this.downAt = null; return; }
      }
      if (v.lift.active) {
        this.downAt = null;
        this.endDrag(!cancelled);
        return;
      }
    }
    const down = this.downAt;
    this.downAt = null;
    v.updateChrome(); // show the menu again once the fingers lift
    if (cancelled || !down || this.pointers.size > 0) return;
    if (e.pointerType !== 'touch' && e.button > 0) return; // a click of the middle or right button is not a tap
    this.tap(e);
  }

  /** A tap or a click at [e]: select, or edit on the second tap; a fold button, a link, a new note. */
  private tap(e: PointerEvent): void {
    const v = this.view, host = v.host;
    const { tx, ty, scale } = v.viewport;
    // A tap on the "✓ N" under a Node (Hide Done, a filter): what is hidden right there shows.
    if (host.doc && v.showHidden) {
      const q = this.local(e);
      const hid = hiddenMarkAt(v.boxes(), (q.x - tx) / scale, (q.y - ty) / scale, scale, e.pointerType === 'touch');
      if (hid) {
        this.lastTap = null;
        this.blankTapAt = null;
        v.showHidden(hid);
        return;
      }
    }
    // A tap on a fold / unfold button: select that topic and toggle it (Xmind).
    if (host.doc && !host.multiMode) {
      const p = this.local(e);
      const fid = hitFoldButton(v.boxes(), host.selectedIds, scale, (p.x - tx) / scale, (p.y - ty) / scale);
      if (fid) {
        this.lastTap = null;
        this.blankTapAt = null;
        const had = host.selectedIds;
        host.selected = fid;
        v.toggleFold();
        if (v.connectors?.picking) host.selectedIds = had; // (what is being connected stays the selected one)
        v.render();
        return;
      }
    }
    const at = this.local(e);
    this.tapPoint = at;
    if (host.doc && v.connectors?.picking) {
      this.lastTap = null;
      this.lastBlankTap = null;
      this.blankTapAt = null;
      v.connectors.pickAt(at, e.pointerType === 'touch');
      return;
    }
    const act = this.downObject;
    this.downObject = null;
    if (act && host.doc) {
      // A card of an object: the object takes the tap, and nothing else happens (no selection, no edit).
      this.lastTap = null;
      this.blankTapAt = null;
      this.lastBlankTap = null;
      act();
      return;
    }
    const box = this.hit(this.local(e));
    const now = e.timeStamp;
    // A free frame's name or edge is picked with others, as a Node is.
    if (host.doc && !box && !v.notePage.isOpen && (e.ctrlKey || e.metaKey || e.shiftKey || host.multiMode)) {
      const hit = v.boundaries?.at(v.viewport.toWorld(at), e.pointerType === 'touch');
      if (hit?.frame.free) {
        this.lastTap = null;
        this.lastBlankTap = null;
        this.blankTapAt = null;
        v.boundaries!.pick(hit.frame);
        return;
      }
    }
    if (host.doc && !box && !host.multiMode && !v.notePage.isOpen && !e.ctrlKey && !e.metaKey && !e.shiftKey && (this.tapLine(at, now, e.pointerType === 'touch') || this.tapBoundary(at, now, e.pointerType === 'touch'))) return;
    if (box) this.lastBlankTap = null; // a tap on a topic or note breaks a blank double tap, whichever way it goes on
    if (host.doc && box?.noteLines && this.downLink !== null && (e.ctrlKey || e.metaKey) && !e.shiftKey && !host.multiMode) {
      // Ctrl+click (Cmd on a Mac) on a link in a note opens it in a new tab, as in Obsidian; it does not select the note.
      // On a Node's title Ctrl+click still adds the Node to the selection (below), so a Node that is all link can be picked.
      const href = this.downLink;
      this.downLink = null;
      this.lastTap = null;
      this.blankTapAt = null;
      v.openLink(href, true, box.id);
      return;
    }
    if (host.doc && box && (e.ctrlKey || e.metaKey || e.shiftKey || host.multiMode)) {
      // Xmind: Ctrl / Cmd (and the multi-select mode) toggle; Shift adds the siblings in between.
      const root = host.doc.sheets[0].rootTopic;
      host.selectedIds = e.shiftKey && !host.multiMode
        ? addRange(root, host.selectedIds, box.id)
        : toggle(host.selectedIds, box.id, host.multiMode);
      this.lastTap = null;
      this.blankTapAt = null;
      v.render(true);
      return;
    }
    const link = this.downLink;
    this.downLink = null;
    const play = this.downPlay;
    this.downPlay = null;
    const page = this.downPage;
    this.downPage = null;
    if (host.doc && box && page && v.pdfPage && !host.multiMode && !v.notePage.isOpen) {
      // A PDF's page in a note or a Node's title (read-pdf.md R4) is picked like a free one: a tap selects, and the bar
      // shows under it; a double click (a phone: a tap when selected already) reads it full screen. Nothing is typed.
      const wasOnly = host.selected === box.id && host.selectedIds.length === 1;
      const again = this.lastTap?.id === box.id && now - this.lastTap.t < DOUBLE_TAP_MS;
      this.blankTapAt = null;
      v.pdfPage.pick(page);
      host.selected = box.id;
      v.render(true);
      if (v.mobile() ? wasOnly : again) { this.lastTap = null; v.pdfPage.open(page); }
      else this.lastTap = { id: box.id, t: now };
      return;
    }
    if (host.doc && box?.noteLines && play !== null) {
      // A video or audio card in a note plays over the card; the note is not edited.
      this.lastTap = null;
      this.blankTapAt = null;
      v.play(play);
      return;
    }
    // A link in a Node's title (A3), a file's card there (a PDF's is a link, a video's or sound's plays) or a free video's ▶, of the Node that
    // was pressed (not one drawn over it). A phone or tablet: the first tap selects the Node and a tap on the link of the
    // selected Node opens it, so a finger can still pick a Node that is all link; a quick second tap is a double tap (it
    // types in the title). A desktop: a click opens it; the second click of a double click does not open it again.
    const titleLink = !!box && !box.noteLines && (link !== null || play !== null) && this.downLinkOwner === box.id && !v.notePage.isOpen;
    const again = !!box && this.lastTap?.id === box.id && now - this.lastTap.t < DOUBLE_TAP_MS;
    if (host.doc && box && titleLink && !v.mobile() && again && this.lastTap?.link) {
      this.lastTap = null;
      this.blankTapAt = null;
      return;
    }
    const titleLinkOpens = titleLink && (!v.mobile() || (host.selected === box?.id && host.selectedIds.length === 1 && !again));
    if (host.doc && box && titleLinkOpens && play !== null) {
      // The map stays in sight while it plays, so the Node is selected too, as a click anywhere else on it does.
      this.lastTap = v.mobile() ? null : { id: box.id, t: now, link: true };
      this.blankTapAt = null;
      if (host.selected !== box.id || host.selectedIds.length !== 1) { host.selected = box.id; v.render(true); }
      v.play(play);
      return;
    }
    if (host.doc && box && link !== null && (box.noteLines || titleLinkOpens)) {
      // A link in a note (OneNote) or in a Node's title opens; the note or Node is not edited or selected. (With the
      // phone's note page open a tap on a Node does nothing, as below.)
      this.lastTap = box.noteLines || v.mobile() ? null : { id: box.id, t: now, link: true };
      this.blankTapAt = null;
      v.openLink(link, false, box.id);
      return;
    }
    if (host.doc && box?.noteLines && v.notePage.isOpen) {
      // The note page is open: another note tapped on the map takes its place there.
      this.lastTap = null;
      this.blankTapAt = null;
      if (box.id !== v.notePage.id) {
        host.selected = box.id;
        v.render(true);
        v.revealSoon();
      }
      return;
    }
    if (host.doc && v.notePage.isOpen && !box?.noteLines) { this.lastTap = null; this.blankTapAt = null; return; } // the page stays until it is closed
    if (host.doc && box?.doorMark && v.openDoor && !host.multiMode) {
      // The mark of a door opens its file (map-levels.md, LV2). A finger: like the page icon, the first tap selects the
      // Node, a tap on the mark of the selected Node (a 44 px area) opens it.
      const mx = (at.x - tx) / scale, my = (at.y - ty) / scale;
      const only = host.selected === box.id && host.selectedIds.length === 1;
      if (v.mobile() ? only && onDoorTouch(box, mx, my, scale) : onDoor(box, mx, my)) {
        this.lastTap = null;
        this.blankTapAt = null;
        v.openDoor(box.id);
        return;
      }
    }
    if (host.doc && box?.noteMark && v.mobile() && !host.multiMode && host.selected === box.id && host.selectedIds.length === 1
      && onMarkTouch(box, (at.x - tx) / scale, (at.y - ty) / scale, scale)) {
      // A phone: the page icon of the selected Node (a 44 px touch area, only while it is selected) opens its note page
      // (NP3). The first tap on the Node only selects it, as anywhere else on it.
      this.lastTap = null;
      this.blankTapAt = null;
      v.openNotePage(box.id);
      return;
    }
    if (host.doc && box?.noteMark && !v.mobile() && !host.multiMode && v.editNodeNote && onMark(box, (at.x - tx) / scale, (at.y - ty) / scale)) {
      // A desktop: a click on the page icon selects the Node and types in its note, in the window (NP4).
      this.lastTap = null;
      this.blankTapAt = null;
      host.selected = box.id;
      v.render(true);
      v.editNodeNote(box.id);
      return;
    }
    if (host.doc && box?.noteLines) {
      // A note. Desktop: its grip selects it; its middle edits the text at once (OneNote). Phone or tablet: the
      // first tap selects it (and shows the menu), a tap on it once selected edits, so the keyboard opens only on
      // purpose.
      const wasOnly = host.selected === box.id && host.selectedIds.length === 1;
      this.lastTap = null;
      this.blankTapAt = null;
      host.selected = box.id;
      v.render(true);
      const fresh = v.boxes().find((b) => b.id === box.id);
      const edit = v.mobile() ? wasOnly : !this.onGrip(box, at);
      if (fresh && edit) {
        if (v.mobile()) v.openNotePage(fresh.id);
        else v.editing.start(fresh, at);
      }
      return;
    }
    // Xmind: in multi-select mode only Done leaves it; a tap on empty space does nothing.
    if (!box && host.multiMode) return;
    if (host.doc && box && v.picture?.is(box.id)) {
      // A free picture: a tap selects it. Opened full screen by a double click, or on a phone by a tap on the one already
      // selected (the first tap only selects, so a finger does not open it by accident).
      const wasOnly = host.selected === box.id && host.selectedIds.length === 1;
      const again = this.lastTap?.id === box.id && now - this.lastTap.t < DOUBLE_TAP_MS;
      this.blankTapAt = null;
      this.lastBlankTap = null;
      host.selected = box.id;
      v.render(true);
      if (v.mobile() ? wasOnly : again) {
        this.lastTap = null;
        v.picture.open(box.id);
      } else this.lastTap = { id: box.id, t: now };
      return;
    }
    if (box && this.lastTap?.id === box.id && now - this.lastTap.t < DOUBLE_TAP_MS) {
      this.lastTap = null;
      v.editing.start(box);
      return;
    }
    // A phone: a tap on the picture picked already in the title of the selected Node opens it full screen.
    if (host.doc && box && v.mobile() && !host.multiMode && v.picture?.tappedAgain?.(box.id)) { this.lastTap = null; return; }
    this.lastTap = box ? { id: box.id, t: now } : null;
    if (!box && host.doc) {
      // Xmind: a double click on empty space makes a floating note (a phone's double tap too).
      const tap = { x: at.x, y: at.y, t: now };
      if (isDoubleBlankTap(this.lastBlankTap, tap)) {
        this.lastBlankTap = null;
        this.blankTapAt = null;
        v.editing.newNoteAt(at);
        return;
      }
      this.lastBlankTap = tap;
    } else this.lastBlankTap = null;
    if (!box) {
      const wasSelected = host.selected !== null || !!v.boundaries?.selected || !!v.connectors?.selected;
      this.floatingPoint = v.viewport.toWorld(at);
      // First tap on empty space deselects; a tap with nothing selected shows Paste.
      this.blankTapAt = wasSelected || this.blankTapAt ? null : at;
    } else {
      this.blankTapAt = null;
    }
    host.selected = box?.id ?? null;
    if (!box && v.boundaries?.selected) { v.boundaries.select(null); return; }
    if (!box && v.connectors?.selected) { v.connectors.select(null); return; }
    v.render(true);
  }

  /** A tap at [at] on a connector or its words selects it; a second one types its words. False when it is on none. */
  private tapLine(at: Point, now: number, touch: boolean): boolean {
    const v = this.view, w = v.viewport.toWorld(at), key = v.connectors?.at(w, touch) ?? null, last = this.lastLineTap;
    this.lastLineTap = null;
    if (key === null) return false;
    this.lastTap = null;
    this.lastNameTap = null;
    this.lastBlankTap = null;
    this.blankTapAt = null;
    v.connectors!.select(key, w);
    if (last?.key === key && now - last.t < DOUBLE_TAP_MS) v.connectors!.rename();
    else this.lastLineTap = { key, t: now };
    return true;
  }

  /** A tap at [at] on a boundary's name or edge selects it; a second one on its name types it. False when it is on none. */
  private tapBoundary(at: Point, now: number, touch: boolean): boolean {
    const v = this.view, hit = v.boundaries?.at(v.viewport.toWorld(at), touch);
    if (!hit) { this.lastNameTap = null; return false; }
    const key = hit.frame.key, last = this.lastNameTap;
    this.lastTap = null;
    this.lastBlankTap = null;
    this.blankTapAt = null;
    this.downLink = null;
    this.downPlay = null;
    this.downPage = null;
    // The arrow before a free frame's name folds it, or opens it.
    if (hit.part === 'fold') {
      this.lastNameTap = null;
      v.boundaries!.fold(key, hit.frame.folded === undefined);
      return true;
    }
    this.lastNameTap = hit.part === 'name' ? { key, t: now } : null;
    v.boundaries!.select(key);
    if (hit.part === 'name' && last?.key === key && now - last.t < DOUBLE_TAP_MS) {
      this.lastNameTap = null;
      v.boundaries!.rename();
    }
    return true;
  }

  /** Xmind: two-finger trackpad / wheel pans; Ctrl or Cmd (and a trackpad pinch) zooms at the pointer. */
  wheel(e: WheelEvent): void {
    const v = this.view;
    if (v.targets.textBox(e.target)) return; // let a long title scroll in its editor
    const a = wheelAction(e);
    if (!a) return;
    e.preventDefault();
    v.viewport.cancelReveal();
    if (a.kind === 'zoom') {
      v.viewport.zoomAt(this.local(e), v.viewport.scale * a.factor);
    } else {
      // Line / page wheels (rare in Obsidian's Chromium) still move a sensible amount.
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? v.viewHeight() : 1;
      v.viewport.panBy(a.dx * unit, a.dy * unit);
    }
  }

  /**
   * The browser's context menu event. A long press also fires it: not while lifting a topic. The right button pans
   * when dragged, so its menu opens when the button goes up without having moved ([up]), whichever order the system
   * sends its events in (Windows: after the button is up; Linux and Mac: on the press). This event only gets the
   * browser's own menu out of the way.
   */
  contextMenu(e: MouseEvent): void {
    const v = this.view;
    if (v.targets.typing(e.target)) return;
    // Mac: Ctrl+click is a right-click. The system sends the context menu on the press of the left button
    // (Ctrl held); the button-up that follows is then not a click.
    const press = this.press;
    if (press && !v.mobile() && press.mode === 'pending' && !press.touch && !press.panOnly && this.pressKeys.ctrl) {
      e.preventDefault();
      this.ctrlMenuOpened = true;
      v.timers.clearTimeout(this.holdTimer);
      this.press = null;
      this.ended = true; // the button is still down: moving it lifts nothing
      v.showMenu(e);
      return;
    }
    if (this.press || v.lift.active) {
      e.preventDefault();
      return;
    }
    // Desktop Xmind: right-click opens a menu at the pointer (+2, +2). Not again if [up] just did.
    if (!v.mobile()) {
      e.preventDefault();
      if (v.now() - this.rightUpAt > 400) v.showMenu(e);
    }
  }

  /**
   * Obsidian mobile opens its side panels on horizontal swipes it hears from touch events bubbling up. Keep touches
   * on the map to ourselves (the pointer events still see them). The title editor is left alone so text selection
   * keeps working.
   */
  keepTouch(e: TouchEvent): void {
    if (this.view.targets.typing(e.target)) return;
    e.stopPropagation();
    if (e.type === 'touchmove') e.preventDefault();
  }

  // ------------------------------------------------------------ a Node lifted (the drop: space/nodedrag.ts)

  /** Lifts topic [id] at [at] (view px); the root stays put, and the gesture becomes nothing. */
  private startDrag(press: string, at: Point): void {
    const lift = this.view.lift;
    // A press on a boundary: all its Nodes are lifted, by the first of them.
    const bound = this.downBoundary;
    const whole = bound === null ? null : this.view.boundaries!.carry(bound);
    const id = whole?.first ?? press;
    if (!lift.can(id)) {
      this.press = null;
      return;
    }
    this.downAt = null;
    if (!lift.start(id, at, whole?.all)) {
      this.press = null; // only the root was selected
      return;
    }
    // (A free frame: the drag selects again what was selected.)
    if (whole && !whole.all) this.downBoundary = null;
    // Several Nodes selected only to be carried: on a phone the draw took that for multi-select.
    if (this.downBoundary !== null && this.view.host.multiMode) {
      this.view.host.multiMode = false;
      this.view.updateChrome();
    }
    this.dragPointer = { ...at };
    this.scrollFrame = this.view.timers.requestAnimationFrame(() => this.edgeScrollFrame());
  }

  /** The minimap's box was dragged (mapview/minimap.ts): the map moves [dx, dy] px, a pan like any other (it is the user's own move). */
  moveMap(dx: number, dy: number): void {
    this.view.viewport.cancelReveal();
    this.view.viewport.panBy(dx, dy);
  }

  /** While dragging, near an edge, pans the map a little each frame (Xmind's startReveal). */
  private edgeScrollFrame(): void {
    const v = this.view;
    if (!(v.lift.active || this.boxSel || v.connectors?.pulling) || !this.dragPointer) return;
    const r = v.viewRect();
    const { dx, dy } = edgeScroll(this.dragPointer, r.width, r.height, v.mobile() ? 100 : 0);
    if (dx !== 0 || dy !== 0) {
      v.viewport.panBy(dx, dy);
      // The finger now points at another spot on the map.
      if (v.lift.active) this.moveDrag(this.dragPointer);
      else if (v.connectors?.pulling) v.connectors.movePull(this.dragPointer);
      else this.moveBox(this.dragPointer);
    }
    this.scrollFrame = v.timers.requestAnimationFrame(() => this.edgeScrollFrame());
  }

  private moveDrag(p: Point): void {
    const v = this.view;
    if (!v.lift.active || !v.host.doc) return;
    this.dragPointer = { ...p };
    v.lift.move(p);
  }

  /** Lets go: the Nodes move (one undo step) if [drop] and the spot allows it. */
  private endDrag(drop: boolean): void {
    this.dragPointer = null;
    this.view.timers.cancelAnimationFrame(this.scrollFrame);
    this.view.lift.end(drop);
    // Carried by its boundary: that is what is selected again, wherever its Nodes went.
    if (this.downBoundary !== null) {
      this.view.host.multiMode = false; // (on a phone the draw takes several Nodes selected for multi-select)
      this.view.boundaries!.select(this.downBoundary);
    }
    this.downBoundary = null;
  }

  /** Lets go of the end of a connector. */
  private endConnect(commit: boolean): void {
    this.dragPointer = null;
    this.view.timers.cancelAnimationFrame(this.scrollFrame);
    this.view.connectors!.endPull(commit);
  }

  private cancelPress(): void {
    const v = this.view;
    v.timers.clearTimeout(this.holdTimer);
    this.press = null;
    this.downSwipe = null;
    if (v.lift.active) this.endDrag(false);
    if (this.boxSel) this.endBox();
    if (v.width.active) v.width.end(false);
    if (v.boundaries?.pulling) v.boundaries.endPull(false);
    if (v.connectors?.pulling) this.endConnect(false);
  }

  // ------------------------------------------------------ selection box

  /**
   * Starts a selection box at [at] (view pixels): Xmind's lift on empty canvas. With Ctrl, Cmd or Shift
   * the box adds to the selection; in multi-select mode it toggles; otherwise it replaces it.
   */
  private startBox(at: Point): void {
    const v = this.view, host = v.host;
    if (!host.doc) return;
    host.finishEditing?.(true);
    this.downAt = null;
    this.lastTap = null;
    this.blankTapAt = null;
    this.boxSel = { start: v.viewport.toWorld(at), original: [...host.selectedIds], mode: boxMode(this.pressKeys, host.multiMode) };
    this.dragPointer = { ...at };
    v.updateChrome();
    v.timers.cancelAnimationFrame(this.scrollFrame);
    this.scrollFrame = v.timers.requestAnimationFrame(() => this.edgeScrollFrame());
  }

  /** The pointer is at [p]: draws the box and selects what it touches, live (Xmind). */
  private moveBox(p: Point): void {
    const v = this.view, host = v.host;
    const b = this.boxSel;
    if (!b) return;
    this.dragPointer = { ...p };
    const { tx, ty, scale } = v.viewport;
    const now = v.viewport.toWorld(p);
    const area = spanned(b.start, now), hits = [...(v.framesIn?.(area) ?? []), ...boxHits(v.boxes(), area)];
    const next = boxSelection(b.original, hits, b.mode);
    v.selectBox()?.show({ x: b.start.x * scale + tx, y: b.start.y * scale + ty }, p);
    if (next.length === host.selectedIds.length && next.every((id, i) => id === host.selectedIds[i])) return;
    host.selectedIds = next;
    v.render(true);
  }

  /** The finger or button is up: the box goes, the selection stays. */
  private endBox(): void {
    this.boxSel = null;
    this.dragPointer = null;
    this.view.timers.cancelAnimationFrame(this.scrollFrame);
    this.view.selectBox()?.hide();
    this.view.updateChrome();
  }

  // ---------------------------------------------------------- the mouse over the map

  /** Mouse over a selected topic's side border: the ew-resize cursor (Xmind). Over a note: its grip and outline show. */
  private hoverCursor(p: Point): void {
    const v = this.view;
    if (v.connectors?.picking) { v.connectors.hoverPick(p); return; }
    const sel = v.boxes().find((b) => b.id === v.host.selected);
    const edge = sel ? v.width.edgeAt(sel, v.viewport.toWorld(p), RESIZE_TOLERANCE_MOUSE) : null;
    // A note shows its grip and outline while the mouse is over it.
    const over = v.lift.active || v.width.active ? null : this.hit(p);
    const hover = over?.noteLines ? over.id : null;
    if (hover !== this.hover) {
      const was = this.hover;
      this.hover = hover;
      if (was !== null || hover !== null) v.render(true);
    }
    if (v.host.viewOnly) return v.cursor(''); // (nothing to resize, pull or type in)
    const w = v.viewport.toWorld(p), grab = edge ? null : v.connectors?.grabAt(w, false, over), end = !!grab && grab !== 'bend', line = !edge && !over && !end && !!v.connectors?.at(w, false);
    const bound = edge || over || line ? null : v.boundaries?.at(w, false);
    v.cursor(edge ? 'ew-resize' : end ? 'crosshair' : grab === 'bend' ? 'move' : line ? 'pointer' : bound ? (bound.handle ? pullCursor(bound.handle) : bound.frame.sum ? 'pointer' : 'grab')
      : over?.noteLines ? (this.onGrip(over, p) ? 'grab' : 'text') : '');
  }
}
