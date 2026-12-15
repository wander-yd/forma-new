// Where the hover window of a Node's note goes and how long the mouse waits for it (design note-preview.md). Only
// calculates: the window itself is mapview/notepreview.ts.

export interface Rect { x: number; y: number; w: number; h: number }
export interface Size { w: number; h: number }
export interface Point { x: number; y: number }

/** The window's limits (screen px, the same at every zoom) and the waits (ms). */
export const PREVIEW = {
  minW: 240, maxW: 420, maxH: 360,
  /** Space between the Node and the window, and to the view's edge. */
  gap: 8, margin: 6,
  /** The mouse rests this long on a Node, or on its icon, before the window opens. */
  nodeDelay: 500, iconDelay: 200,
  /** The mouse is off the Node and the window this long before it closes (the gap between them is crossed). */
  leaveDelay: 300,
} as const;

/** How long the mouse rests before the window opens: on the icon or on the Node. */
export function openDelay(via: 'icon' | 'node'): number {
  return via === 'icon' ? PREVIEW.iconDelay : PREVIEW.nodeDelay;
}

/**
 * The window's top-left corner in the view. [anchor]: the Node on screen. [side]: the way its children grow (1 right,
 * -1 left); the window goes on that side, top edges level, flips to the other side when there is no room, and goes
 * under or over the Node when neither side has. Always inside the view ([area]) as far as it fits.
 */
export function placePreview(anchor: Rect, side: 1 | -1, win: Size, area: Size): Point {
  const { gap, margin } = PREVIEW;
  const top = Math.max(margin, Math.min(anchor.y, area.h - margin - win.h));
  const right = anchor.x + anchor.w + gap;
  const left = anchor.x - gap - win.w;
  const fitsRight = right + win.w <= area.w - margin;
  const fitsLeft = left >= margin;
  const order = side > 0 ? [fitsRight && 'right', fitsLeft && 'left'] : [fitsLeft && 'left', fitsRight && 'right'];
  const pick = order.find((o) => o);
  if (pick === 'right') return { x: right, y: top };
  if (pick === 'left') return { x: left, y: top };
  // No room beside it: under the Node, else over it, else wherever it fits best.
  const x = Math.max(margin, Math.min(anchor.x, area.w - margin - win.w));
  const below = anchor.y + anchor.h + gap;
  if (below + win.h <= area.h - margin) return { x, y: below };
  const above = anchor.y - gap - win.h;
  if (above >= margin) return { x, y: above };
  return { x, y: Math.max(margin, Math.min(below, area.h - margin - win.h)) };
}
