// A free picture (docs/design/free-attachments.md, F1): a picture put straight on the Forma space, with no note box.
// It is a floating Node marked formaFile whose title is the picture's embed line (![[pic.png|300x200]], read and
// written by note/syntax/embed.ts) and whose position is its top-left corner. Its size is written in that line, as in
// a note, so the space is laid out before the picture has loaded. Plain functions: the drawing is space/objects/files.ts.

import { type RawSheet, type RawTopic, attached, detachedOf, findTopic } from '../xmind';
import { newId } from '../edit';
import { type Embed, parseEmbedLine, writeEmbedLine } from '../note/syntax/embed';
import { fileKind } from './embed';
import { CARD_SIZE, isCard } from './card';
import { MIN_PAGE_WIDTH, showsPage, showsCover } from './pdfline';
import { sheetSize, showsSheet } from './sheetline';
import { isNoteAt } from '../note/model';
import { FILE_KEY, hasFileKey } from '../filekey';
import { type Size, storedSize } from './imagesize';
import { MAX_PICTURE_WIDTH, type Rect } from './resize';
import { pictureSize, type Stored } from './size';
import { validCrop } from '../note/syntax/crop';
import { type Crop, NO_CROP, cleanCrop, isCropped, markedEmbed, shownEmbed, shownPart, wholeSize } from './crop';

export { type Crop, type CropEdge, MIN_CROPPED, NO_CROP, cropEdge, isCropped, restoreCrop } from './crop';

export { FILE_KEY, hasFileKey };
export type { Embed };

interface Point { x: number; y: number }

/** The space between pictures dropped together. */
export const ROW_GAP = 16;
// The card of a video, audio, PDF or other file (F4) has this size. The words inside keep their size; the card is cut to the box.
export { CARD_SIZE };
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
  return unmarked(pictureLine(t.title ?? ''));
}

/** A free picture keeps its crop in formaFile: a title with the note's mark is not one (it draws as words with a picture). */
const unmarked = (e: Embed | null): Embed | null => (e?.crop ? null : e);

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
  return unmarked(fileLine(t.title ?? ''));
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
  // A PDF that shows its page (pdfline.ts): its line's size, which keeps the page's shape.
  if (showsPage(e) || showsCover(e)) return { w: Math.min(MAX_PICTURE_WIDTH, Math.max(MIN_PAGE_WIDTH, e.width!)), h: Math.min(MAX_PICTURE_WIDTH, Math.max(1, e.height!)) };
  // An Excel or CSV file that shows its sheet (sheetline.ts): the frame its line says.
  if (showsSheet(e)) return sheetSize(e.width!, e.height!);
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
  const t: RawTopic = { id: newId(), title: line, position: { x: at.x, y: at.y }, [FILE_KEY]: {} };
  settleCrop(t);
  return t;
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
  made.forEach(settleCrop);
  parent.children ??= {};
  parent.children.attached = [...attached(parent), ...made];
  if (parent.branch === 'folded') delete parent.branch;
  return made.map((t) => t.id);
}

// ----------------------------------------------------------------------------------------------- cropping (F5)
// The sums are in crop.ts; here is what a Node keeps (formaFile.crop) and how its title reads in a note.

/** The crop free picture [t] stores (formaFile.crop), or NO_CROP when there is none or it is damaged (a side below 0, or nothing left to show). */
export function cropOf(t: RawTopic | null | undefined): Crop {
  const f = t?.[FILE_KEY] as { crop?: unknown } | null | undefined;
  return (f && typeof f === 'object' ? validCrop(f.crop) : null) ?? NO_CROP;
}

/**
 * [t]'s title as it is written in a note's text: a cropped picture Node's line takes the crop as its mark, and the whole
 * picture's size (crop.ts). Any other title as it is.
 */
export function titleForNote(t: RawTopic): string {
  const title = t.title ?? '', crop = cropOf(t);
  if (!isCropped(crop)) return title;
  const e = pictureLine(title);
  return e && !e.crop ? writeEmbedLine(markedEmbed(e, crop)) : title;
}

/**
 * A picture Node whose title was written the note's way (a line that came out of a note, or was pasted) stores it its own
 * way: the mark goes into formaFile.crop, the title says the size shown. Any other Node stays as it is.
 */
export function settleCrop(t: RawTopic): void {
  if (!hasFileKey(t)) return;
  const e = pictureLine(t.title ?? '');
  if (!e?.crop) return;
  setPictureCrop(t, e.crop);
  t.title = writeEmbedLine(shownEmbed(e));
}

/** Writes crop [c] into free picture [t]'s mark: the key is there only while something is cut; other keys stay. */
export function setPictureCrop(t: RawTopic, c: Crop): void {
  const mark = { ...(hasFileKey(t) ? (t[FILE_KEY] as Record<string, unknown>) : {}) };
  if (isCropped(c)) mark.crop = cleanCrop(c); // (an existing key keeps its place)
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
  return { x: r.x, y: r.y, ...shownPart(whole, crop) };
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
