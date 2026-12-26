// What draws the map screen, and what that is given: how big things are, the notes as drawn, the canvas of the far look, and
// the many small questions a redraw asks of the screen. The drawing itself is space/render.ts; when to draw is the screen's
// (render, src/mapscreen.ts). Made after everything it is handed: its fields read the host and the map's own modules.
import type { DoorLook } from '../door';
import { type Box, type MeasureNote, NOTE } from '../layout';
import { linkBadge, pinBadge, priorityBadge, refBadge, statusBadge } from '../mapview/badge';
import { noteMeasurer } from '../mapview/notebox';
import { onDiagrams } from '../note/diagram';
import { NoteRenderer } from '../mapview/noterender';
import { pageHint } from '../page';
import { FarCanvas } from '../space/farcanvas';
import { Measuring } from '../space/measure';
import { MapRender } from '../space/render';
import type { Rect } from '../space/viewport';
import type { ScreenParts } from './parts';

export class ScreenDrawing {
  /** [doorLooks]: how the doors of the file look now. */
  constructor(
    private readonly s: Pick<ScreenParts, 'applyTransform' | 'backlinks' | 'bars' | 'boundaries' | 'connectors' | 'contentEl' | 'display' | 'doorJoin' | 'editing' | 'frames' | 'freeFrames' | 'host' | 'input' | 'links' | 'localBoards' | 'look' | 'nodeDrag' | 'noteFiles' | 'notePages' | 'objects' | 'outside' | 'pdfNotes' | 'pictures' | 'pins' | 'place' | 'render' | 'room' | 'shell' | 'stage' | 'svg' | 'titlePictures' | 'viewport' | 'viewSize' | 'where' | 'widthDrag' | 'world'>,
    private readonly doorLooks: () => ReadonlyMap<string, DoorLook>,
  ) {}

  private readonly measureCtx = document.createElement('canvas').getContext('2d')!;
  /** A note's text as plain text, as its editor shows it: 13 px, wrapped at 300 px or its own width (notebox.ts). */
  readonly plainNote: MeasureNote = noteMeasurer(this.measureCtx);
  /** Notes drawn with their formatting, and measured as drawn (mapview/noterender.ts). */
  readonly notes = new NoteRenderer(this.plainNote, () => this.s.contentEl.ownerDocument);

  /** How big Nodes, notes and the note being typed in are, before they are drawn (space/measure.ts). */
  readonly measuring = new Measuring({
    ctx: this.measureCtx,
    notes: this.notes,
    preview: () => this.s.editing.preview,
    editor: () => this.s.editing.editor,
    scale: () => this.s.viewport.scale,
    pictures: this.s.pictures,
    titleFiles: () => this.s.noteFiles.drawnFiles(),
    docBox: (id) => this.s.noteFiles.box(id),
    hint: () => pageHint(this.s.host.ownPath),
    times: () => !this.s.display.options.hideTimes,
  });

  /**
   * Draws the map (space/render.ts): lays the tree out with the text being typed, and draws the Nodes, lines, notes and
   * panels. It asks the screen for the pieces that are Obsidian's or the app's, and for what follows a redraw.
   */
  readonly map = new MapRender({
    host: this.s.host,
    viewport: this.s.viewport,
    measuring: this.measuring,
    notes: this.notes,
    parts: { statusBadge, refBadge, priorityBadge, pinBadge, linkBadge },
    linkCounts: () => this.s.backlinks.counts(),
    doorLooks: this.doorLooks,
    outsideSprints: () => this.s.outside.open,
    hungThrough: () => this.s.doorJoin.hungOf(this.s.host.doc?.sheets[0]),
    pins: this.s.pins,
    editing: () => this.s.editing,
    page: this.s.contentEl.ownerDocument,
    world: () => this.s.world,
    viewRect: () => this.s.svg.getBoundingClientRect(),
    // This tab's own place first (two tabs of one file each have theirs), else where the file was last seen.
    remembered: () => this.s.place.remembered(),
    topInset: () => this.s.bars.topCover,
    step: () => this.s.stage.step,
    shown: (root) => this.s.where.shown(root),
    hide: (shown, root) => this.s.display.hide(shown, root, this.s.look.keptInSight(), this.s.doorJoin.hungOf(this.s.host.doc?.sheets[0]) ?? undefined, (t) => this.s.objects.closedNow(t)),
    hideKey: () => this.s.display.key(this.s.host.selectedIds),
    mainBranches: (root) => this.s.where.mainBranches(root),
    floatingTops: (root) => this.s.where.floatingTops(root),
    mobile: () => this.s.shell.platform.isPhone,
    objects: this.s.objects,
    boundaries: this.s.boundaries,
    picked: this.s.connectors,
    freeFrames: this.s.freeFrames,
    pinned: () => this.s.widthDrag.pinned,
    titlePictures: this.s.titlePictures,
    lookAgain: () => { const had = this.s.pictures.missing.size > 0; this.s.pictures.missing.clear(); return had; },
    showView: () => this.s.room.showNotes(),
    viewSize: () => this.s.viewSize(),
    dragged: () => this.s.nodeDrag.fading,
    held: () => this.s.input.held,
    focused: () => this.focusedNode(),
    added: (g) => { this.s.links.mark(g); if (g.dataset.id) this.s.objects.placed(g.dataset.id); },
    far: { show: (src) => this.far?.show(src) },
    drawn: () => {
      this.s.links.redrawn(this.s.world);
      this.s.objects.placed();
      this.s.bars.minimap?.redrawn(); // the layout changed: its picture is made again
      this.s.applyTransform();
      this.s.notePages.sync();
      this.s.bars.update();
      this.s.noteFiles.missing();
    },
  });

  /** The canvas the plain Nodes are painted on when zoomed far out (V4c, space/farcanvas.ts). */
  private far: FarCanvas | null = null;

  /** The screen opens (its svg is made): the far look's canvas goes under it, and what changes how things are drawn is listened to. */
  open(until: (f: () => void) => void): void {
    const far = new FarCanvas({ parent: this.s.contentEl, under: this.s.svg, viewport: this.s.viewport, viewSize: () => this.s.viewSize() });
    this.far = far;
    until(() => { far.destroy(); if (this.far === far) this.far = null; });
    this.notes.onWrong = () => this.soon(); // a kept size was wrong: laid out again with the measured one
    // The device's look for kept sizes includes how a sample board comes out (boards and Sprint boxes keep theirs too, G2).
    this.notes.lookMore = () => this.s.localBoards.sample();
    until(() => this.notes.destroy());
    // A theme or font change changes how big notes are drawn.
    until(this.s.shell.onRestyle(() => { this.notes.reset(); this.measuring.reset(); this.s.objects.restyle(); this.far?.restyle(); this.map.forget(); this.because('css-change', () => this.s.render()); }));
    // Diagrams (note/diagram.ts): the drawer loads when the first one is met. What showed its code meanwhile is measured
    // and drawn again; the notes' own keys say which those are.
    until(onDiagrams(() => { this.measuring.reset(); this.map.forget(); this.because('diagrams', () => { if (this.s.host.doc) this.s.render(); }); }));
    // Pictures: drawn again when a file comes, goes or is renamed (or Obsidian's link index catches up), and when a
    // picture with no stored size has loaded and its size is known.
    this.notes.setPictures(this.s.pictures, (target, size, from) => { if (this.s.pictures.of(from ?? null).learn(target, size)) this.soon(); });
    // (A look-only screen has no bytes of a video until it is asked for: it is a card with its name and size.)
    if (!this.s.shell.viewOnly || this.s.stage.on) this.s.pictures.useFrames((target, pics) => this.s.frames.frame(target, pics));
    this.notes.showPages = this.s.pdfNotes.supported;
    this.notes.onBuilt = (note) => { this.s.links.mark(note); if (note.querySelector('.fn-pdf')) this.s.pdfNotes.soon(); };
    until(() => window.clearTimeout(this.timer));
  }

  /** No file is shown now: the far look paints nothing. */
  leftFile(): void { this.far?.show(null); }

  private timer = 0;
  /** Draws the map again in a moment (a burst of picture events makes one redraw). */
  soon(): void {
    if (this.timer) return;
    this.timer = window.setTimeout(() => { this.timer = 0; if (this.s.host.doc) this.s.render(); }, 50);
  }

  /** Runs [f], marking notes measured in it with [reason] (the debug report says why each was measured). */
  because(reason: string, f: () => void): void {
    this.notes.reason = reason;
    try { f(); } finally { this.notes.reason = 'redraw'; }
  }

  /** Where block [index] of the note drawn as [b] is, in map units (the box's width, the block's height); null when the note is not measured. */
  lineRect(b: Box, index: number): Rect | null {
    if (b.noteText === undefined) return null;
    const s = this.notes.lineSpans(b.noteText, Math.max(0, b.w - 2 * NOTE.padX), b.doc?.file)[index];
    // (A line behind Show all: the foot of what is shown.)
    const y = s && Math.min(s.y, b.doc?.textH ?? s.y);
    return s ? { x: b.x, y: b.y + NOTE.padY + y!, w: b.w, h: s.full } : null;
  }

  /** The Node whose drawing holds the keyboard focus (an editor in a board, a Sprint box or a note), or null. */
  private focusedNode(): string | null {
    let el: Element | null = this.s.contentEl.ownerDocument.activeElement;
    if (!el || !this.s.world.contains(el)) return null;
    while (el && el.parentElement !== (this.s.world as unknown as Element)) el = el.parentElement;
    return (el as SVGElement | null)?.dataset?.id ?? null;
  }
}
