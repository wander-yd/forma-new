// Where dragged topics land. Pure function of the layout. Rules traced in
// the Xmind APK (the XMind research notes (not published), "Drop regions and the drop
// indicator"), for a tree that grows right with children stacked down (a left-growing
// branch is the same, mirrored; the root's left half counts bottom-up):
//  - a topic with children: the band between its right edge and its
//    children's right edges, split at the children's centre lines, one
//    slot per gap (the first and last reach 30 further out). Hovering on a
//    sibling therefore reorders;
//  - a topic without (visible) children: the area to its right, out by the
//    branch spacing + 20, and 30 above and below: become its first child;
//  - deepest topics first; nothing matches: become floating topics;
//  - never into a dragged topic or anything inside one;
//  - a summary (docs/design/boundary-summary.md, B3) stands past the topics it is about, as deep as they are: let go on
//    it, or in the areas above to its right, is under it.
// The indicator is a 50×18 blue block where the new child would sit, with a
// blue line from the parent, like a placeholder child topic.

import { Box, H_GAP, hangsFrom } from './layout';
import { RawTopic, attached, findTopic } from './xmind';
import { minOf, maxOf } from './core/extent';

/** Xmind's indicator block: 50×18, radius 4, rgb(46,189,255). */
export const MARKER_W = 50;
export const MARKER_H = 18;
export const DRAG_COLOUR = '#2ebdff';

/** Xmind d8: how far the first / last slot and a childless region reach above and below. */
const REACH = 30;
/** Xmind xF: extra reach to the right of a childless topic, beyond the branch spacing. */
const CHILDLESS_EXTRA = 20;

export interface Rect { x: number; y: number; w: number; h: number }

export type Drop =
  /**
   * Become children of [parentId], before its [slot]-th other child.
   * [marker]: the placeholder block; [line]: from the parent to it.
   */
  | { kind: 'into'; parentId: string; slot: number; side: 1 | -1; marker: Rect; line: { x1: number; y1: number; x2: number; y2: number } }
  /** Become floating topics where they were let go. */
  | { kind: 'float' };

/** Ids of [id] and every box drawn below it, the summaries there included. */
export function subtreeIds(boxes: readonly Box[], id: string): Set<string> {
  const set = new Set([id]);
  // Boxes come parent-first, so one pass finds every descendant.
  for (const b of boxes) {
    const up = hangsFrom(b);
    if (up !== null && set.has(up)) set.add(b.id);
  }
  return set;
}

const within = (x: number, y: number, x0: number, x1: number, y0: number, y1: number): boolean =>
  x >= x0 && x <= x1 && y >= y0 && y <= y1;

/**
 * Where the [dragged] topics (one or several, see selection.ts topLevel)
 * would land if let go at world point (x, y), or null if they can't drop
 * there. [boxes] is the current layout of [root].
 */
export function dropTarget(root: RawTopic, boxes: Box[], dragged: string | string[], x: number, y: number): Drop | null {
  const ids = typeof dragged === 'string' ? [dragged] : dragged;
  if (ids.length === 0 || ids.includes(root.id)) return null;
  // Every dragged topic and everything under them: never a target, and
  // not counted as children (slots are among the others).
  const inside = new Set(ids.flatMap((id) => [...subtreeIds(boxes, id)]));
  // A summary goes along with all the topics it is about (edit.ts moveTopics).
  if (boxes.some((b) => b.sum)) {
    const shown = new Set(boxes.map((b) => b.id));
    for (const b of boxes) if (b.sum && !inside.has(b.id) && b.sum.ids.every((id) => inside.has(id) || !shown.has(id))) for (const id of subtreeIds(boxes, b.id)) inside.add(id);
  }
  const kidsOf = new Map<string, Box[]>();
  for (const b of boxes) {
    if (!b.parentId || inside.has(b.id)) continue;
    kidsOf.set(b.parentId, [...(kidsOf.get(b.parentId) ?? []), b]);
  }

  // Deepest first (Xmind). Neighbouring childless regions overlap (they reach
  // 30 up and down), so among equally deep matches the nearest centre wins.
  let best: { drop: Drop; depth: number; dist: number } | null = null;
  // A summary begins at depth 1 again (its look): here it is as deep as what it is about.
  const depths = new Map<string, number>();
  if (boxes.some((b) => b.sum)) for (const b of boxes) { const up = depths.get(hangsFrom(b) ?? ''); depths.set(b.id, up === undefined ? b.depth : up + 1); }
  const offer = (drop: Drop, p: Box, on = false): void => {
    const dist = Math.abs(y - (p.y + p.h / 2)), depth = on ? Infinity : depths.get(p.id) ?? p.depth;
    if (!best || depth > best.depth || (depth === best.depth && dist < best.dist)) best = { drop, depth, dist };
  };
  // A left-growing branch is the right-growing case seen in a mirror: flip
  // x (box.x -> -x - w), find the slot, flip the indicator back.
  const flip = (b: Box): Box => ({ ...b, x: -b.x - b.w });
  const flipped = boxes.map(flip);
  const flippedById = new Map(flipped.map((b) => [b.id, b]));
  const branchEdge = (k: Box, edge: 'top' | 'bottom'): number => {
    const sub = subtreeIds(boxes, k.id);
    const ys = boxes.filter((b) => sub.has(b.id)).map((b) => (edge === 'top' ? b.y : b.y + b.h));
    return edge === 'top' ? minOf(ys) : maxOf(ys);
  };

  // [kidsTopDown]: the children on this side, top to bottom; [slotAt]: the
  // slot for "before the i-th of them" (i = their count: after the last).
  const consider = (p0: Box, kidsTopDown: Box[], side: 1 | -1, slotAt: (i: number) => number): void => {
    const p = side > 0 ? p0 : flippedById.get(p0.id)!;
    const kids = side > 0 ? kidsTopDown : kidsTopDown.map((k) => flippedById.get(k.id)!);
    const px = side > 0 ? x : -x;
    const right = p.x + p.w;
    const cy = p.y + p.h / 2;
    const childX = right + H_GAP; // where a child's box starts (layout.ts)
    const into = (slot: number, markerCy: number): Drop => {
      const mx = side > 0 ? childX : -childX - MARKER_W;
      return {
        kind: 'into',
        parentId: p.id,
        slot,
        side,
        marker: { x: mx, y: markerCy - MARKER_H / 2, w: MARKER_W, h: MARKER_H },
        line: { x1: side * right, y1: cy, x2: side * childX, y2: markerCy },
      };
    };

    // On a summary itself: its last child. (Another topic has its parent's slots there; a summary is in no list.)
    if (p.sum && within(px, y, p.x, right, p.y, p.y + p.h)) {
      const last = kids[kids.length - 1];
      offer(into(slotAt(kids.length), last ? last.y + last.h + MARKER_H / 2 + 2 : cy), p0, true);
      return;
    }
    if (kids.length === 0) {
      // Childless (or folded): the area beyond it makes the first child.
      const reach = H_GAP + CHILDLESS_EXTRA;
      // (A floating topic with no children yet is also tried from the other side, see below.)
      if (within(px, y, right, right + reach, p.y - REACH, p.y + p.h + REACH)) offer(into(slotAt(0), cy), p0);
      return;
    }

    // With children: slots between the children's centre lines, from the
    // parent's outer edge to the children's outer edges.
    const kidsRight = maxOf(kids.map((k) => k.x + k.w));
    if (px < right || px > kidsRight) return;
    const top = branchEdge(kids[0], 'top') - REACH;
    const bottom = branchEdge(kids[kids.length - 1], 'bottom') + REACH;
    if (y < top || y > bottom) return;
    let i = kids.findIndex((k) => y < k.y + k.h / 2);
    if (i < 0) i = kids.length;
    // The block sits in the gap: between the two children, or just past the end one.
    const first = kids[0], last = kids[kids.length - 1];
    const markerCy = i === 0
      ? first.y - MARKER_H / 2 - 2
      : i === kids.length
        ? last.y + last.h + MARKER_H / 2 + 2
        : (kids[i - 1].y + kids[i - 1].h + kids[i].y) / 2;
    offer(into(slotAt(i), markerCy), p0);
  };

  for (const p of boxes) {
    // A picture child takes no children (F3); a page's title takes none either (it is no Node: let go there, it floats).
    if (inside.has(p.id) || p.leaf || p.page) continue;
    const kids = kidsOf.get(p.id) ?? [];
    if (p.floating && !p.balanced && !p.panel && !p.noteLines && p.hiddenChildren === 0) {
      // A floating Node has two sides (src/sides.ts): with no children yet (a note, say) the side you let go on becomes
      // its own; with children, one let go on the other side stays there. Each side is in the children's order, top to
      // bottom; a slot counts among all of them.
      const slotIn = (group: Box[]) => (i: number): number =>
        i < group.length ? kids.indexOf(group[i]) : group.length ? kids.indexOf(group[group.length - 1]) + 1 : kids.length;
      for (const side of [p.side, -p.side as 1 | -1]) {
        const group = kids.filter((k) => k.side === side);
        consider(p, group, side, slotIn(group));
      }
      continue;
    }
    if (!p.balanced && (p.depth > 0 || p.floating)) {
      // Its children all grow on its own side, in order, top to bottom.
      consider(p, kids, p.side, (i) => i);
      continue;
    }
    // The root (or a balanced floating Node): the right side top-down, then the left side bottom-up
    // (Xmind's two halves). An empty left side still takes a new last child.
    const rightKids = kids.filter((k) => k.side > 0);
    const leftKids = kids.filter((k) => k.side < 0).sort((a, b) => a.y - b.y);
    consider(p, rightKids, 1, (i) => i);
    consider(p, leftKids, -1, (i) => kids.length - i);
  }
  const drop = (best as { drop: Drop } | null)?.drop ?? { kind: 'float' };
  return drop.kind === 'into' ? { ...drop, slot: fileSlot(root, drop.parentId, kidsOf.get(drop.parentId) ?? [], inside, drop.slot) } : drop;
}

/**
 * Slot [slot] among the children of [parentId] that are laid out ([shown], top-level order) as a slot among the children
 * the file has, the dragged ones ([dragged]) left out: Hide Done and the filters (space/hide.ts) and a branch looked at
 * alone lay out fewer than the file has. Before a shown child is before it in the file too; after the last shown one is
 * right after it (not after the hidden ones behind it). With none shown, or nothing left out, the slot stays.
 */
function fileSlot(root: RawTopic, parentId: string, shown: readonly Box[], dragged: ReadonlySet<string>, slot: number): number {
  if (shown.length === 0) return slot;
  const parent = findTopic(root, parentId);
  if (!parent) return slot;
  const others = attached(parent).map((t) => t.id).filter((id) => !dragged.has(id));
  // Only a layout that left children out is turned: one with as many, or with a box the file does not have there, is not.
  if (others.length <= shown.length || shown.some((b) => !others.includes(b.id))) return slot;
  const after = slot >= shown.length;
  const i = others.indexOf(shown[after ? shown.length - 1 : slot].id);
  return i < 0 ? slot : after ? i + 1 : i;
}
