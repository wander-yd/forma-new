// Ink: what a line drawn by hand is, by calculation only (docs/design/drawing.md). A stroke is the points the pen or the
// finger went through; its shape is a curve through the middles between them, so it is the same whether it is painted
// piece by piece while it is drawn (space/inkpen.ts) or whole afterwards.

import type { Point } from './space/viewport';

const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** One step of the curve: from [from], bent by [bend] (none: straight), to [to]. */
export interface InkPiece { from: Point; bend: Point | null; to: Point }

/** What point [i] (1 or more) of a stroke adds to its curve. It ends half way to the point: the rest is inkEnd. */
export function inkPiece(points: readonly Point[], i: number): InkPiece {
  const to = middle(points[i - 1], points[i]);
  return i === 1 ? { from: points[0], bend: null, to } : { from: middle(points[i - 2], points[i - 1]), bend: points[i - 1], to };
}

/** The straight last bit, from where the pieces end to the last point. A single point is a dot: both ends are it. */
export function inkEnd(points: readonly Point[]): { from: Point; to: Point } {
  const last = points[points.length - 1];
  return { from: points.length < 2 ? last : middle(points[points.length - 2], last), to: last };
}

const n = (v: number): string => `${Math.round(v * 100) / 100}`;

/** A whole stroke as the path of an SVG (round ends make a single point a dot). '' without points. */
export function inkPath(points: readonly Point[]): string {
  if (points.length === 0) return '';
  let d = `M${n(points[0].x)} ${n(points[0].y)}`;
  for (let i = 1; i < points.length; i++) {
    const { bend, to } = inkPiece(points, i);
    d += bend ? `Q${n(bend.x)} ${n(bend.y)} ${n(to.x)} ${n(to.y)}` : `L${n(to.x)} ${n(to.y)}`;
  }
  const { to } = inkEnd(points);
  return `${d}L${n(to.x)} ${n(to.y)}`;
}

/** How far [p] is from the line a-b. */
function away(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Do the lines a-b and c-d cross? (Ones that only touch are found by [away].) */
function cross(a: Point, b: Point, c: Point, d: Point): boolean {
  const side = (p: Point, q: Point, r: Point): number => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

/** Does an eraser of [radius] that went from [from] to [to] touch the stroke? */
export function inkTouched(points: readonly Point[], from: Point, to: Point, radius: number): boolean {
  if (points.length === 1) return away(points[0], from, to) <= radius;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (cross(from, to, a, b) || away(a, from, to) <= radius || away(b, from, to) <= radius || away(from, a, b) <= radius || away(to, a, b) <= radius) return true;
  }
  return false;
}
