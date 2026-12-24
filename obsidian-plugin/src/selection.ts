// Multi-selection rules, after Xmind (the XMind research notes (not published), "Multi-select").
// A selection is an ordered list of topic ids; the last one is the active
// topic (the one edited, revealed and navigated from). Pure functions.

import { RawTopic, attached } from './xmind';
import { topLevelSelection } from './paste';
import { parentOf, navigate, Direction } from './edit';
import { type Box, hangsFrom } from './layout';

/**
 * Ctrl / Cmd + press: add [id], or remove it (never the last one, unless [mayEmpty]: in multi-select mode a
 * tap on the last selected topic unselects it and the bar stays).
 */
export function toggle(ids: string[], id: string, mayEmpty = false): string[] {
  const i = ids.indexOf(id);
  if (i < 0) return [...ids, id];
  return ids.length <= 1 && !mayEmpty ? ids : [...ids.slice(0, i), ...ids.slice(i + 1)];
}

/**
 * Shift + press: if a sibling of [id] is already selected, also select every
 * sibling between them; otherwise just add [id]. Floating topics are added.
 */
export function addRange(root: RawTopic, ids: string[], id: string): string[] {
  const at = parentOf(root, id);
  const uniq = (xs: string[]): string[] => [...new Set(xs)];
  if (!at || at.list !== 'attached') return uniq([...ids, id]);
  const sibs = at.parent.branch === 'folded' ? [] : attached(at.parent).map((c) => c.id);
  const place = new Map(sibs.map((x, i) => [x, i])); // [...].includes / indexOf for every selected id is slow when everything is selected
  const anchor = ids.find((x) => x !== id && place.has(x));
  if (anchor === undefined) return uniq([...ids, id]);
  const [a, b] = [place.get(anchor)!, place.get(id) ?? -1].sort((x, y) => x - y);
  return uniq([...ids, ...sibs.slice(a, b + 1)]);
}

/**
 * Shift + arrow: from the active (last) topic, add its neighbour in [dir];
 * if that one is already selected, drop the last one instead (shrink back).
 */
export function extend(root: RawTopic, ids: string[], dir: Direction, sideOf: (id: string) => 1 | -1 = () => 1): string[] {
  const last = ids[ids.length - 1];
  if (last === undefined) return ids;
  // Same neighbours as the plain arrow keys, so the left side is mirrored too.
  const next = navigate(root, last, dir, sideOf);
  if (next === last) return ids;
  return ids.includes(next) ? (ids.length > 1 ? ids.slice(0, -1) : ids) : [...ids, next];
}

/**
 * The topics a drag or delete acts on: not the root, and not inside another
 * selected topic. In map order (paste.ts's topLevelSelection), so a moved
 * group keeps its order.
 */
export function topLevel(root: RawTopic, ids: string[]): string[] {
  return topLevelSelection(root, ids.filter((id) => id !== root.id)).map((t) => t.id);
}

// ------------------------------------------------ Select submenu (desktop)
// Xmind's k1 select commands (the XMind research notes (not published), "Select submenu").
// They work on the drawn topics ([boxes]: visible only, map order) and
// return the new selection.

type Drawn = Pick<Box, 'id' | 'parentId' | 'depth' | 'floating' | 'sum'>;

/** Every visible descendant of the selected topics (not the topics themselves). */
export function selectSubtopics(boxes: Drawn[], ids: string[]): string[] {
  const inside = new Set(ids);
  const out: string[] = [];
  for (const b of boxes) {
    const up = hangsFrom(b);
    if (up !== null && inside.has(up)) {
      inside.add(b.id);
      out.push(b.id);
    }
  }
  return out;
}

/** Each selected topic's visible siblings, itself included; root / floating stay. */
export function selectSiblings(boxes: Drawn[], ids: string[]): string[] {
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const parents = new Set<string>();
  const keep = new Set<string>();
  for (const id of ids) {
    const b = byId.get(id);
    if (b?.parentId) parents.add(b.parentId);
    else if (b) keep.add(id);
  }
  return boxes.filter((b) => keep.has(b.id) || (b.parentId !== null && parents.has(b.parentId))).map((b) => b.id);
}

/** Every visible topic at the same depth as any selected one, whole map (summaries are a level of their own). */
export function selectSameLevel(boxes: Drawn[], ids: string[]): string[] {
  const chosen = new Set(ids);
  const level = (b: Drawn): number => (b.sum ? -1 : b.depth);
  const levels = new Set(boxes.filter((b) => chosen.has(b.id)).map(level));
  return boxes.filter((b) => levels.has(level(b))).map((b) => b.id);
}

/** Select All: every box; on a page, not the page itself (its root is the page, not one of the things on it). */
export function selectAll(boxes: Drawn[], rootId: string, onPage: boolean): string[] {
  return boxes.filter((b) => !(onPage && b.id === rootId)).map((b) => b.id);
}

/** Every floating topic. */
export function selectFloating(boxes: Drawn[]): string[] {
  return boxes.filter((b) => b.floating).map((b) => b.id);
}

// ------------------------------------------------- Box (marquee) selection
// Xmind's drag-a-box selection (the XMind research notes (not published), "Box (marquee) selection"): the box spans the press
// point and the pointer; a topic is in it when its box overlaps the drag box (touching is enough); the result
// is worked out again on every move.

export interface Rect { x: number; y: number; w: number; h: number }

/** Xmind's R4: the two rectangles share an area (edges that only touch do not count). */
export function overlaps(a: Rect, b: Rect): boolean {
  return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0
    && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0;
}

/** The rectangle spanned by two corners, whichever way the pointer went. */
export function spanned(a: { x: number; y: number }, b: { x: number; y: number }): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

/** Ids of the drawn topics (and notes) that [rect] touches, in map order. */
export function boxHits(boxes: readonly (Rect & { id: string })[], rect: Rect): string[] {
  return boxes.filter((b) => overlaps(b, rect)).map((b) => b.id);
}

/** What the box does with the selection it began with. */
export type BoxMode = 'replace' | 'add' | 'toggle';

/** Xmind: the multi-select mode toggles; Ctrl, Cmd or Shift adds; a plain box replaces. */
export function boxMode(keys: { ctrl?: boolean; meta?: boolean; shift?: boolean }, multiMode: boolean): BoxMode {
  if (multiMode) return 'toggle';
  return keys.ctrl || keys.meta || keys.shift ? 'add' : 'replace';
}

/** The selection while the box is at [hits]: [original] is what was selected when the box began. */
export function boxSelection(original: string[], hits: string[], mode: BoxMode): string[] {
  if (mode === 'replace') return [...hits];
  const had = new Set(original);
  if (mode === 'add') return [...original, ...hits.filter((id) => !had.has(id))];
  const hit = new Set(hits);
  return [...original.filter((id) => !hit.has(id)), ...hits.filter((id) => !had.has(id))];
}

/**
 * Xmind opens the multi-select bar the moment more than one topic is selected and keeps it until Done
 * (nothing closes it when the count drops again).
 */
export function entersMultiSelect(count: number, on: boolean): boolean {
  return !on && count > 1;
}
