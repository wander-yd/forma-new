// Drawing the map (R7e): draws every Node, line, note and panel of the laid out map (space/maplayout.ts) into the map's
// SVG group. It reads the document and the layout and never changes what is saved: it sets the host's selection (which
// Nodes are still shown, the phone's multi-select mode). The one thing it moves is the first fit of a file, through the
// viewport (space/viewport.ts). The map screen (src/mapscreen.ts) says
// when to draw and gets the redraw back through `drawn()`; the parts that are DOM of the app (notes with their
// formatting, badges) come in through the surface (space/rendersurface.ts), because src/space does not import mapview/.
// How one Node looks is space/drawbox.ts. What is drawn as a note
// box, an in-place board or a Sprint box is the space objects' (space/objects/): drawing never asks which kind a Node is.
//
// Only what is near the screen gets an element (speed plan V3b, docs/design/draw-visible.md): the boxes and lines that
// space/cull.ts says meet the screen plus half a screen on each side, and the ones in use wherever they are (selected,
// typed in, pinned, dragged with their branches, holding the keyboard focus, the board of a selected card). The layout
// still holds the whole map (`boxes`), so a tap, box selection, the arrow keys and search, which read the boxes, see
// everything. When the view moves, [refill] adds what comes near from the last layout, without a new one.
//
// What did not change stays on the page (I2, docs/design/incremental-redraw.md section 5.2): a draw notes what each
// element was drawn from, as one string (space/keptelements.ts), and the next draw builds only
// the elements whose string is another now. The page is then put in the order a full draw gives it, moving nothing that
// is in place already (space/arrange.ts), and whatever else was put on the map (a drag preview, the flash of a link) is
// taken off, as a draw always did. A space object says what it is drawn from itself (SpaceObject.keyOf); one that does
// not is built again by every draw. In tests every draw is compared with a full one (space/pagecheck.ts).
//
// Zoomed far out (speed plan V4c, docs/design/big-map-open.md section 6, owner choice A), the plain Nodes whose words
// would be smaller than about 4.5 px on screen get no element at all: space/far.ts says which, and the surface's `far`
// painter (space/farcanvas.ts) paints them and their lines on one canvas under the SVG, their words as grey bars. Readable
// words, what is in use and every other space object stay SVG; a board or Sprint box whose cards cannot be read is painted
// there as its grey outline and not built (G3, docs/design/grey-boards.md). The look changes with the zoom ([refill]),
// never under a held finger or button.

import { branchColour } from '../core/colours';
import type { RawTopic } from '../xmind';
import type { Box, MeasureNote } from '../layout';
import { badgeMap } from '../board/model';
import { priorityMap, type Priority } from '../board/priority';
import { pinMap } from '../sprint/model';
import { FOLD_DISTANCE } from '../fold';
import { entersMultiSelect } from '../selection';
import type { DoorLook } from '../door';
import { KEEP_MARGIN, additions, meets, drawRange, needsRefill, needsTrim, plan, stale, without, type CullPlan, type CullRect } from './cull';
import { anyBars, lookFor, onCanvas, sameLook, type FarLook } from './far';
import { minOf, maxOf } from '../core/extent';
import { type FramesLaid, type TreeFrame, handlesOf } from '../treeframes';
import { type FrameLook, FREE_COLOUR } from './framedraw';
import type { ConnectorLayer, LaidConnector } from './connectorlayer';
import { type ConnectorLook, drawConnector } from './connectordraw';
import type { Laid as LaidOut } from './freeframes';
import { arrange } from './arrange';
import { pageTitleOf, phoneStart, topPan } from './centre';
import type { FarSource, RenderSurface } from './rendersurface';
import { BoxDrawing, type DrawContext } from './drawbox';
import { KeptElements } from './keptelements';
import { branchColours, coloursAmong } from './branchcolours';
import { MapLayout, type Typing } from './maplayout';
import { checkPage } from './pagecheck';

const NO_DOORS: ReadonlyMap<string, DoorLook> = new Map();

/** What the last draw keeps, so that a move of the view can draw more of the map without a new layout. */
export interface Kept {
  ctx: DrawContext;
  /** Drawn wherever they are. */
  always: Set<string>;
  /** Drawn faded (being dragged). */
  faded: ReadonlySet<string>;
  /** Everything in this range is on the page (map units); null: everything is. */
  range: CullRect | null;
  /** What is on the page now, by id: the lines (by their child's id) and the groups. */
  lines: Map<string, SVGPathElement>;
  groups: Map<string, SVGGElement>;
  /** The boundaries on the page, by their key; under the lines. */
  frames: Map<string, SVGGElement>;
  /** The connectors on the page, by their key; over the lines, under the groups. */
  connectors: Map<string, SVGGElement>;
  /** A move while a pointer was down left far things on the page: they go when it is let go (refill(true)). */
  untrimmed?: boolean;
  /** The far look drawn now (V4c; null: none, every Node is SVG) and the boxes it paints on the canvas (they have no element). */
  look: FarLook | null;
  canvas: ReadonlySet<string>;
  /** What the canvas paints (one object while it stays the same, so a paint at the same view is skipped); null: nothing. */
  farSrc: FarSource | null;
}

export class MapRender {
  /** The map laid out by the last draw. */
  private readonly map: MapLayout;
  private kept: Kept | null = null;
  /**
   * Tests only (I1, docs/design/incremental-redraw.md section 8): after every draw and every fill-in of a moved view, each
   * way the page differs from what a full draw would make there is told here. Null (always, outside tests): not checked.
   */
  check: ((problem: string) => void) | null = null;
  /** How one Node, note or panel is drawn, and the elements on the page that stay while they would be drawn the same. */
  private readonly nodes: BoxDrawing;
  private readonly keep: KeptElements;
  /** The group the last draw drew into: nothing is kept for another one. */
  private drawnIn: Element | null = null;
  constructor(private readonly s: RenderSurface) {
    this.map = new MapLayout(s);
    this.nodes = new BoxDrawing(s);
    this.keep = new KeptElements(s, this.nodes);
  }

  /** The Nodes, notes and panels as laid out by the last draw. */
  get boxes(): Box[] { return this.map.boxes; }
  /** The boundaries round them (src/treeframes.ts), from the same layout. */
  get frames(): FramesLaid { return this.map.frames; }
  /** The lines between two things (src/connectors.ts), from the same layout. */
  get connectors(): ConnectorLayer { return this.map.connectors; }
  /** While the map is laid out with text being typed in: the Node typed in and its words as saved (MapLayout.typing). */
  get typing(): Typing | null { return this.map.typing; }
  /** How many times a draw laid the map out (tests, smoke): a draw for a click does not. */
  get layouts(): number { return this.map.layouts; }

  /** The tree laid out for the map, with the boards and Sprint boxes in it (a layout for a draw, or asked by an edit). */
  layout(root: RawTopic, measureNote?: MeasureNote, hide?: boolean): Box[] { return this.map.layout(root, measureNote, hide); }

  /** Everything the file has, laid out with nothing hidden and no look at one branch (what is in a free frame, out of sight or not). */
  everything(root: RawTopic): LaidOut { return this.map.everything(root); }

  /** What is drawn now, with how far each Node reaches. */
  drawn(): LaidOut { return this.map.drawn(); }

  /** The note being typed in still measures the size it is drawn at, so nothing on the map moves (MapLayout.typedKeepsSize). */
  typedKeepsSize(): boolean { return !!this.kept && this.map.typedKeepsSize(); }

  /** The boxes painted on the canvas of the far look now (V4c): they have no element. */
  get painted(): ReadonlySet<string> { return this.kept?.canvas ?? new Set(); }

  /**
   * Nothing on the page is kept by the next draw: every element is built again (the theme's fonts or styles changed, or
   * another file was opened: what was measured and built is out of date).
   */
  forget(): void {
    this.keep.forget();
    this.map.forget();
  }

  /** The colour box [b] is drawn in (its branch's); null before the first draw. */
  colourOf(b: Box): string | null {
    return this.kept ? this.kept.ctx.colourOf(b) : null;
  }

  /** The first draw of a file with a usable size shows where it was last seen, else a page's top or the whole map (never above 150%); a phone shows a big map's middle (centre.ts phoneStart). */
  private fit(): void {
    if (this.boxes.length === 0) return;
    const r = this.s.viewRect();
    // (A free frame can reach past everything.)
    const all = [...this.boxes, ...this.frames.frames.flatMap((f) => (f.free ? f.pieces : []))];
    const minX = minOf(all.map((b) => b.x));
    const minY = minOf(all.map((b) => b.y));
    const maxX = maxOf(all.map((b) => b.x + b.w));
    const maxY = maxOf(all.map((b) => b.y + b.h));
    // A page opens at its title, at 100% (docs/design/page-space.md); a mind map fits, and so does one branch shown alone.
    const root = this.s.host.doc?.sheets[0].rootTopic;
    const whole = !root || !this.s.shown || this.s.shown(root) === root;
    const title = whole ? pageTitleOf(this.boxes) : null, view = { w: r.width, h: r.height };
    const content = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    const start = title ? topPan(title, view, this.s.topInset?.() ?? 0) : whole && this.s.mobile() ? phoneStart(this.boxes, content, view) : null;
    this.s.viewport.open(content, view, this.s.remembered(), start);
  }

  /**
   * Lays the map out and draws it. The view calls this with a document open and the map (not a tab) on screen.
   * [onlySelection]: the caller changed only what is selected or what the mouse is over (a click, a box selection, the
   * arrow keys, a hover). The last layout is then drawn again, when nothing it was made from changed (reusable, I4).
   */
  draw(onlySelection = false): void {
    const s = this.s, host = s.host;
    if (!host.doc) return;
    const missing = s.lookAgain(); // looking again below: only pictures still missing come back
    // Xmind (phone): a second selected topic opens multi-select mode and its bar; only Done closes it.
    if (s.mobile() && entersMultiSelect(host.selectedIds.length, host.multiMode)) host.multiMode = true;
    const root = host.doc.sheets[0].rootTopic;
    const ed = s.editing().preview;
    const { again, pinned, byId } = this.map.lay(root, ed, onlySelection && !missing);
    const seen = s.objects.visibleSelection(root, host.selectedIds, byId);
    // (What a folded frame hides is not selected: a key would act on something out of sight.)
    const inSight = this.map.away?.size ? seen.filter((id) => !this.map.away!.has(id)) : seen;
    host.selectedIds = s.freeFrames?.behind(inSight) ?? inSight;
    // What the objects show of the selection is set by the draw, laid out or not (I4).
    s.objects.drawing(host.selectedIds);
    const step = s.step?.() ?? null, among = step && coloursAmong(step.whole);
    const colourOf = among ? (b: Box): string => among(b.id) : branchColours({ root, boxes: this.boxes, laidOut: this.map.laidOut, byId, mainBranches: s.mainBranches, floatingTops: s.floatingTops });

    // Where the map will be on screen, before the notes are drawn, so those off screen are not built.
    if (step) s.viewport.show(step.pan);
    else if (!s.viewport.fitted) this.fit();
    const world = s.world();
    // What is in use is drawn wherever it is (read before the page changes: the focus is in it).
    const faded = this.fadedIds();
    const focused = s.focused();
    const always = new Set([...host.selectedIds, ...s.objects.owners(host.selectedIds), ...faded]);
    for (const id of [ed?.id, pinned?.id, focused]) if (id) always.add(id);
    const range = this.range();
    const priorities = priorityMap(root);
    if (ed?.priority !== undefined && !ed.note) priorities.set(ed.id, ed.priority as Exclude<Priority, 0>); // picked from "!1" while typing
    const ctx: DrawContext = { byId, colourOf, ed, badges: badgeMap(root, s.hungThrough?.() ?? undefined), priorities, pins: pinMap(host.doc.sheets[0], s.outsideSprints?.() ?? undefined), links: s.linkCounts(), doors: s.doorLooks?.() ?? NO_DOORS, scale: s.viewport.scale };
    // Zoomed far out, the plain Nodes whose words cannot be read are painted on the canvas (no element). A redraw while a
    // finger or button is down (a picture loaded during a pinch) keeps the look the gesture began with; refill(true) on
    // letting go changes it.
    const before = this.kept?.look ?? null;
    const look = !range || !s.far ? null : this.kept && s.held() ? before : lookFor(s.viewport.scale, before);
    const canvas = this.canvasIds(look, always);
    const todo = without(plan(this.boxes, range, always, FOLD_DISTANCE), canvas);
    // Boards and Sprint boxes laid out with a size kept on the device are built now, before the page changes, so measuring
    // them lays out only them (G2).
    s.objects.willDraw(todo.boxes);
    s.showView();
    // An element on the page that would be drawn from the same things again is kept; the others are built (I2).
    if (this.drawnIn !== world) this.keep.forget();
    this.drawnIn = world;
    const had = this.kept;
    const lines = new Map<string, SVGPathElement>(), drawnGroups = new Map<string, SVGGElement>();
    const want: SVGElement[] = [];
    // The boundaries at the very bottom, the outer ones first.
    const frames = new Map<string, SVGGElement>();
    for (const f of this.framesFor(range)) {
      const g = this.keep.frame(this.frameLook(f, colourOf, faded), had?.frames.get(f.key));
      want.push(g);
      frames.set(f.key, g);
    }
    const farSrc = this.farSource(canvas, ctx);
    // Lines first, so boxes sit on top. (The plan has no line to the central Node, nor to a parent not in the layout.)
    const lineIds = new Set(todo.lines);
    for (const b of this.boxes) {
      if (!lineIds.has(b.id)) continue;
      const path = this.keep.line(b, byId.get(b.parentId!)!, colourOf(b), faded.has(b.id), had?.lines.get(b.id));
      want.push(path);
      lines.set(b.id, path);
    }
    const connectors = new Map<string, SVGGElement>();
    for (const l of this.connectorsFor(range)) {
      const g = this.keep.connector(this.connectorLook(l, faded, look), had?.connectors.get(l.connector.key));
      want.push(g);
      connectors.set(l.connector.key, g);
    }
    const boxIds = new Set(todo.boxes);
    for (const b of this.boxes) {
      if (!boxIds.has(b.id)) continue;
      const g = this.keep.group(b, ctx, faded.has(b.id), had?.groups.get(b.id));
      want.push(g);
      drawnGroups.set(b.id, g);
    }
    // The page becomes these elements in this order: what is in place is not touched, and what else was on the map (the
    // elements that changed, a drag preview, the flash of a link) goes, as when every draw emptied the page.
    arrange<Element>(world, want);
    this.kept = { ctx, always, faded, range, lines, groups: drawnGroups, frames, connectors, look, canvas, farSrc };
    // Every note of the map is kept, drawn or not: one off screen keeps its size and its formatted text for when it comes
    // back. Of the formatted titles (there may be thousands) only those on the page are.
    s.notes.sweep(new Set(this.boxes.filter((b) => (b.noteLines || b.tableTitle || (b.rich && drawnGroups.has(b.id))) && b.id !== ed?.id).map((b) => b.id)));
    this.paintFar();
    s.drawn();
    this.report('draw');
    if (again && this.check) for (const p of this.map.checkAgain(root)) this.check(p);
  }

  /** The boundaries that meet [range] (null: all), and the selected one wherever it is. */
  private framesFor(range: CullRect | null): TreeFrame[] {
    if (this.frames.frames.length === 0) return [];
    const chosen = this.s.boundaries?.chosen() ?? null;
    return this.frames.frames.filter((f) => !range || f.key === chosen || f.pieces.some((p) => meets(range, p)));
  }

  /** What boundary [f] is drawn from: in the colour of the first Node in it that is in sight; a free frame grey. */
  private frameLook(f: TreeFrame, colourOf: (b: Box) => string, faded: ReadonlySet<string>): FrameLook {
    const seen = new Set(f.pieces.flatMap((p) => p.ids));
    const first = f.ids.find((id) => seen.has(id))!;
    const b = this.s.boundaries, alone = b?.chosen() === f.key;
    return {
      frame: f, colour: f.free ? (f.tint === undefined ? FREE_COLOUR : branchColour(f.tint)) : colourOf(this.boxes.find((x) => x.id === first)!),
      faded: f.free ? faded.has(f.key) : [...seen].every((id) => faded.has(id)) || (!!f.sum && faded.has(f.sum.id)),
      selected: alone || (!!f.free && this.s.host.selectedIds.includes(f.key)), handles: alone ? handlesOf(f, this.boxes) : null, typed: b?.naming?.key === f.key, mobile: this.s.mobile(),
    };
  }

  /** The connectors that meet [range] (null: all), and the selected one wherever it is. */
  private connectorsFor(range: CullRect | null): LaidConnector[] {
    return this.connectors.laid.length === 0 ? [] : this.connectors.near(range, this.s.picked?.chosen() ?? null);
  }

  private connectorLook(l: LaidConnector, faded: ReadonlySet<string>, look: FarLook | null): ConnectorLook {
    return this.connectors.look(l, faded, tooSmall(look), this.s.picked?.markOf(l.connector.key) ?? null);
  }

  /** The connectors that follow Nodes [tops], being dragged and [by] away from where they are drawn now. */
  carriedConnectors(tops: readonly string[], by: { x: number; y: number }): SVGGElement[] {
    const k = this.kept;
    return k ? this.connectors.carried(tops, k.faded, by, tooSmall(k.look)).map((l) => drawConnector(this.s.page, l)) : [];
  }

  /**
   * The view moved: the connectors that come into [range] are put over the lines and under the groups, those out of [keep]
   * go ([keep] null: none do). Their words come and go with the zoom.
   */
  private refillConnectors(k: Kept, range: CullRect, keep: CullRect | null): void {
    if (this.connectors.laid.length === 0) return;
    if (keep) {
      const stay = new Set(this.connectorsFor(keep).map((l) => l.connector.key));
      for (const [key, g] of k.connectors) if (!stay.has(key)) { g.remove(); k.connectors.delete(key); }
    }
    const wanted = new Set<LaidConnector>(this.connectorsFor(range)), world = this.s.world();
    // What follows the last connector: the first group, or what lies on top when there is none.
    let next: Element | null = this.boxes.map((b) => k.groups.get(b.id)).find((g) => g !== undefined) ?? this.onTop(k);
    for (let i = this.connectors.laid.length - 1; i >= 0; i--) {
      const l = this.connectors.laid[i], old = k.connectors.get(l.connector.key);
      if (!old && !wanted.has(l)) continue;
      const g = this.keep.connector(this.connectorLook(l, k.faded, k.look), old);
      if (g !== old) {
        old?.remove();
        world.insertBefore(g, next);
        k.connectors.set(l.connector.key, g);
      }
      next = g;
    }
  }

  /** Is [c] an element the last draw or fill-in made? */
  private ours(c: Element, k: Kept): boolean {
    const { id, frame, connector } = (c as SVGElement).dataset ?? {};
    return (frame !== undefined && k.frames.get(frame) === c) || (connector !== undefined && k.connectors.get(connector) === c) || (!!id && (k.groups.get(id) === c || k.lines.get(id) === c));
  }

  /** The first of what was put on top of the map since the last draw (a drag preview, the flash of a link), or null. */
  private onTop(k: Kept): Element | null {
    const kids = this.s.world().children;
    let next: Element | null = null;
    for (let i = kids.length - 1; i >= 0 && !this.ours(kids[i], k); i--) next = kids[i];
    return next;
  }

  /** The view moved: the boundaries that come into [range] are put under the lines, those out of [keep] go ([keep] null: none do). */
  private refillFrames(k: Kept, range: CullRect, keep: CullRect | null): void {
    if (this.frames.frames.length === 0) return;
    if (keep) {
      const stay = new Set(this.framesFor(keep).map((f) => f.key));
      for (const [key, g] of k.frames) if (!stay.has(key)) { g.remove(); k.frames.delete(key); }
    }
    const wanted = new Set(this.framesFor(range).map((f) => f.key)), world = this.s.world();
    // What follows the last boundary: the first line or Node, or what lies on top when there is none.
    let next: Element | null = Array.from(world.children).find((c) => (c as SVGElement).dataset?.frame === undefined) ?? null;
    for (let i = this.frames.frames.length - 1; i >= 0; i--) {
      const f = this.frames.frames[i];
      let g = k.frames.get(f.key);
      if (!g) {
        if (!wanted.has(f.key)) continue;
        g = this.keep.frame(this.frameLook(f, k.ctx.colourOf, k.faded), undefined);
        world.insertBefore(g, next);
        k.frames.set(f.key, g);
      }
      next = g;
    }
  }

  /**
   * The view moved (a pan, a zoom, a jump): when the screen comes near the edge of what is drawn, the boxes and lines that
   * come into range are drawn from the last layout (no new layout), each in its place among the others, and those more
   * than a screen away are taken off, unless a finger or button is down. Nothing to do while the screen is well inside,
   * unless [trim]: the last finger or button was let go, and what a held move had to leave on the page goes now. A zoom in
   * leaves the screen far from every edge but most of the page out of range: that goes too (needsTrim), unless held.
   */
  refill(trim = false): void {
    const k = this.kept, s = this.s;
    const size = s.viewSize();
    if (!k || !size) return;
    const view = s.viewport.visible(size);
    const focused = s.focused();
    const always = focused ? new Set([...k.always, focused]) : k.always;
    const held = s.held();
    // The zoom crossed the edge of a look (V4c): what the canvas paints now loses its elements, what it no longer paints
    // is added below like anything coming into view. Never under a held finger or button (a pinch keeps the look it began with).
    let relook = false;
    if (s.far && !held) {
      const look = lookFor(s.viewport.scale, k.look);
      if (!sameLook(look, k.look)) {
        const canvas = this.canvasIds(look, always);
        for (const id of canvas) {
          k.lines.get(id)?.remove(); k.lines.delete(id);
          k.groups.get(id)?.remove(); k.groups.delete(id);
        }
        k.look = look;
        k.canvas = canvas;
        k.farSrc = this.farSource(canvas, k.ctx);
        relook = true;
      }
    }
    if (!relook && k.range && !needsRefill(view, k.range) && !(trim && k.untrimmed) && (held || !needsTrim(view, k.range))) { this.paintFar(); return; }
    const range = drawRange(view);
    const drawn = { boxes: new Set(k.groups.keys()), lines: new Set(k.lines.keys()) };
    const off = stale(this.boxes, drawn, view, always, held, FOLD_DISTANCE);
    k.untrimmed = held;
    for (const id of off.lines) { k.lines.get(id)?.remove(); k.lines.delete(id); }
    for (const id of off.boxes) { k.groups.get(id)?.remove(); k.groups.delete(id); }
    const add = additions(without(plan(this.boxes, range, always, FOLD_DISTANCE), k.canvas), drawn);
    if (add.boxes.length || add.lines.length) this.insert(add, k);
    this.refillConnectors(k, range, held ? null : drawRange(view, KEEP_MARGIN));
    this.refillFrames(k, range, held ? null : drawRange(view, KEEP_MARGIN));
    k.range = range;
    this.paintFar();
    this.report('refill');
  }

  /** Tells [check] what checkPage finds (nothing when no test asks). */
  private report(when: 'draw' | 'refill'): void {
    if (this.check) for (const p of this.checkPage(when)) this.check(p);
  }

  /** How the page differs from what a full draw would make at this view (I1, space/pagecheck.ts); empty: it does not. */
  checkPage(when: 'draw' | 'refill' = 'draw'): string[] {
    const k = this.kept;
    return !k ? [] : checkPage({
      s: this.s, k, map: this.map, nodes: this.nodes, keep: this.keep,
      ours: (c) => this.ours(c, k),
      framesFor: (range) => this.framesFor(range),
      connectorsFor: (range) => this.connectorsFor(range),
      frameLook: (f) => this.frameLook(f, k.ctx.colourOf, k.faded),
      connectorLook: (l) => this.connectorLook(l, k.faded, k.look),
    }, when);
  }

  /**
   * The boxes the canvas paints with [look]: the plain Nodes whose words are bars and that are not in use, and the boards
   * and Sprint boxes whose cards are bars, not in use, as their grey outline (G3: they are not built).
   */
  private canvasIds(look: FarLook | null, always: ReadonlySet<string>): Set<string> {
    const out = new Set<string>();
    if (!anyBars(look)) return out;
    const objects = this.s.objects;
    const draws = (b: Box): boolean => objects.draws(b);
    const ghost = (b: Box): boolean => objects.ghost(b) !== null;
    for (const b of this.boxes) if (onCanvas(b, look, always, draws, ghost)) out.add(b.id);
    return out;
  }

  /** What the canvas paints for the boxes [ids]; null when there are none. */
  private farSource(ids: ReadonlySet<string>, ctx: DrawContext): FarSource | null {
    const m = this.s.measuring;
    const objects = this.s.objects;
    return ids.size === 0 ? null : { boxes: this.boxes, ids, colourOf: ctx.colourOf, widthOf: (depth, line) => m.lineWidth(depth, line), ghostOf: (b) => objects.ghost(b) };
  }

  /** The canvas paints what it paints now, at the view as it is now (at once, so it never lags the SVG by a frame). */
  private paintFar(): void {
    this.s.far?.show(this.kept?.farSrc ?? null);
  }

  /**
   * Draws [add] into the page, each where a full draw would put it: the lines in the order of the boxes, before the
   * groups, the groups in that order (later ones on top), and both under what was put on top of the map since (a drag
   * preview, the flash of a link).
   */
  private insert(add: CullPlan, k: Kept): void {
    const s = this.s, world = s.world();
    s.objects.willDraw(add.boxes);
    let next = this.onTop(k);
    const newGroups = new Set(add.boxes), newLines = new Set(add.lines);
    for (let i = this.boxes.length - 1; i >= 0; i--) {
      const b = this.boxes[i];
      if (!newGroups.has(b.id)) { next = k.groups.get(b.id) ?? next; continue; }
      const g = this.keep.built(b, k.ctx, k.faded.has(b.id));
      world.insertBefore(g, next);
      k.groups.set(b.id, g);
      next = g;
      s.added(g);
    }
    // The connectors stand between the groups and the lines.
    next = this.connectors.laid.map((l) => k.connectors.get(l.connector.key)).find((g) => g !== undefined) ?? next;
    for (let i = this.boxes.length - 1; i >= 0; i--) {
      const b = this.boxes[i];
      if (!newLines.has(b.id)) { next = k.lines.get(b.id) ?? next; continue; }
      const path = this.keep.line(b, k.ctx.byId.get(b.parentId!)!, k.ctx.colourOf(b), k.faded.has(b.id), undefined);
      world.insertBefore(path, next);
      k.lines.set(b.id, path);
      next = path;
    }
  }

  /** The range to draw now (map units), or null when the view has no size yet: everything is drawn then. */
  private range(): CullRect | null {
    const size = this.s.viewSize();
    return size ? drawRange(this.s.viewport.visible(size)) : null;
  }

  /** The Nodes being dragged, every Node under them, and each summary all of whose Nodes are among them. */
  private fadedIds(): Set<string> {
    const out = new Set(this.s.dragged());
    if (out.size === 0) return out;
    const shown = new Set(this.boxes.map((b) => b.id));
    const goes = (b: Box): boolean => (b.sum ? out.has(b.sum.of) || b.sum.ids.every((id) => out.has(id) || !shown.has(id)) : !!b.parentId && out.has(b.parentId));
    // Boxes come parent first and a summary after what it is about, so one pass finds them all.
    for (const b of this.boxes) if (goes(b)) out.add(b.id);
    return out;
  }
}

/** Are the words of connectors too small to read with [look]? They are a little smaller than those of an ordinary Node. */
const tooSmall = (look: FarLook | null): boolean => !!look?.[2];
