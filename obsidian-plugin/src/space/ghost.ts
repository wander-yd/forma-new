// The grey outline of a board or a Sprint box zoomed far out (G3 of docs/design/grey-boards.md, owner choice A): its frame,
// its light fills (cells, columns), each card in its place, the lines between its parts, the coloured dots before the
// column names and its words as grey bars. A board's cards are words of 13 px, like the ordinary Nodes: when those are too
// small to read (space/far.ts), the board is painted with them on the canvas (space/farcanvas.ts) instead of being built.
//
// The shape is read from the page when the board is built and measured anyway (space/ghostread.ts, in the same layout), kept
// with its size in memory and on the device (store/devicesizes.ts), and placed on the map here. This file only calculates.
// Colours: a line or a dot in a colour of its own (a branch colour, a status colour) keeps it; a grey line is the theme's
// line colour when painted, so a record made in a light theme still looks right in a dark one.

import type { Rect } from './far';

/**
 * One box's outline, from its top-left corner (map units, to half a pixel). Each list is flat, a group of numbers per part:
 * fills, cards and bars x, y, w, h; edges x, y, w, h, colour; dots x, y (centre), diameter, colour. A colour is an index
 * into [colours]; -1 is the theme's line colour.
 */
export interface Ghost {
  fills: number[];
  cards: number[];
  edges: number[];
  dots: number[];
  bars: number[];
  colours: string[];
}

/** The most numbers one outline keeps: a board bigger than this (a couple of hundred cards) is drawn as itself. */
export const GHOST_MAX = 8000;

const LISTS = [['fills', 4], ['cards', 4], ['edges', 5], ['dots', 4], ['bars', 4]] as const;

const half = (v: number): number => Math.round(v * 2) / 2;

/** Collects the parts of one box of [w] x [h] (map units) read from the page, each already from the box's top-left corner. */
export class GhostMaker {
  private readonly g: Ghost = { fills: [], cards: [], edges: [], dots: [], bars: [], colours: [] };
  private n = 0;

  constructor(private readonly w: number, private readonly h: number) {}

  /** [r] cut to the box, to half a pixel; null when nothing of it is left. */
  private cut(r: Rect): [number, number, number, number] | null {
    const x0 = half(Math.max(0, r.x)), y0 = half(Math.max(0, r.y));
    const x1 = half(Math.min(this.w, r.x + r.w)), y1 = half(Math.min(this.h, r.y + r.h));
    return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
  }

  private colour(c: string | null): number {
    if (c === null) return -1;
    const at = this.g.colours.indexOf(c);
    return at >= 0 ? at : this.g.colours.push(c) - 1;
  }

  private push(list: number[], ...v: number[]): void {
    list.push(...v);
    this.n += v.length;
  }

  fill(r: Rect): void { const c = this.cut(r); if (c) this.push(this.g.fills, ...c); }
  card(r: Rect): void { const c = this.cut(r); if (c) this.push(this.g.cards, ...c); }
  bar(r: Rect): void { const c = this.cut(r); if (c) this.push(this.g.bars, ...c); }
  /** A line on a side of a part; [colour] null: the theme's line colour. */
  edge(r: Rect, colour: string | null): void { const c = this.cut(r); if (c) this.push(this.g.edges, ...c, this.colour(colour)); }
  /** A dot of diameter [d] centred at ([x], [y]). */
  dot(x: number, y: number, d: number, colour: string): void {
    if (x < 0 || y < 0 || x > this.w || y > this.h || d <= 0) return;
    this.push(this.g.dots, half(x), half(y), half(d), this.colour(colour));
  }

  /** The outline, or null when it is too big to keep (the box is then drawn as itself). */
  done(): Ghost | null {
    return this.n > GHOST_MAX ? null : this.g;
  }
}

/**
 * Is [colour] (as the page gives it) a grey or no colour at all, so it is painted in the theme's line colour? A colour
 * written another way than rgb() is kept as it is.
 */
export function neutral(colour: string): boolean {
  if (colour === 'transparent') return true;
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(colour);
  if (!m) return false;
  if (m[4] !== undefined && parseFloat(m[4]) === 0) return true;
  const [r, g, b] = [m[1], m[2], m[3]].map((v) => parseFloat(v) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  return s < 0.25;
}

/** [x] as read from storage, when it is an outline (anything wrong is none). */
export function asGhost(x: unknown): Ghost | null {
  if (typeof x !== 'object' || x === null) return null;
  const o = x as Record<string, unknown>;
  const colours = o.colours;
  if (!Array.isArray(colours) || !colours.every((c) => typeof c === 'string')) return null;
  let n = 0;
  const out: Ghost = { fills: [], cards: [], edges: [], dots: [], bars: [], colours: [...colours as string[]] };
  for (const [key, stride] of LISTS) {
    const list = o[key];
    if (!Array.isArray(list) || list.length % stride !== 0 || !list.every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
    // The colour of an edge or a dot names one of [colours], or the theme's (-1).
    if (stride === 5 || key === 'dots') for (let i = stride - 1; i < list.length; i += stride) if (!Number.isInteger(list[i]) || list[i] < -1 || list[i] >= colours.length) return null;
    n += list.length;
    out[key] = [...list as number[]];
  }
  return n > GHOST_MAX ? null : out;
}

/** An outline placed on the map. */
export interface PlacedGhost {
  fills: Rect[];
  cards: Rect[];
  /** colour null: the theme's line colour. */
  edges: { rect: Rect; colour: string | null }[];
  dots: { x: number; y: number; r: number; colour: string }[];
  bars: Rect[];
}

/** Outline [g] with its box's top-left corner at [at] (map units). */
export function placeGhost(g: Ghost, at: { x: number; y: number }): PlacedGhost {
  const rects = (l: number[], stride = 4): Rect[] => {
    const out: Rect[] = [];
    for (let i = 0; i + 3 < l.length; i += stride) out.push({ x: at.x + l[i], y: at.y + l[i + 1], w: l[i + 2], h: l[i + 3] });
    return out;
  };
  const colourOf = (i: number): string | null => (i < 0 ? null : g.colours[i] ?? null);
  const edges = rects(g.edges, 5).map((rect, k) => ({ rect, colour: colourOf(g.edges[k * 5 + 4]) }));
  const dots: PlacedGhost['dots'] = [];
  for (let i = 0; i + 3 < g.dots.length; i += 4) {
    const colour = colourOf(g.dots[i + 3]);
    if (colour) dots.push({ x: at.x + g.dots[i], y: at.y + g.dots[i + 1], r: g.dots[i + 2] / 2, colour });
  }
  return { fills: rects(g.fills), cards: rects(g.cards), edges, dots, bars: rects(g.bars) };
}
