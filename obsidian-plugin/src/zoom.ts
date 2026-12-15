// Xmind's zoom keys (the XMind research notes (not published), "Zoom keys"): Ctrl+= and
// Ctrl+- step through fixed levels, Ctrl+0 goes to 100%; the centre of
// the view stays put. Pinch / wheel zoom is limited to the same range.

export const ZOOM_LEVELS = [0.1, 0.2, 0.5, 0.8, 1, 1.2, 1.5, 2, 3, 4, 5];
export const MIN_ZOOM = ZOOM_LEVELS[0];
export const MAX_ZOOM = ZOOM_LEVELS[ZOOM_LEVELS.length - 1];

/** The next level above [s] (Xmind scaleForZoomingIn). */
export function zoomInLevel(s: number): number {
  return ZOOM_LEVELS.find((z) => s < z) ?? MAX_ZOOM;
}

/** The next level below [s] (Xmind scaleForZoomingOut). */
export function zoomOutLevel(s: number): number {
  return [...ZOOM_LEVELS].reverse().find((z) => s > z) ?? MIN_ZOOM;
}
