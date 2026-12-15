// What Recentre goes to: the central Node and the Nodes right under it (its first branches), as one rectangle in map
// units. Floating notes, boards and pictures far off are left out, so the view lands on the middle of the map and not
// on the middle of everything. Only calculates.

import type { Box } from '../layout';
import type { Rect } from './viewport';

/** The bounds of the central Node and its first branches, or null when there is no central Node drawn. */
export function centreRect(boxes: readonly Box[]): Rect | null {
  const root = boxes.find((b) => b.depth === 0 && !b.parentId && !b.floating);
  if (!root) return null;
  const near = boxes.filter((b) => b === root || (b.parentId === root.id && !b.floating));
  const x0 = Math.min(...near.map((b) => b.x)), y0 = Math.min(...near.map((b) => b.y));
  const x1 = Math.max(...near.map((b) => b.x + b.w)), y1 = Math.max(...near.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
