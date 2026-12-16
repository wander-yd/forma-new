// The canvas of the far look (speed plan V4c, docs/design/big-map-open.md section 6): the plain Nodes whose words are
// too small to read, painted together under the map's SVG instead of one SVG group each. What to paint is
// space/render.ts's (FarSource), the shapes are space/far.ts's; this only puts them on the canvas, at the view's
// transform, at once (a paint in the next frame would trail the SVG while the map moves) and only when what it paints or
// the view changed. It never takes a pointer (pointer-events: none): a tap, a drag, a box selection or
// the note window find their Node in the layout, as they do for the SVG.

import { farItems, farScene, type Curve, type FarItem, type Rect } from './far';
import type { FarPainter, FarSource } from './render';
import type { Viewport } from './viewport';
import { FOLD_DISTANCE } from '../fold';

export interface FarCanvasDeps {
  /** The element the canvas goes in, and the map's SVG it sits under (both in the same box). */
  parent: HTMLElement;
  under: Element;
  viewport: Viewport;
  /** The view's size on screen (px), or null while it has none. */
  viewSize(): { w: number; h: number } | null;
}

/** The canvas has at most this many pixels per screen pixel: shapes, not words, need no more, and a phone's memory is kept. */
const MAX_RATIO = 2;
/** How strong the grey of the bars is: the theme's text colour this much over the background (grey on a light and a dark theme). */
const BAR_ALPHA = 0.3;
/** The central Node's bars: light on its dark box, as its words are. */
const ROOT_BAR = 'rgba(255, 255, 255, 0.55)';
/** What render.ts fills the central Node with, and the faint fill of a main branch (its colour + "22"). */
const ROOT_FILL = '#2b3a4e';

export class FarCanvas implements FarPainter {
  readonly el: HTMLCanvasElement;
  private src: FarSource | null = null;
  /** What was painted last and at which view: the same again is not painted again. */
  private last: { src: FarSource; key: string } | null = null;
  /** The items of [src], worked out at its first paint (a pan paints them again). */
  private items: { src: FarSource; items: FarItem[] } | null = null;
  /** Something is on the canvas. */
  private painted = false;
  /** The theme's text colour, read once (and again after a theme change). */
  private ink: string | null = null;

  constructor(private readonly d: FarCanvasDeps) {
    const doc = d.parent.ownerDocument;
    this.el = doc.createElement('canvas');
    this.el.className = 'fn-far';
    this.el.setAttribute('aria-hidden', 'true');
    Object.assign(this.el.style, { position: 'absolute', left: '0', top: '0', display: 'none', pointerEvents: 'none', color: 'var(--forma-text-normal)' });
    d.parent.insertBefore(this.el, d.under);
  }

  private get win(): Window | null { return this.el.ownerDocument.defaultView; }

  show(src: FarSource | null): void {
    this.src = src;
    if (!src) this.items = null;
    if (src) this.paint();
    else if (this.painted) this.clear();
  }

  /** The theme or font changed: the colours are read again. */
  restyle(): void {
    this.ink = null;
    this.last = null;
    if (this.src) this.paint();
  }

  destroy(): void {
    this.src = null;
    this.el.remove();
  }

  /** Nothing on the canvas, and it gives its memory back. */
  private clear(): void {
    this.el.width = 0;
    this.el.height = 0;
    this.el.style.display = 'none';
    this.painted = false;
    this.last = null;
  }

  private paint(): void {
    const src = this.src, size = this.d.viewSize();
    if (!src || !size) { if (this.painted) this.clear(); return; }
    const ratio = Math.min(MAX_RATIO, this.win?.devicePixelRatio || 1);
    const w = Math.round(size.w * ratio), h = Math.round(size.h * ratio);
    const { tx, ty, scale } = this.d.viewport.pan;
    const key = `${tx}|${ty}|${scale}|${w}|${h}`;
    if (this.last && this.last.src === src && this.last.key === key) return;
    const el = this.el;
    if (el.width !== w || el.height !== h) {
      el.width = w;
      el.height = h;
      el.style.width = `${size.w}px`;
      el.style.height = `${size.h}px`;
    }
    el.style.display = 'block';
    const g = el.getContext('2d');
    if (!g) return;
    this.ink ??= this.el.ownerDocument.defaultView?.getComputedStyle(el).color || '#222222';
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    this.painted = true;
    this.last = { src, key };
    g.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * tx, ratio * ty);
    if (this.items?.src !== src) this.items = { src, items: farItems(src.boxes, src.ids, src.colourOf, src.widthOf, FOLD_DISTANCE) };
    const scene = farScene(this.items.items, this.d.viewport.visible(size));
    /** A line is never thinner than one screen pixel. */
    const thick = (width: number): number => Math.max(width, 1 / scale);
    g.lineCap = 'butt';
    // As render.ts orders it: the lines, then the boxes on top, each box with its underline, chips and words.
    for (const [key, s] of scene.strokes) {
      if (s.curves.length === 0) continue;
      g.strokeStyle = key.slice(0, key.lastIndexOf('|'));
      g.lineWidth = thick(s.width);
      g.beginPath();
      for (const c of s.curves) curve(g, c);
      g.stroke();
    }
    g.fillStyle = ROOT_FILL;
    for (const r of scene.roots) { g.beginPath(); rounded(g, r, 10); g.fill(); }
    for (const { colour, rect } of scene.branches) {
      g.beginPath();
      rounded(g, rect, 6);
      g.fillStyle = `${colour}22`;
      g.fill();
      g.strokeStyle = colour;
      g.lineWidth = thick(1.5);
      g.stroke();
    }
    for (const [key, s] of scene.strokes) {
      if (s.segs.length === 0) continue;
      g.strokeStyle = key.slice(0, key.lastIndexOf('|'));
      g.lineWidth = thick(s.width);
      g.beginPath();
      for (const r of s.segs) { g.moveTo(r.x, r.y); g.lineTo(r.x + r.w, r.y); }
      g.stroke();
    }
    for (const t of scene.tags) { g.fillStyle = t.fill; g.beginPath(); rounded(g, t.rect, t.rect.h / 2); g.fill(); }
    bars(g, scene.bars, this.ink, BAR_ALPHA);
    bars(g, scene.rootBars, ROOT_BAR, 1);
  }
}

function curve(g: CanvasRenderingContext2D, c: Curve): void {
  g.moveTo(c.x1, c.y1);
  g.lineTo(c.fx, c.y1);
  g.bezierCurveTo(c.mid, c.y1, c.mid, c.y2, c.x2, c.y2);
}

function rounded(g: CanvasRenderingContext2D, r: Rect, radius: number): void {
  if (typeof g.roundRect === 'function') g.roundRect(r.x, r.y, r.w, r.h, Math.min(radius, r.w / 2, r.h / 2));
  else g.rect(r.x, r.y, r.w, r.h);
}

/** All of [rects] as one fill. */
function bars(g: CanvasRenderingContext2D, rects: readonly Rect[], colour: string, alpha: number): void {
  if (rects.length === 0) return;
  g.globalAlpha = alpha;
  g.fillStyle = colour;
  g.beginPath();
  for (const r of rects) g.rect(r.x, r.y, r.w, r.h);
  g.fill();
  g.globalAlpha = 1;
}
