// Where the page icon of a Node with a note sits (design note-preview.md): inside the Node, at the end of its title's
// first line, in the width layout.ts NOTE_MARK.reserve gave it. Drawing it (space/render.ts) and finding it under the
// mouse (the hover window, mapview/notepreview.ts) both read this one place.

import { NOTE_MARK, type Box, endRoom } from '../layout';
import { font } from './font';

export interface MarkRect { x: number; y: number; w: number; h: number }

/** The icon's square on the map, or null for a Node with no note (the mark of a door or a file comes after it: space/doormark.ts, docmark.ts). */
export function markRect(b: Pick<Box, 'x' | 'y' | 'w' | 'depth' | 'noteMark' | 'doorMark' | 'docMark'>): MarkRect | null {
  if (!b.noteMark) return null;
  const f = font(b.depth);
  const s = NOTE_MARK.size;
  return { x: b.x + b.w - f.padX - s - endRoom(b), y: b.y + f.padY + (f.size * 1.3 - s) / 2, w: s, h: s };
}

/** Is the map point ([x], [y]) on the icon of [b]? [slop]: how far outside the square still counts (map units). */
export function onMark(b: Pick<Box, 'x' | 'y' | 'w' | 'depth' | 'noteMark' | 'doorMark' | 'docMark'>, x: number, y: number, slop = 4): boolean {
  const r = markRect(b);
  return r !== null && x >= r.x - slop && x <= r.x + r.w + slop && y >= r.y - slop && y <= r.y + r.h + slop;
}

/**
 * A finger on the icon (touch rule: 44 px): the touch area is [markSlop] around the 14 px square, but never reaches the
 * title: on the left it stops at the gap between the words and the icon, so a tap on the last letters still edits.
 */
export function onMarkTouch(b: Pick<Box, 'x' | 'y' | 'w' | 'depth' | 'noteMark' | 'doorMark' | 'docMark'>, x: number, y: number, scale: number): boolean {
  const r = markRect(b);
  if (!r) return false;
  const slop = Math.max(4, (44 / scale - NOTE_MARK.size) / 2);
  return x >= r.x - Math.min(slop, NOTE_MARK.gap) && x <= r.x + r.w + slop && y >= r.y - slop && y <= r.y + r.h + slop;
}
