// Where a dropped or pasted attachment goes. Pure: the view gives the boxes and the point.
//
// On a note: into it, at its end (the caret comes with the note editor's own paste). On a node of the map: a new note
// beside it (a picture on the node itself comes with attachments step A5). On empty space: a new note there.

import type { Box } from '../layout';
import { type RawTopic, findTopic } from '../xmind';
import { wordsHere } from '../dockey';
import { isNoteAt } from '../note/model';

export interface Point { x: number; y: number }

/** How far a note made beside a node is from it, in map units. */
const BESIDE_GAP = 40;

export type Where =
  | { kind: 'into-note'; id: string }
  | { kind: 'new-note'; at: Point }
  | { kind: 'beside'; id: string; at: Point };

/** The box under map point [world], or null. */
export function boxAt(boxes: Box[], world: Point): Box | null {
  return boxes.find((b) => world.x >= b.x && world.x <= b.x + b.w && world.y >= b.y && world.y <= b.y + b.h) ?? null;
}

/** Screen point [p] (relative to the map's top-left) in the sheet's coordinates: the root's centre is 0,0. */
export function sheetPoint(boxes: Box[], view: { tx: number; ty: number; scale: number }, p: Point): Point {
  const wx = (p.x - view.tx) / view.scale, wy = (p.y - view.ty) / view.scale;
  const r = boxes[0];
  return r ? { x: wx - (r.x + r.w / 2), y: wy - (r.y + r.h / 2) } : { x: wx, y: wy };
}

/**
 * [id]: the note or node the files were dropped on, or the one selected (null for empty space). [point]: the sheet
 * point of the drop or of the last tap on empty space.
 */
export function whereTo(root: RawTopic, boxes: Box[], id: string | null, point: Point): Where {
  const b = id === null ? undefined : boxes.find((x) => x.id === id);
  if (id === null || !b) return { kind: 'new-note', at: point };
  if (isNoteAt(root, id) && wordsHere(findTopic(root, id))) return { kind: 'into-note', id };
  const r = boxes[0];
  const cx = r ? r.x + r.w / 2 : 0, cy = r ? r.y + r.h / 2 : 0;
  return { kind: 'beside', id, at: { x: Math.round(b.x + b.w + BESIDE_GAP - cx), y: Math.round(b.y - cy) } };
}
