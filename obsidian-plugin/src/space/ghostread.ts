// Reads the grey outline of a board or a Sprint box from the page (G3 of docs/design/grey-boards.md, space/ghost.ts): right
// after the box was built and measured, in the same layout of the page, so it only reads (where each part is, its colours)
// and never makes the page lay itself out again. Which parts make the outline is each kind's own list ([GhostSpec]).

import { GhostMaker, neutral, type Ghost } from './ghost';
import type { Rect } from './far';

type Side = 'top' | 'right' | 'bottom' | 'left';

/** Which parts of a box make its outline: CSS selectors, matched inside the box. */
export interface GhostSpec {
  /** Light fills (cells, columns). */
  fills?: string;
  /** Cards: a small page with a faint edge. */
  cards?: string;
  /** Words: each line becomes a grey bar as long as the line. */
  words?: string;
  /** Coloured dots (a status dot): their fill, or their border when they have none. */
  dots?: string;
  /** Parts whose ::before is a coloured dot (a Sprint column's name). */
  beforeDots?: string;
  /** Lines on one side of a part (a title bar's underline, a lane's colour strip), as wide and coloured as its border there. */
  edges?: readonly (readonly [string, Side])[];
  /** Parts that cut what is inside them (a list that scrolls). */
  clips?: string;
}

/** Is [colour] (as the page gives it) no colour at all? */
const clear = (colour: string): boolean => !colour || colour === 'transparent' || /^rgba\(.*[,/]\s*0\)$/.test(colour);

/** The outline of box [el], built and in the page, measured as [size] (its layout size, map units). Null: too big to keep, or none. */
export function readGhost(el: HTMLElement, size: { w: number; h: number }, spec: GhostSpec): Ghost | null {
  const win = el.ownerDocument.defaultView;
  if (!win || size.w <= 0 || size.h <= 0) return null;
  const base = el.getBoundingClientRect();
  // The page may show the box scaled (it is measured where the map is); the outline is in the box's own units.
  const k = base.width > 0 ? base.width / size.w : 1;
  const rel = (r: { left: number; top: number; width: number; height: number }): Rect => ({ x: (r.left - base.left) / k, y: (r.top - base.top) / k, w: r.width / k, h: r.height / k });
  const all = (sel: string | undefined): HTMLElement[] => (sel ? [...el.querySelectorAll<HTMLElement>(sel)] : []);
  const clips = spec.clips ? new Map(all(spec.clips).map((c) => [c, rel(c.getBoundingClientRect())])) : null;
  /** [r] cut to what clips part [n] (a scrolled list shows only what is in it); null when nothing is left. */
  const clip = (n: Element, r: Rect): Rect | null => {
    const at = clips && spec.clips ? n.closest(spec.clips) : null;
    const c = at ? clips!.get(at as HTMLElement) : undefined;
    if (!c) return r;
    const x0 = Math.max(r.x, c.x), y0 = Math.max(r.y, c.y), x1 = Math.min(r.x + r.w, c.x + c.w), y1 = Math.min(r.y + r.h, c.y + c.h);
    return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  };
  // A part is often asked for twice (a card and its edge, a cell and its top): its place is read from the page once.
  const placed = new Map<Element, Rect | null>();
  const box = (n: Element): Rect | null => {
    let r = placed.get(n);
    if (r !== undefined) return r;
    const raw = n.getBoundingClientRect();
    r = raw.width > 0 && raw.height > 0 ? clip(n, rel(raw)) : null;
    placed.set(n, r);
    return r;
  };
  const m = new GhostMaker(size.w, size.h);
  for (const n of all(spec.fills)) { const r = box(n); if (r) m.fill(r); }
  for (const n of all(spec.cards)) { const r = box(n); if (r) m.card(r); }
  for (const [sel, side] of spec.edges ?? []) {
    for (const n of all(sel)) {
      const r = box(n);
      if (!r) continue;
      const cs = win.getComputedStyle(n);
      const width = parseFloat(cs.getPropertyValue(`border-${side}-width`)) / k;
      if (!(width >= 0.5)) continue;
      const colour = cs.getPropertyValue(`border-${side}-color`);
      if (clear(colour)) continue;
      const line = side === 'top' ? { ...r, h: width } : side === 'bottom' ? { ...r, y: r.y + r.h - width, h: width }
        : side === 'left' ? { ...r, w: width } : { ...r, x: r.x + r.w - width, w: width };
      m.edge(line, neutral(colour) ? null : colour);
    }
  }
  for (const n of all(spec.dots)) {
    const r = box(n);
    if (!r) continue;
    const cs = win.getComputedStyle(n);
    const colour = clear(cs.backgroundColor) ? cs.borderTopColor : cs.backgroundColor;
    m.dot(r.x + r.w / 2, r.y + r.h / 2, Math.min(r.w, r.h), colour);
  }
  for (const n of all(spec.beforeDots)) {
    const r = box(n);
    if (!r) continue;
    const before = win.getComputedStyle(n, '::before');
    const d = parseFloat(before.width) / k;
    if (before.content === 'none' || !(d > 0)) continue;
    const cs = win.getComputedStyle(n);
    const padTop = parseFloat(cs.paddingTop) / k || 0, padBottom = parseFloat(cs.paddingBottom) / k || 0;
    m.dot(r.x + (parseFloat(cs.paddingLeft) / k || 0) + d / 2, r.y + padTop + (r.h - padTop - padBottom) / 2, d, before.backgroundColor);
  }
  // Words: one bar per line, from the line boxes of the words (not the part's whole width), in the middle half of the line.
  const range = el.ownerDocument.createRange();
  for (const n of all(spec.words)) {
    const own = box(n);
    if (!own) continue;
    range.selectNodeContents(n);
    const lines: Rect[] = [];
    for (const raw of range.getClientRects()) {
      if (raw.width <= 0 || raw.height <= 0) continue;
      const r = rel(raw);
      const same = lines.find((l) => Math.abs((l.y + l.h / 2) - (r.y + r.h / 2)) < Math.min(l.h, r.h) / 2);
      if (!same) { lines.push(r); continue; }
      const x0 = Math.min(same.x, r.x), y0 = Math.min(same.y, r.y);
      same.w = Math.max(same.x + same.w, r.x + r.w) - x0;
      same.h = Math.max(same.y + same.h, r.y + r.h) - y0;
      same.x = x0;
      same.y = y0;
    }
    for (const l of lines) {
      // Cut to the part itself: a title cut to two lines shows only those.
      const x0 = Math.max(l.x, own.x), y0 = Math.max(l.y, own.y), x1 = Math.min(l.x + l.w, own.x + own.w), y1 = Math.min(l.y + l.h, own.y + own.h);
      if (x1 <= x0 || y1 <= y0) continue;
      const h = y1 - y0;
      m.bar({ x: x0, y: y0 + h * 0.25, w: x1 - x0, h: h * 0.5 });
    }
  }
  range.detach();
  return m.done();
}
