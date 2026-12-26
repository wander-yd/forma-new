// A Gantt is a space object (space/objects/object.ts): a Node drawn, in place of its subtree, as its branch over time
// (docs/design/planner-levels.md section 7, G1). This is its control: which ones are open, what is folded, the window of
// time each shows, the presses and the menus. What it lists is gantt/rows.ts, its time axis gantt/axis.ts, its drawing
// gantt/draw.ts. What a Gantt shows (its source) and what it is drawn for (its frame) are two Nodes, one and the same for
// one in place (gantt/open.ts), as for a board; a view box beside a branch (Add view) is a frame of its own, so a Node can
// be a row of several Gantts and a Node of the map too. On a desktop the bars are dragged (G2: gantt/hold.ts,
// gantt/bardrag.ts); a phone only looks at them, and gives a time with When.
//
// Which Nodes are a Gantt and its scale are in the file (formaGantt); the window and what is folded in it are for this tab
// and session. Its size follows from its rows, so nothing is measured on the page.
import { dayOf } from '../core/days';
import { fileLabel } from '../door';
import { parentOf } from '../edit';
import type { DoorJoin } from '../doorjoin';
import type { Joined } from '../joined';
import type { Box, BranchPanels } from '../layout';
import { plainTitle } from '../note/words';
import { boardScope, holdsDoor, homeBehind } from '../board/doorboard';
import { GANTT_KEY, SCALES, type Scale, ganttOf, setGantt } from '../ganttkey';
import { DrawnCards, isInPlace } from '../board/frame';
import { displayOf } from '../board/display';
import { canTurnIntoGantt, frameScale, openGantt, openGantts, setFrameScale } from '../gantt/open';
import { type Moved, ganttRows, isLarge, timeWith, rowColours, rowsDays } from '../gantt/rows';
import { DAY_WIDTH, aroundToday, clampFrom, openAt, rescaled, showing, stepFrom } from '../gantt/axis';
import { type GanttAct, type GanttDrawing, type GanttModel, type GanttRow, TextWidths, barDays, chartWidth, drawGantt, ganttGhost, ganttSize, metricsOf, SCALE_WORDS } from '../gantt/draw';
import { MOUSE_SLOP } from '../drag';
import type { Grip } from '../gantt/bardrag';
import { type Axis, BarDrag } from '../gantt/hold';
import { sameWhen, whenOf } from '../when';
import { toggle } from '../selection';
import { nameOf } from '../space/builtcache';
import type { Ghost } from '../space/ghost';
import type { BoxSwitch, ObjectKey, SpaceObject } from '../space/objects/object';
import type { Command, MenuEntry, ViewHost } from '../viewhost';
import { timeMarks } from '../whenmarks';
import { type RawTopic, findTopic } from '../xmind';

/** What the Gantts ask of the map. */
export interface GanttEffects {
  /** The element the map fills (keys go to it; a menu's place is asked of its page). */
  container: HTMLElement;
  desktop: boolean;
  /** The Nodes, notes and panels as drawn now. */
  drawn(): readonly Box[];
  /** How much the map is zoomed: screen px for a map px. */
  scale(): number;
  /** How many of the root's branches go on the right, laid out without any panel. */
  sides(): number | null;
  /** Nothing waits to be brought on screen (an edit, a tap), and the next tap is no double tap. */
  settle(): void;
  /** Draw the map again and give it the keys. */
  redraw(): void;
  /** A Gantt's top-left corner on the map now, and a call that keeps it there after it changed size. */
  corner(id: string): { x: number; y: number } | null;
  pin(id: string, x: number, y: number): void;
  /** Is page element [at] part of the map's drawing (not a bar, a menu or an editor over it)? */
  onDrawing(at: Element): boolean;
  /** The menu of view box [id] itself (a box beside its branch), or null for a Gantt in place. */
  boxMenu(id: string): MenuEntry[] | null;
  /** The Gantt's own menu (the box's, or its Node's right-click menu) at [x], [y]: its ⋯ button. */
  ownMenu(id: string, x: number, y: number): void;
  /** Is Node [id] drawn as a card of a Sprint box? It is in sight there, whatever its row does. */
  elsewhere(id: string): boolean;
  /** Is Node [id] drawn as a card of a board (one beside its branch shows the rows of a Gantt too)? */
  onBoard(id: string): boolean;
  /** Opens the right-click menu for [e]. */
  menu(e: MouseEvent): void;
  /** The menu of the rows [ids]; [view]: of a box beside the map. */
  rowMenu(ids: string[], view: boolean): MenuEntry[];
  /** A phone tapped row [id] of Gantt [frame]: it is selected and its menu opens under it. [view]: that Gantt is a box beside its branch. */
  openCard(id: string, frame: string, view: boolean): void;
  /** This file's joined read: a door in a Gantt lists its file's tasks (src/doorjoin.ts). */
  doors(): DoorJoin | null;
  /** Opens file [path] at its Node [id]. */
  openIn(path: string, id: string): void;
}

/** What a Gantt keeps for this session. */
interface Session {
  /**
   * Its window: where it starts (gantt/axis.ts) and the scale that is for (the file's may change: a button, undo, another
   * tab; the middle day then stays). Null until it is first shown with a time in it.
   */
  time: { from: number; scale: Scale } | null;
  folded: Map<string, boolean>;
  /** It opened with only its first level (gantt/rows.ts isLarge); null until it is first laid out. */
  large: boolean | null;
}

/** Their sessions, and how many main branches go right while one is open. */
interface GanttsShown { right: number | null; sessions: [string, Session][] }

/** A Gantt as the last layout has it, and its drawing once it was drawn. */
interface Laid {
  model: GanttModel;
  key: string;
  source: string;
  from: number;
  drawing: GanttDrawing | null;
  /** Its rows with the bar that is being dragged where it is now; null until they are asked for. */
  moved: GanttRow[] | null;
}

// (Not `instanceof Element`: a pop-out window has its own Element.)
const at = (target: EventTarget | null, sel: string): (SVGElement | HTMLElement) | null => (target as Partial<Element> | null)?.closest?.<SVGElement>(sel) ?? null;
const frameOf = (target: EventTarget | null): string | undefined => at(target, '[data-local-gantt]')?.dataset.localGantt;

export class Gantts implements SpaceObject {
  readonly kind = 'gantt';
  readonly field = GANTT_KEY;
  readonly placement = 'in-place';

  /** The Gantts drawn now, frame by frame, each with its source: read from the file by every panels() call. */
  private active = new Map<string, string>();
  /** Closed by navigation for now (reveal); the file is not touched. */
  private readonly hidden = new Set<string>();
  private readonly sessions = new Map<string, Session>();
  private laid = new Map<string, Laid>();
  /** Drawings of the layout before, used again while what they are drawn from is the same. */
  private before = new Map<string, Laid>();
  /** Every row that is drawn, with the Gantts that draw it. */
  private readonly shown = new DrawnCards();
  // The Gantt the last press on the drawing was in (null: elsewhere on it). A Node drawn in several places is dealt with there.
  private pressedIn: string | null = null;
  // That press was on a board: a Node picked on a card there has the pale mark in the Gantts.
  private pressedOnBoard = false;
  private right: number | null = null;
  private join: Joined | null = null;
  private readonly text: TextWidths;
  private selected: readonly string[] = [];
  /** The last press was on a card: in a Sprint box or a board. */
  private pressedCard = false;
  /** That card was in a board, or the last press was in a Gantt: a Node both show is typed in the first, never in the second. */
  private pressedBoard = false;
  private pressedGantt = false;
  /** Ends a press on the axis or a bar, while one runs; nothing is written. */
  private stopDrag: (() => void) | null = null;
  /** The bar that the mouse has hold of, in Gantt [frame], and the time it has meanwhile (null: it has not moved yet). */
  private bar: { frame: string; drag: BarDrag; moved: Moved | null } | null = null;

  constructor(private readonly host: ViewHost, private readonly fx: GanttEffects) {
    this.text = new TextWidths(fx.container.ownerDocument);
    // (Any other press ends it, one on a button over the map too: the Sprint box forgets what was picked in it then as well.)
    fx.container.addEventListener('pointerdown', (e) => {
      const hit = e.target as Element;
      if (fx.onDrawing(hit)) {
        this.pressedIn = frameOf(hit) ?? null;
        this.pressedOnBoard = at(hit, '[data-local-board]') !== null;
      }
      this.pressedCard = at(e.target, '[data-sprint-box],[data-local-board]') !== null;
      this.pressedBoard = at(e.target, '[data-local-board]') !== null;
      this.pressedGantt = at(e.target, '[data-local-gantt]') !== null;
    }, true);
  }

  reset(): void {
    this.stopDrag?.();
    this.active.clear();
    this.hidden.clear();
    this.sessions.clear();
    this.laid.clear();
    this.before.clear();
    this.shown.clear();
    this.pressedIn = null;
    this.pressedOnBoard = false;
    this.right = null;
    this.join = null;
  }

  shownAs(): GanttsShown {
    return { right: this.right, sessions: [...this.sessions].map(([id, s]) => [id, { ...s, folded: new Map(s.folded) }]) };
  }

  showAs({ right, sessions }: GanttsShown): void {
    this.right = right;
    for (const [id, s] of sessions) this.sessions.set(id, s);
  }

  // ------------------------------------------------------------- the layout

  panels(): BranchPanels | undefined {
    this.before = this.laid;
    this.laid = new Map();
    this.shown.clear();
    const sheet = this.host.doc?.sheets[0], root = sheet?.rootTopic;
    this.active = root ? openGantts(root, this.hidden) : new Map();
    this.join = null;
    for (const id of this.sessions.keys()) if (!this.active.has(id) && !this.hidden.has(id)) this.sessions.delete(id);
    if (!root || !this.active.size) {
      this.right = null;
      return undefined;
    }
    // (A view box floats beside the tree, so only a Gantt in place changes which side the branches are on.)
    this.right = this.inPlaceOpen() ? this.right ?? this.fx.sides() : null;
    // The joined read (a copy of the whole map) only when an open Gantt holds a door.
    if ([...this.active.values()].some((id) => { const t = findTopic(root, id); return !!t && holdsDoor(t); })) this.join = this.fx.doors()?.of(sheet) ?? null;
    const today = dayOf(), rowsOf = this.rowsOf(root, today);
    return {
      right: this.right,
      measure: (t) => {
        // (The file's own Node: for one with two sides the layout asks with a copy that holds only some of its Nodes.)
        const source = this.active.get(t.id), real = source === undefined ? null : findTopic(root, source);
        if (source === undefined || !real) return undefined;
        const session = this.session(t.id), view = !isInPlace(this.active, t.id);
        const scope = boardScope(this.join, real);
        session.large = isLarge(scope, session.large);
        const rows = rowsOf(source, scope, session);
        const model: GanttModel = { frame: t.id, name: plainTitle(real.title ?? '').split('\n')[0].trim() || 'Untitled', ...(view ? { view } : {}), scale: frameScale(t), desktop: this.fx.desktop, today, rows };
        const key = JSON.stringify(model), was = this.before.get(t.id);
        const from = this.windowOf(t.id, model);
        const same = was && was.key === key && was.source === source;
        this.laid.set(t.id, { model, key, source, from, drawing: same ? was.drawing : null, moved: null });
        for (const r of rows) this.shown.add(r.id, t.id);
        // A box's place in the file is its top-left corner: it grows down and right.
        return view ? { ...ganttSize(model), anchor: { w: 0, h: 0 } } : ganttSize(model);
      },
    };
  }

  /** Makes the rows of the Gantts of this map, with a bar that is being dragged where it is ([moved]). */
  private rowsOf(root: RawTopic, today: string, moved: Moved | null = null): (source: string, scope: RawTopic, s: Pick<Session, 'folded' | 'large'>) => GanttRow[] {
    const times = timeMarks(this.join?.sheet.rootTopic ?? root, today, timeWith(moved));
    return (source, scope, { folded, large }) => ganttRows(scope, { root: root.id, today, folded, large: large ?? false, moved, colours: rowColours(root, source) }).map((r) => ({
      ...r,
      late: times.get(r.id)?.late ?? false,
      drags: this.fx.desktop && r.timed && homeBehind(this.join, r.id) === null,
    }));
  }

  /** The rows of Gantt [frame] while one of its bars is dragged: that bar, the spans it is in and what is red change with it. */
  private movedRows(frame: string, l: Laid): GanttRow[] | undefined {
    const moved = this.bar?.frame === frame ? this.bar.moved : null, root = this.host.doc?.sheets[0].rootTopic;
    const real = moved && root ? findTopic(root, l.source) : null;
    if (!moved || !root || !real) return undefined;
    return l.moved ??= this.rowsOf(root, l.model.today, moved)(l.source, boardScope(this.join, real), this.session(frame));
  }

  /** Is a Gantt drawn in place of a branch? */
  private inPlaceOpen(): boolean {
    return [...this.active.keys()].some((frame) => isInPlace(this.active, frame));
  }

  private session(frame: string): Session {
    let s = this.sessions.get(frame);
    if (!s) this.sessions.set(frame, s = { time: null, folded: new Map(), large: null });
    return s;
  }

  /** Where the window of Gantt [frame] starts, for the scale it has now. It stays put once it has shown something. */
  private windowOf(frame: string, m: GanttModel): number {
    const s = this.session(frame), width = chartWidth(m.desktop);
    if (s.time === null) {
      const days = rowsDays(m.rows), from = openAt(days, m.scale, width, m.today);
      if (days) s.time = { from, scale: m.scale };
      return from;
    }
    if (s.time.scale !== m.scale) s.time = { from: rescaled(s.time.from, s.time.scale, m.scale, width), scale: m.scale };
    return s.time.from;
  }

  // ------------------------------------------------------------- the drawing

  draws(b: Box): boolean {
    return !!b.panel && this.laid.has(b.id);
  }

  willDraw(ids: readonly string[]): void {
    for (const id of ids) if (this.laid.has(id)) this.drawingOf(id);
  }

  /** The drawing of Gantt [id], made now when the last one is out of date. */
  private drawingOf(id: string): GanttDrawing {
    const l = this.laid.get(id)!;
    if (!l.drawing) {
      const d = l.drawing = drawGantt(l.model, this.text, this.fx.container.ownerDocument);
      d.show(l.from, this.movedRows(id, l));
      this.mark(d);
      d.el.addEventListener('pointerdown', (e) => this.press(e, id));
      d.el.addEventListener('click', (e) => this.click(e, id));
    }
    return l.drawing;
  }

  keyOf(b: Box): string | null {
    const d = this.laid.get(b.id)?.drawing;
    return d?.el.parentElement ? nameOf(d.el) : null;
  }

  draw(g: SVGGElement, _rect: SVGRectElement, b: Box): void {
    const { el } = this.drawingOf(b.id);
    el.setAttribute('transform', `translate(${b.x},${b.y})`);
    g.appendChild(el);
  }

  ghost(id: string): Ghost | null {
    const l = this.laid.get(id);
    return l ? ganttGhost(l.model, l.from, this.text) : null;
  }

  drawing(selected: readonly string[]): void {
    this.selected = selected;
    for (const l of this.laid.values()) if (l.drawing) this.mark(l.drawing);
  }

  /**
   * Each row shows whether it is selected. With a box beside a branch a Node is drawn in several places: it is selected where
   * it was picked, its other rows have a pale mark ('other').
   */
  private mark(d: GanttDrawing): void {
    const on = new Set(this.selected), frame = d.el.dataset.localGantt!;
    const views = [...this.active.keys()].some((f) => !isInPlace(this.active, f));
    for (const [el, id] of d.rows) {
      // (The first row of a Gantt in place is the Node it is drawn for: that Gantt is where the map draws it.)
      const here = !views || id === frame || this.pickedFrame(id) === frame;
      const value = !on.has(id) ? 'false' : here && !(this.pressedOnBoard && this.fx.onBoard(id)) ? 'true' : 'other';
      if (el.dataset.selected !== value) el.dataset.selected = value;
    }
  }

  /** The Gantt that Node [id] is dealt with in now; null when that is the map's own Node, or none draws it. */
  private pickedFrame(id: string): string | null {
    return this.onMap(id) && !this.isRow(id) ? null : this.shown.pick(id, this.pressedIn, this.active);
  }

  /** Was Node [id] picked in a box beside the map that draws it, whether the map draws it too or not? */
  pickedInView(id: string): boolean {
    return this.pressedIn !== null && this.shown.inFrame(id, this.pressedIn) && !isInPlace(this.active, this.pressedIn);
  }

  /** Is Node [id], which the map draws too, selected in a box beside the map? Its own box on the map then has a pale edge. */
  pickedInside(id: string): boolean {
    return this.pickedInView(id);
  }

  /** The window of Gantt [frame] starts at [from] now. Nothing else on the map changes, so only its axis and bars are painted. */
  private showFrom(frame: string, from: number): void {
    const l = this.laid.get(frame);
    if (!l) return;
    l.from = clampFrom(from);
    this.session(frame).time = { from: l.from, scale: l.model.scale };
    l.drawing?.show(l.from, this.movedRows(frame, l));
  }

  // ------------------------------------------------------------- the selection

  drawsInside(id: string): boolean {
    return this.shown.has(id);
  }

  /** Is row [id] drawn on the map itself too (the first row is the Gantt's own Node)? */
  private onMap(id: string): boolean {
    return this.fx.drawn().some((b) => b.id === id);
  }

  /** The Gantt that Node [id] is in, with a row of its own or folded away in it; null for any other. */
  private holder(id: string): string | null {
    const frame = this.shown.pick(id, this.pressedIn, this.active), root = this.host.doc?.sheets[0].rootTopic;
    if (frame !== null || !this.laid.size || !root) return frame;
    for (let up = parentOf(root, id); up && up.list !== 'detached'; up = parentOf(root, up.parent.id)) {
      if (this.laid.has(up.parent.id) && isInPlace(this.active, up.parent.id)) return up.parent.id;
    }
    return null;
  }

  /** Is [id] dealt with as a row of a Gantt: only a Gantt shows it or folds it away, or it was picked in a box beside the map? */
  private isRow(id: string): boolean {
    return this.pickedInView(id) || (!this.onMap(id) && this.holder(id) !== null);
  }

  /** What is hidden inside a Gantt (under a folded row, or with no row) becomes the nearest row above it. */
  visibleSelection(root: RawTopic, ids: string[], boxes: ReadonlyMap<string, Box>): string[] {
    if (!this.laid.size || ids.every((id) => boxes.has(id) || this.shown.has(id))) return ids;
    // The box beside the map that was pressed last: a row folded away in it becomes the row above, so it is never unseen.
    const here = this.pressedIn !== null && !isInPlace(this.active, this.pressedIn) ? this.pressedIn : null;
    return [...new Set(ids.map((id) => {
      if (boxes.has(id) || this.shown.has(id) || this.fx.elsewhere(id)) return id;
      for (let up = parentOf(root, id); up && up.list !== 'detached'; up = parentOf(root, up.parent.id)) {
        // (Only a Gantt in place hides Nodes of the map: a row of a box beside it stands for nothing but itself.)
        if (this.shown.inPlace(up.parent.id, this.active) !== null || (here !== null && this.shown.inFrame(up.parent.id, here))) return up.parent.id;
        if (boxes.get(up.parent.id)?.panel) return id;
      }
      return id;
    }))];
  }

  owners(ids: string[]): string[] {
    return [...new Set(ids.map((id) => (!this.onMap(id) ? this.holder(id) ?? id : id)))];
  }

  /** Explicit navigation to a Node of a Gantt goes to it on the map: the Gantt closes for now. */
  reveal(root: RawTopic, id: string): boolean {
    // The map is where it goes: what is selected next is a Node there, whatever Gantt it was last pressed in.
    this.pressedIn = null;
    this.pressedOnBoard = false;
    if (!this.active.size) return false;
    let changed = false;
    for (let up = parentOf(root, id); up && up.list !== 'detached'; up = parentOf(root, up.parent.id)) {
      if (!this.active.delete(up.parent.id)) continue;
      this.hidden.add(up.parent.id);
      changed = true;
    }
    return changed;
  }

  /** Was Gantt [t] closed by that, so that its Nodes are drawn on the map for now? (It may have become a board since.) */
  closedNow(t: RawTopic): boolean {
    return this.hidden.has(t.id) && ganttOf(t).open && !displayOf(t).open;
  }

  // ------------------------------------------------------------- presses

  /**
   * On a desktop the rows, the axis and the buttons are the Gantt's (a click selects a row, a drag on the axis moves the
   * time); its title bar and the first row, its own Node, are the map's, which moves the Gantt by them. On a phone a
   * finger pans the map as anywhere, so only the buttons and arrows are.
   */
  ownsPress(target: EventTarget | null): boolean {
    const frame = frameOf(target);
    if (frame === undefined) return false;
    if (at(target, '[data-act],[data-fold]')) return true;
    if (!this.fx.desktop) return false;
    if (at(target, '[data-axis]')) return true;
    const row = at(target, '[data-gantt-row]')?.dataset.ganttRow;
    return row !== undefined && row !== frame;
  }

  tapAt(target: EventTarget | null): (() => void) | null {
    const frame = this.fx.desktop ? undefined : frameOf(target);
    if (frame === undefined || at(target, '[data-act],[data-fold]')) return null;
    const off = at(target, '[data-off]')?.dataset.off;
    if (off !== undefined) return () => this.showBar(frame, off);
    const id = this.rowUnder(target, frame), own = this.active.get(frame);
    if (id === null || id === frame) return null;
    if (homeBehind(this.join, id)) return () => { this.openBehind(id); };
    // (In Multi-select the row is added to what is picked; not to the Gantt's own Node, which holds it: Delete would take the branch.)
    return () => {
      if (this.host.multiMode && id !== own && this.host.selectedIds.includes(own!)) this.host.selectedIds = this.host.selectedIds.filter((x) => x !== own);
      this.fx.openCard(id, frame, !isInPlace(this.active, frame));
    };
  }

  /** A finger that moves sideways over the axis or the bars moves the time. */
  swipeAt(target: EventTarget | null): ((dx: number) => void) | null {
    const frame = this.fx.desktop || !at(target, '[data-axis]') ? undefined : frameOf(target);
    return frame === undefined ? null : (dx) => this.drag(frame, dx);
  }

  /** The time of Gantt [frame] moves with a pointer that moved [dx] map px. */
  private drag(frame: string, dx: number): void {
    const l = this.laid.get(frame);
    if (l) this.showFrom(frame, l.from - dx / DAY_WIDTH[l.model.scale]);
  }

  /** The row that [target] is on: its name, its bar, beside it, or the words that point to a bar out of sight. */
  private rowUnder(target: EventTarget | null, frame: string): string | null {
    const id = at(target, '[data-gantt-row]')?.dataset.ganttRow ?? at(target, '[data-bar]')?.dataset.bar ?? at(target, '[data-line]')?.dataset.line ?? at(target, '[data-off]')?.dataset.off;
    return id !== undefined && this.laid.get(frame)?.model.rows.some((r) => r.id === id) ? id : null;
  }

  private rowAt(x: number, y: number): { id: string; frame: string } | null {
    const hit = this.fx.container.ownerDocument.elementFromPoint(x, y);
    const frame = this.fx.container.contains(hit) ? frameOf(hit) : undefined;
    const id = frame === undefined ? null : this.rowUnder(hit, frame);
    return frame !== undefined && id !== null && id !== frame ? { id, frame } : null;
  }

  private press(e: PointerEvent, frame: string): void {
    if (e.button !== 0 || !this.ownsPress(e.target) || at(e.target, '[data-act],[data-fold],[data-off]')) return;
    this.host.finishEditing?.(true);
    const id = this.rowUnder(e.target, frame), more = e.shiftKey || e.ctrlKey || e.metaKey;
    if (id !== null && !e.ctrlKey && at(e.target, '[data-gantt-row]')) return this.pick(id, frame, more);
    // On a bar the mouse takes hold of it, beside the bars of the time; let go where it was, it was a click on the row.
    this.fx.container.focus({ preventScroll: true });
    this.stopDrag?.();
    const win = this.fx.container.ownerDocument.defaultView!, k = this.fx.scale();
    // (A finger on a computer's touch screen moves the time, as on a phone: a swipe must not change dates.)
    const bar = id === null || e.ctrlKey || e.pointerType === 'touch' || this.host.viewOnly ? null : this.hold(e, frame, id, win);
    let x = e.clientX, moving = false;
    const move = (m: PointerEvent): void => {
      if (m.pointerId !== e.pointerId || (!moving && Math.abs(m.clientX - x) <= MOUSE_SLOP)) return;
      moving = true;
      if (bar) return bar.to(m.clientX);
      this.drag(frame, (m.clientX - x) / k);
      x = m.clientX;
    };
    const stop = (p?: PointerEvent): void => {
      if (p && p.pointerId !== e.pointerId) return; // (another finger on a touch screen)
      win.removeEventListener('pointermove', move);
      win.removeEventListener('pointerup', up);
      win.removeEventListener('pointercancel', stop);
      win.removeEventListener('contextmenu', menu, true);
      this.stopDrag = null;
      this.letGo();
    };
    const up = (p: PointerEvent): void => {
      if (p.pointerId !== e.pointerId) return;
      stop();
      if (moving && bar) this.write(bar);
      else if (!moving && id !== null) this.pick(id, frame, more);
    };
    // Mac: Ctrl+click is a right-click, and the system asks for the menu on the press. It is then no click and no drag.
    const menu = (m: MouseEvent): void => {
      stop();
      m.preventDefault();
      m.stopPropagation();
      this.fx.menu(m);
    };
    this.stopDrag = stop;
    if (e.ctrlKey) win.addEventListener('contextmenu', menu, true);
    win.addEventListener('pointermove', move);
    win.addEventListener('pointerup', up);
    win.addEventListener('pointercancel', stop);
  }

  // ------------------------------------------------------------- a bar in the mouse's hand (G2)

  /** The mouse takes hold of the bar of row [id] at [e], or of its empty time; null for what is not dragged (a span, a row behind a door). */
  private hold(e: PointerEvent, frame: string, id: string, win: Window): BarDrag | null {
    const l = this.laid.get(frame), row = l?.model.rows.find((r) => r.id === id), root = this.host.doc?.sheets[0].rootTopic;
    const t = root && row?.drags ? findTopic(root, id) : null;
    if (!l || !row || !t) return null;
    const edge = at(e.target, '[data-edge]')?.dataset.edge;
    const grip: Grip | null = !row.bar ? 'draw' : row.bar.kind === 'span' || !at(e.target, '[data-bar]') ? null : edge === 'start' || edge === 'end' ? edge : 'move';
    if (grip === null) return null;
    const drag = new BarDrag(id, whenOf(t), grip, e.clientX, win, {
      axis: () => this.axis(frame),
      scroll: (dx) => this.drag(frame, dx / this.fx.scale()),
      show: (when) => {
        const now = this.laid.get(frame);
        if (!now || this.bar?.drag !== drag) return;
        this.bar.moved = { id, when };
        now.moved = null;
        this.showFrom(frame, now.from); // (its window stays from now on, also for the first bar of a Gantt that had none)
      },
    });
    this.bar = { frame, drag, moved: null };
    return drag;
  }

  /** The time axis of Gantt [frame] on the screen: as much of it as the map shows. */
  private axis(frame: string): Axis | null {
    const l = this.laid.get(frame), paper = l?.drawing?.el.querySelector('.fg-paper')?.getBoundingClientRect();
    if (!l || !paper?.width) return null;
    const { names, width } = metricsOf(l.model.desktop), k = paper.width / width, left = paper.left + names * k, map = this.fx.container.getBoundingClientRect();
    return { left: Math.max(left, map.left), right: Math.min(paper.right, map.right), day: (x) => l.from + (x - left) / k / DAY_WIDTH[l.model.scale] };
  }

  /** The bar goes back to where the file has it. */
  private letGo(): void {
    const { bar } = this;
    if (!bar) return;
    bar.drag.end();
    this.bar = null;
    const l = this.laid.get(bar.frame);
    if (l && bar.moved) this.showFrom(bar.frame, l.from);
  }

  /** A bar was let go: its Node gets that time, as one undo step, and is selected. Not when its time was changed meanwhile (another device, Ctrl+Z). */
  private write({ id, was, when }: BarDrag): void {
    const root = this.host.doc?.sheets[0].rootTopic, t = root ? findTopic(root, id) : null;
    if (!t || !sameWhen(whenOf(t), was)) return;
    this.host.selected = id;
    this.fx.settle();
    if (sameWhen(when, was)) this.fx.redraw(); else this.host.setWhenOf([id], when);
  }

  /** Escape: the bar in the mouse's hand goes back. */
  cancelDrag(): boolean {
    if (!this.bar) return false;
    this.stopDrag?.();
    return true;
  }

  /**
   * A click on row [id]: it is selected, with [more] added to the rows that are, or taken out. Never beside the Gantt's own
   * Node, which holds them all: Delete would take the whole branch.
   */
  private pick(id: string, frame: string, more: boolean): void {
    const own = this.active.get(frame);
    if (more && id !== own) this.host.selectedIds = toggle(this.host.selectedIds.filter((x) => x !== own && this.isRow(x)), id, true);
    else this.host.selected = id;
    this.fx.settle();
    this.fx.redraw();
  }

  private click(e: MouseEvent, frame: string): void {
    const button = at(e.target, '[data-act]'), fold = at(e.target, '[data-fold]')?.dataset.fold, off = at(e.target, '[data-off]')?.dataset.off;
    if (!button && fold === undefined && off === undefined) return;
    e.stopPropagation();
    if (button) this.act(frame, button.dataset.act as GanttAct, button);
    else if (fold !== undefined) this.fold(frame, fold);
    else if (off !== undefined) this.showBar(frame, off);
  }

  private act(frame: string, act: GanttAct, button: Element): void {
    const r = button.getBoundingClientRect();
    if (this.laid.get(frame)?.model.today !== dayOf()) this.fx.redraw(); // (left open past midnight: a new drawing, with a new button)
    const l = this.laid.get(frame);
    if (!l) return;
    if (act === 'home') return this.host.send({ do: 'board-open', id: l.source });
    if (act === 'more') return this.fx.ownMenu(frame, r.left, r.bottom + 2);
    if (act === 'today') return this.showFrom(frame, aroundToday(l.model.scale, chartWidth(l.model.desktop), l.model.today));
    if (act === 'earlier' || act === 'later') return this.showFrom(frame, stepFrom(l.from, l.model.scale, act === 'later' ? 1 : -1));
    const scale = SCALES.find((s) => s === act);
    if (scale) this.setScale(frame, scale);
  }

  /** Weeks, Months or Quarters for Gantt [frame]: kept in the file, one undo step. */
  private setScale(frame: string, scale: Scale): void {
    this.host.finishEditing?.(true);
    this.host.change(() => {
      const root = this.host.doc?.sheets[0].rootTopic, t = root ? findTopic(root, frame) : null;
      return t && setFrameScale(t, scale) ? frame : null;
    }, false, true);
  }

  /** Folds row [id], or opens it: in this Gantt only, not on the map and not in the file. */
  private fold(frame: string, id: string): void {
    const row = this.laid.get(frame)?.model.rows.find((r) => r.id === id);
    if (!row) return;
    this.host.finishEditing?.(true);
    this.session(frame).folded.set(id, !row.folded);
    const was = this.fx.corner(frame);
    this.fx.redraw();
    if (was) this.fx.pin(frame, was.x, was.y);
  }

  /** Moves the time to where the bar of row [id] begins. */
  private showBar(frame: string, id: string): void {
    const l = this.laid.get(frame), days = l && barDays(l.model, id);
    if (l && days) this.showFrom(frame, showing(days, l.model.scale, chartWidth(l.model.desktop)));
  }

  // ------------------------------------------------------------- menus, keys and commands

  menuAt(b: Box | null, x: number, y: number): MenuEntry[] | null {
    if (!b?.panel || !this.laid.has(b.id)) return null;
    const row = this.rowAt(x, y), view = !isInPlace(this.active, b.id);
    if (!row) {
      // Its title bar and its axis, and the first row of a Gantt in place: the Node's menu, or the box's own.
      const own = view ? this.fx.boxMenu(b.id) : null;
      if (!own) return null;
      this.host.finishEditing?.(true);
      this.host.selected = b.id;
      return own;
    }
    this.host.finishEditing?.(true);
    // A row behind a door is changed in its own file: its menu opens it there.
    const home = homeBehind(this.join, row.id);
    if (home || !this.host.selectedIds.includes(row.id)) this.host.selected = row.id;
    if (home) return [{ title: `Open in ${fileLabel(home)}`, icon: 'map', cmd: { do: 'board-open', id: row.id } }];
    return this.fx.rowMenu(this.host.selectedIds, view);
  }

  nodeAt(x: number, y: number): string | null {
    // A row behind a door too: a quick key over it means it (and finds no such Node in this file), not the selected Node.
    return this.rowAt(x, y)?.id ?? null;
  }

  /** A row picked in the Gantt is dealt with here, though a board beside the branch shows its Node as a card. */
  picks(id: string): boolean {
    // (One picked in a box beside the map stays picked there when a button of the bar is pressed: Enter opens no card.)
    return this.pickedInView(id) || (this.pressedGantt && this.shown.has(id) && this.isRow(id));
  }

  /**
   * A row is only looked at here: typing and adding are on the map (Turn into Mind Map). A row may be a card of a Sprint
   * box too: picked there, Add subtask is the box's.
   */
  keyOn(id: string, key: string): ObjectKey | undefined {
    if (!this.isRow(id) || (key === 'Tab' && this.pressedCard)) return undefined;
    return ['Enter', ' ', 'F2', 'Tab', '/'].includes(key) || key.startsWith('Arrow') ? 'stop' : 'pass';
  }

  /** Is [id] a Gantt or a row of one, where nothing is typed (the bars then offer no Edit, Child or Sibling)? */
  readsOnly(id: string): boolean {
    return (this.laid.has(id) || this.isRow(id)) && !(this.pressedBoard && this.fx.onBoard(id));
  }

  /** Nodes are not let go on a Gantt: over one they go nowhere. */
  dropAt(ids: string[], x: number, y: number): null | undefined {
    const hit = this.fx.container.ownerDocument.elementFromPoint(x, y), frame = frameOf(hit);
    const root = this.host.doc?.sheets[0].rootTopic;
    // Over the faded original of a Gantt that is itself being dragged: the map's own rules.
    if (frame === undefined || !root || ids.some((id) => { const t = findTopic(root, id); return !!t && !!findTopic(t, frame); })) return undefined;
    return null;
  }

  /** Weeks / Months / Quarters, the one shown pressed (a desktop's top bar). */
  switches(id: string): BoxSwitch[] {
    const l = this.fx.desktop ? this.laid.get(id) : undefined;
    return l ? SCALES.map((s) => ({ key: `scale:${s}`, label: SCALE_WORDS[s], icon: 'calendar', words: true, on: l.model.scale === s })) : [];
  }

  run(c: Command): boolean {
    if (c.do === 'box-switch') {
      const scale = SCALES.find((s) => c.key === `scale:${s}`);
      if (!scale || !this.laid.has(c.id)) return false;
      this.setScale(c.id, scale);
    }
    else if (c.do === 'toggle-gantt') this.turn(c.id);
    else if (c.do === 'board-open') return this.openBehind(c.id);
    else if (c.do === 'edit' || c.do === 'add-child' || c.do === 'add-sibling') return !!this.host.selected && this.readsOnly(this.host.selected) && !(c.do === 'add-child' && this.pressedCard);
    else return false;
    return true;
  }

  /** Node [id] of a Gantt lives in a file behind a door: that file opens at it. False when it does not. */
  private openBehind(id: string): boolean {
    const path = this.shown.has(id) ? homeBehind(this.join, id) : null;
    if (!path) return false;
    this.host.finishEditing?.(true);
    this.fx.openIn(path, id);
    return true;
  }

  /** Turns Node [id] into a Gantt, or back into branches, as one undo step. The file remembers it. */
  private turn(id: string): void {
    this.host.finishEditing?.(true);
    this.fx.settle();
    const root = this.host.doc?.sheets[0].rootTopic, t = root ? findTopic(root, id) : null;
    if (!root || !t) return;
    const on = !this.active.has(id);
    if (on && !canTurnIntoGantt(root, t)) return;
    // The main branches stay on their sides: counted on the whole map (only a part of it may be drawn now), before the change.
    if (on && !this.inPlaceOpen()) this.right = this.fx.sides();
    this.hidden.delete(id);
    // (Closed by navigation, it is still one in the file: nothing changes there, it is drawn again.)
    this.host.change(() => ((on ? openGantt(t) : setGantt(t, { open: false })) ? id : null), false, true);
    this.host.selected = id;
    this.fx.redraw();
  }
}
