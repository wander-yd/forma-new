// Where a new map or note may land: clear of what is already on the canvas. A paste, or a note turned into
// maps, puts floating topics down (at a tapped spot, in the note's old place, or by a fixed offset) without
// looking at what is there. This moves each new group down until nothing is under it. Pure: it changes the
// sheet's positions only, and asks [layout] where everything is drawn.

import type { Box } from './layout';
import { RawSheet, RawTopic, detachedOf } from './xmind';

/** Space kept between a placed group and its neighbours, in map units. */
export const PLACE_GAP = 24;

/** The top of the group a box belongs to: the central map, or one floating note or map. */
function topOf(b: Box, byId: Map<string, Box>): string {
  let t = b;
  while (t.parentId && byId.has(t.parentId)) t = byId.get(t.parentId)!;
  return t.id;
}

/**
 * Moves each group of floating topics [groups] down until its drawn boxes touch nothing else, one group at a
 * time, in order, so a later group also keeps clear of the earlier ones. The topics of one group move together
 * (several notes pasted as one stack). Attached topics are never moved. [layout] is called again after each
 * move; the sheet's positions are what change.
 *
 * A group still waiting for its turn is not in the way of the ones before it: the parts of one note turned into
 * maps are given in the note's order, and the second part, standing where the split left it, must not push the
 * first one past itself (it would end up below the second, out of the note's order and far from its spot).
 */
export function placeClear(sheet: RawSheet, groups: string[][], layout: () => Box[], gap = PLACE_GAP): void {
  const floats = new Map<string, RawTopic>();
  for (const f of detachedOf(sheet.rootTopic)) floats.set(f.id, f);
  groups.forEach((ids, g) => {
    const movable = ids.filter((id) => floats.has(id));
    if (movable.length === 0) return;
    const mine = new Set(movable);
    const waiting = new Set(groups.slice(g + 1).flat().filter((id) => floats.has(id) && !mine.has(id)));
    for (let tries = 0; tries < 200; tries++) {
      const boxes = layout();
      const byId = new Map(boxes.map((b) => [b.id, b]));
      const own = boxes.filter((b) => mine.has(topOf(b, byId)));
      if (own.length === 0) break;
      const left = Math.min(...own.map((b) => b.x)) - gap, right = Math.max(...own.map((b) => b.x + b.w)) + gap;
      const top = Math.min(...own.map((b) => b.y)) - gap, bottom = Math.max(...own.map((b) => b.y + b.h)) + gap;
      const hit = boxes.filter((b) => !mine.has(topOf(b, byId)) && !waiting.has(topOf(b, byId)) && b.x < right && left < b.x + b.w && b.y < bottom && top < b.y + b.h);
      if (hit.length === 0) break;
      // Down, past the lowest thing in the way.
      const dy = Math.ceil(Math.max(...hit.map((b) => b.y + b.h)) + gap - Math.min(...own.map((b) => b.y)));
      for (const id of movable) {
        const t = floats.get(id)!;
        const p = (t.position as { x: number; y: number } | undefined) ?? { x: 0, y: 0 };
        t.position = { x: p.x, y: p.y + dy };
      }
    }
  });
}
