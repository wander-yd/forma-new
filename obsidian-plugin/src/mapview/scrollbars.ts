// The scroll bars of a page (docs/design/page-space.md): two thin bars, right and bottom, that show where the view is on the
// page, like OneNote's. They appear when the view moves (and while the mouse moves over the space), and fade when idle. On a
// computer the thumb can be dragged; on a phone the bars only show for a moment while the view moves and never take a touch.
// A mind map has none. The numbers are space/scrollbars.ts's.

import type { Box } from '../layout';
import { ensureNoteStyles } from '../note/css';
import { contentBounds } from '../space/minimap';
import { scrollThumbs, type Bars, type Thumb } from '../space/scrollbars';
import type { Edge, Rect, Size } from '../space/viewport';
import type { MapHost } from './host';

/** How long the bars stay after the view last moved (ms). */
export const SCROLLBAR_SHOW_MS = 1000;
/** Px between a bar and the edge of the space, and the room kept at the far end for the other bar. */
const GAP = 3, END = 14, START = 6;

export interface ScrollbarDeps {
  /** The page's edge; null on a mind map (no bars). */
  edge(): Edge | null;
  /** The boxes as laid out. */
  boxes(): readonly Box[];
  /** The part of the page on screen (content units) with the zoom and the view's size; null while the view has no size. */
  view(): { visible: Rect; scale: number; size: Size } | null;
  /** Px at the top of the space that the bar over it covers. */
  topInset(): number;
  /** Moves the content [dx, dy] px on screen, as a drag of the map does. */
  moveBy(dx: number, dy: number): void;
}

type Axis = 'h' | 'v';

export class Scrollbars {
  private readonly bars: Record<Axis, { track: HTMLElement; thumb: HTMLElement }>;
  private timer = 0;
  private hovered = false;
  /** [grab]: px from the start of the thumb to the pointer when it was taken. */
  private drag: { id: number; axis: Axis; grab: number } | null = null;
  /** Where the view was when the bars were last drawn: a redraw that did not move it (typing) does not show them. */
  private seen = '';
  /** The bounds of the page's boxes, found again only for another set of boxes (a pan or a mouse move must not scan them all). */
  private bounds: { boxes: readonly Box[]; count: number; rect: Rect | null } | null = null;
  private readonly onMouse = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return;
    if (this.shown) this.arm(); // already there: only stay a little longer (no new numbers for a mouse move)
    else this.show();
  };

  constructor(private readonly host: MapHost, private readonly deps: ScrollbarDeps) {
    const doc = host.contentEl.ownerDocument;
    ensureNoteStyles(doc);
    const make = (axis: Axis) => {
      const track = doc.createElement('div');
      track.className = `fn-scrollbar fn-scroll-${axis}`;
      track.style.display = 'none';
      const thumb = doc.createElement('div');
      thumb.className = 'fn-scroll-thumb';
      track.appendChild(thumb);
      host.contentEl.appendChild(track);
      if (!host.platform.isPhone) this.listen(thumb, axis);
      else track.classList.add('fn-scroll-touch'); // no touch is taken by a bar on a phone
      return { track, thumb };
    };
    this.bars = { h: make('h'), v: make('v') };
    host.contentEl.addEventListener('pointermove', this.onMouse);
  }

  /** Are the bars on screen now? */
  get shown(): boolean { return this.bars.h.track.classList.contains('fn-scroll-on') || this.bars.v.track.classList.contains('fn-scroll-on'); }

  /** The view may have moved: if it did, the bars show for a moment; if not, they only follow what is shown. */
  moved(): void {
    const view = this.deps.view();
    const key = view ? `${view.visible.x}|${view.visible.y}|${view.scale}|${view.size.w}|${view.size.h}` : '';
    const same = key === this.seen;
    this.seen = key;
    if (!same) this.show();
    else if (this.shown) this.place();
  }

  /** Draws the thumbs for the view now and shows them for a moment (until the mouse leaves one, or a drag ends). */
  show(): void {
    const b = this.place();
    for (const axis of ['h', 'v'] as const) this.bars[axis].track.classList.toggle('fn-scroll-on', !!b[axis]);
    this.arm();
  }

  /** The bars stay for another moment. */
  private arm(): void {
    const win = this.host.contentEl.ownerDocument.defaultView;
    if (!win) return;
    if (this.timer) win.clearTimeout(this.timer);
    this.timer = win.setTimeout(() => {
      this.timer = 0;
      if (this.hovered || this.drag) return; // the thumb is under the mouse or held: it stays
      for (const axis of ['h', 'v'] as const) this.bars[axis].track.classList.remove('fn-scroll-on');
    }, SCROLLBAR_SHOW_MS);
  }

  /** Sets the tracks and thumbs; returns the thumbs (null for an axis with no bar). */
  private place(): Bars {
    const none: Bars = { h: null, v: null };
    const edge = this.deps.edge(), view = this.deps.view();
    // Hidden while the pointer is on a thumb, no leave event may come: nothing is hovered or held then.
    const hide = (): Bars => { for (const a of ['h', 'v'] as const) this.bars[a].track.style.display = 'none'; this.hovered = false; this.drag = null; return none; };
    if (!edge || !view || view.size.w <= 0 || view.size.h <= 0) return hide();
    const content = this.content();
    if (!content) return hide();
    const top = this.deps.topInset() + START;
    const track = { h: view.size.w - START - END, v: view.size.h - top - END };
    const b = scrollThumbs(content, edge, view.visible, view.scale, track);
    const h = this.bars.h, v = this.bars.v;
    h.track.style.display = b.h ? 'block' : 'none';
    v.track.style.display = b.v ? 'block' : 'none';
    if (!b.h && !b.v) { this.hovered = false; this.drag = null; }
    Object.assign(h.track.style, { left: `${START}px`, bottom: `${GAP}px`, width: `${track.h}px` });
    Object.assign(v.track.style, { right: `calc(${GAP}px + var(--fn-list-w, 0px))`, top: `${top}px`, height: `${track.v}px` }); // clear of the page list
    if (b.h) Object.assign(h.thumb.style, { width: `${b.h.len}px`, transform: `translateX(${b.h.pos}px)` });
    if (b.v) Object.assign(v.thumb.style, { height: `${b.v.len}px`, transform: `translateY(${b.v.pos}px)` });
    return b;
  }

  private listen(thumb: HTMLElement, axis: Axis): void {
    // Nothing of the map hears the pointer on a thumb (no selection box, no deselect, no new note).
    for (const t of ['pointerup', 'click', 'dblclick', 'contextmenu', 'wheel']) thumb.addEventListener(t, (e) => e.stopPropagation());
    thumb.addEventListener('pointerenter', () => { this.hovered = true; });
    thumb.addEventListener('pointerleave', () => { this.hovered = false; if (!this.drag) this.show(); });
    thumb.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.button !== 0) return;
      e.preventDefault(); // the title editor keeps its focus, and nothing is selected as text
      const at = axis === 'h' ? e.clientX : e.clientY, r = thumb.getBoundingClientRect();
      this.drag = { id: e.pointerId, axis, grab: at - (axis === 'h' ? r.left : r.top) };
      try { thumb.setPointerCapture(e.pointerId); } catch { /* no capture: the move events stop at the edge */ }
      thumb.classList.add('fn-scroll-drag');
    });
    thumb.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || d.axis !== axis || e.pointerId !== d.id) return;
      e.stopPropagation();
      const t: Thumb | null = this.currentThumbs()[axis];
      if (!t) return;
      // The thumb goes where the pointer holds it (the same spot of it under the pointer), the content the other way, by
      // the thumb's own ratio. A move the page's edge stopped is made up when the pointer comes back: no drift.
      const r = this.bars[axis].track.getBoundingClientRect();
      const want = (axis === 'h' ? e.clientX - r.left : e.clientY - r.top) - d.grab;
      const dpx = want - t.pos;
      if (Math.abs(dpx) < 0.01) return;
      if (axis === 'h') this.deps.moveBy(-dpx * t.k, 0); else this.deps.moveBy(0, -dpx * t.k);
    });
    const end = (e: PointerEvent): void => {
      const d = this.drag;
      if (!d || d.axis !== axis || e.pointerId !== d.id) return;
      e.stopPropagation();
      try { thumb.releasePointerCapture(e.pointerId); } catch { /* it was not captured */ }
      this.drag = null;
      thumb.classList.remove('fn-scroll-drag');
      this.show();
    };
    thumb.addEventListener('pointerup', end);
    thumb.addEventListener('pointercancel', end);
  }

  /** The bounds of the boxes, kept for the same boxes. */
  private content(): Rect | null {
    const boxes = this.deps.boxes();
    if (!this.bounds || this.bounds.boxes !== boxes || this.bounds.count !== boxes.length) this.bounds = { boxes, count: boxes.length, rect: contentBounds(boxes) };
    return this.bounds.rect;
  }

  private currentThumbs(): Bars {
    const edge = this.deps.edge(), view = this.deps.view();
    const content = this.content();
    if (!edge || !view || !content) return { h: null, v: null };
    const top = this.deps.topInset() + START;
    return scrollThumbs(content, edge, view.visible, view.scale, { h: view.size.w - START - END, v: view.size.h - top - END });
  }

  destroy(): void {
    const win = this.host.contentEl.ownerDocument.defaultView;
    if (this.timer) win?.clearTimeout(this.timer);
    this.host.contentEl.removeEventListener('pointermove', this.onMouse);
    this.bars.h.track.remove();
    this.bars.v.track.remove();
  }
}
