// The one rule for what a dragged handle does to a picture: the picture keeps its shape, and what is opposite the handle
// stays put. Used by a free picture or video card, a group of them, the pictures of a Node's title (space/titlescale.ts)
// and a picture in the note editor (note/pm/pictures.ts). The drag itself is ui/resize-drag.ts, the handles that are
// drawn on the map are handles.ts. Plain functions.

import type { Size } from './imagesize';

export interface Rect extends Size { x: number; y: number }

/** A handle: a corner, or 'e', the one in the middle of the right edge (the phone's). */
export type Grip = 'nw' | 'ne' | 'sw' | 'se' | 'e';

/** A picture is never narrower or wider than this (the width of a Node is capped at 3000 too). */
export const MIN_PICTURE_WIDTH = 24;
export const MAX_PICTURE_WIDTH = 3000;

const isWest = (g: Grip): boolean => g === 'nw' || g === 'sw';
const isNorth = (g: Grip): boolean => g === 'nw' || g === 'ne';
const tenth = (n: number): number => Math.round(n * 10) / 10;

/** How many times bigger a box of size [r] is after [grip] was dragged by ([dx], [dy]): whichever way the pointer went further says; 'e' only goes sideways. */
function dragRatio(r: Size, grip: Grip, dx: number, dy: number): number {
  const sw = (r.w + (isWest(grip) ? -dx : dx)) / r.w;
  const sh = grip === 'e' ? 1 : (r.h + (isNorth(grip) ? -dy : dy)) / r.h;
  return Math.abs(sw - 1) >= Math.abs(sh - 1) ? sw : sh;
}

const heightFor = (r: Size, w: number): number => Math.max(1, Math.round((w * r.h) / r.w));

/**
 * The rectangle after a grip was dragged by ([dx], [dy]) of its own px. The picture keeps its shape and the corner
 * opposite the grip stays put ('e' keeps the top-left corner). The width stays within [least] and [most]; sizes are
 * whole units.
 */
export function resizeRect(r: Rect, grip: Grip, dx: number, dy: number, least = MIN_PICTURE_WIDTH, most = MAX_PICTURE_WIDTH): Rect {
  const w = Math.min(most, Math.max(least, Math.round(r.w * dragRatio(r, grip, dx, dy))));
  const h = heightFor(r, w);
  return { x: isWest(grip) ? r.x + r.w - w : r.x, y: isNorth(grip) ? r.y + r.h - h : r.y, w, h };
}

/** As [resizeRect], but each side goes its own way: a frame that shows more when it is bigger (a sheet), with no shape to keep. */
export function resizeFrame(r: Rect, grip: Grip, dx: number, dy: number, least: Size, most = MAX_PICTURE_WIDTH): Rect {
  const side = (now: number, by: number, low: number): number => Math.min(most, Math.max(low, Math.round(now + by)));
  const w = side(r.w, isWest(grip) ? -dx : dx, least.w);
  const h = grip === 'e' ? r.h : side(r.h, isNorth(grip) ? -dy : dy, least.h);
  return { x: isWest(grip) ? r.x + r.w - w : r.x, y: isNorth(grip) ? r.y + r.h - h : r.y, w, h };
}

/** The box around [rects] (at least one). */
export function around(rects: readonly Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x)), y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
}

/** One picture of a group that is resized together: its rectangle and the least width it may be drawn at (a video card's is MIN_CARD_WIDTH). */
export interface GroupItem { id: string; rect: Rect; least?: number }

/**
 * Several pictures resized together by one grip of the box around them all (docs/design/free-attachments.md). One ratio
 * for every picture: each keeps its own shape and its place in the group, and the corner opposite the grip stays put
 * ('e', the phone's handle, keeps the top-left corner). The ratio is set as for one picture, then held so that no
 * picture goes under its least width (MIN_PICTURE_WIDTH) or over MAX_PICTURE_WIDTH. Sizes are whole units, positions
 * tenths.
 */
export function scaleGroup(items: GroupItem[], grip: Grip, dx: number, dy: number): { ratio: number; rects: Map<string, Rect> } {
  const rects = new Map<string, Rect>();
  if (items.length === 0) return { ratio: 1, rects };
  const box = around(items.map((i) => i.rect));
  const anchor = { x: isWest(grip) ? box.x + box.w : box.x, y: isNorth(grip) ? box.y + box.h : box.y };
  const lowest = Math.max(...items.map((i) => (i.least ?? MIN_PICTURE_WIDTH) / i.rect.w));
  const highest = Math.min(...items.map((i) => MAX_PICTURE_WIDTH / i.rect.w));
  const ratio = Math.min(highest, Math.max(lowest, dragRatio(box, grip, dx, dy)));
  for (const { id, rect: r } of items) {
    const w = Math.round(r.w * ratio);
    rects.set(id, { x: tenth(anchor.x + (r.x - anchor.x) * ratio), y: tenth(anchor.y + (r.y - anchor.y) * ratio), w, h: heightFor(r, w) });
  }
  return { ratio, rects };
}
