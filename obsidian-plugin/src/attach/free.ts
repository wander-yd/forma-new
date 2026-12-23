// A free picture (docs/design/free-attachments.md, F1): a picture put straight on the Forma space, with no note box.
// It is a floating Node marked formaFile whose title is the picture's embed line (![[pic.png|300x200]], read and
// written by note/syntax/embed.ts) and whose position is its top-left corner. Its size is written in that line, as in
// a note, so the space is laid out before the picture has loaded. Plain functions: the drawing is space/objects/files.ts.

import { type RawSheet, type RawTopic, attached, detachedOf, findTopic } from '../xmind';
import { newId } from '../edit';
import { type Embed, parseEmbedLine, writeEmbedLine } from '../note/syntax/embed';
import { fileKind } from './embed';
import { isCard } from './card';
import { isNoteAt } from '../note/model';
import { FILE_KEY, hasFileKey } from '../filekey';
import { type Size, storedSize } from './imagesize';
import { MAX_PICTURE_WIDTH, type Rect } from './resize';
import { pictureSize, type Stored } from './size';

export { FILE_KEY, hasFileKey };
export type { Embed };

interface Point { x: number; y: number }

/** The space between pictures dropped together. */
export const ROW_GAP = 16;
/** The default size of the card of a video, audio, PDF or other file (F4). The words inside keep their size; the card is cut to the box. */
export const CARD_SIZE: Size = { w: 260, h: 64 };
/** A card is never narrower than this: at the card's shape its two lines of words still fit in the height that gives (52). */
export const MIN_CARD_WIDTH = 210;
/** A free video is never drawn narrower than this: its ▶ and the player's controls stay usable. */
export const MIN_VIDEO_WIDTH = 120;
/** The shape drawn for a video until its file says its own. */
const VIDEO_SHAPE: Size = { w: 16, h: 9 };

/** A free video is drawn as its first frame, like a picture, not as a card. */
export const isFreeVideo = (target: string): boolean => fileKind(target) === 'video';

/** The least width a resize may give free file [target] (undefined: a picture's own). */
export function leastWidth(target: string): number | undefined {
  return isFreeVideo(target) ? MIN_VIDEO_WIDTH : isCard(target) ? MIN_CARD_WIDTH : undefined;
}

/** The picture [line] is (a whole line holding one picture embed), or null. */
export function pictureLine(line: string): Embed | null {
  const e = parseEmbedLine(line);
  return e && fileKind(e.target) === 'image' ? e : null;
}

/** The file [line] is (a whole line holding one embed of a picture, video, audio, PDF or other file; not a note), or null. */
export function fileLine(line: string): Embed | null {
  const e = parseEmbedLine(line);
  return e && (fileKind(e.target) === 'image' || isCard(e.target)) ? e : null;
}

/**
 * THE rule for "is it a free picture" (every other check goes through this one): a floating Node with no child Nodes,
 * marked formaFile, whose whole title is one picture embed. Anything else is a plain Node, so a title changed by hand
 * never loses data. Returns the embed, or null.
 */
export function freePicture(t: RawTopic | null | undefined, floating: boolean): Embed | null {
  if (!t || !floating || attached(t).length > 0 || !hasFileKey(t)) return null;
  return pictureLine(t.title ?? '');
}

/**
 * A picture child (F3): a Node under another Node that shows only a picture. The same rule as [freePicture] without the
 * floating condition: no child Nodes, marked formaFile, whose whole title is one picture embed. Returns the embed, or null.
 */
export function childPicture(t: RawTopic | null | undefined): Embed | null {
  return freePicture(t, true);
}

/**
 * The rule for "is it a free file": a free picture, or the same kind of Node holding the embed of a video, audio, PDF or
 * other file (F4). Returns the embed, or null.
 */
export function freeFile(t: RawTopic | null | undefined, floating: boolean): Embed | null {
  if (!t || !floating || attached(t).length > 0 || !hasFileKey(t)) return null;
  return fileLine(t.title ?? '');
}

/** Can the file [target] be resized? A picture and a video can (it plays at the size it is drawn); the cards are fixed. */
export function canResize(target: string): boolean {
  const k = fileKind(target);
  return k === 'image' || k === 'video';
}

/**
 * The size to draw video [e] at, straight on the space, in a note or in a Node's title: the line's width (else its own, at most 300 as a new picture is) in the video's own
 * shape, [natural]. Before that is known the line's two numbers say the shape, unless they are a card's (what a resized
 * video card of before wrote), and else it is 16:9.
 */
export function videoBox(e: Stored, natural: Size | null): Size {
  const w = Math.min(MAX_PICTURE_WIDTH, Math.max(MIN_VIDEO_WIDTH, e.width ?? (natural ? storedSize(natural)!.w : 300)));
  const stored = e.width !== undefined && e.height !== undefined && Math.abs(e.height - (e.width * CARD_SIZE.h) / CARD_SIZE.w) > 1
    ? { w: e.width, h: e.height } : null;
  const shape = natural ?? stored ?? VIDEO_SHAPE;
  return { w, h: Math.min(MAX_PICTURE_WIDTH, Math.max(1, Math.round((w * shape.h) / shape.w))) };
}

/**
 * The size to draw free file [e] at: a card has its own size (a stored one, or the default); a picture as pictureSize says
 * (cropped as [crop] says); a video in its own shape (videoBox).
 */
export function fileBox(e: Embed, natural: Size | null, crop: Crop = NO_CROP): Size {
  if (fileKind(e.target) === 'image') return pictureSize(e, natural, 'space', crop);
  if (isFreeVideo(e.target)) return videoBox(e, natural);
  // A size written by hand stays within what a card can be drawn at.
  const w = Math.min(MAX_PICTURE_WIDTH, Math.max(MIN_CARD_WIDTH, e.width ?? CARD_SIZE.w));
  if (e.height !== undefined && e.width !== undefined) return { w, h: Math.min(MAX_PICTURE_WIDTH, Math.max(1, e.height)) };
  return { w, h: Math.max(1, Math.round((w * CARD_SIZE.h) / CARD_SIZE.w)) };
}

/** Is Reset size meaningful for [e]: a picture or a video always; another card only when its line holds a size other than the default. */
export function hasResetSize(e: Embed): boolean {
  if (canResize(e.target)) return true;
  return e.width !== undefined && (e.width !== CARD_SIZE.w || (e.height !== undefined && e.height !== CARD_SIZE.h));
}

/** Splits dropped file lines into the ones that become free files, and the rest (a note), which still make a note. */
export function splitFree(lines: string[]): { free: string[]; other: string[] } {
  return { free: lines.filter((l) => fileLine(l) !== null), other: lines.filter((l) => fileLine(l) === null) };
}

/** A new free picture for [line] with its top-left corner at [at]. */
export function newPicture(line: string, at: Point): RawTopic {
  return { id: newId(), title: line, position: { x: at.x, y: at.y }, [FILE_KEY]: {} };
}

/** Where a row of pictures of [sizes] goes: from [at], left to right, with a gap between them. */
export function rowPositions(sizes: Size[], at: Point): Point[] {
  let x = at.x;
  return sizes.map((s) => {
    const p = { x, y: at.y };
    x += s.w + ROW_GAP;
    return p;
  });
}

/** Puts the files of [lines] (each a picture, video, audio, PDF or other file line) on the space as one row from [at]. Returns their ids. */
export function addPictures(sheet: RawSheet, lines: string[], at: Point): string[] {
  const sizes = lines.map((l) => fileBox(fileLine(l) ?? { target: l }, null));
  const places = rowPositions(sizes, at);
  const made = lines.map((l, i) => newPicture(l, places[i]));
  const root = sheet.rootTopic;
  root.children ??= {};
  root.children.detached = [...detachedOf(root), ...made];
  return made.map((t) => t.id);
}

/**
 * Can Node [id] take a picture as a child (a picture pasted with it selected)? Not a free picture or file card or a
 * picture child (they take no children), and not a note box (a picture pasted with a note selected goes into the note).
 */
export function takesPictureChild(root: RawTopic, id: string): boolean {
  const t = findTopic(root, id);
  if (!t) return false;
  if (isNoteAt(root, id) || childPicture(t) || fileLine(t.title ?? '')) return false;
  return true;
}

/**
 * Puts the pictures of [lines] under Node [id] as picture children (F3: what a free picture dragged onto a Node
 * becomes), after its other children; a folded Node opens to show them. Returns their ids (none when [id] is not there).
 */
export function addChildPictures(sheet: RawSheet, lines: string[], id: string): string[] {
  const parent = findTopic(sheet.rootTopic, id);
  if (!parent || lines.length === 0) return [];
  const made = lines.map((l) => ({ id: newId(), title: l, [FILE_KEY]: {} }) as RawTopic);
  parent.children ??= {};
  parent.children.attached = [...attached(parent), ...made];
  if (parent.branch === 'folded') delete parent.branch;
  return made.map((t) => t.id);
}

// ----------------------------------------------------------------------------------------------- cropping (F5)

/** How much of the picture is cut away on each side, as a fraction of the whole picture (0 to 1). The file is never changed. */
export interface Crop { l: number; t: number; r: number; b: number }
export const NO_CROP: Crop = { l: 0, t: 0, r: 0, b: 0 };
/** What an edge handle can be: the side of the picture it cuts. */
export type CropEdge = 'left' | 'right' | 'top' | 'bottom';
/** A cropped picture is at least this big on each side on the screen (map units). */
export const MIN_CROPPED = 24;

export const isCropped = (c: Crop): boolean => c.l > 0 || c.t > 0 || c.r > 0 || c.b > 0;

const fraction = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1;

/** The crop free picture [t] stores (formaFile.crop), or NO_CROP when there is none or it is damaged (a side below 0, or nothing left to show). */
export function cropOf(t: RawTopic | null | undefined): Crop {
  const f = t?.[FILE_KEY] as { crop?: Partial<Crop> | null } | null | undefined;
  const c = f && typeof f === 'object' ? f.crop : undefined;
  if (!c || typeof c !== 'object' || !fraction(c.l) || !fraction(c.t) || !fraction(c.r) || !fraction(c.b)) return NO_CROP;
  return c.l + c.r < 1 && c.t + c.b < 1 ? { l: c.l, t: c.t, r: c.r, b: c.b } : NO_CROP;
}

/** The whole picture's size on the screen while [r] shows what is left of it after [c]. */
const wholeSize = (r: Size, c: Crop): Size => ({ w: r.w / (1 - c.l - c.r), h: r.h / (1 - c.t - c.b) });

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
  return moved === 0 ? { rect: r, crop: c } : { rect, crop: clean(crop) };
}

const hundredth = (n: number): number => Math.round(n * 10000) / 10000;
const clean = (c: Crop): Crop => ({ l: hundredth(c.l), t: hundredth(c.t), r: hundredth(c.r), b: hundredth(c.b) });

/** The rectangle of the whole picture with the part now shown staying where it is (a double click on an edge: no crop). Never wider than MAX_PICTURE_WIDTH. */
export function restoreCrop(r: Rect, c: Crop): Rect {
  if (!isCropped(c)) return r;
  const whole = wholeSize(r, c);
  const s = Math.min(1, MAX_PICTURE_WIDTH / whole.w);
  const x = r.x - c.l * whole.w * s, y = r.y - c.t * whole.h * s;
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, w: Math.round(whole.w * s), h: Math.max(1, Math.round(whole.h * s)) };
}

/** Writes crop [c] into free picture [t]'s mark: the key is there only while something is cut; other keys stay. */
export function setPictureCrop(t: RawTopic, c: Crop): void {
  const mark = { ...(hasFileKey(t) ? (t[FILE_KEY] as Record<string, unknown>) : {}) };
  if (isCropped(c)) mark.crop = clean(c); // (an existing key keeps its place)
  else delete mark.crop;
  t[FILE_KEY] = mark;
}

/**
 * The rectangle at the picture's default size: the file's own shape, at most 300 wide for the whole picture (the shape it
 * has now before the file loaded); a cropped picture shows its part of that. Its top-left corner stays.
 */
export function defaultRect(r: Rect, natural: Size | null, crop: Crop = NO_CROP): Rect {
  const now = wholeSize(r, crop);
  const whole = natural ? storedSize(natural)! : { w: 300, h: Math.max(1, Math.round((300 * now.h) / now.w)) };
  return { x: r.x, y: r.y, w: Math.max(1, Math.round(whole.w * (1 - crop.l - crop.r))), h: Math.max(1, Math.round(whole.h * (1 - crop.t - crop.b))) };
}

/** The rectangle of a card at its default size: its top-left corner stays. */
export function defaultFileRect(r: Rect): Rect {
  return { x: r.x, y: r.y, ...CARD_SIZE };
}

const tenth = (n: number): number => Math.round(n * 10) / 10;

/**
 * Writes rectangle [r] into picture [t] (its embed [e]): the size in the line, and (for a floating one) the corner as its
 * position. A picture child has no position: the tree places it. Nothing else changes.
 */
export function setPictureRect(t: RawTopic, e: Embed, r: Rect, floating = true): void {
  t.title = writeEmbedLine({ ...e, width: r.w, height: r.h });
  if (floating) t.position = { x: tenth(r.x), y: tenth(r.y) };
}
