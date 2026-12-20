// The minimap: a small picture of the whole map at the bottom right of the space, with a box for what the screen shows
// (docs/design/outline-view.md, O6). Only calculates: boxes and the view in, rectangles and a pan out. No page.
//
// It reads the layout (`boxes`), never the page, so it does not make the map draw the Nodes that are off screen
// (docs/design/draw-visible.md): one rectangle per box, drawn on a canvas by mapview/minimap.ts.

export interface Rect { x: number; y: number; w: number; h: number }
export interface Pt { x: number; y: number }

/** The size of the picture and its clear border (px), and how far from the corner of the space it sits. */
export const MINIMAP = { w: 200, h: 130, pad: 6, gap: 16 };
/** A box is drawn at least this thick, so a small one still shows. */
export const MIN_DOT = 1.5;

/** Where the map is in the picture: mini px = world × scale + (ox, oy). */
export interface MiniMap { scale: number; ox: number; oy: number }

/** The smallest rectangle round every box; null when there are none. */
export function contentBounds(boxes: readonly Rect[]): Rect | null {
  if (boxes.length === 0) return null;
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const k of boxes) {
    if (k.x < l) l = k.x;
    if (k.y < t) t = k.y;
    if (k.x + k.w > r) r = k.x + k.w;
    if (k.y + k.h > b) b = k.y + k.h;
  }
  return { x: l, y: t, w: r - l, h: b - t };
}

/** Is there something to find? Not for one box, and not when the screen already shows all of the map. */
export function showMinimap(content: Rect | null, view: Rect, count: number): boolean {
  if (!content || count < 2) return false;
  const inside = content.x >= view.x && content.y >= view.y && content.x + content.w <= view.x + view.w && content.y + content.h <= view.y + view.h;
  return !inside;
}

/** What the picture shows: the map and the view together, so the view's box is always in it (the user may pan off the map). */
export function frameOf(content: Rect, view: Rect): Rect {
  const l = Math.min(content.x, view.x), t = Math.min(content.y, view.y);
  const r = Math.max(content.x + content.w, view.x + view.w), b = Math.max(content.y + content.h, view.y + view.h);
  return { x: l, y: t, w: r - l, h: b - t };
}

/** The scale and offset that put [frame] in a picture of [size], whole, centred, [size.pad] clear all round. */
export function fitMini(frame: Rect, size: { w: number; h: number; pad: number }): MiniMap {
  const aw = size.w - 2 * size.pad, ah = size.h - 2 * size.pad;
  const scale = Math.min(aw / Math.max(frame.w, 1), ah / Math.max(frame.h, 1));
  return { scale, ox: size.w / 2 - (frame.x + frame.w / 2) * scale, oy: size.h / 2 - (frame.y + frame.h / 2) * scale };
}

/** A map rectangle in picture px. */
export function miniRect(m: MiniMap, r: Rect): Rect {
  return { x: r.x * m.scale + m.ox, y: r.y * m.scale + m.oy, w: r.w * m.scale, h: r.h * m.scale };
}

/** The map point under a picture point. */
export function miniToWorld(m: MiniMap, p: Pt): Pt {
  return { x: (p.x - m.ox) / m.scale, y: (p.y - m.oy) / m.scale };
}

/**
 * One rectangle per box, in the order of [boxes] (picture px). A page's title (a box with `page`) is a line: as thin as a
 * dot, at the foot of the title where the line under it is drawn.
 */
export function dotRects(boxes: readonly (Rect & { page?: unknown })[], m: MiniMap): Rect[] {
  return boxes.map((b) => {
    const r = miniRect(m, b.page ? { x: b.x, y: b.y + b.h, w: b.w, h: 0 } : b);
    const w = Math.max(r.w, MIN_DOT), h = Math.max(r.h, MIN_DOT);
    return { x: r.x - (w - r.w) / 2, y: r.y - (h - r.h) / 2, w, h };
  });
}

/**
 * How far to move the content (screen px) so that the view's box follows the pointer at picture point [q], held at [grab]
 * px from the box's top left corner. [visible] is the map's part on screen now and [scale] the map's zoom. The box's
 * middle never leaves the picture, so a pointer let go far away cannot lose the map.
 */
export function panDelta(m: MiniMap, visible: Rect, scale: number, q: Pt, grab: Pt, size = MINIMAP): { dx: number; dy: number } {
  const vr = miniRect(m, visible);
  const cx = Math.min(size.w, Math.max(0, q.x - grab.x + vr.w / 2));
  const cy = Math.min(size.h, Math.max(0, q.y - grab.y + vr.h / 2));
  const want = miniToWorld(m, { x: cx - vr.w / 2, y: cy - vr.h / 2 });
  return { dx: (visible.x - want.x) * scale, dy: (visible.y - want.y) * scale };
}
