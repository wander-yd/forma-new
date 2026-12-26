// Where a PDF's page lies when it is read full screen (ui/pdfview.ts, docs/design/read-pdf.md R3): as wide as the screen
// (900 px at most on a desktop), scrolled when it is taller, zoomed and dragged; when a swipe or the wheel turns the
// page. Plain numbers, in CSS px.

export interface Box { w: number; h: number }
/** The page: how far it is zoomed, and where its top left corner is in the area. */
export interface View { zoom: number; x: number; y: number }

export const MAX_ZOOM = 5;
/** Zoomed less than this counts as not zoomed: a swipe turns or closes, and lifting the fingers puts it back to 1. */
export const UNZOOMED = 1.05;
/** A desktop's page is never wider than this at zoom 1. */
const WIDEST = 900;
/** Px kept free around the page. */
export const pad = (phone: boolean): number => (phone ? 8 : 16);

/** The page at zoom 1 in [area], in the shape of [shape] (the picture's pixels). */
export function pageSize(area: Box, shape: Box, phone: boolean): Box {
  const room = Math.max(1, area.w - 2 * pad(phone));
  const w = phone ? room : Math.min(room, WIDEST);
  return { w, h: (w * shape.h) / shape.w };
}

const along = (at: number, size: number, room: number, gap: number): number =>
  size <= room - 2 * gap ? (room - size) / 2 : Math.min(gap, Math.max(room - gap - size, at));

/** [view] held in: a page smaller than the area sits in its middle, a larger one covers it. */
export function clampView(area: Box, page: Box, view: View, gap: number): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, view.zoom));
  return { zoom, x: along(view.x, page.w * zoom, area.w, gap), y: along(view.y, page.h * zoom, area.h, gap) };
}

/** A new page: not zoomed, at its top, or at its [end] (the wheel went back onto it). */
export const startView = (area: Box, page: Box, gap: number, end = false): View =>
  clampView(area, page, { zoom: 1, x: 0, y: end ? -Infinity : Infinity }, gap);

/** Zoomed to [zoom] with the point of the page under ([cx], [cy]) staying there. */
export function zoomAt(area: Box, page: Box, view: View, zoom: number, cx: number, cy: number, gap: number): View {
  const z = Math.min(MAX_ZOOM, Math.max(1, zoom)), k = z / view.zoom;
  return clampView(area, page, { zoom: z, x: cx - (cx - view.x) * k, y: cy - (cy - view.y) * k }, gap);
}

export const atTop = (area: Box, page: Box, view: View, gap: number): boolean => page.h * view.zoom <= area.h - 2 * gap || view.y >= gap - 0.5;
export const atBottom = (area: Box, page: Box, view: View, gap: number): boolean => page.h * view.zoom <= area.h - 2 * gap || view.y <= area.h - gap - page.h * view.zoom + 0.5;

/** A finger moved this far picks the way it goes. */
const PICK = 10;
export const swipeWay = (dx: number, dy: number): 'x' | 'y' | null =>
  Math.hypot(dx, dy) < PICK ? null : Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';

/** A sideways swipe this long turns the page: to the left is the next one. */
const SWIPE = 60;
export const swipeTurn = (dx: number): -1 | 0 | 1 => (dx <= -SWIPE ? 1 : dx >= SWIPE ? -1 : 0);

/** Wheel events closer than this (ms) are one roll. */
const ROLL_GAP = 250;
/** How far past an end (px) a roll must go to turn the page. */
const PAST = 40;

/**
 * The wheel over a page: a roll that starts with the page at its bottom (or top) turns it, once. A roll that only got
 * there does not, and the rest of a roll that turned (a trackpad's coasting) does nothing.
 */
export class WheelTurn {
  private last = -Infinity;
  private top = false;
  private bottom = false;
  private past = 0;
  /** This roll has turned the page: the rest of it is not to scroll the new one. */
  spent = false;

  /** [dy] px at [now] ms; [top] and [bottom]: was the page at that end before this? */
  roll(dy: number, now: number, top: boolean, bottom: boolean): -1 | 0 | 1 {
    if (now - this.last > ROLL_GAP) {
      this.top = top;
      this.bottom = bottom;
      this.past = 0;
      this.spent = false;
    }
    this.last = now;
    if (this.spent || dy === 0 || !(dy > 0 ? this.bottom : this.top)) return 0;
    this.past = Math.sign(this.past) === Math.sign(dy) ? this.past + dy : dy;
    if (Math.abs(this.past) < PAST) return 0;
    this.spent = true;
    return dy > 0 ? 1 : -1;
  }
}
