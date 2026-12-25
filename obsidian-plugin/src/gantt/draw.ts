// The drawing of one Gantt (docs/design/planner-levels.md section 7, G1), as plain SVG in the map's own group: every part has
// a fixed height, so its size is known without asking the page, and nothing is HTML in a foreignObject (which WebKit draws
// in the wrong place). The names and the frame are drawn once; the time axis and the bars are painted again for each new
// window ([GanttDrawing.show]). It keeps nothing: what is folded, the window and the presses are mapview/gantts.ts.
//
// A press finds what it is on by: data-act (a button), data-fold (a row's arrow), data-off (the words of a bar out of
// sight), data-bar (a bar), data-edge in it (its start or its end), data-gantt-row (a row's name), data-line (a row beside its
// bar), data-axis (the time axis and all under it).
import { type Scale, SCALES } from '../ganttkey';
import type { Span } from '../when';
import { GhostMaker, type Ghost } from '../space/ghost';
import { type Bar, type Row } from './rows';
import { type Column, columns, place, todayX } from './axis';

/** Everything a Gantt is drawn from, besides its window. */
export interface GanttModel {
  /** The Node it is drawn for, and the name in its title bar (the Node it shows). */
  frame: string;
  name: string;
  /** A box beside the branch (Add view): the name is a button that goes to it on the map. */
  view?: boolean;
  scale: Scale;
  desktop: boolean;
  today: string;
  rows: readonly GanttRow[];
}
export interface GanttRow extends Row {
  /** Its time is not inside the time of the Node above it (red, as on its Node). */
  late: boolean;
  /** Its time is changed with the mouse here: its bar is dragged, or drawn when it has none (gantt/bardrag.ts). */
  drags: boolean;
}

/** The parts' sizes, map px. A phone's rows and buttons are 44 high, for a finger. */
export interface Metrics { width: number; names: number; head: number; axis: number; row: number; foot: number; pad: number }
const DESKTOP: Metrics = { width: 820, names: 200, head: 46, axis: 44, row: 30, foot: 10, pad: 12 };
const PHONE: Metrics = { width: 360, names: 128, head: 84, axis: 44, row: 44, foot: 8, pad: 8 };
/** The part of a bar's end that the mouse takes hold of, and the least that stays for its middle, map px. */
const EDGE = { outside: 5, inside: 6, middle: 5 };
export const metricsOf = (desktop: boolean): Metrics => (desktop ? DESKTOP : PHONE);

/** How wide the time axis is. */
export const chartWidth = (desktop: boolean): number => metricsOf(desktop).width - metricsOf(desktop).names;
export function ganttSize(m: Pick<GanttModel, 'desktop' | 'rows'>): { w: number; h: number } {
  const z = metricsOf(m.desktop);
  return { w: z.width, h: z.head + z.axis + z.row * m.rows.length + z.foot };
}

/** A button of the title bar. */
export type GanttAct = Scale | 'today' | 'earlier' | 'later' | 'more' | 'home';
export const SCALE_WORDS: Record<Scale, string> = { weeks: 'Weeks', months: 'Months', quarters: 'Quarters' };

export interface GanttDrawing {
  /** The Gantt, from its own corner (0, 0). */
  el: SVGGElement;
  /** Paints the time axis and the bars for the window that starts at [from]; [rows]: the same rows with other bars (one is being dragged). */
  show(from: number, rows?: readonly GanttRow[]): void;
  /** Each row with its Node. */
  rows: [SVGGElement, string][];
}

const NS = 'http://www.w3.org/2000/svg';
type Attrs = Record<string, string | number>;

/** Text widths, remembered: the same few labels are measured for every frame of a swipe. */
export class TextWidths {
  private readonly known = new Map<string, number>();
  private ctx: CanvasRenderingContext2D | null = null;
  constructor(private readonly doc: Document) {}
  of(text: string, size: number, weight = 400): number {
    const key = `${size}|${weight}|${text}`;
    let w = this.known.get(key);
    if (w === undefined) {
      this.ctx ??= this.doc.createElement('canvas').getContext('2d')!;
      this.ctx.font = `${weight} ${size}px sans-serif`;
      if (this.known.size > 5000) this.known.clear();
      this.known.set(key, w = this.ctx.measureText(text).width);
    }
    return w;
  }
  /** [text] cut to [width] px with "…" ('' when not even one letter fits). */
  cut(text: string, width: number, size: number, weight = 400): string {
    if (this.of(text, size, weight) <= width) return text;
    const letters = [...text];
    let lo = 0, hi = letters.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.of(letters.slice(0, mid).join('') + '…', size, weight) <= width) lo = mid; else hi = mid - 1;
    }
    return lo ? letters.slice(0, lo).join('').trimEnd() + '…' : '';
  }
}

export function drawGantt(m: GanttModel, text: TextWidths, doc: Document): GanttDrawing {
  const z = metricsOf(m.desktop), { w, h } = ganttSize(m), chartW = w - z.names;
  const top = z.head, rowsTop = top + z.axis, fs = m.desktop ? 13 : 14;
  const make = <K extends keyof SVGElementTagNameMap>(parent: Element | null, tag: K, cls: string, attrs: Attrs = {}): SVGElementTagNameMap[K] => {
    const el = doc.createElementNS(NS, tag);
    if (cls) el.setAttribute('class', cls);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, typeof v === 'number' ? String(Math.round(v * 100) / 100) : v);
    parent?.appendChild(el);
    return el;
  };
  const words = (parent: Element, cls: string, s: string, x: number, mid: number, size: number, attrs: Attrs = {}): SVGTextElement => {
    // (On the middle line by its size: WebKit does not place dominant-baseline as Chromium does.)
    const t = make(parent, 'text', cls, { x, y: mid + size * 0.35, 'font-size': size, ...attrs });
    t.textContent = s;
    return t;
  };

  const el = make(null, 'g', 'fg-gantt');
  el.dataset.localGantt = m.frame;
  make(el, 'rect', 'fg-paper', { x: 0, y: 0, width: w, height: h, rx: 9 });

  // ---- the title bar: the name and what it is; how much time, Today and (desktop) ‹ › and ⋯
  const button = (act: GanttAct, label: string, name: string, x: number, y: number, bw: number, bh: number, pressed?: boolean): void => {
    const b = make(el, 'g', 'fg-button', { role: 'button', 'aria-label': name });
    b.dataset.act = act;
    if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
    make(b, 'rect', '', { x: x + 0.5, y: y + 0.5, width: bw - 1, height: bh - 1, rx: 6 });
    words(b, '', label, x + bw / 2, y + bh / 2, m.desktop ? 12 : 13, { 'text-anchor': 'middle' });
    make(b, 'title', '').textContent = name;
  };
  let nameRoom: number;
  if (m.desktop) {
    const bh = 26, y = (z.head - bh) / 2;
    let x = w - z.pad;
    const put = (act: GanttAct, label: string, name: string, bw: number, gap: number, pressed?: boolean): void => { x -= bw; button(act, label, name, x, y, bw, bh, pressed); x -= gap; };
    put('more', '⋯', 'More', 30, 10);
    put('later', '›', 'Later', 28, 4);
    put('today', 'Today', 'Today', 56, 4);
    put('earlier', '‹', 'Earlier', 28, 14);
    for (const s of [...SCALES].reverse()) put(s, SCALE_WORDS[s], SCALE_WORDS[s], s === 'quarters' ? 72 : 62, 4, s === m.scale);
    nameRoom = x - z.pad;
  } else {
    const bh = 44, y = z.head - bh;
    let x = z.pad;
    for (const s of SCALES) { const bw = s === 'quarters' ? 88 : 78; button(s, SCALE_WORDS[s], SCALE_WORDS[s], x, y, bw, bh - 4, s === m.scale); x += bw + 6; }
    button('today', 'Today', 'Today', w - z.pad - 76, y, 76, bh - 4);
    nameRoom = w - 2 * z.pad;
  }
  const nameMid = m.desktop ? z.head / 2 : (z.head - 44) / 2 + 2, kind = m.view ? '· Gantt view' : 'Gantt', kindW = text.of(kind, 12) + 10;
  const name = text.cut(m.name, nameRoom - kindW, 16, 600), nameW = text.of(name, 16, 600);
  let named: Element = el;
  if (m.view) {
    named = make(el, 'g', 'fg-home', { role: 'button', 'aria-label': `Go to ${m.name} on the map` });
    (named as SVGGElement).dataset.act = 'home';
    // (44 px high on a phone, from just above the paper: the scale buttons under it are drawn before, so it stops at them.)
    make(named, 'rect', 'fg-hit', { x: z.pad - 4, y: m.desktop ? nameMid - 13 : -4, width: nameW + 8, height: m.desktop ? 26 : 44 });
    make(named, 'title', '').textContent = 'Go to it on the map';
  }
  words(named, 'fg-name', name, z.pad, nameMid, 16, { 'font-weight': 600 });
  words(el, 'fg-kind', kind, z.pad + nameW + 10, nameMid + 1, 12);

  // ---- the rows: a name under its parent's, the arrow of one that has rows under it
  const step = m.desktop ? 14 : 10, arrow = m.desktop ? 18 : 24;
  const rows = m.rows.map((r, i): [SVGGElement, string] => {
    const y = rowsTop + i * z.row, mid = y + z.row / 2;
    const g = make(el, 'g', `fg-row${r.done ? ' fg-done' : ''}`);
    g.dataset.ganttRow = r.id;
    make(g, 'rect', 'fg-rowback', { x: 1, y, width: w - 2, height: z.row });
    make(g, 'path', 'fg-line', { d: `M0,${y}H${w}` });
    // (Deep down the names stop moving in: a phone's column is narrow.)
    const x = z.pad - 4 + Math.min(r.depth, m.desktop ? 6 : 3) * step;
    if (r.parent) {
      const f = make(g, 'g', 'fg-fold', { role: 'button', 'aria-label': `${r.folded ? 'Unfold' : 'Fold'} ${r.name}`, 'aria-expanded': String(!r.folded) });
      f.dataset.fold = r.id;
      // (The place a finger presses: 44 px on a phone, from the row's edge.)
      make(f, 'rect', 'fg-hit', m.desktop ? { x: x - 2, y, width: arrow + 2, height: z.row } : { x: Math.max(0, x - 10), y, width: 44, height: z.row });
      words(f, '', r.folded ? '▸' : '▾', x + 8, mid, 12, { 'text-anchor': 'middle' });
    }
    const weight = r.depth === 0 || r.parent ? 600 : 400;
    const label = words(g, 'fg-rowname', text.cut(r.name, z.names - x - arrow - 6, fs, weight), x + arrow, mid, fs, { 'font-weight': weight });
    if (label.textContent !== r.name) make(label, 'title', '').textContent = r.name;
    return [g, r.id];
  });

  // ---- the time axis and the bars, painted for a window; what is outside it is cut by this inner svg
  const chart = make(el, 'svg', 'fg-chart', { x: z.names, y: top, width: chartW, height: z.axis + z.row * m.rows.length });
  chart.dataset.axis = '';
  // What a press beside the bars is on: the axis, or a row's own line.
  const under = make(chart, 'g', '');
  make(under, 'rect', 'fg-hit', { x: 0, y: 0, width: chartW, height: z.axis });
  m.rows.forEach((r, i) => {
    const free = r.drags && !r.bar, line = make(under, 'rect', free ? 'fg-hit fg-free' : 'fg-hit', { x: 0, y: z.axis + i * z.row, width: chartW, height: z.row });
    line.dataset.line = r.id;
    if (free) make(line, 'title', '').textContent = 'Drag to give it dates';
  });
  const paint = (from: number, painted: readonly GanttRow[] = m.rows): void => {
    const all = z.axis + z.row * m.rows.length, half = z.axis / 2;
    const next: Element[] = [];
    const layer = (cls: string): SVGGElement => { const g = make(null, 'g', cls); next.push(g); return g; };
    const heads = layer('fg-heads'), grid = layer('fg-grid'), bars = layer('fg-bars'), now = layer('fg-now');
    const { top: upper, sub } = columns(m.scale, from, chartW, m.today);
    make(heads, 'rect', 'fg-axis', { x: 0, y: 0, width: chartW, height: z.axis });
    make(heads, 'path', 'fg-line', { d: `M0,0H${chartW}M0,${half}H${chartW}` });
    const head = (c: Column, cls: string, mid: number, size: number, weight: number, middle: boolean): void => {
      // The words of a column that began before the window stay in sight, as long as they fit in what is left of it.
      const x0 = Math.max(0, c.x), room = Math.min(chartW, c.x + c.w) - x0, tw = text.of(c.label, size, weight);
      if (middle) { if (c.x >= -c.w / 2) words(heads, cls, c.label, c.x + c.w / 2, mid, size, { 'text-anchor': 'middle' }); }
      else if (tw + 6 <= c.x + c.w - x0 && room > 8) words(heads, cls, c.label, x0 + 6, mid, size, { 'font-weight': weight });
    };
    for (const c of sub) {
      if (c.weekend) make(grid, 'rect', 'fg-weekend', { x: c.x, y: z.axis, width: c.w, height: all - z.axis });
      make(grid, 'path', 'fg-line', { d: `M${round(c.x)},${half}V${all}` });
      head(c, c.key === m.today ? 'fg-sub fg-istoday' : 'fg-sub', half * 1.5, 11, 400, m.scale === 'weeks');
    }
    for (const c of upper) {
      make(grid, 'path', 'fg-line fg-strong', { d: `M${round(c.x)},0V${all}` });
      head(c, 'fg-top', half / 2, 12, 600, false);
    }
    painted.forEach((r, i) => { if (r.bar) drawBar(bars, r, r.bar, from, z.axis + i * z.row); });
    const x = todayX(m.today, m.scale, from, chartW);
    if (x !== null) make(now, 'path', 'fg-today', { d: `M${round(x)},${half}V${all}` });
    chart.replaceChildren(under, ...next);
  };

  const drawBar = (into: Element, r: GanttRow, bar: Bar, from: number, y: number): void => {
    const p = place(bar.days, m.scale, from, chartW), mid = y + z.row / 2, size = m.desktop ? 12 : 13;
    const cls = `fg-label${r.late ? ' fg-late' : ''}`;
    if ('out' in p) {
      const left = p.out === 'left', s = text.cut(bar.label, chartW - 40, size), label = left ? `‹ ${s}` : `${s} ›`, tw = text.of(label, size);
      const g = make(into, 'g', 'fg-off', { role: 'button', 'aria-label': `Show ${bar.label}` });
      g.dataset.off = r.id;
      make(g, 'rect', 'fg-hit', { x: left ? 0 : chartW - tw - 16, y, width: tw + 16, height: z.row });
      words(g, cls, label, left ? 6 : chartW - 6, mid, size, { 'text-anchor': left ? 'start' : 'end' });
      return;
    }
    const drags = r.drags && bar.kind !== 'span';
    const g = make(into, 'g', `fg-bar fg-${bar.kind}${r.done ? ' fg-done' : ''}${drags ? ' fg-drags' : ''}`);
    g.dataset.bar = r.id;
    make(g, 'title', '').textContent = `${r.name}: ${bar.long}`;
    // Cut where the window ends, a bar has no end there: its box goes on outside.
    const bh = m.desktop ? 20 : 26, x0 = p.cutLeft ? -8 : p.x, x1 = p.x + p.w + (p.cutRight ? 8 : 0), bw = Math.max(3, x1 - x0), by = mid - bh / 2;
    if (bar.kind === 'span') {
      make(g, 'rect', 'fg-hit', { x: p.x, y: by, width: Math.max(8, p.w), height: bh });
      make(g, 'path', 'fg-bracket', { d: `M${round(x0 + 1)},${mid + 5}V${mid - 3}H${round(x0 + bw - 1)}V${mid + 5}` });
    } else {
      const rx = Math.min(5, bw / 2);
      make(g, 'rect', 'fg-barback', { x: x0, y: by, width: bw, height: bh, rx });
      if (bar.kind === 'loose') {
        // (Its own small svg cuts the stripes; a pattern would need an id, which two tabs of one file would share.)
        const s = make(g, 'svg', '', { x: Math.max(x0, 0) + 1, y: by + 1, width: Math.max(1, Math.min(x1, chartW) - Math.max(x0, 0) - 2), height: bh - 2 });
        // The stripes stay on their days while the axis moves.
        const off = ((x0 - Math.max(x0, 0)) % 10 + 10) % 10, n = Math.ceil((Math.min(x1, chartW) + bh + 10) / 10);
        make(s, 'path', 'fg-stripes', { d: Array.from({ length: n + 1 }, (_, i) => `M${off + i * 10 - bh},${bh}L${off + i * 10},0`).join(''), stroke: r.colour });
      }
      make(g, 'rect', 'fg-tint', { x: x0, y: by, width: bw, height: bh, rx, fill: r.colour, stroke: r.colour });
      // Where the mouse takes hold of an end: a little outside the bar, so that the bar of one day can still be moved by its middle.
      const inside = Math.max(0, Math.min(EDGE.inside, (bw - EDGE.middle) / 2));
      if (drags && !p.cutLeft) make(g, 'rect', 'fg-hit fg-edge', { x: x0 - EDGE.outside, y: by, width: EDGE.outside + inside, height: bh }).dataset.edge = 'start';
      if (drags && !p.cutRight) make(g, 'rect', 'fg-hit fg-edge', { x: x0 + bw - inside, y: by, width: EDGE.outside + inside, height: bh }).dataset.edge = 'end';
    }
    // Its words: in the bar when they fit, else beside it, the longer ones first; a bracket's always beside it.
    const seen = p.w, right = p.x + p.w + 6;
    const options = bar.long === bar.label ? [bar.label] : [bar.long, bar.label];
    for (const s of options) {
      const tw = text.of(s, size);
      if (bar.kind !== 'span' && tw + 12 <= seen) return void words(g, cls, s, p.x + 6, mid, size);
      if (s !== bar.label) continue;
      if (right + tw <= chartW - 2) return void words(g, `${cls} fg-beside`, s, right, mid, size);
      if (p.x - 6 - tw >= 2) return void words(g, `${cls} fg-beside`, s, p.x - 6, mid, size, { 'text-anchor': 'end' });
    }
  };
  return { el, show: paint, rows };
}

const round = (v: number): number => Math.round(v * 100) / 100;

/** The grey outline of a Gantt zoomed far out (space/ghost.ts): its names, its heads, and each bar in its colour. */
export function ganttGhost(m: GanttModel, from: number, text: TextWidths): Ghost | null {
  const z = metricsOf(m.desktop), size = ganttSize(m), chartW = size.w - z.names, g = new GhostMaker(size.w, size.h);
  g.bar({ x: z.pad, y: 14, w: Math.min(text.of(m.name, 16, 600), z.names), h: 14 });
  g.fill({ x: z.names, y: z.head, w: chartW, h: z.axis });
  m.rows.forEach((r, i) => {
    const y = z.head + z.axis + i * z.row, x = z.pad + Math.min(r.depth, 4) * 12 + 14;
    g.edge({ x: 0, y, w: size.w, h: 1 }, null);
    g.bar({ x, y: y + z.row / 2 - 4, w: Math.min(text.of(r.name, 13), z.names - x - 6), h: 8 });
    const p = r.bar && place(r.bar.days, m.scale, from, chartW);
    if (r.bar && p && 'x' in p) g.edge({ x: z.names + p.x, y: y + z.row / 2 - (r.bar.kind === 'span' ? 2 : 8), w: Math.max(3, p.w), h: r.bar.kind === 'span' ? 3 : 16 }, r.bar.kind === 'span' ? null : r.colour);
  });
  return g.done();
}

/** The days of the bar of row [id], for a press on what points to it. */
export const barDays = (m: GanttModel, id: string): Span | null => m.rows.find((r) => r.id === id)?.bar?.days ?? null;
