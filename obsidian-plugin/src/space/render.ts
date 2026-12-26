// Drawing the map (R7e): lays the tree out, with the text being typed in it, and draws every Node, line, note and
// panel into the map's SVG group. It reads the document and the layout and never changes what is saved: it sets the
// host's selection (which Nodes are still shown, the phone's multi-select mode) and puts the text being typed in a
// topic for the layout only, restoring it at once. The one thing it moves is the first fit of a file, through the
// viewport (space/viewport.ts). The view (src/view.ts) says
// when to draw and gets the redraw back through `drawn()`; the parts that are DOM of the app (notes with their
// formatting, badges) come in through the surface, because src/space does not import mapview/. What is drawn as a note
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
// not is built again by every draw. In tests every draw is compared with a full one ([checkPage]).
//
// Zoomed far out (speed plan V4c, docs/design/big-map-open.md section 6, owner choice A), the plain Nodes whose words
// would be smaller than about 4.5 px on screen get no element at all: space/far.ts says which, and the surface's `far`
// painter (space/farcanvas.ts) paints them and their lines on one canvas under the SVG, their words as grey bars. Readable
// words, what is in use and every other space object stay SVG; a board or Sprint box whose cards cannot be read is painted
// there as its grey outline and not built (G3, docs/design/grey-boards.md). The look changes with the zoom ([refill]),
// never under a held finger or button.

import { DATE_KEY, setWhen } from '../when';
import { branchColour } from '../core/colours';
import { type RawTopic, findTopic } from '../xmind';
import { detached, layoutTree, customWidthOf, hangsFrom, type Box, type MeasureNote } from '../layout';
import { docOf, openOf } from '../dockey';
import { NOTE_FLAG, isNoteBox, noteText, setNoteText } from '../note';
import { badgeMap, today } from '../board/model';
import { priorityMap, type Priority } from '../board/priority';
import { setTags } from '../tags';
import { pinMap, sprintOf } from '../sprint/model';
import { FOLD_DISTANCE } from '../fold';
import { typedNoteMeasure } from '../typing';
import { entersMultiSelect } from '../selection';
import type { DoorLook } from '../door';
import type { Editing } from './editing';
import { lineStatuses } from '../note/linemarks';
import { KEEP_MARGIN, REFILL_MARGIN, additions, meets, drawRange, needsRefill, needsTrim, plan, stale, type CullPlan, type CullRect } from './cull';
import { anyBars, lookFor, onCanvas, sameLook, type FarLook } from './far';
import { minOf, maxOf } from '../core/extent';
import { canon, firstDifference } from './drawcheck';
import type { HideResult } from './hide';
import { type FramesLaid, type FrameSpecs, type TreeFrame, frameSpecs, framesIn, handlesOf } from '../treeframes';
import { type FrameLook, FREE_COLOUR, drawFrame } from './framedraw';
import { ConnectorLayer, type LaidConnector } from './connectorlayer';
import { type ConnectorLook, drawConnector } from './connectordraw';
import type { Laid as LaidOut } from './freeframes';
import { arrange } from './arrange';
import { pageTitleOf, phoneStart, topPan } from './centre';
import type { FarSource, RenderSurface } from './rendersurface';
import { BoxDrawing, type DrawContext } from './drawbox';
import { KeptElements, fade } from './keptelements';
import { branchColours } from './branchcolours';

const NO_DOORS: ReadonlyMap<string, DoorLook> = new Map();

/** What the last draw keeps, so that a move of the view can draw more of the map without a new layout. */
interface Kept {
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

/** The Node typed in while the map is laid out, and its words as saved (absent: undefined); see MapRender.typing. */
export interface Typing { id: string; saved: Readonly<Record<string, unknown>> }

/**
 * The last layout, kept for a draw where only the selection or what the mouse is over changed (I4): what it was made
 * from (the file as it was, by its object and its version; the day, which a Sprint box reads) and the boxes. Kept only
 * for a layout that nothing moved after it (no text typed in, no box pinned to a corner or a place), so the boxes are
 * what the layout made and can be drawn again as they are.
 */
interface Laid { root: RawTopic; revision: number; day: string; boxes: Box[]; ids: Set<string> | null; asked: number; hide: string; naming: string }

/** What the last layout measured for the note being typed in (MapRender.typedNote). */
type TypedNote = { id: string; customWidth: number | undefined; picks: string; w: number; h: number };

/** The tags, priority and time picked while typing (they add chips or a label to the box), as one string to compare. */
function picksOf(ed: NonNullable<Editing['preview']>): string {
  return JSON.stringify([ed.tags ?? null, ed.priority ?? null, ed.when ?? null]);
}

export class MapRender {
  /** The Nodes, notes and panels as laid out by the last draw. */
  boxes: Box[] = [];
  /** Those and the ones out of sight in a folded free frame, from the same layout. */
  private laidOut: Box[] = [];
  /** What the last layout left out because a folded free frame holds it. */
  private away: ReadonlySet<string> | undefined;
  /** The boundaries round them (src/treeframes.ts), from the same layout. */
  frames: FramesLaid = { frames: [], reach: new Map() };
  /** The lines between two things (src/connectors.ts), from the same layout. */
  readonly connectors: ConnectorLayer;
  /** What the last draw's layout hid (Hide Done, a filter). */
  private hid: HideResult | null = null;
  /** The boundaries the last draw's layout left room for. */
  private specs: FrameSpecs = new Map();
  private kept: Kept | null = null;
  /**
   * The note being typed in as the last layout measured it: its id, width setting, tags and priority picked while typing,
   * and its size. Null when that layout measured no note being typed in.
   */
  private typedNote: TypedNote | null = null;
  /**
   * While the map is laid out with text being typed in (withTyped): the Node typed in and its words as saved, for what
   * keys itself on the file (a Sprint box that does not show that Node is drawn from the file as saved). Null otherwise.
   */
  typing: Typing | null = null;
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
  /** The last layout, to draw again when only the selection changed (I4); null: the next draw lays out. */
  private laid: Laid | null = null;
  /** How many times a draw laid the map out (tests, smoke): a draw for a click does not. */
  layouts = 0;

  constructor(private readonly s: RenderSurface) {
    this.connectors = new ConnectorLayer(s.measuring.boundaryName);
    this.nodes = new BoxDrawing(s);
    this.keep = new KeptElements(s, this.nodes);
  }

  /** The boxes painted on the canvas of the far look now (V4c): they have no element. */
  get painted(): ReadonlySet<string> { return this.kept?.canvas ?? new Set(); }

  /**
   * Nothing on the page is kept by the next draw: every element is built again (the theme's fonts or styles changed, or
   * another file was opened: what was measured and built is out of date).
   */
  forget(): void {
    this.keep.forget();
    this.laid = null;
  }

  /** The colour box [b] is drawn in (its branch's); null before the first draw. */
  colourOf(b: Box): string | null {
    return this.kept ? this.kept.ctx.colourOf(b) : null;
  }

  /** The tree laid out for the map, with the boards and Sprint boxes in it (a layout for a draw, or asked by an edit). */
  layout(root: RawTopic, measureNote: MeasureNote = this.s.measuring.note, hide = true): Box[] {
    return this.layWith(root, this.specsOf(root), measureNote, hide);
  }

  /** Everything the file has, laid out with nothing hidden and no look at one branch (what is in a free frame, out of sight or not). */
  everything(root: RawTopic): LaidOut {
    const specs = this.specsOf(root), boxes = this.layWith(root, specs, this.s.measuring.note, false, true);
    this.s.pins.apply(boxes, this.s.host.doc?.sheets); // (as they are seen)
    return { boxes, reach: framesIn(specs, boxes, true).reach };
  }

  /** What is drawn now, with how far each Node reaches. */
  drawn(): LaidOut { return { boxes: this.boxes, reach: framesIn(this.specs, this.boxes, true).reach }; }

  /** The boundaries round the boxes as laid out now, the free frames before them: they are under the others. */
  private layFrames(root: RawTopic): FramesLaid {
    const free = this.s.freeFrames, shown = this.s.shown?.(root) ?? root, any = !!free?.any(shown);
    const laid = framesIn(this.specs, this.boxes, any);
    // (What is in a folded one is laid out all the same: the frames go by it.)
    const all = this.laidOut.length > this.boxes.length ? { boxes: this.laidOut, reach: framesIn(this.specs, this.laidOut, true).reach } : { boxes: this.boxes, reach: laid.reach };
    const first = free?.lay(shown, all, this.s.boundaries?.naming ?? null) ?? [];
    return first.length > 0 ? { frames: [...first, ...laid.frames], reach: laid.reach } : laid;
  }

  /** The boundaries of the file, as they are to be laid out now. */
  private specsOf(root: RawTopic): FrameSpecs {
    const b = this.s.boundaries;
    return frameSpecs(root, this.s.measuring.boundaryName, b?.naming ?? null, b?.lookedAt() ?? null);
  }

  private layWith(root: RawTopic, specs: FrameSpecs, measureNote: MeasureNote, hide: boolean, whole = false, tell?: (hid: HideResult | null) => void): Box[] {
    const shown = (whole ? null : this.s.shown?.(root)) ?? root;
    // Hide Done and the filters close up what they hide, like Fold: the layout gets a pruned copy (space/hide.ts). [hide]
    // false: everything the file has (where to put something new so that it does not land on a hidden Node).
    const hid = hide ? this.s.hide?.(shown, root) ?? null : null;
    tell?.(hid);
    let panels = this.s.objects.panels();
    // How many main branches go right is counted among all of them: the ones that stay keep their side.
    // (Only for the whole map: with one branch looked at alone the central Node has that branch only.)
    if (hid && shown === root && panels && panels.right !== null) panels = { ...panels, right: hid.right(panels.right) };
    const measuring = this.s.measuring;
    const title = measuring.titles(root);
    const boxes = measuring.together(() => layoutTree(hid?.tree ?? shown, title, measureNote, panels, measuring.tags, specs));
    for (const b of boxes) if (b.docMark?.state === 'wait' && measuring.fileGone(b.id)) b.docMark = { ...b.docMark, state: 'gone' };
    if (hid && (hid.grey.size > 0 || hid.marks.size > 0)) {
      for (const b of boxes) {
        if (hid.grey.has(b.id)) b.dim = true;
        const n = hid.marks.get(b.id);
        if (n) b.hiddenHere = n;
      }
    }
    return boxes;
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
    const again = onlySelection && !missing ? this.reusable(root, ed) : null;
    if (again) {
      this.boxes = again;
      this.typedNote = null;
    } else this.layoutTyped(root, ed);
    // A note (or a floating Node's title) being typed in grows right and down from its top-left corner, so the text does not drift.
    // The same while its width is dragged (right edge only).
    const pinned = ed?.anchor ? { id: ed.id, ...ed.anchor } : s.pinned();
    if (pinned) {
      const nb = this.boxes.find((b) => b.id === pinned.id);
      if (nb) {
        const dx = pinned.x - nb.x, dy = pinned.y - nb.y;
        nb.x = pinned.x; nb.y = pinned.y;
        // A floating Node's own branches move with it while its title is typed in (a note box has none).
        if (ed?.anchor && (dx || dy)) for (const b of descendantsOf(this.boxes, nb.id)) { b.x += dx; b.y += dy; }
      }
    }
    if (!again) this.frames = this.layFrames(root);
    const byId = new Map(this.boxes.map((b) => [b.id, b]));
    if (!again) this.layConnectors(root, byId);
    const seen = s.objects.visibleSelection(root, host.selectedIds, byId);
    // (What a folded frame hides is not selected: a key would act on something out of sight.)
    const inSight = this.away?.size ? seen.filter((id) => !this.away!.has(id)) : seen;
    host.selectedIds = s.freeFrames?.behind(inSight) ?? inSight;
    // What the objects show of the selection is set by the draw, laid out or not (I4).
    s.objects.drawing(host.selectedIds);
    const colourOf = branchColours({ root, boxes: this.boxes, laidOut: this.laidOut, byId, mainBranches: s.mainBranches, floatingTops: s.floatingTops });

    // Where the map will be on screen, before the notes are drawn, so those off screen are not built.
    if (!s.viewport.fitted) this.fit();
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
    if (again && this.check) this.checkLayout(root);
  }

  /**
   * The boxes of the last layout, for a draw where only the selection changed (I4), or null: lay out. Used when the file
   * is the same object at the same version on the same day, the objects were asked about no other layout since, nothing is
   * typed in, pinned to a place or dragged, no object has something going on that rebuilds it, and every selected Node is
   * a box of that layout or drawn inside an object
   * (a card of a board built for it: a selected card of a board not built yet needs the layout to build it).
   */
  private reusable(root: RawTopic, ed: Editing['preview']): Box[] | null {
    const l = this.laid, s = this.s;
    if (!l || ed || l.root !== root || l.revision !== s.host.revision || l.day !== today()) return null;
    // The objects were asked about another layout since (an edit that measured, Fold to level): they hold what that one built.
    if (l.asked !== s.objects.asked) return null;
    // Hide Done or a filter changed, or the selection moved off a Node shown only because it was selected (it hides now).
    if (l.hide !== (s.hideKey?.() ?? '')) return null;
    if (l.naming !== this.namingKey()) return null; // a boundary's name is laid out as it is typed
    if (s.pinned() || s.dragged().length > 0 || !s.pins.empty || s.objects.busy()) return null;
    const ids = s.host.selectedIds;
    if (ids.length > 0) {
      const has = l.ids ??= new Set(l.boxes.map((b) => b.id));
      if (!ids.every((id) => has.has(id) || s.objects.drawsInside(id) || !!s.freeFrames?.is(id))) return null;
    }
    return l.boxes;
  }

  private namingKey(): string {
    const n = this.s.boundaries?.naming;
    return n ? `${n.key}\n${n.text}` : '';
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

  /** Where the lines between things go now, with the boxes and boundaries where they are drawn. */
  private layConnectors(root: RawTopic, boxes: ReadonlyMap<string, Box>, layer = this.connectors): void {
    const hid = this.hid;
    layer.lay(this.s.host.doc!.sheets[0], {
      root, shown: this.s.shown?.(root) ?? root, boxes, frames: this.frames.frames,
      hidden: (id) => !!hid && (hid.hidden.has(id) || hid.away.has(id) || hid.behindFolds().has(id)),
    });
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
   * Tests only (I4): a draw that used the last layout again is checked against a layout made now, and each box that differs
   * is told to [check]. (After the draw: the layout tells the objects what it laid out, as every layout does.)
   */
  private checkLayout(root: RawTopic): void {
    const was = this.boxes, layouts = this.layouts;
    this.layoutTyped(root, this.s.editing().preview);
    this.layouts = layouts;
    const now = new Map(this.boxes.map((b) => [b.id, JSON.stringify(b)]));
    const out: string[] = [];
    if (was.length !== this.boxes.length) out.push(`${was.length} boxes, a layout made now has ${this.boxes.length}`);
    for (const b of was) {
      const fresh = now.get(b.id);
      if (fresh !== JSON.stringify(b)) out.push(fresh === undefined ? `${b.id} is not in a layout made now` : `${b.id} is ${JSON.stringify(b)}, a layout made now gives ${fresh}`);
    }
    for (const p of out.slice(0, 5)) this.check!(`draw: the last layout was used again, but ${p}`);
    // The boxes drawn stay the ones used (the page was drawn from them); the layout kept is the one made now.
    this.boxes = was;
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

  /**
   * How the page differs from what a full draw would make at this view (I1): the elements in the order a full draw puts
   * them (lines first, then groups, both in the order of the boxes), every box and line the plan wants there (after a
   * draw: nothing more either; after a fill-in more may stay, until a screen away), and each line and plain Node looking
   * as one built fresh from the last layout looks. What a space object, a note or a formatted title draws inside its group is its own
   * (with its own cache and tests): only its place is checked. Nothing is checked inside while a finger or button is down
   * (a drag changes elements as it goes). Empty: the page is what a full draw makes.
   */
  checkPage(when: 'draw' | 'refill' = 'draw'): string[] {
    const k = this.kept, s = this.s;
    if (!k) return [];
    const out: string[] = [];
    const index = new Map(this.boxes.map((b, i) => [b.id, i]));
    const ours = Array.from(s.world().children).filter((c) => this.ours(c, k));
    const sorted = (m: Map<string, Element>): Element[] => [...m.keys()].filter((id) => index.has(id)).sort((a, b) => index.get(a)! - index.get(b)!).map((id) => m.get(id)!);
    const framed = this.frames.frames.filter((f) => k.frames.has(f.key)), joined = this.connectors.laid.filter((l) => k.connectors.has(l.connector.key));
    const want = [...framed.map((f): Element => k.frames.get(f.key)!), ...sorted(k.lines), ...joined.map((l): Element => k.connectors.get(l.connector.key)!), ...sorted(k.groups)];
    const name = (e: Element): string => { const d = (e as SVGElement).dataset; return `${e.tagName.toLowerCase?.() ?? e.tagName} ${d?.id ?? d?.frame ?? d?.connector}`; };
    if (ours.length !== want.length || ours.some((e, i) => e !== want[i])) {
      out.push(`${when}: the page holds [${ours.map(name).join(', ')}], a full draw puts [${want.map(name).join(', ')}]`);
    }
    for (const id of [...k.groups.keys(), ...k.lines.keys()]) if (!index.has(id)) out.push(`${when}: ${id} is on the page but not in the layout`);
    // After a fill-in, what meets the screen and a quarter screen around it is on the page (cull.ts needsRefill): more may be.
    const size = s.viewSize();
    const near = size ? drawRange(s.viewport.visible(size), REFILL_MARGIN) : null;
    const focused = s.focused();
    const always = focused ? new Set([...k.always, focused]) : k.always;
    const planned = without(plan(this.boxes, when === 'draw' ? k.range : near, always, FOLD_DISTANCE), k.canvas);
    const missing = [...planned.boxes.filter((id) => !k.groups.has(id)).map((id) => `box ${id}`), ...planned.lines.filter((id) => !k.lines.has(id)).map((id) => `line ${id}`)];
    const frames = new Set(this.framesFor(when === 'draw' ? k.range : near).map((f) => f.key));
    for (const key of frames) if (!k.frames.has(key)) missing.push(`boundary ${key}`);
    const connectors = new Set(this.connectorsFor(when === 'draw' ? k.range : near).map((l) => l.connector.key));
    for (const key of connectors) if (!k.connectors.has(key)) missing.push(`connector ${key}`);
    if (missing.length) out.push(`${when}: a full draw would also draw ${missing.join(', ')}`);
    if (when === 'draw') {
      const boxes = new Set(planned.boxes), lines = new Set(planned.lines);
      const extra = [...[...k.groups.keys()].filter((id) => !boxes.has(id)).map((id) => `box ${id}`), ...[...k.lines.keys()].filter((id) => !lines.has(id)).map((id) => `line ${id}`), ...[...k.frames.keys()].filter((key) => !frames.has(key)).map((key) => `boundary ${key}`), ...[...k.connectors.keys()].filter((key) => !connectors.has(key)).map((key) => `connector ${key}`)];
      if (extra.length) out.push(`${when}: a full draw would not draw ${extra.join(', ')}`);
    }
    if (s.held()) return out;
    const byId = k.ctx.byId;
    // What a draw kept was drawn from what it would be drawn from now (I2): a space object is checked by this alone.
    if (when === 'draw') for (const [id, el] of k.groups) {
      const b = byId.get(id), was = this.keep.keyOf(el);
      if (b && was !== undefined && was !== this.nodes.keyOf(b, k.ctx, k.faded.has(id))) out.push(`${when}: ${id} is kept, but what it was drawn from is no longer what it would be drawn from`);
      // A board's or Sprint box's frame holds its body: an empty frame in a kept group lost it to a group that never reached
      // the page. (A note's own frame, class fn-fo, is filled only once it comes near the screen.)
      if (b && was !== undefined && (b.panel || s.objects.draws(b))) {
        const frames = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'foreignobject');
        if (frames.some((c) => !(c.getAttribute('class') ?? '').split(' ').includes('fn-fo') && c.children.length === 0 && !c.textContent)) out.push(`${when}: ${id} is kept, but its frame is empty`);
      }
    }
    for (const f of framed) {
      const a = canon(k.frames.get(f.key)!), fresh = canon(drawFrame(s.page, this.frameLook(f, k.ctx.colourOf, k.faded)));
      if (a !== fresh) out.push(`${when}: boundary ${f.key} differs from a fresh one: ${firstDifference(a, fresh)}`);
    }
    if (when === 'draw') {
      // The lines keep their way while nothing near them changes: the same as working them all out.
      const fresh = new ConnectorLayer(s.measuring.boundaryName), ways = (l: ConnectorLayer): string => JSON.stringify(l.laid.map((x) => [x.connector.key, x.way, x.wide]), (_k, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e3 + 1e-4) / 1e3 + 0 : v));
      this.layConnectors(s.host.doc!.sheets[0].rootTopic, byId, fresh);
      if (ways(fresh) !== ways(this.connectors)) out.push(`${when}: connectors differ from ones worked out anew: ${firstDifference(ways(this.connectors), ways(fresh))}`);
    }
    for (const l of joined) {
      const a = canon(k.connectors.get(l.connector.key)!), fresh = canon(drawConnector(s.page, this.connectorLook(l, k.faded, k.look)));
      if (a !== fresh) out.push(`${when}: connector ${l.connector.key} differs from a fresh one: ${firstDifference(a, fresh)}`);
    }
    for (const [id, el] of k.lines) {
      const b = byId.get(id), p = b?.parentId ? byId.get(b.parentId) : undefined;
      if (!b || !p) continue;
      const fresh = this.keep.freshLine(b, p, k.ctx.colourOf(b));
      if (k.faded.has(id)) fade(fresh, id);
      const a = canon(el), f = canon(fresh);
      if (a !== f) out.push(`${when}: the line to ${id} differs from a fresh one: ${firstDifference(a, f)}`);
    }
    for (const [id, el] of k.groups) {
      const b = byId.get(id);
      if (!b || b.panel || b.tableTitle || b.rich || s.objects.draws(b)) continue;
      const fresh = this.nodes.box(b, k.ctx);
      if (k.faded.has(id)) fade(fresh, id);
      const a = canon(el), f = canon(fresh);
      if (a !== f) out.push(`${when}: Node ${id} differs from a fresh one: ${firstDifference(a, f)}`);
    }
    return out;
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

  /**
   * Xmind lays the edited topic out with the text being typed, so its box grows and the map reflows live. The
   * document keeps the old title until editing ends (one undo step): the typed text is put in for the layout only.
   */
  private layoutTyped(root: RawTopic, ed: Editing['preview']): void {
    const s = this.s;
    this.withTyped(root, ed, (edTopic) => {
      // The saved text drops a trailing Enter or space: measure what is typed, so the box grows at once.
      // A note typed in a plain text box (phone) is measured plain; in the note editor, as drawn.
      this.typedNote = null;
      const measureNote = edTopic && ed?.note ? this.noting(typedNoteMeasure(s.measuring.note, edTopic.id, ed.text, s.measuring.typed), ed) : s.measuring.note;
      // Notes not measured yet are measured together, in one layout of the page.
      s.notes.prewarm(detached(root).filter((t) => isNoteBox(t, true)).filter((t) => !docOf(t) || openOf(t)).map((t) => ({ text: noteText(t), customWidth: customWidthOf(t), from: docOf(t)?.file })));
      this.specs = this.specsOf(root);
      this.boxes = this.layWith(root, this.specs, measureNote, true, false, (hid) => { this.hid = hid; });
      this.layouts++;
      s.pins.apply(this.boxes, s.host.doc?.sheets);
      // What a folded free frame holds is left out of what is drawn; nothing else moves for it. (Not in a look at one branch.)
      this.laidOut = this.boxes;
      const away = this.away = (s.shown?.(root) ?? root) === root ? s.freeFrames?.hidden(root) : undefined;
      if (away && away.size > 0) this.boxes = this.boxes.filter((b) => !away.has(b.id));
      // Kept for a click (I4) when nothing moves the boxes after the layout: they are drawn again as the layout made them.
      this.laid = !ed && s.pins.empty && !s.pinned() ? { root, revision: s.host.revision, day: today(), boxes: this.boxes, ids: null, asked: s.objects.asked, hide: s.hideKey?.() ?? '', naming: this.namingKey() } : null;
    });
  }

  /**
   * Runs [f] with the text being typed ([ed]) and the tags picked while typing put in the topic typed in (handed to [f]),
   * and puts the saved ones back after, whatever [f] does.
   */
  private withTyped<T>(root: RawTopic, ed: Editing['preview'], f: (edTopic: RawTopic | null) => T): T {
    const edTopic = ed ? findTopic(root, ed.id) : null;
    const oldTitle = edTopic?.title;
    const oldNotes = edTopic?.notes;
    const oldFlag = edTopic?.[NOTE_FLAG];
    const oldLabels = edTopic?.['labels'];
    const oldDate = edTopic?.[DATE_KEY];
    // The tags picked from "#word" while the title is typed show at once (docs/design/typing-tags-priority.md).
    if (edTopic && ed?.tags) setTags(edTopic, ed.tags);
    if (edTopic && ed?.when) setWhen(edTopic, ed.when); // and the label of a time taken with Tab
    if (edTopic && ed) {
      if (ed.note) setNoteText(edTopic, ed.text);
      else edTopic.title = ed.text;
    }
    const outer = this.typing;
    if (edTopic) this.typing = { id: edTopic.id, saved: { title: oldTitle, notes: oldNotes, [NOTE_FLAG]: oldFlag, labels: oldLabels, [DATE_KEY]: oldDate } };
    try {
      return f(edTopic);
    } finally {
      this.typing = outer;
      if (edTopic) {
        if (oldLabels === undefined) delete edTopic['labels'];
        else edTopic['labels'] = oldLabels;
        if (oldDate === undefined) delete edTopic[DATE_KEY];
        else edTopic[DATE_KEY] = oldDate;
        if (oldTitle === undefined) delete edTopic.title;
        else edTopic.title = oldTitle;
        if (ed?.note) {
          if (oldNotes === undefined) delete edTopic.notes;
          else edTopic.notes = oldNotes;
          if (oldFlag === undefined) delete edTopic[NOTE_FLAG];
          else edTopic[NOTE_FLAG] = oldFlag;
        }
      }
    }
  }

  /** [measure], keeping what it measures for the note being typed in ([ed]) as typedNote. */
  private noting(measure: MeasureNote, ed: NonNullable<Editing['preview']>): MeasureNote {
    return (text, customWidth, id, doc) => {
      const m = measure(text, customWidth, id, doc);
      if (id === ed.id) this.typedNote = { id, customWidth, picks: picksOf(ed), w: m.w, h: m.h };
      return m;
    };
  }

  /**
   * The text of the note being typed in changed: true when the note measures the size the last layout gave it, with the
   * same width setting and the same tags and priority picked, so nothing on the map moves and draw() need not run (the
   * editor shows the new text; the drawn note under it shows none). Its box takes the new text and lines, as a layout
   * would give them (what reads a note's lines, a line link or a picture, reads the text as typed). False: lay out and
   * draw again; always for a note that something else on the map shows as it is typed: a card of an open Sprint box (its
   * title is the note's first line) or a note that was a board (the status marks beside its lines, Kanban 6c).
   */
  typedKeepsSize(): boolean {
    const s = this.s, ed = s.editing().preview, last = this.typedNote;
    if (!ed?.note || !last || last.id !== ed.id || !this.kept) return false;
    const root = s.host.doc?.sheets[0].rootTopic;
    const topic = root ? findTopic(root, ed.id) : null;
    const box = this.boxes.find((b) => b.id === ed.id);
    if (!root || !topic || !box || box.noteLines === undefined) return false;
    if (customWidthOf(topic) !== last.customWidth || picksOf(ed) !== last.picks) return false;
    if (sprintOf(topic) !== null || lineStatuses(topic) !== null) return false;
    // Measured as the layout measures the note being typed in (the text as typed, from the editor).
    const typed = this.withTyped(root, ed, (t) => {
      const text = noteText(t!);
      return { text, m: typedNoteMeasure(s.measuring.note, ed.id, ed.text, s.measuring.typed)(text, last.customWidth, ed.id, box.doc && { file: box.doc.file, open: true }) };
    });
    if (typed.m.w !== last.w || typed.m.h !== last.h) return false;
    box.noteText = typed.text;
    box.noteLines = typed.m.lines;
    return true;
  }
}

/** Are the words of connectors too small to read with [look]? They are a little smaller than those of an ordinary Node. */
const tooSmall = (look: FarLook | null): boolean => !!look?.[2];

/** [p] without the boxes in [out], and without their lines (a line has its child's id). */
function without(p: CullPlan, out: ReadonlySet<string>): CullPlan {
  return out.size === 0 ? p : { boxes: p.boxes.filter((id) => !out.has(id)), lines: p.lines.filter((id) => !out.has(id)) };
}

/** The boxes under box [id] in the layout (its branches, at any depth, with the summaries there). */
function descendantsOf(boxes: Box[], id: string): Box[] {
  const kids = new Map<string, Box[]>();
  for (const b of boxes) {
    const up = hangsFrom(b);
    if (up) kids.set(up, [...(kids.get(up) ?? []), b]);
  }
  const out: Box[] = [];
  const walk = (at: string): void => { for (const k of kids.get(at) ?? []) { out.push(k); walk(k.id); } };
  walk(id);
  return out;
}
