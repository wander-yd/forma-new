// The minimap (docs/design/outline-view.md, O6): a small picture of the whole map at the bottom right of the space, with a
// box for the part the screen shows. Drag the box, or press anywhere in the picture, and the map moves there. Desktop and
// tablet; a phone is too small for it (it has the branch tabs and the outline instead).
//
// It is drawn from the layout boxes (one rectangle each, on a canvas), never from the page, so it does not make the map
// draw the Nodes that are off screen (docs/design/draw-visible.md). The numbers are space/minimap.ts's. The picture is
// made again only when the layout changed (a redraw) or the frame it shows changed; a pan only moves the box.

import type { Box } from '../layout';
import { MINIMAP, contentBounds, dotRects, fitMini, frameOf, miniRect, panDelta, showMinimap, type MiniMap, type Rect } from '../space/minimap';
import { ensureNoteStyles } from '../note/css';
import type { MapHost } from './host';
import { fingerUsed } from './ui';

/** Remembered on this device: "off" while the minimap is hidden (the command "Show / hide minimap"). */
const KEY = 'forma-minimap';

/** Has the user hidden the minimap on this device? */
export function minimapOff(): boolean {
  if (choice !== null) return choice;
  try { return localStorage.getItem(KEY) === 'off'; } catch { return false; }
}
/** The user's choice in this session: used when the device keeps no storage, so the command still works until Obsidian restarts. */
let choice: boolean | null = null;

export interface MinimapDeps {
  /** The boxes as laid out (the whole map, not only what is drawn). */
  boxes(): readonly Box[];
  /** The colour a box is drawn in on the map; null when nothing is drawn yet. */
  colour(b: Box): string | null;
  /** The part of the map on screen (map units) and the zoom; null while the view has no size. */
  view(): { visible: Rect; scale: number } | null;
  /** Moves the content [dx, dy] px on screen, as a drag of the map does. */
  moveBy(dx: number, dy: number): void;
  /** The minimap was shown or hidden by the user. */
  changed(): void;
}

/** The map's own box colour, and the one for the central Node and notes (a mid tone: it shows on a light and a dark theme). */
const ROOT = '#6b7a90', NOTE = '#8a8f98';

export class Minimap {
  readonly dom: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly box: HTMLElement;
  /** Counts the layouts: the picture is made again for a new one. */
  private layouts = 0;
  /** The bounds of the layout, found once for each layout (a pan must not scan every box). */
  private bounds: { layouts: number; content: Rect | null; count: number } | null = null;
  private drawnKey = '';
  /**
   * Where the map is in the picture. Kept while the layout and the zoom stay and the middle of the view is still in the
   * picture, so panning, dragging the box and letting go never rescale it under the pointer.
   */
  private fitted: { key: string; m: MiniMap } | null = null;
  private drag: { id: number; grab: { x: number; y: number } } | null = null;

  constructor(private readonly host: MapHost, private readonly deps: MinimapDeps) {
    const doc = host.contentEl.ownerDocument;
    ensureNoteStyles(doc);
    this.dom = doc.createElement('div');
    this.dom.className = 'fn-minimap';
    this.dom.setAttribute('role', 'img');
    this.dom.setAttribute('aria-label', 'Minimap: drag the box to move the view');
    this.dom.style.display = 'none';
    this.dom.style.width = `${MINIMAP.w}px`;
    this.dom.style.height = `${MINIMAP.h}px`;
    this.dom.style.right = `calc(${MINIMAP.gap}px + var(--fn-list-w, 0px))`; // clear of the page list
    this.canvas = doc.createElement('canvas');
    this.canvas.width = MINIMAP.w;
    this.canvas.height = MINIMAP.h;
    this.canvas.style.width = `${MINIMAP.w}px`;
    this.canvas.style.height = `${MINIMAP.h}px`;
    this.box = doc.createElement('div');
    this.box.className = 'fn-minimap-view';
    this.dom.append(this.canvas, this.box);
    host.contentEl.appendChild(this.dom);

    // Nothing of the map hears the pointer over the picture (a double press is not a new note, the wheel is not a zoom).
    for (const t of ['pointerup', 'click', 'dblclick', 'contextmenu', 'wheel']) this.dom.addEventListener(t, (e) => e.stopPropagation());
    this.dom.addEventListener('pointerdown', (e) => this.down(e));
    this.dom.addEventListener('pointermove', (e) => this.move(e));
    this.dom.addEventListener('pointerup', (e) => this.up(e));
    this.dom.addEventListener('pointercancel', (e) => this.up(e));
  }

  /** Is the picture there now? */
  get shown(): boolean { return this.dom.style.display !== 'none'; }

  /** The layout changed: the picture is made again at the next update. */
  redrawn(): void { this.layouts++; }

  /** Shows, hides and moves the box for the state now. Called after every redraw and move: it only draws the picture again when it changed. */
  update(): void {
    const view = this.host.platform.isPhone || minimapOff() || !this.host.view.doc ? null : this.deps.view();
    const boxes = view ? this.deps.boxes() : [];
    if (view && this.bounds?.layouts !== this.layouts) this.bounds = { layouts: this.layouts, content: contentBounds(boxes), count: boxes.length };
    const content = view ? this.bounds!.content : null;
    if (!view || !content || !(this.drag || showMinimap(content, view.visible, this.bounds!.count))) {
      this.dom.style.display = 'none';
      this.fitted = null;
      return;
    }
    this.dom.style.display = 'block';
    // In the corner, clear of Obsidian's status bar; over the round add buttons where a finger has them (the bottom bar).
    this.dom.style.bottom = `calc(${this.host.liftBottom} + ${fingerUsed(this.host.platform) ? 64 : 16}px)`;
    const key = `${this.layouts}|${view.scale}|${view.visible.w}|${view.visible.h}`;
    let m = this.fitted && this.fitted.key === key ? this.fitted.m : null;
    if (m) { // the middle of the view went off the picture (a wheel or a jump): fit again
      const c = miniRect(m, view.visible);
      if (c.x + c.w / 2 < 0 || c.x + c.w / 2 > MINIMAP.w || c.y + c.h / 2 < 0 || c.y + c.h / 2 > MINIMAP.h) m = null;
    }
    if (!m) { m = fitMini(frameOf(content, view.visible), MINIMAP); this.fitted = { key, m }; }
    const paintKey = `${this.layouts}|${m.scale}|${m.ox}|${m.oy}|${this.pixelRatio()}`;
    if (paintKey !== this.drawnKey) { this.paint(boxes, m); this.drawnKey = paintKey; }
    const r = miniRect(m, view.visible);
    Object.assign(this.box.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${Math.max(r.w, 4)}px`, height: `${Math.max(r.h, 4)}px` });
  }

  private pixelRatio(): number { return (this.dom.ownerDocument.defaultView?.devicePixelRatio ?? 1) || 1; }

  private paint(boxes: readonly Box[], m: MiniMap): void {
    // The window may have moved to a screen with another pixel ratio: the canvas gets the pixels it needs.
    const dpr = this.pixelRatio();
    if (this.canvas.width !== Math.round(MINIMAP.w * dpr)) { this.canvas.width = Math.round(MINIMAP.w * dpr); this.canvas.height = Math.round(MINIMAP.h * dpr); }
    const g = this.canvas.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, MINIMAP.w, MINIMAP.h);
    const dots = dotRects(boxes, m);
    // The branches are what one looks for: the Nodes below them are fainter. The central Node and the notes have a colour of their own.
    for (const faint of [true, false]) {
      g.globalAlpha = faint ? 0.5 : 1;
      boxes.forEach((b, i) => {
        if ((b.depth > 1) !== faint) return;
        const d = dots[i];
        g.fillStyle = b.depth <= 0 ? ROOT : b.noteLines ? NOTE : this.deps.colour(b) ?? ROOT;
        g.fillRect(d.x, d.y, d.w, d.h);
      });
    }
    g.globalAlpha = 1;
  }

  private at(e: PointerEvent): { x: number; y: number } {
    const r = this.dom.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private down(e: PointerEvent): void {
    e.stopPropagation(); // whatever button: the map under the picture does not start a gesture
    if (e.button !== 0 || !this.fitted) return;
    e.preventDefault(); // the title editor keeps its focus, and the picture is not selected as text
    const view = this.deps.view();
    if (!view) return;
    const m = this.fitted.m, p = this.at(e);
    const vr = miniRect(m, view.visible);
    const inside = p.x >= vr.x && p.x <= vr.x + vr.w && p.y >= vr.y && p.y <= vr.y + vr.h;
    // Grabbed on the box: it keeps the same spot under the pointer. Pressed beside it: its middle goes there.
    const grab = inside ? { x: p.x - vr.x, y: p.y - vr.y } : { x: vr.w / 2, y: vr.h / 2 };
    this.drag = { id: e.pointerId, grab };
    try { this.dom.setPointerCapture(e.pointerId); } catch { /* no capture: the move events stop at the edge */ }
    this.dom.classList.add('fn-minimap-drag');
    this.follow(p);
  }

  private move(e: PointerEvent): void {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    e.stopPropagation();
    this.follow(this.at(e));
  }

  private up(e: PointerEvent): void {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    e.stopPropagation();
    try { this.dom.releasePointerCapture(e.pointerId); } catch { /* it was not captured */ }
    this.drag = null;
    this.dom.classList.remove('fn-minimap-drag');
  }

  /** The box follows picture point [p]: the map is moved by the difference. */
  private follow(p: { x: number; y: number }): void {
    const view = this.deps.view();
    if (!this.drag || !this.fitted || !view) return;
    const d = panDelta(this.fitted.m, view.visible, view.scale, p, this.drag.grab);
    if (Math.abs(d.dx) < 0.01 && Math.abs(d.dy) < 0.01) return;
    this.deps.moveBy(d.dx, d.dy);
  }

  /** The command "Show / hide minimap". */
  toggle(): void {
    choice = !minimapOff();
    try { localStorage.setItem(KEY, choice ? 'off' : 'on'); } catch { /* no storage: the choice lasts until Obsidian restarts */ }
    this.deps.changed();
  }

  destroy(): void { this.dom.remove(); }
}

