// Two fingers on a Pitch zoom into the step (docs/design/pitch-mode.md section 3: what is only too wide is shown as large as
// it fits, and a phone can spread it). Only calculates.

/** The step drawn [k] times as large and moved by [x], [y] px of the screen. */
export interface Zoom { k: number; x: number; y: number }

export const NO_ZOOM: Zoom = { k: 1, x: 0, y: 0 };
const MOST = 4;
/** Left this close to 1 when the fingers lift, it is not zoomed: a swipe turns the page again. */
const NEARLY = 1.1;

/** [z] on a screen [w] by [h]: not smaller than the step nor too large, and never moved further than its own edge. */
export function kept(z: Zoom, w: number, h: number): Zoom {
  const k = Math.min(MOST, Math.max(1, z.k)), within = (at: number, size: number): number => Math.min(0, Math.max(size * (1 - k), at)) || 0;
  return { k, x: within(z.x, w), y: within(z.y, h) };
}

/** [z] made [k] times the step's size by two fingers whose middle moved by [dx], [dy] to [x], [y]: what was under it stays under it. */
export function pinched(z: Zoom, k: number, x: number, y: number, dx: number, dy: number): Zoom {
  const to = Math.min(MOST, Math.max(1, k)), by = to / z.k;
  return { k: to, x: x - (x - dx - z.x) * by, y: y - (y - dy - z.y) * by };
}

/** [z] when the fingers have lifted. */
export const settled = (z: Zoom): Zoom => (z.k < NEARLY ? NO_ZOOM : z);
