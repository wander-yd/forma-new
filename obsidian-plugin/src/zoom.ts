// Xmind's zoom keys (the XMind research notes (not published), "Zoom keys"): Ctrl+= and
// Ctrl+- step through fixed levels, Ctrl+0 goes to 100%; the centre of
// the view stays put. Pinch / wheel zoom is limited to the same range.
// How far out any of them goes depends on the map (see FAR_STOP).

export const ZOOM_LEVELS = [0.1, 0.2, 0.5, 0.8, 1, 1.2, 1.5, 2, 3, 4, 5];
export const MIN_ZOOM = ZOOM_LEVELS[0];
export const MAX_ZOOM = ZOOM_LEVELS[ZOOM_LEVELS.length - 1];
/**
 * Zooming out stops here, or lower where showing the whole map needs it (space/viewport.ts; owner, 2026-12-23):
 * a small map never becomes a speck, and a big one can always be seen whole.
 */
export const FAR_STOP = 0.5;

/** The next level above [s] (Xmind scaleForZoomingIn). */
export function zoomInLevel(s: number): number {
  return ZOOM_LEVELS.find((z) => s < z) ?? MAX_ZOOM;
}

/** The next level below [s] (Xmind scaleForZoomingOut); under the lowest, half (a very big map). The viewport says where to stop. */
export function zoomOutLevel(s: number): number {
  return [...ZOOM_LEVELS].reverse().find((z) => s > z) ?? s / 2;
}
