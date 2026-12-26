// The viewport: where the content of a view is on screen (a pan in px and a zoom), and the only code that changes it
// (refactor R7a, docs/design/code-architecture.md). Everything else reads tx / ty / scale and asks here for a move:
// a pan, a zoom, a fit, a jump, or a reveal. A reveal names its reason, and only some reasons may move the view, so a
// redraw, a paste or a size drag cannot make it drift (docs/design/viewport-drift.md).
//
// Nothing here knows what is drawn: points and rectangles only. The Forma space uses it today; anything else that
// pans and zooms (a Gantt, a planner page: docs/design/planner-views.md) can own one the same way. No DOM, no
// Obsidian: the owner says how big the view is and draws the new position when told.

import { FAR_STOP, MAX_ZOOM, MIN_ZOOM } from '../zoom';
import { usable } from './viewmemory';

export interface Point { x: number; y: number }
export interface Size { w: number; h: number }
export interface Rect extends Point, Size {}

/** Where the content is: screen = content × scale + (tx, ty). */
export interface Pan { tx: number; ty: number; scale: number }

/**
 * Why something should be brought into view. The first four may move the view; the last two never do, they are named
 * so that the code that asks says what it is doing.
 * - navigate: the user went somewhere (arrow keys, Open on a notice, Show Sprint, a followed link).
 * - caret: the user's own edit moved the caret (typing, a new line, an indent).
 * - editor: an editor opened, and its caret must be seen.
 * - keyboard: the visible part of the view changed under an open editor (the soft keyboard, the pane's size).
 * - resize: a size drag (a table border, a picture, a box). The caret did not move.
 * - content: the content changed without the user going anywhere (paste, delete, undo, a redraw).
 */
export type RevealReason = 'navigate' | 'caret' | 'editor' | 'keyboard' | 'resize' | 'content';

const MOVES: Record<RevealReason, boolean> = {
  navigate: true, caret: true, editor: true, keyboard: true, resize: false, content: false,
};

/** May a reveal for [reason] move the view? */
export function mayReveal(reason: RevealReason): boolean { return MOVES[reason]; }

/** What to bring into view, in screen px. */
export interface RevealTarget {
  rect: Rect;
  /** Text is being typed there: an axis the target is not cut off on gets no margin. */
  typing: boolean;
  /** Px at the bottom of the view that something covers (the buttons while typing). */
  below?: number;
  /** Px at the top of the view that something covers (the format bar fixed there while typing). */
  above?: number;
}

/** A reveal that happens in a moment, if it is still wanted then. */
export interface RevealRequest {
  /** Is it still about what it was made for (the same file, selection and editor, no finger down)? */
  current(): boolean;
  /** What to show, measured when the delay is over. Null: nothing. */
  target(): RevealTarget | null;
}

/** How long a reveal waits (ms): the layout and the keyboard settle first, and a newer request replaces it. */
export const REVEAL_DELAY = 200;

/**
 * A hard stop at the top and left of the content (a page, docs/design/page-space.md): the content point ([x], [y]) -
 * its top-left corner - may come no further from the view's left and top than [left] and [top] px, at any zoom. The
 * right and the bottom end one screen past the last thing: [far] is the bottom-right corner of everything on the page
 * (content), and the view's left and top edges may go no further than it, so the last thing can be at the view's left
 * or top edge and no more. No [far]: the right and the bottom are free.
 */
export interface Edge {
  x: number; y: number; left: number; top: number; far?: { x: number; y: number };
  /**
   * With [far]: px of the page that stay in view when the view is at its far end (pagepad.ts: the setting's extra space), so
   * the view's left (top) edge may go to [far] less this much (px, at any zoom). None: 0, a whole view of nothing past it.
   */
  hold?: { x: number; y: number };
}

/** What the viewport needs of its owner. */
export interface ViewportHost {
  /** The size of the view now, in px. */
  size(): Size;
  /** Draws the content at the new position. Called after every move but a fit and a jump (see fit, jumpTo). */
  apply(): void;
  /**
   * The rectangle round everything there is, in content px, asked at every zoom: zooming out stops at FAR_STOP, or
   * lower where all of it needs that. Null (or absent): zooming out stops at the range's lowest zoom.
   */
  content?(): Rect | null;
  /** The edge a page stops the view at, asked at every move; null (or absent): none, as on a mind map. */
  edge?(): Edge | null;
  /** The clock a reveal waits on: the page's own timers (view.ts), or a fake one in the tests. Without one, a reveal never fires. */
  timers?: { later(f: () => void, ms: number): number; cancel(id: number): void };
}

/** No clock: a file that only calculates cannot reach the page's timers, so the page passes its own (see ViewportHost.timers). */
const CLOCK: NonNullable<ViewportHost['timers']> = { later: () => 0, cancel: () => {} };

/**
 * The pan and zoom that show all of [content] in a view of [view] px with [pad] px clear all round, never zoomed in
 * past [max]. Null when there is nothing to fit or no room to fit it in.
 */
export function fitPan(content: Rect | null, view: Size, pad = 24, max = 1.5): Pan | null {
  if (!content || view.w <= 2 * pad || view.h <= 2 * pad) return null;
  const scale = Math.min(max, (view.w - 2 * pad) / content.w, (view.h - 2 * pad) / content.h);
  return {
    scale,
    tx: (view.w - content.w * scale) / 2 - content.x * scale,
    ty: (view.h - content.h * scale) / 2 - content.y * scale,
  };
}

/**
 * How far to move the view so that [r] (screen px) is seen, like Xmind's viewportMetricsToRevealArea: the visible
 * area is the view minus a margin of max(20 px, 5%); the least move that fits the rectangle inside, or its middle to
 * the middle when it does not fit. While [typing], [below] px at the bottom are covered, and the margin applies only
 * on an axis the rectangle is cut off on: a keyboard covering the bottom must not pull a visible first column
 * sideways. [above] px at the top are covered the same way (the bar fixed there): the margin there is at least that.
 * Less than a pixel is no move.
 */
export function revealShift(r: Rect, view: Size, typing: boolean, below = 0, above = 0): Point {
  const none = { x: 0, y: 0 };
  const W = view.w, H = view.h;
  if (!W || !H) return none;
  const usableH = H - below;
  if (usableH <= 0) return none;
  const mx = typing && r.x >= 0 && r.x + r.w <= W ? 0 : Math.max(20, 0.05 * W);
  const my = typing && r.y >= above && r.y + r.h <= usableH ? 0 : Math.max(20, 0.05 * H);
  const top = Math.max(my, above), left = mx, right = W - mx, bottom = usableH - my;
  let dx = 0, dy = 0;
  if (r.w <= right - left && r.h <= bottom - top) {
    if (r.x < left) dx = left - r.x;
    else if (r.x + r.w > right) dx = right - (r.x + r.w);
    if (r.y < top) dy = top - r.y;
    else if (r.y + r.h > bottom) dy = bottom - (r.y + r.h);
  } else {
    dx = (left + right) / 2 - (r.x + r.w / 2);
    dy = (top + bottom) / 2 - (r.y + r.h / 2);
  }
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return none;
  return { x: dx, y: dy };
}

export class Viewport {
  /** The numbers. Written in this file only (src/space/viewport.test.ts checks). */
  private readonly at: Pan = { tx: 40, ty: 40, scale: 1 };
  private wasFitted = false;
  private wasTouched = false;
  /** How far under the stop the view was when zoomed (a fit, a kept position, content that shrank); Infinity: not under it. */
  private below = Infinity;
  /** The stop [below] was noted against: when the map or the view's size changes it, the old low place is forgotten. */
  private belowFor = 0;
  private timer = 0;

  constructor(
    private readonly host: ViewportHost,
    private readonly limits: { min: number; max: number } = { min: MIN_ZOOM, max: MAX_ZOOM },
  ) {}

  get tx(): number { return this.at.tx; }
  get ty(): number { return this.at.ty; }
  get scale(): number { return this.at.scale; }
  /** Where the view is, as a value to keep (the way back from a link). */
  get pan(): Pan { return { ...this.at }; }
  /** Was the content fitted to the view since the last unfit? */
  get fitted(): boolean { return this.wasFitted; }
  /**
   * Did the user (a drag, a zoom, a pinch), a followed link or Recentre put the view somewhere since the last unfit? Only
   * then is the position worth keeping. A reveal (the view following the caret, a new Node or a keyboard) is the program's
   * move, not a place the user chose, so it does not count.
   */
  get touched(): boolean { return this.wasTouched; }

  // ---------------------------------------------------------------- content <-> screen

  /** The content point under screen point [p]. */
  toWorld(p: Point): Point {
    return { x: (p.x - this.at.tx) / this.at.scale, y: (p.y - this.at.ty) / this.at.scale };
  }

  /** Where content point [p] is on screen. */
  toScreen(p: Point): Point {
    return { x: this.at.tx + p.x * this.at.scale, y: this.at.ty + p.y * this.at.scale };
  }

  /** Where content rectangle [r] is on screen. */
  rectToScreen(r: Rect): Rect {
    return { ...this.toScreen(r), w: r.w * this.at.scale, h: r.h * this.at.scale };
  }

  /** The part of the content that a view of [size] px shows. */
  visible(size: Size): Rect {
    return { x: -this.at.tx / this.at.scale, y: -this.at.ty / this.at.scale, w: size.w / this.at.scale, h: size.h / this.at.scale };
  }

  // ---------------------------------------------------------------- moves the user makes

  /** Moves the content [dx, dy] px on screen (a drag, a wheel, the edge while dragging). */
  panBy(dx: number, dy: number): void {
    this.at.tx += dx;
    this.at.ty += dy;
    this.keep();
    this.wasTouched = true;
    this.host.apply();
  }

  /** Zooms to [scale] (kept within the limits); the content under screen point [p] stays there. */
  zoomAt(p: Point, scale: number): void {
    this.zoomAbout(p, scale);
    this.keep();
    this.wasTouched = true;
    this.host.apply();
  }

  /**
   * Two fingers: zooms to [scale] about [from], where their middle was, then follows the middle to [to]. One move, so
   * it is drawn once.
   */
  pinch(from: Point, to: Point, scale: number): void {
    this.zoomAbout(from, scale);
    this.at.tx += to.x - from.x;
    this.at.ty += to.y - from.y;
    this.keep();
    this.wasTouched = true;
    this.host.apply();
  }

  /**
   * Holds the view at the host's edge: the top-left corner of the content no further in than its margin, and the view's
   * left and top edges no further out than the far end. A zoom or a
   * pinch is held the same way after it is made, so at the edge the content under the cursor may slide a little (as in
   * OneNote); the view never leaves the page.
   */
  private keep(): void {
    const e = this.host.edge?.();
    if (!e) return;
    const s = this.at.scale;
    if (e.far) { // the far end first: the near edge wins if a page is so small that both cannot hold
      const minX = -e.far.x * s + (e.hold?.x ?? 0), minY = -e.far.y * s + (e.hold?.y ?? 0);
      if (this.at.tx < minX) this.at.tx = minX;
      if (this.at.ty < minY) this.at.ty = minY;
    }
    if (this.at.tx > e.left - e.x * s) this.at.tx = e.left - e.x * s;
    if (this.at.ty > e.top - e.y * s) this.at.ty = e.top - e.y * s;
  }

  /** Where zooming out stops for what there is to show now. */
  private stop(): number {
    const whole = fitPan(this.host.content?.() ?? null, this.host.size(), undefined, Infinity);
    return whole ? Math.min(FAR_STOP, whole.scale) : this.limits.min;
  }

  private zoomAbout(p: Point, scale: number): void {
    // A scale that is not a number (two fingers that began on one point) is ignored. The view may sit under the stop (a
    // fit of a very wide space, a kept position, deleted Nodes): zooming out then stays there and never zooms in, and a
    // pinch back in a gesture can still return to it.
    if (!Number.isFinite(scale)) return;
    const stop = this.stop();
    if (stop !== this.belowFor) { this.below = Infinity; this.belowFor = stop; }
    if (this.at.scale < stop) this.below = Math.min(this.below, this.at.scale);
    const s = Math.min(this.limits.max, Math.max(Math.min(stop, this.below), scale));
    if (s >= stop) this.below = Infinity; // back in the normal range: the stop holds again
    this.at.tx = p.x - ((p.x - this.at.tx) * s) / this.at.scale;
    this.at.ty = p.y - ((p.y - this.at.ty) * s) / this.at.scale;
    this.at.scale = s;
  }

  // ---------------------------------------------------------------- jumps

  // A jump and a fit set the whole position, zoom included, and what is drawn depends on the zoom: the owner draws
  // everything again after a jump, and asks for a fit in the middle of a draw. So neither calls apply. Both take the
  // numbers as they are given: the zoom limits are for the user's own zooming (a very wide map fits below them). Only
  // a page's edge (host.edge) holds them.

  /** Goes to [pan] as it is: where a followed link lands, and the way back. The owner then draws again. */
  jumpTo(pan: Pan): void {
    this.at.tx = pan.tx;
    this.at.ty = pan.ty;
    this.at.scale = pan.scale;
    this.below = Infinity;
    this.keep();
    this.wasTouched = true;
  }

  /** Shows [pan] as it is, past any limit: the place of a step of a Pitch. The draw that asks for it shows it. */
  show(pan: Pan): void {
    this.at.tx = pan.tx;
    this.at.ty = pan.ty;
    this.at.scale = pan.scale;
    this.below = Infinity;
    this.wasFitted = true;
  }

  /**
   * Fits [content] into a view of [view] px (see fitPan); false when it cannot yet (nothing drawn, no size), and
   * then the view stays unfitted. The draw that asks for it shows it.
   */
  fit(content: Rect | null, view: Size, pad?: number, max?: number): boolean {
    const to = fitPan(content, view, pad, max);
    if (!to) return false;
    this.at.tx = to.tx;
    this.at.ty = to.ty;
    this.at.scale = to.scale;
    this.below = Infinity;
    this.keep();
    this.wasFitted = true;
    return true;
  }

  /**
   * Opens a file's view: where it was last seen ([remembered]) if that still shows some of [content], else at [start]
   * (a page's top left, a phone's middle of a big map), else fitted (see fit). False when it cannot yet (no size, nothing drawn), and then the view stays unfitted. Like a fit, it does not
   * apply: the draw that asks for it shows it. A remembered position does not count as touched until the user moves.
   */
  open(content: Rect | null, view: Size, remembered: Pan | null, start: Pan | null = null): boolean {
    if (!fitPan(content, view)) return false;
    // A page (docs/design/page-space.md) starts at its top left, a big map on a phone at its middle, instead of fitted.
    const at = remembered && usable(remembered, content, view) ? remembered : start;
    if (at) {
      this.at.tx = at.tx;
      this.at.ty = at.ty;
      this.at.scale = at.scale;
      this.below = Infinity;
      this.keep();
      this.wasFitted = true;
      return true;
    }
    return this.fit(content, view);
  }

  /**
   * Recentre: fits [target] (the central Node and its first branches) into the view, never zoomed in past 150%. Like a
   * fit it does not apply (the owner draws again), but it is the user's own move, so it is kept. False when there is
   * nothing to go to or no room.
   */
  recentre(target: Rect | null, view: Size): boolean {
    if (!this.fit(target, view)) return false;
    this.wasTouched = true;
    return true;
  }

  /** The next draw opens the view again (a file was opened). */
  unfit(): void {
    this.below = Infinity;
    this.wasFitted = false;
    this.wasTouched = false;
  }

  // ---------------------------------------------------------------- reveal

  /**
   * Brings [target] into view now, by the least move, if [reason] may move the view. True when the view moved.
   */
  reveal(reason: RevealReason, target: RevealTarget | null): boolean {
    if (!MOVES[reason] || !target) return false;
    const d = revealShift(target.rect, this.host.size(), target.typing, target.below ?? 0, target.above ?? 0);
    if (d.x === 0 && d.y === 0) return false;
    const was = { tx: this.at.tx, ty: this.at.ty };
    this.at.tx += d.x;
    this.at.ty += d.y;
    this.keep();
    // A page's edge may stop all of the move: then nothing moved and nothing is drawn again.
    if (this.at.tx === was.tx && this.at.ty === was.ty) return false;
    this.host.apply();
    return true;
  }

  /**
   * Brings what [request] names into view in a moment, if [reason] may move the view. A newer request takes the place
   * of the one waiting: an old request is never pointed at a new target. Null: there is nothing to show, and nothing
   * waits any more. A reason that may not move the view starts nothing and stops nothing.
   */
  revealSoon(reason: RevealReason, request: RevealRequest | null): void {
    if (!MOVES[reason]) return;
    this.cancelReveal();
    if (!request) return;
    this.timer = (this.host.timers ?? CLOCK).later(() => {
      this.timer = 0;
      if (request.current()) this.reveal(reason, request.target());
    }, REVEAL_DELAY);
  }

  /** Drops the reveal that is waiting: the user did something else. */
  cancelReveal(): void {
    if (this.timer) (this.host.timers ?? CLOCK).cancel(this.timer);
    this.timer = 0;
  }

  /** Is a reveal waiting? */
  get revealPending(): boolean { return this.timer !== 0; }
}
