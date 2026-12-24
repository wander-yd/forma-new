// Where the label of a Node's time sits (planner-levels.md §3, step A2): a small pill on the title's first line, after the
// words and before the page icon and the mark of a door or a file, in the width layout.ts withTimes gave it. Only calculates.

import { NOTE_MARK, WHEN_MARK, type Box, endRoom } from '../layout';
import { font } from './font';
import type { MarkRect } from './notemark';

/** The pill on the map, or null for a Node with no time label. */
export function whenRect(b: Pick<Box, 'x' | 'y' | 'w' | 'depth' | 'noteMark' | 'doorMark' | 'docMark' | 'when'>): MarkRect | null {
  if (!b.when) return null;
  const f = font(b.depth);
  const after = (b.noteMark ? NOTE_MARK.reserve : 0) + endRoom(b);
  return { x: b.x + b.w - f.padX - after - b.when.w, y: b.y + f.padY + (f.size * 1.3 - WHEN_MARK.h) / 2, w: b.when.w, h: WHEN_MARK.h };
}
