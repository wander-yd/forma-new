// Where a new map or note may land: clear of what is already on the canvas. A paste, or a note turned into
// maps, puts floating topics down (at a tapped spot, in the note's old place, or by a fixed offset) without
// looking at what is there. This moves each new group down until nothing is under it. Pure: it changes the
// sheet's positions only, and asks [layout] where everything is drawn.

import { type Box, customWidthOf, hangsFrom } from './layout';
import { RawSheet, RawTopic, attached, detachedOf, findTopic, isFolded } from './xmind';
import { floatKind, positionOf } from './floating';
import { freeFile } from './attach/free';
import { docOf } from './dockey';
import { noteText } from './note/model';
import { minOf, maxOf } from './core/extent';
import { homeSide, isBalanced } from './sides';
import { ganttOf } from './ganttkey';
import { viewDaywheel, viewLook, viewSource } from './board/branchview';
import { daywheelBoxInfo } from './planner/box';
import { freeFrames, holds, isFreeFrame, savedArea } from './frame';

/** Space kept between a placed group and its neighbours, in map units. */
export const PLACE_GAP = 24;

/** The top of the group a box belongs to: the central map, or one floating note or map. */
function topOf(b: Box, byId: Map<string, Box>): string {
  let t = b;
  for (let up = hangsFrom(t); up && byId.has(up); up = hangsFrom(t)) t = byId.get(up)!;
  return t.id;
}

export interface PlaceOptions {
  /**
   * The lowest map y a moved group may reach (the bottom of what is in view). A group that could only be cleared by
   * going below it stays where it was and overlaps what is there, so a paste into a packed view does not drift out of
   * sight. A group that already reaches below it is never pushed further down.
   */
  maxBottom?: number;
  /** Free frames the group must not come to stand in (for a copy; a paste into a frame is in it). */
  apart?: readonly string[];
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
 *
 * A free frame in a group is as large as it is and moves with it; on a page the group is first put inside the page's edge
 * and under its title, as its trees are drawn (layout.ts keepOnPage). One on the map is in the way of a
 * group with a frame only when it would be in that one ([opts.apart]: or the group in it); of others never: what is in it is.
 */
export function placeClear(sheet: RawSheet, groups: string[][], layout: () => Box[], gap = PLACE_GAP, opts: PlaceOptions = {}): void {
  const floats = new Map<string, RawTopic>();
  for (const f of detachedOf(sheet.rootTopic)) floats.set(f.id, f);
  groups.forEach((ids, g) => {
    const movable = ids.filter((id) => floats.has(id));
    if (movable.length === 0) return;
    const mine = new Set(movable), frames = movable.map((id) => floats.get(id)!).filter(isFreeFrame);
    const there = frames.length > 0 ? freeFrames(sheet.rootTopic).filter((t) => !mine.has(t.id)) : [];
    const start = movable.map((id) => ({ t: floats.get(id)!, p: floats.get(id)!.position && { ...(floats.get(id)!.position as object) } }));
    let limit: number | null = null; // the lowest the group may reach, fixed from where the paste started
    const waiting = new Set(groups.slice(g + 1).flat().filter((id) => floats.has(id) && !mine.has(id)));
    const move = (dx: number, dy: number): void => {
      for (const id of movable) {
        const t = floats.get(id)!;
        const p = (t.position as { x: number; y: number } | undefined) ?? { x: 0, y: 0 };
        t.position = { x: p.x + dx, y: p.y + dy };
      }
    };
    for (let tries = 0; tries < 200; tries++) {
      const boxes = layout();
      const byId = new Map(boxes.map((b) => [b.id, b])), title = tries === 0 && frames.length > 0 ? boxes.find((b) => b.page) : undefined;
      if (title) {
        const at = frames.map((t) => savedArea(t)), dx = Math.max(0, Math.ceil(-minOf(at.map((a) => a.x))));
        const dy = Math.max(0, Math.ceil(maxOf(at.map((a) => (a.x + dx < title.w ? title.h : 0) - a.y))));
        if (dx > 0 || dy > 0) { move(dx, dy); continue; }
      }
      const own = [...boxes.filter((b) => mine.has(topOf(b, byId))), ...frames.map((t) => savedArea(t))];
      if (own.length === 0) break;
      const left = minOf(own.map((b) => b.x)) - gap, right = maxOf(own.map((b) => b.x + b.w)) + gap;
      const top = minOf(own.map((b) => b.y)) - gap, bottom = maxOf(own.map((b) => b.y + b.h)) + gap;
      const areas = frames.map((t) => savedArea(t));
      const swallowed = there.map((t) => ({ id: t.id, a: savedArea(t) })).filter(({ id, a }) => areas.some((f) => holds(f, a) || (opts.apart?.includes(id) && holds(a, f)))).map((x) => x.a);
      const hit: { y: number; h: number }[] = boxes.filter((b) => !mine.has(topOf(b, byId)) && !waiting.has(topOf(b, byId)) && b.x < right && left < b.x + b.w && b.y < bottom && top < b.y + b.h);
      hit.push(...swallowed);
      if (hit.length === 0) break;
      // Down, past the lowest thing in the way.
      const dy = Math.ceil(maxOf(hit.map((b) => b.y + b.h)) + gap - minOf(own.map((b) => b.y)));
      if (opts.maxBottom !== undefined) {
        const bottomNow = maxOf(own.map((b) => b.y + b.h));
        limit ??= Math.max(opts.maxBottom, bottomNow); // first pass: still where it was put
        if (bottomNow + dy > limit) {
          // No room in view: back to the spot it was put, on top of what is there.
          for (const { t, p } of start) t.position = p;
          break;
        }
      }
      move(0, dy);
    }
  });
}

/** Puts floating topics [ids], drawn in [boxes], one under the other with everything under them: the first one's top-left at [at]. */
export function putUnder(sheet: RawSheet, ids: readonly string[], boxes: readonly Box[], at: { x: number; y: number }, gap = PLACE_GAP): void {
  const floats = new Map(detachedOf(sheet.rootTopic).map((t) => [t.id, t])), byId = new Map(boxes.map((b) => [b.id, b]));
  let y = at.y;
  for (const id of ids) {
    const t = floats.get(id), own = boxes.filter((b) => topOf(b, byId) === id);
    if (!t || own.length === 0) continue;
    const p = (t.position as { x: number; y: number } | undefined) ?? { x: 0, y: 0 }, top = minOf(own.map((b) => b.y));
    t.position = { x: Math.round(p.x + at.x - minOf(own.map((b) => b.x))), y: Math.round(p.y + y - top) };
    y += maxOf(own.map((b) => b.y + b.h)) - top + gap;
  }
}

/** How big a new Node on a page is taken to be when a drawing is not at hand: where its middle is from the corner (map units). */
const NEW_NODE = { w: 80, h: 36 };
/** Space kept between the new Node and what is above it (map units). */
export const BELOW_GAP = 32;
/** Where the top of the first thing on an empty page is (belowPage), under its title. */
export const PAGE_TOP = 140 - NEW_NODE.h / 2;

/** About how tall floating object [t] is when nothing is drawn to measure: a row for each Node at the end of a branch; a note box, board, Sprint box, Daywheel box or picture a fixed amount. */
function guessHeight(t: RawTopic, root: RawTopic): number {
  const kind = floatKind(t);
  // (A Gantt: a row for every Node, at a phone's row height, which is the taller one; in place, or in a box beside its branch.)
  const gantt = (n: RawTopic): number => { const all = (m: RawTopic): number => attached(m).reduce((s, c) => s + all(c), 1); return 160 + all(n) * 44; };
  if (kind === 'view' && viewLook(t) === 'gantt') { const source = findTopic(root, viewSource(t)!); if (source) return 2 * gantt(source); } // (its position is its top, which is taken for its middle)
  // (A Daywheel box keeps its top too, and says how tall it is.)
  const daywheel = kind === 'view' && viewLook(t) === 'daywheel' ? viewDaywheel(t) : daywheelBoxInfo(t);
  if (daywheel) return 2 * daywheel.height;
  if (kind === 'frame') return 2 * savedArea(t).h;
  if (kind === 'note') return 200;
  if (kind === 'board' || kind === 'sprint' || kind === 'view') return 480;
  if (kind === 'picture') return 320;
  if (ganttOf(t).open) return gantt(t);
  const rows = (n: RawTopic): number => { const k = isFolded(n) ? [] : attached(n); return k.length === 0 ? 1 : k.reduce((s, c) => s + rows(c), 0); };
  return Math.max(60, rows(t) * 44);
}

/**
 * Where the middle of a new Node standing on page [root] goes (docs/design/page-space.md section 2): under everything on the
 * page, at its left. With the page's drawn [boxes] (the screen has them) that is measured; without (a file that is not
 * open), what stands on the page is sized by a guess (guessHeight) and the Node goes below that, generously.
 */
export function belowPage(root: RawTopic, boxes?: readonly Pick<Box, 'x' | 'y' | 'w' | 'h' | 'floating' | 'page'>[]): { x: number; y: number } {
  if (boxes && boxes.length > 0) {
    // (A free frame is no box: under its edge too, or the Node would be in it.)
    const bottom = maxOf([...boxes.map((b) => b.y + b.h), ...freeFrames(root).map((t) => { const a = savedArea(t); return a.y + a.h; })]);
    const own = boxes.filter((b) => b.floating);
    const left = own.length > 0 ? minOf(own.map((b) => b.x)) : 0;
    return { x: left + NEW_NODE.w / 2, y: bottom + BELOW_GAP + NEW_NODE.h / 2 };
  }
  const placed = detachedOf(root).map((t) => ({ t, p: positionOf(t) })).filter((x): x is { t: RawTopic; p: { x: number; y: number } } => x.p !== null);
  if (placed.length === 0) return { x: NEW_NODE.w / 2, y: 140 };
  const bottom = maxOf(placed.map(({ t, p }) => p.y + guessHeight(t, root) / 2));
  // (A frame's place is its corner, not its middle.)
  return { x: minOf(placed.map(({ t, p }) => (isFreeFrame(t) ? p.x + NEW_NODE.w / 2 : p.x))), y: bottom + BELOW_GAP + NEW_NODE.h / 2 };
}

/** About how wide floating Node [t] is drawn when nothing is measured: wide letters, never past a Node's longest line (300 plus its padding); the width is only used to keep it inside the page's left edge. */
function guessWidth(t: RawTopic): number {
  const line = (t.title ?? '').split('\n').reduce((a, b) => (b.length > a.length ? b : a), '');
  let w = 40;
  for (const ch of line) w += /[\u2e80-\u9fff\uff00-\uffef]/.test(ch) ? 17 : 9;
  return Math.min(340, Math.max(80, w));
}

/** About how far floating Node [t] reaches with everything under it, when nothing is laid out: its rows, and the widest Node of each level beside the one before. */
export function guessArea(root: RawTopic, t: RawTopic): { x: number; y: number; w: number; h: number } | null {
  const p = positionOf(t), kind = floatKind(t);
  if (!p) return null;
  // Some are placed by their corner, and say how large they are.
  if (kind === 'picture') { const e = freeFile(t, true)!, w = e.width ?? 320; return { ...p, w, h: e.height ?? w * 0.6 }; }
  if (kind === 'daywheel' || (kind === 'view' && viewLook(t) === 'daywheel')) { const box = kind === 'view' ? viewDaywheel(t) : daywheelBoxInfo(t)!; return { ...p, w: box.width, h: box.height }; }
  if (kind === 'sprint' || kind === 'view') return { ...p, w: 480, h: 480 };
  if (kind === 'note') {
    const w = customWidthOf(t) ?? Math.min(300, guessWidth(t)), h = 12 + 22 * noteText(t).split('\n').reduce((n, line) => n + Math.max(1, Math.ceil((line.length * 8) / w)), 0);
    return docOf(t) ? { ...p, w, h } : { x: p.x - w / 2, y: p.y - h / 2, w, h };
  }
  const own = guessWidth(t), h = guessHeight(t, root);
  const shown = (n: RawTopic): RawTopic[] => (isFolded(n) ? [] : attached(n));
  let level = shown(t), out = 0;
  while (level.length > 0) { out += 40 + maxOf(level.map(guessWidth)); level = level.flatMap(shown); }
  const left = isBalanced(t) || homeSide(root, t) < 0 ? out : 0, right = isBalanced(t) || homeSide(root, t) > 0 ? out : 0;
  return { x: p.x - own / 2 - left, y: p.y - h / 2, w: own + left + right, h };
}

/**
 * Puts [topics] (floating Nodes with no place yet) on page [root] in one column, the first under the page's title and what
 * is on the page, each under the one before, all with their left edge on the page's (guessed sizes, as for belowPage: the
 * file is not open, so nothing is drawn to measure). Positions are the middle of each Node, to a tenth. Only sets positions;
 * the caller adds the Nodes to the page.
 */
export function placeColumn(root: RawTopic, topics: readonly RawTopic[]): void {
  const start = belowPage(root);
  let top = start.y - NEW_NODE.h / 2;
  // The left edge of what is on the page (the page's own edge when nothing is): the column lines up with it.
  const there = detachedOf(root).map((t) => ({ t, p: positionOf(t) })).filter((x): x is { t: RawTopic; p: { x: number; y: number } } => x.p !== null);
  const left = there.length > 0 ? Math.max(0, minOf(there.map(({ t, p }) => (isFreeFrame(t) ? p.x : p.x - guessWidth(t) / 2)))) : 0;
  const tenth = (v: number): number => Math.round(v * 10) / 10;
  for (const t of topics) {
    const h = guessHeight(t, root), w = guessWidth(t);
    t.position = { x: tenth(left + w / 2), y: tenth(top + h / 2) };
    top += h + BELOW_GAP;
  }
}
