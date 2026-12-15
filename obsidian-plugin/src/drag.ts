// Telling a drag from a pan or a tap, for one finger or the mouse. No
// Obsidian or DOM here, so it can be tested and reused by other views.
//
// Xmind (the XMind research notes (not published), "Long press, drag and multi-select"):
//  - touch: hold a topic 300 ms without moving more than 8 px to lift it;
//    moving first is a pan;
//  - mouse: press on a topic and move to drag it (Xmind's mouse slop is
//    2 px; we use 4 so a shaky click still selects);
//  - empty space: touch, hold 300 ms to start a selection box (moving first pans); mouse, a left-drag draws
//    the box and a right-drag pans (the XMind research notes (not published), "Box (marquee) selection").

export const MAP_LONG_PRESS_MS = 300;
export const TOUCH_SLOP = 8;
export const MOUSE_SLOP = 4;

export type Mode = 'pending' | 'pan' | 'drag' | 'box';

export interface Pt { x: number; y: number }

export class DragGesture {
  mode: Mode = 'pending';
  readonly start: Pt;

  /**
   * [topicId]: the topic under the pointer when it went down (null = empty space). [box]: nothing at all is
   * under it, so a box may start there (a note's body has no topic id but is not empty). [panOnly]: a
   * right or middle mouse button, which only pans.
   */
  constructor(readonly topicId: string | null, start: Pt, readonly touch: boolean, readonly box = false, readonly panOnly = false) {
    this.start = { ...start };
  }

  /** The pointer moved to [p] (view pixels). Returns the mode after it. */
  move(p: Pt): Mode {
    if (this.mode !== 'pending') return this.mode;
    const d = Math.hypot(p.x - this.start.x, p.y - this.start.y);
    if (this.touch) {
      if (d > TOUCH_SLOP) this.mode = 'pan';
    } else if (d > MOUSE_SLOP) {
      this.mode = this.panOnly ? 'pan' : this.topicId ? 'drag' : this.box ? 'box' : 'pan';
    }
    return this.mode;
  }

  /** The long-press timer fired. True if that lifted the topic, or began a box on empty space. */
  hold(): boolean {
    if (this.mode !== 'pending' || !this.touch || this.panOnly) return false;
    if (this.topicId) this.mode = 'drag';
    else if (this.box) this.mode = 'box';
    else return false;
    return true;
  }
}

/** Xmind: edge band = max(20 px, 5 %) of the view; each frame scrolls 12 % of how deep the finger is in it. */
export const EDGE_MIN = 20;
export const EDGE_FRACTION = 0.05;
export const EDGE_RATIO = 0.12;

/**
 * How far to pan the map this frame (view pixels) while dragging with the
 * pointer at [p] in a [w]×[h] view. [bottomInset]: pixels at the bottom
 * covered by something else (Obsidian mobile's nav bar). Zero when the
 * pointer is away from the edges.
 */
export function edgeScroll(p: Pt, w: number, h: number, bottomInset = 0): { dx: number; dy: number } {
  const visibleH = Math.max(0, h - bottomInset);
  const mx = Math.max(EDGE_MIN, EDGE_FRACTION * w);
  const my = Math.max(EDGE_MIN, EDGE_FRACTION * visibleH);
  // How deep into each band, capped at the band (a mouse can leave the view).
  const depth = (into: number, band: number): number => Math.min(band, Math.max(0, into));
  const dx = depth(mx - p.x, mx) - depth(p.x - (w - mx), mx);
  const dy = depth(my - p.y, my) - depth(p.y - (visibleH - my), my);
  // Positive pans the map right / down, showing what is beyond the left / top edge.
  return { dx: dx * EDGE_RATIO, dy: dy * EDGE_RATIO };
}

/** Xmind's resize hit tolerance (map units): 18 on mobile, 5 with a mouse. */
export const RESIZE_TOLERANCE_TOUCH = 18;
export const RESIZE_TOLERANCE_MOUSE = 5;

/**
 * Which border of a selected topic's box [b] the map point [p] grabs for
 * resizing, or null. Xmind tests a line 3 px outside each side border (3 /
 * zoom when zoomed out) with a [tolerance] (map units).
 */
export function resizeEdgeAt(
  b: { x: number; y: number; w: number; h: number }, p: Pt, scale: number, tolerance: number,
): 'left' | 'right' | null {
  const off = scale > 1 ? 3 : 3 / scale;
  const top = b.y - off, bottom = b.y + b.h + off;
  // Distance to a vertical segment; only points beside it (not past its ends) count.
  const near = (x: number): boolean => p.y >= top && p.y <= bottom && Math.abs(p.x - x) <= tolerance;
  if (near(b.x - off)) return 'left';
  if (near(b.x + b.w + off)) return 'right';
  return null;
}

/** New box width while dragging [edge] from [startX] to [x] (map units). */
export function resizedWidth(oldW: number, edge: 'left' | 'right', startX: number, x: number, min: number): number {
  const dx = edge === 'right' ? x - startX : startX - x;
  return Math.min(3000, Math.max(min, oldW + dx));
}

/** What a wheel event does to the map (Xmind's g51). */
export type WheelAction = { kind: 'pan'; dx: number; dy: number } | { kind: 'zoom'; factor: number } | null;

/**
 * Xmind: Ctrl / Cmd (and a trackpad pinch, which sets ctrlKey) zooms by
 * 1 + clamp(-deltaY x 0.01, ±0.5); anything else pans by -delta, so
 * two-finger trackpad scrolling moves the map. Shift turns a vertical-only
 * wheel sideways. [dx]/[dy]: how far to move the map (view pixels).
 */
export function wheelAction(e: { deltaX: number; deltaY: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): WheelAction {
  if (e.ctrlKey || e.metaKey) {
    return { kind: 'zoom', factor: 1 + Math.max(-0.5, Math.min(0.5, -e.deltaY * 0.01)) };
  }
  if (e.deltaX === 0 && e.deltaY === 0) return null;
  let { deltaX: x, deltaY: y } = e;
  if (e.shiftKey && x === 0) {
    x = y;
    y = 0;
  }
  return { kind: 'pan', dx: -x, dy: -y };
}
