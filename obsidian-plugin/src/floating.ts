// What stands on a space by itself, and in what order (shared by the outline, the path bar, the branch tabs and the
// page's top-level Nodes): the floating objects of the root, what each one is, and where the map puts it. Only calculates.

import { RawTopic, detachedOf } from './xmind';
import type { Point } from './layout';
import { isNoteBox } from './note/model';
import { displayOf } from './board/display';
import { isSprintBox } from './sprintboxkey';
import { isDaywheelBox } from './daywheelboxkey';
import { isFreeFrame } from './framekey';
import { isViewFrame } from './viewkey';
import { freeFile } from './attach/free';

/**
 * The floating objects together, as one place to be: the look at all of them (kept as the Node id of a tab's state, so
 * it is the id the tabs, the path bar and Alt+↑ go to) and the outline's group row. It is no Node's id (a Node id never
 * starts with a slash), so nothing else can be mistaken for it.
 */
export const FLOATING_ID = '/floating';

/** The one word for all the floating objects together: the last tab of the bar, the path step, the outline's group, the branch word in a tab's title. */
export const FLOATING_LABEL = 'Floating';

/** What a floating top-level object is. */
export type FloatKind = 'node' | 'note' | 'board' | 'sprint' | 'view' | 'daywheel' | 'frame' | 'picture';

/** The position a floating Node was put at (where its middle is), or null when it has none (an old file). */
export function positionOf(t: RawTopic): Point | null {
  const p = t.position as { x?: unknown; y?: unknown } | undefined;
  if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') return null;
  return { x: p.x, y: p.y };
}

/** A floating topic saved without a position: stack them below the map. */
export function floatingFallback(index: number): Point {
  return { x: 0, y: 200 + 60 * index };
}

/** What a floating top-level object is. A free picture or file first (its title is an embed), then a Sprint box, a view box, a Daywheel box, a free frame, a note box, an open board. */
export function floatKind(t: RawTopic): FloatKind {
  if (freeFile(t, true)) return 'picture';
  if (isSprintBox(t)) return 'sprint';
  if (isViewFrame(t)) return 'view';
  if (isDaywheelBox(t)) return 'daywheel';
  if (isFreeFrame(t)) return 'frame';
  if (isNoteBox(t, true)) return 'note';
  if (displayOf(t).open) return 'board';
  return 'node';
}

/** The floating objects in the order the map shows them: top to bottom, then left to right; one with no position (an old file) after the others, in file order. */
export function floatingInOrder(root: RawTopic): RawTopic[] {
  const items = detachedOf(root).map((t, i) => ({ t, i, p: positionOf(t) }));
  const order = (a: typeof items[number], b: typeof items[number]): number => {
    if (a.p && b.p) return (a.p.y - b.p.y) || (a.p.x - b.p.x) || (a.i - b.i);
    if (a.p || b.p) return a.p ? -1 : 1; // the one with a position first
    return a.i - b.i;
  };
  return items.sort(order).map((x) => x.t);
}
