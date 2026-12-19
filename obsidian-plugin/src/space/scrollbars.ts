// The thin scroll bars of a page (docs/design/page-space.md): where the view is on the page, as OneNote's hint. A thumb for
// each axis: its size is what the view shows of the page, its place is where. Only calculates: mapview/scrollbars.ts draws
// them. A page stops at its top and left (viewport.ts Edge) and goes on without end to the right and down, so the scale
// runs from that edge to the end of everything on the page or of the view, whichever is further.

import type { Edge, Rect } from './viewport';

/** A thumb on its track: [pos] and [len] in px along it. */
export interface Thumb {
  pos: number;
  len: number;
  /** Px the content moves on screen for one px the thumb moves (the other way: the thumb goes right, the content goes left). */
  k: number;
}

export interface Bars { h: Thumb | null; v: Thumb | null }

/** The shortest a thumb is (px), so a long page still leaves something to take hold of. */
export const MIN_THUMB = 28;

function axis(from: number, end: number, vis0: number, visLen: number, scale: number, track: number): Thumb | null {
  // [from]: the page's edge in content units, margin included; [end]: where everything on the page ends, margin included.
  const total = Math.max(end, vis0 + visLen) - from;
  if (!(track > MIN_THUMB) || !(visLen > 0) || !(total > visLen + 0.5)) return null; // all of it is in view: no bar
  const len = Math.min(track, Math.max(MIN_THUMB, (track * visLen) / total));
  const travel = track - len;
  if (travel <= 0) return null;
  const range = total - visLen;
  const frac = Math.min(1, Math.max(0, (vis0 - from) / range));
  return { pos: travel * frac, len, k: (range * scale) / travel };
}

/**
 * The thumbs for a view showing [visible] (content units) at [scale], over a page whose everything is inside [content]
 * and whose edge is [edge]. [track]: the length (px) the thumbs may travel on each axis. A bar is null when the view
 * already shows all of the page along that axis.
 */
export function scrollThumbs(content: Rect, edge: Edge, visible: Rect, scale: number, track: { h: number; v: number }): Bars {
  if (!(scale > 0)) return { h: null, v: null };
  const mx = edge.left / scale, my = edge.top / scale;
  return {
    h: axis(edge.x - mx, content.x + content.w + mx, visible.x, visible.w, scale, track.h),
    v: axis(edge.y - my, content.y + content.h + my, visible.y, visible.h, scale, track.v),
  };
}
