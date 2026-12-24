// The mark of a Node or board that shows an .md (docs/design/embedded-markdown.md, EM4): a pill "md" in the Node, at the
// very end of its title's first line (as a door's, space/doormark.ts), or just right of the top right corner of a board
// or a Gantt, where a note box has its page mark. A click opens the file; grey and "md?" while there is no such file,
// where a click chooses another. It is tapped through the note box's own way (space/objects/notes.ts tapAt).

import { DOC_PILL, type Box, type DocPill } from '../layout';
import { font } from './font';
import type { MarkRect } from './notemark';

type Marked = Pick<Box, 'x' | 'y' | 'w' | 'depth' | 'panel' | 'docMark'>;

/** The pill on the map, or null for a box that shows no file as Nodes or as a board. */
export function docRect(b: Marked): MarkRect | null {
  if (!b.docMark) return null;
  if (b.panel) return { x: b.x + b.w + DOC_PILL.gap, y: b.y, w: DOC_PILL.w, h: DOC_PILL.h };
  const f = font(b.depth);
  return { x: b.x + b.w - f.padX - DOC_PILL.w, y: b.y + f.padY + (f.size * 1.3 - DOC_PILL.h) / 2, w: DOC_PILL.w, h: DOC_PILL.h };
}

/**
 * Where a press counts for the mark: a little round the pill with a mouse, 44 px on the screen under a finger ([touch]).
 * In a Node it stops at the gap before the mark, so that the last letters are not taken for it,
 * and reaches further out of the Node for the rest.
 */
export function docReach(b: Marked, scale: number, touch: boolean): MarkRect | null {
  const r = docRect(b);
  if (!r) return null;
  const slopX = touch ? Math.max(4, (44 / scale - r.w) / 2) : 4, slopY = touch ? Math.max(4, (44 / scale - r.h) / 2) : 4;
  // (Beside a board all of it is to the right, off the board and its own buttons.)
  const left = b.panel ? 0 : Math.min(slopX, DOC_PILL.gap / 2);
  return { x: r.x - left, y: r.y - slopY, w: r.w + 2 * slopX, h: r.h + 2 * slopY };
}

/** The words in the pill, and its tooltip. */
export const docLabel = (d: DocPill): string => (d.state === 'gone' ? 'md?' : 'md');
export const docTip = (d: DocPill): string => (d.state === 'gone' ? `Cannot find ${d.file}. Click to choose another file` : `Open ${d.file}`);
