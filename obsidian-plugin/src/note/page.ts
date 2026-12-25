// The phone's note page: the numbers and rules behind it, with no DOM (the sheet itself is mapview/notepage.ts).
// Design 2026-12-14, docs/design/phone-notes.md, P1: a note box, tapped a second time, opens as a sheet from the
// bottom that covers a bit more than half the view; pulled up it covers all of it. It only shows the note. The map
// above stays in view, and another note tapped there takes its place.

import { baseName, fileKind } from '../attach/embed';
import { readMarkdown, writeMarkdown } from './markdown';
import { type Crop, isCropped } from './syntax/crop';
import type { Embed } from './syntax/embed';

export type PageMode = 'half' | 'full';

export const PAGE = {
  /** The part of the view a half sheet covers: "a bit more than half". */
  half: 0.58,
  /** A finger held this long (ms) on a line of the note, moving less than [holdMove] px, opens the line's menu (the owner's long-press rule: 300 ms / 8 px). */
  hold: 300,
  holdMove: 8,
  /** A move of the handle shorter than this (px) is a tap (it switches half and full). */
  tap: 8,
  /** A pull of the handle of at least this (px) changes the size; between a tap and this the sheet goes back to its size. */
  pull: 40,
  /** The sheet never gets shorter than this (px) while it is being pulled. */
  least: 120,
  /** From half, a pull down this far (as a part of the view) closes the page. */
  closeHalf: 0.12,
  /** From full, a pull down this far (as a part of the view) closes it in one go instead of going to half. */
  closeFull: 0.6,
  /** Notes whose tops are this close (px, in the space) are at the same height for prev / next. */
  row: 24,
};

/** How tall the sheet is, in px, in a view [viewH] px tall. */
export function sheetHeight(mode: PageMode, viewH: number): number {
  return mode === 'full' ? viewH : Math.round(viewH * PAGE.half);
}

/** Where a drag of the handle by [dy] px (up is negative) from [mode] ends. Only the handle and the top row pull; a scroll in the text never does. */
export function snapAfterDrag(mode: PageMode, dy: number, viewH: number): PageMode | 'closed' {
  if (mode === 'half') {
    if (dy <= -PAGE.pull) return 'full';
    return dy >= Math.max(PAGE.pull, PAGE.closeHalf * viewH) ? 'closed' : 'half';
  }
  if (dy >= PAGE.closeFull * viewH) return 'closed';
  return dy >= PAGE.pull ? 'half' : 'full';
}

/** The ids of the notes in reading order: top to bottom, and left to right when they are at the same height. */
export function readingOrder(boxes: { id: string; x: number; y: number }[]): string[] {
  const row = (y: number): number => Math.round(y / PAGE.row);
  return [...boxes]
    .sort((a, b) => row(a.y) - row(b.y) || a.x - b.x || a.y - b.y)
    .map((b) => b.id);
}

/** The notes before and after [id] in [order]; null at an end, or when [id] is not in the list. */
export function neighbours(order: string[], id: string): { prev: string | null; next: string | null } {
  const i = order.indexOf(id);
  if (i < 0) return { prev: null, next: null };
  return { prev: i > 0 ? order[i - 1] : null, next: i < order.length - 1 ? order[i + 1] : null };
}

/** How many tick boxes (to-do items) a note has. The page draws one box element for each, in this order. */
export function taskCount(text: string): number {
  return readMarkdown(text).blocks.filter((b) => b.type === 'item' && b.checked !== undefined).length;
}

/**
 * The note text with its [n]th tick box (counted from 0, in the order the page draws them) turned over; null when
 * there is no such box. Only that line changes: everything else is written back as it was typed.
 */
export function toggleTask(text: string, n: number): string | null {
  const doc = readMarkdown(text);
  let seen = 0;
  for (const b of doc.blocks) {
    if (b.type !== 'item' || b.checked === undefined) continue;
    if (seen++ !== n) continue;
    b.checked = !b.checked; // WIP "[/]" ticks too
    delete b.wip;
    return writeMarkdown(doc);
  }
  return null;
}

/** The picture that is block [index] of the note (the block the page draws at that place), or null when that block is no picture. */
export function pictureAt(text: string, index: number): Embed | null {
  const b = readMarkdown(text).blocks[index];
  if (b?.type !== 'embed' || fileKind(b.target) !== 'image') return null;
  return { target: b.target, ...(b.alias !== undefined ? { alias: b.alias } : {}), ...(b.width !== undefined ? { width: b.width } : {}),
    ...(b.height !== undefined ? { height: b.height } : {}), ...(b.crop ? { crop: b.crop } : {}) };
}

/**
 * The whole picture's size for a line that has none, as the map draws it: the file's own ([natural]), made small enough
 * that the part [crop] leaves is no wider than [room] px. It is what gets written with a crop, so the note box keeps its width.
 */
export function unsizedWhole(natural: { w: number; h: number }, crop: Crop, room: number): { w: number; h: number } {
  const s = Math.min(1, Math.max(1, room) / (natural.w * (1 - crop.l - crop.r)));
  return { w: Math.max(1, Math.round(natural.w * s)), h: Math.max(1, Math.round(natural.h * s)) };
}

/**
 * The note text with the picture that is block [index] at size [to] (the whole picture's; none: no size in the line)
 * and cut as [to] says; null when that block is no picture. Only that line changes: everything else is written back as it was typed.
 */
export function setPicture(text: string, index: number, to: { width?: number; height?: number; crop?: Crop }): string | null {
  const doc = readMarkdown(text);
  const b = doc.blocks[index];
  if (b?.type !== 'embed' || fileKind(b.target) !== 'image') return null;
  if (to.width !== undefined) b.width = to.width; else delete b.width;
  if (to.height !== undefined) b.height = to.height; else delete b.height;
  if (to.crop && isCropped(to.crop)) b.crop = to.crop; else delete b.crop;
  return writeMarkdown(doc);
}

/** The path line in the page's header: the name of the Forma space (the file) the note is in. A note box is on the space itself, so there is no branch to add. */
export function pageLabel(filePath: string | null): string {
  const name = filePath ? baseName(filePath).replace(/\.[^./]+$/, '') : '';
  return name === '' ? 'Forma space' : name;
}

/**
 * [r] cut to at most [room] px of height from its top. A note taller than what shows above the sheet is brought into
 * view by its top, so its first line is what shows (revealShift would centre it).
 */
export function clipToTop<R extends { h: number }>(r: R, room: number): R {
  return { ...r, h: Math.max(1, Math.min(r.h, room)) };
}

/** The zoom of a picture shown full screen: not smaller than the screen fit, not bigger than this. */
export const PICTURE_MAX = 5;
export const clampZoom = (s: number): number => Math.min(PICTURE_MAX, Math.max(1, s));

/** Does a swipe down by [dy] px close the full-screen picture? Only when it is not zoomed in (then a drag moves it). */
export function swipeCloses(dy: number, zoom: number): boolean {
  return zoom <= 1.05 && dy >= 90;
}
