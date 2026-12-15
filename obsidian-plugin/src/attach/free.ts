// A free picture (docs/design/free-attachments.md, F1): a picture put straight on the Forma space, with no note box.
// It is a floating Node marked formaFile whose title is the picture's embed line (![[pic.png|300x200]], read and
// written by note/syntax/embed.ts) and whose position is its top-left corner. Its size is written in that line, as in
// a note, so the space is laid out before the picture has loaded. Plain functions: the drawing is space/objects/files.ts.

import { type RawSheet, type RawTopic, attached, detachedOf } from '../xmind';
import { newId } from '../edit';
import { type Embed, parseEmbedLine, writeEmbedLine } from '../note/syntax/embed';
import { fileKind } from './embed';
import { isCard } from './card';
import { FILE_KEY, hasFileKey } from '../filekey';
import { type Size, storedSize } from './imagesize';

export { FILE_KEY, hasFileKey };
export type { Embed };

interface Point { x: number; y: number }
export interface Rect extends Point, Size {}

/** A picture is never narrower or wider than this (the width of a Node is capped at 3000 too). */
export const MIN_PICTURE_WIDTH = 24;
export const MAX_PICTURE_WIDTH = 3000;
/** The space between pictures dropped together. */
export const ROW_GAP = 16;
/** The shape drawn for a picture whose line has no size and whose file has not loaded yet. */
export const PLACEHOLDER: Size = { w: 300, h: 200 };
/** The default size of the card of a video, audio, PDF or other file (F4). The words inside keep their size; the card is cut to the box. */
export const CARD_SIZE: Size = { w: 260, h: 64 };
/** A card is never narrower than this: at the card's shape its two lines of words still fit in the height that gives (52). */
export const MIN_CARD_WIDTH = 210;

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
 * The rule for "is it a free file": a free picture, or the same kind of Node holding the embed of a video, audio, PDF or
 * other file (F4). Returns the embed, or null.
 */
export function freeFile(t: RawTopic | null | undefined, floating: boolean): Embed | null {
  if (!t || !floating || attached(t).length > 0 || !hasFileKey(t)) return null;
  return fileLine(t.title ?? '');
}

/** Can the file [target] be resized? A picture and a video can (the player is as wide as its card); the other cards are fixed. */
export function canResize(target: string): boolean {
  const k = fileKind(target);
  return k === 'image' || k === 'video';
}

/** The size to draw free file [e] at: a card has its own size (a stored one, or the default); a picture as [pictureBox]. */
export function fileBox(e: Embed, natural: Size | null): Size {
  if (fileKind(e.target) === 'image') return pictureBox(e, natural);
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

/** The size to draw a picture at: what its line stores, else the file's own shape (a width alone keeps it), else a placeholder. */
export function pictureBox(e: Embed, natural: Size | null): Size {
  if (e.width !== undefined && e.height !== undefined) return { w: e.width, h: e.height };
  const ratio = natural ? natural.h / natural.w : PLACEHOLDER.h / PLACEHOLDER.w;
  const w = e.width ?? (natural ? storedSize(natural)!.w : PLACEHOLDER.w);
  return { w, h: Math.max(1, Math.round(w * ratio)) };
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

export type Grip = 'nw' | 'ne' | 'sw' | 'se' | 'e';

/**
 * The rectangle after a grip was dragged by ([dx], [dy]) map units. The picture keeps its shape and the corner opposite
 * the grip stays put ('e', the phone's handle, keeps the top-left corner). Whichever way the pointer went further sets
 * the size. The width stays within MIN_PICTURE_WIDTH and MAX_PICTURE_WIDTH; sizes are whole units.
 */
export function resizeRect(r: Rect, grip: Grip, dx: number, dy: number, least = MIN_PICTURE_WIDTH): Rect {
  const west = grip === 'nw' || grip === 'sw', north = grip === 'nw' || grip === 'ne';
  const along = (west ? -dx : dx);
  const sw = (r.w + along) / r.w;
  const sh = grip === 'e' ? 1 : (r.h + (north ? -dy : dy)) / r.h;
  const s = Math.abs(sw - 1) >= Math.abs(sh - 1) ? sw : sh;
  const w = Math.min(MAX_PICTURE_WIDTH, Math.max(least, Math.round(r.w * s)));
  const h = Math.max(1, Math.round((w * r.h) / r.w));
  return { x: west ? r.x + r.w - w : r.x, y: north ? r.y + r.h - h : r.y, w, h };
}

/** The rectangle at the picture's default size: the file's own shape, at most 300 wide (the shape it has now before the file loaded). Its top-left corner stays. */
export function defaultRect(r: Rect, natural: Size | null): Rect {
  const size = natural ? storedSize(natural)! : { w: 300, h: Math.max(1, Math.round((300 * r.h) / r.w)) };
  return { x: r.x, y: r.y, w: size.w, h: size.h };
}

/** The rectangle of a card at its default size: its top-left corner stays. */
export function defaultFileRect(r: Rect): Rect {
  return { x: r.x, y: r.y, ...CARD_SIZE };
}

const tenth = (n: number): number => Math.round(n * 10) / 10;

/** Writes rectangle [r] into free file [t] (its embed [e]): the size in the line, the corner as its position. Nothing else changes. */
export function setPictureRect(t: RawTopic, e: Embed, r: Rect): void {
  t.title = writeEmbedLine({ ...e, width: r.w, height: r.h });
  t.position = { x: tenth(r.x), y: tenth(r.y) };
}
