// Where the mark of a door sits (design map-levels.md, LV2): inside the Node, at the very end of its title's first
// line (after the page icon of a note), in the width layout.ts DOOR_MARK.reserve gave it. Drawing it (space/render.ts)
// and finding it under the mouse or a finger (space/gestures.ts) both read this one place.

import { DOOR_MARK, type Box } from '../layout';
import { font } from './font';
import type { MarkRect } from './notemark';

type Marked = Pick<Box, 'x' | 'y' | 'w' | 'depth' | 'doorMark'>;

/** The mark's pill on the map, or null for a Node that is no door. */
export function doorRect(b: Marked): MarkRect | null {
  if (!b.doorMark) return null;
  const f = font(b.depth);
  return { x: b.x + b.w - f.padX - DOOR_MARK.w, y: b.y + f.padY + (f.size * 1.3 - DOOR_MARK.h) / 2, w: DOOR_MARK.w, h: DOOR_MARK.h };
}

/** Is the map point ([x], [y]) on the mark of [b]? [slop]: how far outside the pill still counts (map units). */
export function onDoor(b: Marked, x: number, y: number, slop = 4): boolean {
  const r = doorRect(b);
  return r !== null && x >= r.x - slop && x <= r.x + r.w + slop && y >= r.y - slop && y <= r.y + r.h + slop;
}

/**
 * A finger on the mark (touch rule: 44 px): the touch area grows around the pill to 44 px on the screen, but on the
 * left it stops at the gap before the mark, so a tap on the last letters (or on a page icon) is not taken for it.
 */
export function onDoorTouch(b: Marked, x: number, y: number, scale: number): boolean {
  const r = doorRect(b);
  if (!r) return false;
  const slopX = Math.max(4, (44 / scale - DOOR_MARK.w) / 2);
  const slopY = Math.max(4, (44 / scale - DOOR_MARK.h) / 2);
  return x >= r.x - Math.min(slopX, DOOR_MARK.gap / 2) && x <= r.x + r.w + slopX && y >= r.y - slopY && y <= r.y + r.h + slopY;
}

/** The words in the pill: "↘3" (how many things the file holds at its first level), "↘" while not read, "↘?" when its file is lost. */
export function doorLabel(count: number | null, lost: boolean): string {
  if (lost) return '↘?';
  if (count === null) return '↘';
  return `↘${count > 99 ? '99+' : count}`;
}
