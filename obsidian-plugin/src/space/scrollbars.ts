// The thin scroll bars of a page (docs/design/page-space.md): where the view is on the page, as OneNote's hint. A thumb for
// each axis: its size is what the view shows of the page, its place is where. Only calculates: mapview/scrollbars.ts draws
// them. A page stops at its top and left and, one screen past its last thing, at its right and bottom (viewport.ts Edge), so the
// scale is the way the view can go between those limits, plus the view.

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

function axis(from: number, far: number, vis0: number, visLen: number, scale: number, track: number): Thumb | null {
  // [from]: the page's edge in content units, margin included. [far]: where the view's left (top) edge may go at most. So the
  // view's left edge runs from [from] to [far], and what the track stands for is that way plus one view.
  const total = Math.max(far, vis0) - from + visLen;
  if (!(track > MIN_THUMB) || !(visLen > 0) || !(far > from)) return null;
  const len = Math.min(track, Math.max(MIN_THUMB, (track * visLen) / total));
  const travel = track - len;
  if (travel <= 0) return null;
  const range = Math.max(far, vis0) - from;
  const frac = Math.min(1, Math.max(0, (vis0 - from) / range));
  return { pos: travel * frac, len, k: (range * scale) / travel };
}

/**
 * The thumbs for a view showing [visible] (content units) at [scale], over a page with [edge] (its top-left corner and its
 * far end, viewport.ts Edge). [track]: the length (px) the thumbs may travel on each axis. A bar is null when there is no
 * far end (nothing to size it by) or no room.
 */
export function scrollThumbs(edge: Edge, visible: Rect, scale: number, track: { h: number; v: number }): Bars {
  if (!(scale > 0) || !edge.far) return { h: null, v: null };
  const mx = edge.left / scale, my = edge.top / scale;
  return {
    h: axis(edge.x - mx, edge.far.x - (edge.hold?.x ?? 0) / scale, visible.x, visible.w, scale, track.h),
    v: axis(edge.y - my, edge.far.y - (edge.hold?.y ?? 0) / scale, visible.y, visible.h, scale, track.v),
  };
}
