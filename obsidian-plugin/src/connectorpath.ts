// How a line between two things runs (docs/design/connectors.md section 3, C2): which side of each it is on, its curve,
// and where its words go. The way is worked out from where things are now and nothing else, never from where the line
// was, so a line drawn alone is the same as one drawn with the whole map. It takes the shortest way that goes over the
// least of other things; it does not go round them. A pure calculation.

import type { Connector, End, Side } from './connectorends';
import type { Area, Pt } from './treeframes';

/** [gap]: from a thing to the line, px; [lane]: between lines beside each other; [word]: the height of the words, [pad] at their sides. */
export const LINE = { width: 2, gap: 6, lane: 28, arrow: 9, word: 18, pad: 5, size: 12 };

/** A px of line over another thing counts as so many, and one past the edge of a page. */
const OVER = 4, OUT = 12;
/** What an end on a side with another thing close to it costs, px: there is no room there for the arrow (two Nodes one above the other). */
const TIGHT = 40;
/** What a bent line costs, px, for an end that leaves its side at a slant: none straight out, twice this straight back in. */
const ASKEW = 200;
const SIDES: readonly Side[] = ['right', 'left', 'bottom', 'top'];
const OUTWARD: Record<Side, Pt> = { right: { x: 1, y: 0 }, left: { x: -1, y: 0 }, top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 } };

/** The way of a line: a curve from [a] to [b] by way of [c1] and [c2], and the middle of its words. */
export interface Way { a: Pt; c1: Pt; c2: Pt; b: Pt; words: Pt }

const CELL = { w: 160, h: 60 };
const over = (p: Area, q: Area): boolean => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
const within = (p: Area, q: Area): boolean => p.x >= q.x && p.y >= q.y && p.x + p.w <= q.x + q.w && p.y + p.h <= q.y + q.h;

/** Where things are on the map, asked by place. [edge]: nothing goes left of it or above it (a page). */
export class Field {
  private readonly cells = new Map<number, Area[]>();
  /** The part of the map asked about since it was last taken (takeSeen), as left, top, right, bottom. */
  private seen = [Infinity, Infinity, -Infinity, -Infinity];

  /** [more]: things that are there as well. */
  constructor(things: Iterable<Area>, private readonly edge: Pt | null = null, private readonly more: Field | null = null) {
    for (const t of things) this.add(t);
  }

  /** One thing more (the words of a line). */
  add(t: Area): void {
    this.each(t, (key) => { const at = this.cells.get(key); if (at) at.push(t); else this.cells.set(key, [t]); });
  }

  private each(t: Area, f: (key: number) => void): void {
    for (let y = Math.floor(t.y / CELL.h); y <= Math.floor((t.y + t.h) / CELL.h); y++) {
      for (let x = Math.floor(t.x / CELL.w); x <= Math.floor((t.x + t.w) / CELL.w); x++) f(this.key(x, y));
    }
  }

  /** A small whole number, which a Map finds fastest. Two cells far apart may share one: what is in them is always asked by its own place. */
  private key(x: number, y: number): number { return (Math.imul(x, 0x9e3779b1) ^ y) & 0x3fffffff; }

  /** How much worse than on free space a px of line is at [x], [y]. */
  at(x: number, y: number): number {
    if (this.edge && (x < this.edge.x || y < this.edge.y)) return OUT;
    const here = this.cells.get(this.key(Math.floor(x / CELL.w), Math.floor(y / CELL.h)));
    if (here) for (const t of here) if (x > t.x && x < t.x + t.w && y > t.y && y < t.y + t.h) return OVER;
    return this.more?.at(x, y) ?? 0;
  }

  /** A question about somewhere from [x], [y] to [x2], [y2] is coming. */
  asks(x: number, y: number, x2: number, y2: number): void {
    const s = this.seen;
    s[0] = Math.min(s[0], x); s[1] = Math.min(s[1], y); s[2] = Math.max(s[2], x2); s[3] = Math.max(s[3], y2);
  }

  /** What was asked about since the last call: while nothing in it changes, the answers are the same. Null: nothing was. */
  takeSeen(): Area | null {
    const [x, y, x2, y2] = this.seen;
    this.seen = [Infinity, Infinity, -Infinity, -Infinity];
    return x2 >= x ? { x, y, w: x2 - x, h: y2 - y } : null;
  }

  /** Is there nothing in [t]? */
  free(t: Area): boolean {
    this.asks(t.x, t.y, t.x + t.w, t.y + t.h);
    if (this.edge && (t.x < this.edge.x || t.y < this.edge.y)) return false;
    let free = this.more?.free(t) ?? true;
    this.each(t, (key) => { if (free && this.cells.get(key)?.some((o) => over(t, o))) free = false; });
    return free;
  }
}

/** The point [t] of the way along [w], 0 to 1. */
export function pointOn(w: Pick<Way, 'a' | 'c1' | 'c2' | 'b'>, t: number): Pt {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return { x: a * w.a.x + b * w.c1.x + c * w.c2.x + d * w.b.x, y: a * w.a.y + b * w.c1.y + c * w.c2.y + d * w.b.y };
}

/** How far [p] is from the curve of [w]. */
export function farFrom(w: Pick<Way, 'a' | 'c1' | 'c2' | 'b'>, p: Pt): number {
  const n = Math.max(8, Math.min(96, Math.ceil(costOf(w, 8, null) / 12)));
  let q = w.a, least = Infinity;
  for (let i = 1; i <= n; i++) {
    const r = pointOn(w, i / n), dx = r.x - q.x, dy = r.y - q.y, long = dx * dx + dy * dy;
    const t = long === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - q.x) * dx + (p.y - q.y) * dy) / long));
    least = Math.min(least, Math.hypot(p.x - q.x - t * dx, p.y - q.y - t * dy));
    q = r;
  }
  return least;
}

/** The middle of side [s] of [r], [gap] px out from it and [along] px down or to the right, as far as the side goes. */
function mid(r: Area, s: Side, gap: number, along: number): Pt {
  const flat = s === 'top' || s === 'bottom', most = Math.max(0, (flat ? r.w : r.h) / 2 - 4), by = Math.max(-most, Math.min(most, along));
  return flat ? { x: r.x + r.w / 2 + by, y: s === 'top' ? r.y - gap : r.y + r.h + gap } : { x: s === 'left' ? r.x - gap : r.x + r.w + gap, y: r.y + r.h / 2 + by };
}

/** The curve from [a], leaving to [out], to [b], reached from [into]; [lane] px beside the plain one. */
function curve(a: Pt, sa: Side, b: Pt, sb: Side, lane: number): Omit<Way, 'words'> {
  // (Out of one side and in at the same side of the other: far enough out to be seen as a bow.)
  const long = Math.hypot(b.x - a.x, b.y - a.y), bow = Math.min(40, (sa === sb ? 20 : 0) + long / 5);
  const pull = (p: Pt, s: Side, to: Pt): Pt => {
    const n = OUTWARD[s], dx = to.x - p.x, dy = to.y - p.y, ahead = dx * n.x + dy * n.y;
    // (Half the way when the other end is ahead; when it is behind, enough to turn round.)
    const k = Math.max(ahead >= 0 ? ahead / 2 : 6 * Math.sqrt(-ahead), bow);
    return { x: p.x + n.x * k + (n.x === 0 ? lane : 0), y: p.y + n.y * k + (n.y === 0 ? lane : 0) };
  };
  return { a, c1: pull(a, sa, b), c2: pull(b, sb, a), b };
}

/** The middle between the two things a line is between: what its bend is measured from. */
function middleOf(from: End, to: End): Pt {
  const p = from.areas[0], q = to.areas[0];
  return { x: (p.x + p.w / 2 + q.x + q.w / 2) / 2, y: (p.y + p.h / 2 + q.y + q.h / 2) / 2 };
}

/**
 * The bow from [a] to [b] that goes through [m]: the curve of a line that was bent. It passes [m] as far along as [m] is
 * beside the way from [a] to [b] (no nearer an end than a quarter), so one pulled onto that way is straight and one
 * pulled towards an end does not double back.
 */
function through(a: Pt, b: Pt, m: Pt): Omit<Way, 'words'> {
  const dx = b.x - a.x, dy = b.y - a.y, long = dx * dx + dy * dy;
  const t = long === 0 ? 0.5 : Math.max(0.25, Math.min(0.75, ((m.x - a.x) * dx + (m.y - a.y) * dy) / long)), u = 1 - t;
  // (The one control point of a bow through it, then as the two of the same curve.)
  const q = { x: (m.x - u * u * a.x - t * t * b.x) / (2 * t * u), y: (m.y - u * u * a.y - t * t * b.y) / (2 * t * u) };
  const two = (p: Pt): Pt => ({ x: p.x + ((q.x - p.x) * 2) / 3, y: p.y + ((q.y - p.y) * 2) / 3 });
  return { a, c1: two(a), c2: two(b), b };
}

/** Where a bent line with bend [bend] goes through. */
export function bendAt(from: End, to: End, bend: Pt): Pt {
  const m = middleOf(from, to);
  return { x: m.x + bend.x, y: m.y + bend.y };
}

/** The cost of leaving side [s] from [p] towards [to] at a slant. */
function askew(p: Pt, s: Side, to: Pt): number {
  const n = OUTWARD[s], long = Math.hypot(to.x - p.x, to.y - p.y) || 1;
  return ASKEW * (1 - ((to.x - p.x) * n.x + (to.y - p.y) * n.y) / long);
}

/**
 * How long [w] is, measured in [n] pieces, with what it goes over ([field] null: only how long). Once it must come to [most]
 * or more, how much does not matter (some number from there up).
 */
function costOf(w: Omit<Way, 'words'>, n: number, field: Field | null, most = Infinity): number {
  const { a, c1, c2, b } = w;
  // (A curve stays among its four points.)
  field?.asks(Math.min(a.x, c1.x, c2.x, b.x), Math.min(a.y, c1.y, c2.y, b.y), Math.max(a.x, c1.x, c2.x, b.x), Math.max(a.y, c1.y, c2.y, b.y));
  let sum = 0, x = a.x, y = a.y;
  for (let i = 1; i <= n; i++) {
    // (pointOn, without making a point, and Math.sqrt, many times as fast as Math.hypot: this runs for every line after every change of the map.)
    const t = i / n, u = 1 - t, k = u * u * u, l = 3 * u * u * t, p = 3 * u * t * t, q = t * t * t;
    const nx = k * a.x + l * c1.x + p * c2.x + q * b.x, ny = k * a.y + l * c1.y + p * c2.y + q * b.y;
    const dx = nx - x, dy = ny - y, long = Math.sqrt(dx * dx + dy * dy);
    sum += field ? long * (1 + field.at((x + nx) / 2, (y + ny) / 2)) : long;
    x = nx; y = ny;
    // The rest is at least as long as straight there.
    const ex = b.x - x, ey = b.y - y, least = sum + Math.sqrt(ex * ex + ey * ey);
    if (least >= most) return least;
  }
  return sum;
}

/** In how many pieces a first look at a way measures it, and at most how many times as many the real one: more pieces are never shorter. */
const PIECES = 8, FINER = 10;

/** From [inner] straight to the nearest edge of [outer], which is round it. */
function outTo(inner: Area, outer: Area, lane: number): Omit<Way, 'words'> {
  const ways = (gap: number): { a: Pt; b: Pt; long: number }[] => SIDES.map((s) => {
    const a = mid(inner, s, gap, lane), n = OUTWARD[s];
    const b = { x: n.x === 0 ? a.x : n.x > 0 ? outer.x + outer.w : outer.x, y: n.y === 0 ? a.y : n.y > 0 ? outer.y + outer.h : outer.y };
    return { a, b, long: (b.x - a.x) * n.x + (b.y - a.y) * n.y };
  }).sort((p, q) => p.long - q.long);
  // (Where there is room to see an arrow; close round it on every side: the most there is.)
  const { a, b } = ways(LINE.gap).find((w) => w.long >= 2 * LINE.arrow) ?? ways(0)[3];
  const at = (t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  return { a, c1: at(1 / 3), c2: at(2 / 3), b };
}

/** [half]: a point the line has to go through, half way along it or so (it was bent); null: wherever its way is best. */
function between(from: End, to: End, lane: number, field: Field, half: Pt | null): Omit<Way, 'words'> {
  for (const p of from.areas) for (const q of to.areas) {
    const inner = within(p, q) ? outTo(p, q, lane) : null, outer = !inner && within(q, p) ? outTo(q, p, lane) : null;
    const w = inner ?? (outer && { a: outer.b, c1: outer.c2, c2: outer.c1, b: outer.a });
    if (w) return half ? through(w.a, w.b, half) : w;
  }
  const tight = (p: Pt, s: Side): number => {
    const x = p.x + OUTWARD[s].x * LINE.arrow, y = p.y + OUTWARD[s].y * LINE.arrow;
    field.asks(x, y, x, y);
    return field.at(x, y) > 0 ? TIGHT : 0;
  };
  // Every side of the one with every side of the other, the shortest first: once none that is left can be better, it is found.
  const doors = (e: End): { at: Pt; s: Side; cost: number }[] => e.areas.flatMap((r) => SIDES.map((s) => {
    const o = e.sides?.[s], at = mid(r, s, o?.gap ?? LINE.gap, lane);
    return { at, s, cost: (o?.cost ?? 0) + tight(at, s) };
  }));
  const ins = doors(to);
  const all = doors(from).flatMap((p, i) => ins.map((q, j) => {
    // (Of two just as good always the same one, wherever on the map they are.)
    const w = half ? through(p.at, q.at, half) : curve(p.at, p.s, q.at, q.s, lane);
    // (A bent line leaves the sides that face its bow.)
    const more = p.cost + q.cost + (half ? askew(w.a, p.s, w.c1) + askew(w.b, q.s, w.c2) : 0) + (i * ins.length + j) * 1e-3;
    return { w, more, least: costOf(w, PIECES, null) + more };
  })).sort((p, q) => p.least - q.least);
  let best: Omit<Way, 'words'> | null = null, cost = Infinity;
  for (const { w, more, least } of all) {
    if (least >= cost) break;
    const n = PIECES * Math.max(1, Math.min(FINER, Math.ceil(Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) / (20 * PIECES))));
    const c = costOf(w, n, field, cost - more) + more;
    if (c < cost) { best = w; cost = c; }
  }
  return best!;
}

/** The rectangle of words [w] px wide with their middle at [p]. */
export const wordsArea = (p: Pt, w: number): Area => ({ x: p.x - w / 2 - LINE.pad, y: p.y - LINE.word / 2, w: w + 2 * LINE.pad, h: LINE.word });

/**
 * The way of line [c] among the things of [field]. [wide]: how wide its words are (0: none). They go on the middle of the
 * line, or where on it (then above or below it) they are clear of everything.
 */
export function wayOf(c: Pick<Connector, 'from' | 'to' | 'lane' | 'bend' | 'dashed'>, wide: number, field: Field): Way {
  // (The bend is for the two things themselves: while the line ends at what one of them is put away in, it is not followed.)
  const w = between(c.from, c.to, c.lane * LINE.lane, field, c.bend && !c.dashed ? bendAt(c.from, c.to, c.bend) : null), half = pointOn(w, 0.5);
  if (wide <= 0) return { ...w, words: half };
  for (const dy of [0, -LINE.word, LINE.word, -2 * LINE.word, 2 * LINE.word]) for (const t of [0.5, 0.4, 0.6, 0.3, 0.7]) {
    const p = pointOn(w, t), at = { x: p.x, y: p.y + dy };
    if (field.free(wordsArea(at, wide))) return { ...w, words: at };
  }
  return { ...w, words: half };
}

/** The rectangle that way [w] stays in, with its arrows and its words. */
export function areaOf(w: Way, wide: number): Area {
  const xs = [w.a.x, w.c1.x, w.c2.x, w.b.x], ys = [w.a.y, w.c1.y, w.c2.y, w.b.y], t = wide > 0 ? wordsArea(w.words, wide) : { ...w.words, w: 0, h: 0 };
  const x = Math.min(...xs, t.x) - LINE.arrow, y = Math.min(...ys, t.y) - LINE.arrow;
  return { x, y, w: Math.max(...xs, t.x + t.w) + LINE.arrow - x, h: Math.max(...ys, t.y + t.h) + LINE.arrow - y };
}
