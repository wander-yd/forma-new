// The free frame (docs/design/boundary-summary.md, B4): a Boundary with a size of its own, round note boxes, pictures,
// boards and whole trees. What is inside it is never written down: a thing is in a frame when it looks to be in it, so any
// edit, sync or older Forma that moves a thing leaves nothing behind that is wrong. Only calculates: where frames are,
// what is in which, and how a frame grows when what is in it does. On the map: space/freeframes.ts.

import type { Area, Pt } from './treeframes';
import { type RawTopic, detachedOf } from './xmind';
import { FRAME_KEY, isFreeFrame } from './framekey';
import { floatingFallback, positionOf } from './floating';

export { FRAME_KEY, isFreeFrame } from './framekey';

/** Px: [pad] between a new frame's line and what it is round, [top] above it (the name's line is there), the least size, the size of one that says none, and the height of a folded one. */
export const FREE = { pad: 16, top: 30, leastW: 80, leastH: 60, w: 240, h: 160, bar: 34 };

/** The bar a folded frame saved at [a] is drawn as. */
export const barOf = (a: Area): Area => ({ x: a.x, y: a.y, w: a.w, h: FREE.bar });

const tenth = (v: number): number => Math.round(v * 10) / 10;
const right = (a: Area): number => a.x + a.w;
const bottom = (a: Area): number => a.y + a.h;
const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
export const sameArea = (a: Area, b: Area): boolean => near(a.x, b.x) && near(a.y, b.y) && near(right(a), right(b)) && near(bottom(a), bottom(b));

/** How large free frame [t] is, for telling the outer ones. */
export const sizeOf = (t: RawTopic): number => { const a = savedArea(t); return a.w * a.h; };

/** The free frames of the file. */
export const freeFrames = (root: RawTopic): RawTopic[] => detachedOf(root).filter(isFreeFrame);

/**
 * The ids of what folded frame [t] held when it was folded (the frames in it and what is in those too); null when it is
 * not folded. (What is in a frame is read from where things are, but out of sight nothing can be seen to be in it: a
 * thing put where the hidden ones are would be taken for one of them.)
 */
export function foldedOf(t: RawTopic): string[] | null {
  const v = (t[FRAME_KEY] as { folded?: unknown } | undefined)?.folded;
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null;
}

/** Folds frame [t] with [ids] in it, or opens it (null). */
export function setFolded(t: RawTopic, ids: readonly string[] | null): void {
  const { folded, ...rest } = t[FRAME_KEY] as Record<string, unknown>;
  t[FRAME_KEY] = ids ? { ...rest, folded: [...ids].sort() } : rest;
}

/** The colour frame [t] was given (a branch colour's index), or null: grey. */
export function tintOf(t: RawTopic): number | null {
  const n = (t[FRAME_KEY] as { color?: unknown } | undefined)?.color;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null;
}

export function setTint(t: RawTopic, n: number | null): void {
  const { color, ...rest } = t[FRAME_KEY] as Record<string, unknown>;
  t[FRAME_KEY] = n === null ? rest : { ...rest, color: n };
}

/** Where frame [t] is, as saved; [index]: its place among the floating Nodes (for one saved without a position). */
export function savedArea(t: RawTopic, index = 0): Area {
  const v = t[FRAME_KEY] as { width?: unknown; height?: unknown }, at = positionOf(t) ?? floatingFallback(index);
  const size = (n: unknown, least: number, none: number): number => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.max(least, n) : none);
  return { x: at.x, y: at.y, w: size(v.width, FREE.leastW, FREE.w), h: size(v.height, FREE.leastH, FREE.h) };
}

/** Writes where frame [t] is; its other fields (a colour, what a later Forma adds) stay. */
export function saveArea(t: RawTopic, at: Area): void {
  t.position = { x: tenth(at.x), y: tenth(at.y) };
  t[FRAME_KEY] = { ...(t[FRAME_KEY] as object), width: tenth(at.w), height: tenth(at.h) };
}

/**
 * Frame [base] was changed on two devices, to [mine] and [theirs]: each edge as the one that changed it has it; carried on one and pulled
 * on the other, it is both. [clash]: both changed an edge, and that one is taken ([later]).
 */
export function mergeAreas(base: Area, mine: Area, theirs: Area, later: 'mine' | 'theirs', clash: () => void): Area {
  const axis = (b: readonly [number, number], m: readonly [number, number], t: readonly [number, number]): [number, number] => {
    const by = (a: readonly [number, number]): [number, number] => [a[0] - b[0], a[1] - b[1]], went = by(m), did = by(t);
    const same = (p: number, q: number): boolean => Math.abs(p - q) < 0.05, carried = (d: [number, number]): boolean => same(d[0], d[1]);
    if (carried(went) !== carried(did)) return [b[0] + went[0] + did[0], b[1] + went[1] + did[1]];
    const edge = (i: 0 | 1): number => {
      if (same(went[i], 0) || same(went[i], did[i])) return t[i];
      if (same(did[i], 0)) return m[i];
      clash();
      return later === 'mine' ? m[i] : t[i];
    };
    return [edge(0), edge(1)];
  };
  const [x, r] = axis([base.x, right(base)], [mine.x, right(mine)], [theirs.x, right(theirs)]);
  const [y, b] = axis([base.y, bottom(base)], [mine.y, bottom(mine)], [theirs.y, bottom(theirs)]);
  return { x, y, w: Math.max(FREE.leastW, r - x), h: Math.max(FREE.leastH, b - y) };
}

/** A new frame with no name. It goes at the end of the floating Nodes, so none of them changes its colour. */
export function addFrame(root: RawTopic, id: string, at: Area): void {
  const t: RawTopic = { id, title: '', [FRAME_KEY]: {} };
  saveArea(t, at);
  root.children ??= {};
  root.children.detached = [...detachedOf(root), t];
}

/** The rectangle of a new frame round [areas]; null for none. */
export function frameRound(areas: readonly Area[]): Area | null {
  if (areas.length === 0) return null;
  const x = Math.min(...areas.map((a) => a.x)) - FREE.pad, y = Math.min(...areas.map((a) => a.y)) - FREE.top;
  const w = Math.max(...areas.map(right)) + FREE.pad - x, h = Math.max(...areas.map(bottom)) + FREE.pad - y;
  return { x, y, w: Math.max(FREE.leastW, w), h: Math.max(FREE.leastH, h) };
}

/** Is [a] in frame [f]: is half of it, or more? (Not all of it: a font of another device makes a note a little larger.) */
export function holds(f: Area, a: Area, part = 0.5): boolean {
  const w = Math.min(right(f), right(a)) - Math.max(f.x, a.x), h = Math.min(bottom(f), bottom(a)) - Math.max(f.y, a.y);
  return w > 0 && h > 0 && w * h >= a.w * a.h * part;
}

/** Is point [p] in [f]? (For a tree with nothing laid out: does its first Node stand in it.) */
export const holdsPoint = (f: Area, p: Pt): boolean => p.x >= f.x && p.x <= right(f) && p.y >= f.y && p.y <= bottom(f);

/** Is all of [a] in [f]? */
export const encloses = (f: Area, a: Area): boolean => a.x >= f.x && a.y >= f.y && right(a) <= right(f) && bottom(a) <= bottom(f);

/** [f] made larger where one of [inside] sticks out of it, with room past it; the other sides stay. */
export function grown(f: Area, inside: readonly Area[]): Area {
  let { x, y } = f, r = right(f), b = bottom(f);
  for (const a of inside) {
    if (a.x < f.x) x = Math.min(x, a.x - FREE.pad);
    if (a.y < f.y) y = Math.min(y, a.y - FREE.top);
    if (right(a) > right(f)) r = Math.max(r, right(a) + FREE.pad);
    if (bottom(a) > bottom(f)) b = Math.max(b, bottom(a) + FREE.pad);
  }
  return { x, y, w: r - x, h: b - y };
}

/**
 * What each folded frame of [root] holds out of sight: of the things listed in it, those still where they can be its
 * (one that an older Forma or another device moved away is its no longer). A listed frame has to be smaller than it.
 */
export function heldBy(root: RawTopic): Map<string, ReadonlySet<string>> {
  const out = new Map<string, ReadonlySet<string>>();
  const loose = detachedOf(root);
  let at: Map<string, { t: RawTopic; i: number }> | null = null;
  loose.forEach((f, i) => {
    const ids = isFreeFrame(f) ? foldedOf(f) : null;
    if (!ids) return;
    at ??= new Map(loose.map((t, n) => [t.id, { t, i: n }]));
    const area = savedArea(f, i), mine = new Set<string>();
    for (const id of ids) {
      const x = at.get(id);
      if (!x || x.t === f) continue;
      const frame = isFreeFrame(x.t);
      if (frame && sizeOf(x.t) >= sizeOf(f)) continue;
      // (A frame is saved by its corner, anything else by its middle. A little past the line still counts: a page draws a tree beside its place.)
      const p = positionOf(x.t) ?? floatingFallback(x.i);
      if (holdsPoint({ x: area.x - FREE.top, y: area.y - FREE.top, w: area.w + 2 * FREE.top, h: area.h + 2 * FREE.top }, p)) mine.add(id);
    }
    out.set(f.id, mine);
  });
  return out;
}

/** Every topic out of sight in [root] because a frame it is in is folded: those things, and all under them. */
export function foldedAway(root: RawTopic): Set<string> {
  const held = heldBy(root), out = new Set<string>();
  if (held.size === 0) return out;
  const top = new Set([...held.values()].flatMap((s) => [...s]));
  const walk = (t: RawTopic): void => {
    out.add(t.id);
    for (const list of Object.values(t.children ?? {})) if (Array.isArray(list)) (list as RawTopic[]).forEach(walk);
  };
  detachedOf(root).filter((t) => top.has(t.id)).forEach(walk);
  return out;
}

/** The folded frames that hide Node [id] (its own tree's first Node is what they hold), the outer one first: a frame is larger than the ones in it. */
export function foldedOver(root: RawTopic, id: string): string[] {
  const held = heldBy(root);
  if (held.size === 0) return [];
  const has = (t: RawTopic): boolean => t.id === id || Object.values(t.children ?? {}).some((l) => Array.isArray(l) && (l as RawTopic[]).some(has));
  const top = detachedOf(root).find(has);
  return top ? freeFrames(root).filter((f) => held.get(f.id)?.has(top.id)).sort((a, b) => sizeOf(b) - sizeOf(a)).map((f) => f.id) : [];
}

/** Something that can be in a frame: its own box, and how far it reaches with everything under it. */
export interface Thing { id: string; own: Area; at: Area }

/** The frames as they were laid out: where each was saved, and what was in which. */
export interface FramesWere {
  at: ReadonlyMap<string, Area>;
  things: ReadonlyMap<string, Thing & { home: string }>;
  /** The folded ones, with what each holds (heldBy). */
  holds?: ReadonlyMap<string, ReadonlySet<string>>;
  /** Where each was drawn: one saved as large as that was not moved. */
  drawn?: ReadonlyMap<string, Area>;
}

/** A frame to lay out: where it is saved, and of a folded one what it holds. */
export interface FrameAt { id: string; at: Area; holds?: ReadonlySet<string> }

/** The frames laid out: where each is drawn (a folded one: its full size), and the frame each thing (another frame too) is in. */
export interface FramesNow extends FramesWere {
  drawn: ReadonlyMap<string, Area>;
  holds: ReadonlyMap<string, ReadonlySet<string>>;
  /** Those drawn larger than saved because of something that changed since [were] was laid out: to be saved with that change. */
  changed: ReadonlySet<string>;
}

/** Was the thing not moved between [a] and [b], only made larger or smaller (by a side or a corner, so another corner stayed; a Node from its middle)? */
export const unmoved = (a: Area, b: Area): boolean => ((near(a.x, b.x) || near(right(a), right(b))) && (near(a.y, b.y) || near(bottom(a), bottom(b)))) || (near(a.x + a.w / 2, b.x + b.w / 2) && near(a.y + a.h / 2, b.y + b.h / 2));

/**
 * Which of [frames], smallest first, [a] is in. With nothing known from before, one that holds nearly all of it goes first: a saved
 * frame goes round what is in it, so a smaller one that only half holds it was grown over by its own (nearly: another font).
 */
const NEARLY = 0.8;

/**
 * Lays out [frames] (where they are saved) with [things] on the space. A thing is in the smallest frame that holds half of
 * it; a frame can be in a larger one. What was in a frame stays in it however large it grows, while neither is moved
 * ([were]: the layout before; null: there is none, nothing is known to have changed). A frame reaches round what is in it.
 */
export function layFrames(frames: readonly FrameAt[], things: readonly Thing[], were: FramesWere | null): FramesNow {
  const drawn = new Map<string, Area>(), changed = new Set<string>(), kept = new Map<string, Thing & { home: string }>();
  const holdsOf = new Map(frames.flatMap((f): [string, ReadonlySet<string>][] => (f.holds ? [[f.id, f.holds]] : [])));
  // The smallest first, so what is in a frame is known before the frame is put in a larger one. Of two as large, the later one is inside.
  const order = frames.map((f, i) => ({ ...f, i })).sort((a, b) => a.at.w * a.at.h - b.at.w * b.at.h || b.i - a.i);
  const inside = new Map<string, Thing[]>(order.map((f) => [f.id, []]));
  // How far a frame went as it is; null: it is new, or was pulled. (Saved as large as it was drawn, it did not go.)
  const went = (f: { id: string; at: Area }): Pt | null => {
    for (const a of [were?.at.get(f.id), were?.drawn?.get(f.id)]) if (a && near(a.w, f.at.w) && near(a.h, f.at.h)) return { x: f.at.x - a.x, y: f.at.y - a.y };
    return null;
  };
  // (Carried together, a frame and what is in it did not move against each other.)
  const stays = (t: Thing, f: { id: string; at: Area }): boolean => {
    const was = were?.things.get(t.id), by = was?.home === f.id ? went(f) : null;
    return !!was && !!by && unmoved({ ...was.own, x: was.own.x + by.x, y: was.own.y + by.y }, t.own);
  };
  const together = (a: { id: string; at: Area }, b: { id: string; at: Area }): boolean => { const p = went(a), q = went(b); return !!p && !!q && near(p.x, q.x) && near(p.y, q.y); };
  const fits = (a: Area, among: typeof order): (typeof order)[number] | undefined => (were ? undefined : among.find((x) => holds(x.at, a, NEARLY))) ?? among.find((x) => holds(x.at, a));
  const put = (t: Thing, home: string): void => {
    inside.get(home)!.push(t);
    kept.set(t.id, { ...t, home });
  };
  const settle = (t: Thing, among: typeof order): void => {
    // A folded frame holds what is listed in it, wherever that reaches, and takes nothing else. (The smallest first.)
    const by = among.find((x) => x.holds?.has(t.id));
    if (by) {
      const inner = among.filter((x) => !x.holds && by.holds!.has(x.id));
      put(t, (inner.find((x) => stays(t, x)) ?? fits(t.at, inner) ?? by).id);
      return;
    }
    const open = holdsOf.size > 0 ? among.filter((x) => !x.holds) : among;
    // (Where it was in, if it did not move; a smaller one takes it from there only when that one is new or was moved.)
    const home = open.findIndex((x) => stays(t, x));
    const f = home < 0 ? fits(t.at, open) : open.slice(0, home).find((x) => holds(x.at, t.at) && !together(x, open[home])) ?? open[home];
    if (f) put(t, f.id);
  };
  for (const t of things) settle(t, order);
  order.forEach((f, n) => {
    const mine = inside.get(f.id)!;
    // (A folded one stays as it is saved; what a larger one goes by is its bar.)
    if (f.holds) {
      drawn.set(f.id, f.at);
      settle({ id: f.id, own: f.at, at: barOf(f.at) }, order.slice(n + 1));
      return;
    }
    const at = grown(f.at, mine.map((t) => t.at));
    drawn.set(f.id, at);
    if (were && !sameArea(at, f.at)) {
      const saved = were.at.get(f.id);
      const news = (t: Thing): boolean => { const was = were.things.get(t.id); return !was || was.home !== f.id || !sameArea(was.at, t.at); };
      if (!saved || !sameArea(saved, f.at) || mine.some((t) => !encloses(f.at, t.at) && news(t))) changed.add(f.id);
    }
    settle({ id: f.id, own: f.at, at }, order.slice(n + 1));
  });
  return { at: new Map(frames.map((f) => [f.id, f.at])), things: kept, drawn, changed, holds: holdsOf };
}

/** Everything in frames [ids], in the frames in them too; not [ids] themselves. */
export function contentsOf(now: FramesWere, ids: Iterable<string>): Set<string> {
  const from = new Set(ids), out = new Set<string>();
  for (const id of now.things.keys()) {
    for (let at = now.things.get(id)?.home; at !== undefined; at = now.things.get(at)?.home) if (from.has(at)) { if (!from.has(id)) out.add(id); break; }
  }
  return out;
}

export type Corner = 'nw' | 'ne' | 'sw' | 'se';

export const CORNERS: readonly Corner[] = ['nw', 'ne', 'sw', 'se'];

export const cornerAt = (a: Area, c: Corner): Pt => ({ x: c[1] === 'w' ? a.x : right(a), y: c[0] === 'n' ? a.y : bottom(a) });

/** [a] with its corner [c] pulled to [p]; the opposite corner stays, and it keeps the least size. */
export function pulledCorner(a: Area, c: Corner, p: Pt): Area {
  const w = Math.max(FREE.leastW, c[1] === 'w' ? right(a) - p.x : p.x - a.x), h = Math.max(FREE.leastH, c[0] === 'n' ? bottom(a) - p.y : p.y - a.y);
  return { x: c[1] === 'w' ? right(a) - w : a.x, y: c[0] === 'n' ? bottom(a) - h : a.y, w, h };
}
