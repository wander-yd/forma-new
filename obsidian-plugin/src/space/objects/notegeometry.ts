// Where a note box's grip and round width handle are, and what a point on the map is on (pure numbers, no page).
// Moved from mapview/notebox.ts so the shared space (gestures, editing) need not import a map module (F3).
import type { Box } from '../../layout';

/** Height of a note's top grip, in map units (about 12 px with a mouse, 24 px for a finger). */
export function gripHeight(scale: number, mobile: boolean): number {
  return (mobile ? 24 : 12) / scale;
}

/**
 * A note's grip shows when it is selected or hovered. Never on a phone: a finger holds the note anywhere to move it,
 * and a selected note shows its round width handle instead.
 */
export function gripShown(b: Box, selected: string | null, hoverId: string | null, mobile: boolean): boolean {
  return !mobile && (b.id === selected || b.id === hoverId);
}

/** Radius of the round width handle a selected note shows on a phone (screen px), and of its touch area (44 px across). */
export const HANDLE_R = 7;
export const HANDLE_HIT_R = 22;

/** Centre of note [b]'s width handle, in map units: the middle of its right edge. */
export function handleAt(b: Box): { x: number; y: number } {
  return { x: b.x + b.w, y: b.y + b.h / 2 };
}

/** How far the handle's touch area reaches inside the note (screen px); the rest of it lies outside. */
export const HANDLE_INSIDE = 6;

/**
 * Is map point [w] on note [b]'s width handle, at zoom [scale]? The touch area is 44 px tall, from 6 px inside the
 * right edge to 22 px outside it, so a tap on the note's own text near that edge still selects or edits it.
 */
export function onHandle(b: Box, w: { x: number; y: number }, scale: number): boolean {
  const c = handleAt(b);
  const dx = (w.x - c.x) * scale, dy = (w.y - c.y) * scale;
  return !!b.noteLines && dx >= -HANDLE_INSIDE && dx <= HANDLE_HIT_R && Math.abs(dy) <= HANDLE_HIT_R;
}

/** Is map point [worldY] (map units) on note [b]'s grip, which sits just above it? */
export function onGrip(b: Box, worldY: number): boolean {
  return !!b.noteLines && worldY < b.y;
}
