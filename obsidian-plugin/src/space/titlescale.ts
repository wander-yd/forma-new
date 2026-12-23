// How the pictures written in Node titles change size when a corner is dragged (docs/design/free-attachments.md, and
// space/titlepictures.ts which draws the handles). Pure: no page. One ratio for every picture dragged together, each
// keeps its shape, none goes under MIN_PICTURE_WIDTH or over MAX_PICTURE_WIDTH. A Node is drawn wide enough for its pictures
// (titleWidthFor), so a picture is not held to the width the Node has now.

import { type Grip, scaleGroup } from '../attach/resize';

/** A picture as drawn: [key] names it, [x], [y], [w], [h] are its rectangle on the map. */
export interface TitleItem { key: string; x: number; y: number; w: number; h: number }

/**
 * The sizes of [items] after grip [grip] of the box around them was dragged by ([dx], [dy]) map units. The ratio is set
 * as for a free picture (attach/resize.ts scaleGroup: whichever way the pointer went further), held within the least and
 * the most a picture may be. Sizes are whole units.
 */
export function scaleTitlePictures(items: TitleItem[], grip: Grip, dx: number, dy: number): Map<string, { w: number; h: number }> {
  const out = new Map<string, { w: number; h: number }>();
  if (items.length === 0) return out;
  const { rects } = scaleGroup(items.map((i) => ({ id: i.key, rect: { x: i.x, y: i.y, w: i.w, h: i.h } })), grip, dx, dy);
  for (const [key, r] of rects) out.set(key, { w: r.w, h: r.h });
  return out;
}

/**
 * The custom width a Node needs so that its pictures, at [widest] wide, are drawn at that size, or null when the width
 * it has now (its custom one, else the default text width [wrap] plus its paddings) already lets them be. A Node only
 * grows here, never narrows.
 */
export function titleWidthFor(widest: number, pad: number, custom: number | undefined, wrap: number): number | null {
  const room = custom !== undefined ? Math.max(1, custom - 2 * pad) : wrap;
  return widest > room ? Math.ceil(widest + 2 * pad) : null;
}
