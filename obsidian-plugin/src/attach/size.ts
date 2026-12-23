// The one rule for how big a picture is drawn, everywhere a picture shows: in a note, among the words of a Node's
// title, straight on the space, on a board's card, and in what is copied to other apps. The size is what the line stores
// (![[pic.png|300x200]]), so the page is laid out before the file has loaded. Plain functions.

import { type Size, storedSize } from './imagesize';
import type { Crop } from './free';

/** The size a line stores, as the embed says it (note/syntax/embed.ts). */
export interface Stored { width?: number; height?: number }

/**
 * Where the picture is: 'text' (a note, a Node's title), where a picture with no stored size has its file's own size, or
 * 'space' (straight on the space, a card, another app), where it is at most 300 wide, as a new picture is stored.
 */
export type PicturePlace = 'text' | 'space';

/** The shape drawn while nothing says how big the picture is: no size in its line, and the file has not loaded. */
const GUESS: Record<PicturePlace, Size> = { text: { w: 200, h: 150 }, space: { w: 300, h: 200 } };

/** Does the line say the whole size? Then the file is not asked for its own. */
export const hasSize = (e: Stored): boolean => e.width !== undefined && e.height !== undefined;

/**
 * The size to draw picture [e] at: what its line stores (the part shown, when it is cropped); a width alone keeps the
 * file's shape; none is the file's own size as [place] says. [natural] is the file's size, null while it is not known.
 * Without a stored size, only the part that [crop] leaves counts.
 */
export function pictureSize(e: Stored, natural: Size | null, place: PicturePlace, crop?: Crop): Size {
  if (e.width !== undefined && e.height !== undefined) return { w: e.width, h: e.height };
  const kw = crop ? 1 - crop.l - crop.r : 1, kh = crop ? 1 - crop.t - crop.b : 1;
  const shape = natural ?? GUESS[place];
  if (e.width !== undefined) return { w: e.width, h: Math.max(1, Math.round((e.width * shape.h * kh) / (shape.w * kw))) };
  const w = place === 'space' && natural ? storedSize(natural)!.w : shape.w;
  return { w: Math.max(1, Math.round(w * kw)), h: Math.max(1, Math.round((w * shape.h * kh) / shape.w)) };
}

/** [s] made no wider than [max], in the same shape (a title's picture fits the width its words wrap at). */
export function fitWidth(s: Size, max: number): Size {
  return s.w > max ? { w: max, h: Math.max(1, Math.round((s.h * max) / s.w)) } : s;
}
