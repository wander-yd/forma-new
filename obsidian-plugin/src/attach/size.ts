// The one rule for how big a picture is drawn, everywhere a picture shows: in a note, among the words of a Node's
// title, straight on the space, on a board's card, and in what is copied to other apps. The size is what the line stores
// (![[pic.png|300x200]]), so the page is laid out before the file has loaded. Plain functions.

import { type Size, storedSize } from './imagesize';
import { type Crop, shownPart } from './crop';

/** The size a line stores, as the embed says it (note/syntax/embed.ts); with a crop mark it is the whole picture's. */
export interface Stored { width?: number; height?: number; crop?: Crop }

/**
 * Where the picture is: 'text' (a note, a Node's title), where a picture with no stored size has its file's own size, or
 * 'space' (straight on the space, a card, another app), where it is at most 300 wide, as a new picture is stored.
 */
export type PicturePlace = 'text' | 'space';

/** The shape drawn while nothing says how big the picture is: no size in its line, and the file has not loaded. */
const GUESS: Record<PicturePlace, Size> = { text: { w: 200, h: 150 }, space: { w: 300, h: 200 } };

/** Does the line say both numbers of its size? Then the file is not asked for its own. */
export const hasSize = (e: Stored): boolean => e.width !== undefined && e.height !== undefined;

/**
 * The size to draw picture [e] at: what its line stores; a width alone keeps the file's shape; none is the file's own
 * size as [place] says. [natural] is the file's size, null while it is not known. A line with a crop mark stores the
 * whole picture's size, and what is drawn is the part left of it. [crop] is a free picture's (formaFile.crop), whose
 * line stores the part shown: without a stored size, only the part it leaves counts.
 */
export function pictureSize(e: Stored, natural: Size | null, place: PicturePlace, crop?: Crop): Size {
  if (e.crop) return shownPart(pictureSize({ width: e.width, height: e.height }, natural, place), e.crop);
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
