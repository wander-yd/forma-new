// The sums of cropping (docs/design/picture-tools.md §6). A crop is four fractions cut from the sides of a picture; the
// file is never changed. The WxH of a line says different things in the two places a crop is kept:
//   - in a note's text (and among a title's words) the mark is in the line (note/syntax/crop.ts), WxH is the WHOLE picture;
//   - on a free picture or picture Node the crop is in formaFile.crop (attach/free.ts), WxH is the part SHOWN.
// So a line that moves between them is rewritten, not only re-marked. Only calculates.

import { type Crop, isCropped, validCrop } from '../note/syntax/crop';
import type { Embed } from '../note/syntax/embed';
import { MAX_PICTURE_WIDTH, type Rect } from './resize';

export { type Crop, NO_CROP, isCropped } from '../note/syntax/crop';

/** What an edge handle can be: the side of the picture it cuts. */
export type CropEdge = 'left' | 'right' | 'top' | 'bottom';
/** A cropped picture is at least this big on each side on the screen (map units). */
export const MIN_CROPPED = 24;

interface Size { w: number; h: number }

/** The part of a picture of size [whole] that [c] leaves, in whole units. */
export const shownPart = (whole: Size, c: Crop): Size => ({ w: Math.max(1, Math.round(whole.w * (1 - c.l - c.r))), h: Math.max(1, Math.round(whole.h * (1 - c.t - c.b))) });

/** The whole picture's size while [r] shows what is left of it after [c] (not rounded). */
export const wholeSize = (r: Size, c: Crop): Size => ({ w: r.w / (1 - c.l - c.r), h: r.h / (1 - c.t - c.b) });

const scaled = (v: number | undefined, by: number): number | undefined => (v === undefined ? undefined : Math.max(1, Math.round(v * by)));

/** [e] with its size changed by [kw] and [kh] and [crop] as its mark (the key order writeEmbedLine uses). */
function resized(e: Embed, kw: number, kh: number, crop?: Crop): Embed {
  const width = scaled(e.width, kw), height = scaled(e.height, kh);
  return { target: e.target, ...(e.alias !== undefined ? { alias: e.alias } : undefined), ...(width !== undefined ? { width } : undefined),
    ...(height !== undefined ? { height } : undefined), ...(crop && isCropped(crop) ? { crop } : undefined) };
}

/** A line written the note's way (marked, WxH the whole picture) as the free picture's way: no mark, WxH the part shown. */
export const shownEmbed = (e: Embed): Embed => (e.crop ? resized(e, 1 - e.crop.l - e.crop.r, 1 - e.crop.t - e.crop.b) : e);

/**
 * The way back: [e], whose WxH is the part shown when [crop] is cut away, written the note's way. Note and back gives
 * the same numbers (the whole picture is the larger one, so rounding it loses less than half a unit of what is shown).
 */
export const markedEmbed = (e: Embed, crop: Crop): Embed => resized(e, 1 / (1 - crop.l - crop.r), 1 / (1 - crop.t - crop.b), crop);

/** A crop as a drawn picture carries it (data-crop), and back. */
export const cropData = (c: Crop): string => `${c.l},${c.t},${c.r},${c.b}`;
export function cropFromData(s: string | undefined): Crop | undefined {
  if (s === undefined) return undefined;
  const [l, t, r, b] = s.split(',').map(Number);
  return validCrop({ l, t, r, b }) ?? undefined;
}

/** How the whole picture lies in a box that shows the part [c] leaves: its size and corner, in percent of the box. */
export function cropLayout(c: Crop): { width: number; height: number; left: number; top: number } {
  const w = 1 - c.l - c.r, h = 1 - c.t - c.b;
  return { width: fourPlaces(100 / w), height: fourPlaces(100 / h), left: fourPlaces((-100 * c.l) / w), top: fourPlaces((-100 * c.t) / h) };
}

/**
 * One edge dragged by [d] map units (along the screen: dx for left and right, dy for top and bottom; positive is right or
 * down). The other three edges stay where they are on the screen and the picture does not scale or move under them: an
 * edge dragged in cuts more away, dragged out brings back what was cut, never past the whole picture. At least
 * MIN_CROPPED is left; sizes are whole units. Returns the rectangle to show and the crop.
 */
export function cropEdge(r: Rect, c: Crop, edge: CropEdge, d: number): { rect: Rect; crop: Crop } {
  const whole = wholeSize(r, c);
  const horizontal = edge === 'left' || edge === 'right';
  const length = horizontal ? r.w : r.h, full = horizontal ? whole.w : whole.h;
  // How far the edge may go in, and out: [d] is the move of the edge itself.
  const cut = edge === 'left' ? c.l : edge === 'right' ? c.r : edge === 'top' ? c.t : c.b;
  const inward = edge === 'left' || edge === 'top' ? d : -d;
  const most = Math.max(0, length - MIN_CROPPED), back = cut * full;
  const shown = Math.round(length - Math.max(-back, Math.min(most, inward)));
  const moved = length - shown; // the part now cut more (negative: given back)
  const crop: Crop = { ...c, [edge === 'left' ? 'l' : edge === 'right' ? 'r' : edge === 'top' ? 't' : 'b']: Math.max(0, cut + moved / full) };
  const rect: Rect = { ...r };
  if (horizontal) { rect.w = shown; if (edge === 'left') rect.x = r.x + moved; } else { rect.h = shown; if (edge === 'top') rect.y = r.y + moved; }
  // Rounding the shown size must not leave a crop of -0 or a hair above nothing.
  return moved === 0 ? { rect: r, crop: c } : { rect, crop: cleanCrop(crop) };
}

/** What a crop frame is dragged by: a side, or a corner (two sides at once). */
export type CropHandle = CropEdge | 'tl' | 'tr' | 'bl' | 'br';
const SIDES: Record<CropHandle, CropEdge[]> = {
  left: ['left'], right: ['right'], top: ['top'], bottom: ['bottom'],
  tl: ['left', 'top'], tr: ['right', 'top'], bl: ['left', 'bottom'], br: ['right', 'bottom'],
};

/**
 * Crop [c] of a picture drawn [whole] big, with [handle] dragged by [dx], [dy] (the same units): each side it holds moves
 * as cropEdge says. A side dragged all the way out is exactly uncut again.
 */
export function dragCrop(whole: Size, c: Crop, handle: CropHandle, dx: number, dy: number): Crop {
  return SIDES[handle].reduce((crop, edge) => {
    const across = edge === 'left' || edge === 'right';
    const d = across ? dx : dy;
    if (d === 0) return crop;
    const shown = { x: 0, y: 0, w: whole.w * (1 - crop.l - crop.r), h: whole.h * (1 - crop.t - crop.b) };
    const next = cropEdge(shown, crop, edge, d).crop;
    const side = edge === 'left' ? 'l' : edge === 'right' ? 'r' : edge === 'top' ? 't' : 'b';
    // (Less than half a unit left cut is nothing: what rounding leaves of a side dragged back.)
    return next[side] * (across ? whole.w : whole.h) < 0.5 ? { ...next, [side]: 0 } : next;
  }, c);
}

/**
 * The part of a picture shown when its crop goes from [from] to [to] while the picture itself stays where it is and at the
 * same scale ([r] shows what [from] leaves). Never wider than MAX_PICTURE_WIDTH (a whole picture brought back). Sizes are
 * whole units, as a line keeps them.
 */
export function recrop(r: Rect, from: Crop, to: Crop): Rect {
  const whole = wholeSize(r, from);
  const s = Math.min(1, MAX_PICTURE_WIDTH / (whole.w * (1 - to.l - to.r)));
  const x = r.x + (to.l - from.l) * whole.w * s, y = r.y + (to.t - from.t) * whole.h * s;
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, w: Math.max(1, Math.round(whole.w * (1 - to.l - to.r) * s)), h: Math.max(1, Math.round(whole.h * (1 - to.t - to.b) * s)) };
}

/** Do two crops cut the same? */
export const sameCrop = (a: Crop, b: Crop): boolean => a.l === b.l && a.t === b.t && a.r === b.r && a.b === b.b;

const fourPlaces = (n: number): number => Math.round(n * 10000) / 10000;
export const cleanCrop = (c: Crop): Crop => ({ l: fourPlaces(c.l), t: fourPlaces(c.t), r: fourPlaces(c.r), b: fourPlaces(c.b) });

/** The rectangle of the whole picture with the part now shown staying where it is (a double click on an edge: no crop). Never wider than MAX_PICTURE_WIDTH. */
export function restoreCrop(r: Rect, c: Crop): Rect {
  if (!isCropped(c)) return r;
  const whole = wholeSize(r, c);
  const s = Math.min(1, MAX_PICTURE_WIDTH / whole.w);
  const x = r.x - c.l * whole.w * s, y = r.y - c.t * whole.h * s;
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, w: Math.round(whole.w * s), h: Math.max(1, Math.round(whole.h * s)) };
}
