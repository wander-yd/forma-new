// Turning a mind map into a page and back (docs/design/page-space.md section 5b, PG4b). The whole map stays whole: the
// central Node becomes a Node standing on the page by itself that balances its branches on both sides (src/sides.ts), with
// every other floating thing where it was, all moved together to sit under the page's title. The old root keeps its id and
// becomes the page (so a copy of the file on another device, a conflict copy and an old file name still find it is the same
// map); the central Node takes a new id and everything else the root had. The Node keeps `formaCentre: 1`, the mark that it
// was a central Node: it is what "Turn back into mind map" looks for, and what the Sprint rows, the branch tabs and the
// Inbox read as "the main branches" (areas.ts, capture.ts). Only calculates.

import { RawTopic, attached, detachedOf } from './xmind';
import { PAGE_KEY, isPage, newPageMark } from './page';
import { followNode } from './viewkey';
import { floatKind, floatingFallback, positionOf } from './floating';
import type { Box } from './layout';
import { BALANCE_KEY, RIGHT_ONLY } from './sides';
import { newId } from './edit';
import { moveSpans } from './spans';
import { freeFrames, holdsPoint, savedArea } from './frame';

/** The field on a floating Node of a page: it was the central Node of a mind map (kept so the map can be turned back). */
export const CENTRE_KEY = 'formaCentre';

/** How far under the page's top the map's top edge is put (map units): the title and its line, and a little air. */
export const UNDER_TITLE = 100;

/** Is [t] marked as the central Node of a map (1, or true from a hand-edited file)? */
export function isCentre(t: RawTopic | null | undefined): boolean {
  const v = t?.[CENTRE_KEY];
  return v === 1 || v === true;
}

/** The Nodes of page [root] that are marked as a map's central Node, in file order. A mind map has none. */
export function centresOf(root: RawTopic): RawTopic[] {
  return isPage(root) ? detachedOf(root).filter((t) => isCentre(t) && floatKind(t) === 'node') : [];
}

/** The central Node of page [root] when there is exactly one (a copy of it would make two), else null. */
export function centreOf(root: RawTopic): RawTopic | null {
  const all = centresOf(root);
  return all.length === 1 ? all[0] : null;
}

/** The Node whose branches are the main branches of [root]: a mind map's root, a page's one central Node, else null. */
export function hubOf(root: RawTopic): RawTopic | null {
  return isPage(root) ? centreOf(root) : root;
}

/** A tenth of a unit, as positions are stored (so a move there and back leaves the numbers as they were). */
const tenth = (v: number): number => Math.round(v * 10) / 10;

/** Can the mind map [root] be turned into a page? Only a mind map can. */
export function canTurnIntoPage(root: RawTopic): boolean {
  return !isPage(root);
}

/** Can page [root] be turned back into a mind map? Only a page with exactly one central Node can. */
export function canTurnBack(root: RawTopic): boolean {
  return centreOf(root) !== null;
}

/**
 * Turns mind map [root] into a page, in place. [boxes]: the map as it is drawn now (layoutTree), so everything is moved by
 * the one amount that puts its top-left corner under the title; [now]: the time the page shows under its title. The title
 * is empty (the file's name shows in grey; the file is not renamed). Returns the id of the central Node, null when [root] is a page.
 */
export function turnIntoPage(root: RawTopic, boxes: readonly Pick<Box, 'x' | 'y'>[], now: Date): string | null {
  if (isPage(root)) return null;
  const left = boxes.length > 0 ? Math.min(...boxes.map((b) => b.x)) : 0;
  const top = boxes.length > 0 ? Math.min(...boxes.map((b) => b.y)) : 0;
  const dx = tenth(-left), dy = tenth(UNDER_TITLE - top);
  const others = detachedOf(root);
  others.forEach((t, i) => {
    const p = positionOf(t) ?? floatingFallback(i);
    // Left of the central Node a floating Node grew left; on a page nothing is left of a centre, so it is said now.
    if (p.x < 0 && !t.growSide && floatKind(t) === 'node') t.growSide = 'left';
    t.position = { x: tenth(p.x + dx), y: tenth(p.y + dy) };
  });
  const { id, children, ...own } = root;
  const centre: RawTopic = { ...own, id: newId(), position: { x: dx, y: dy }, [CENTRE_KEY]: 1 };
  // A map that keeps every branch on the right (XMind's right-only structure) stays that way: on the page the centre is
  // right of nothing, so its branches grow right by themselves; a balanced Node would split them.
  if (!(typeof own.structureClass === 'string' && RIGHT_ONLY.test(own.structureClass))) centre[BALANCE_KEY] = 1;
  const kids = { ...children };
  delete kids.detached;
  if (Object.keys(kids).length > 0) centre.children = kids;
  for (const k of Object.keys(root)) if (k !== 'id') delete root[k];
  root.class = 'topic';
  root.title = '';
  root.structureClass = 'org.xmind.ui.map.unbalanced';
  root[PAGE_KEY] = newPageMark(now);
  root.children = { detached: [centre, ...others] };
  followNode(others, id, centre.id);
  return centre.id;
}

/**
 * Turns page [root] back into a mind map, in place: its one central Node becomes the root again (with the id of the page),
 * and what else stands on the page keeps its place around it. What stood in the page's own title (the title, an old Forma's
 * branches) is not kept: the title is the file's name, and the old branches are added after the central Node's. Returns the
 * root's id, null when there is not exactly one central Node.
 */
export function turnBack(root: RawTopic, drawn?: (t: RawTopic) => { x: number; y: number } | null): string | null {
  const centre = centreOf(root);
  if (!centre) return null;
  // Where each thing is SEEN ([drawn]: a page may draw a tree away from its stored place), so that it looks the same after.
  const seen = (t: RawTopic): { x: number; y: number } | null => drawn?.(t) ?? positionOf(t);
  const at = seen(centre) ?? { x: 0, y: 0 };
  const others = detachedOf(root).filter((t) => t !== centre), frames = freeFrames(root).map((f) => savedArea(f));
  for (const t of others) {
    const p = seen(t);
    if (!p) continue;
    const x = tenth(p.x - at.x);
    t.position = { x, y: tenth(p.y - at.y) };
    // Said when the page was made (for a Node left of the centre): left of the root it grows left by itself again.
    if (t.growSide === 'left' && x < 0) delete t.growSide;
    // (In a free frame a tree that grew right goes on so, or it would grow out of the frame.)
    else if (x < 0 && !t.growSide && attached(t).length > 0 && frames.some((f) => holdsPoint(f, p))) t.growSide = 'right';
  }
  const oldBranches = attached(root);
  moveSpans(root, centre); // (frames round those old branches)
  const { id: _id, position: _p, children, growSide: _g, ...own } = centre;
  delete own[CENTRE_KEY];
  delete own[BALANCE_KEY];
  const kids = { ...children };
  const mine = [...attached(centre), ...oldBranches];
  if (mine.length > 0) kids.attached = mine; else delete kids.attached;
  if (others.length > 0) kids.detached = others; else delete kids.detached;
  const keep = root.id;
  followNode(others, centre.id, keep);
  for (const k of Object.keys(root)) delete root[k];
  Object.assign(root, own, { id: keep });
  if (Object.keys(kids).length > 0) root.children = kids;
  return keep;
}
