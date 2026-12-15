// Day Planner Square view (the square Face). Same clock modes as the ring (clock.ts), laid out in clock order:
// top-right = positions 0–2 (e.g. 12–3), bottom-right 3–5, bottom-left 6–8, top-left 9–11.
// Each quarter is 3 rows, top to bottom in time order. Two rings (24h) = two columns per quarter:
// the outer ring's hours on the side away from the middle, the inner ring's on the side next to it.
// Quarter buttons sit outside the grid, above the top quarters and below the bottom ones, one per column.
// A small round button in the middle flips the half (like the ring's centre).

import { checkpointAt, hourAt, hourCategory, quarterCategory } from './model';
import { ClockMode, faceQuarterStart, quarterName, ringHours } from './clock';
import { Face, FaceOptions, Hit } from './face';
import { dotBase } from './circle';
import { CATEGORY_NAME, NONE_COLOUR, colourOf, emptyStroke, quarterColours, quarterTint } from './colours';
import { HATCH_DEFS, esc, f, fitText, hh } from './svg';
import { centreMark } from './icons';

/** Fill of a square slot; empty = hollow, a dashed outline. */
const boxFill = (c: string): string => (c === NONE_COLOUR ? `fill="var(--background-primary, #1e1e1e)" ${emptyStroke()}` : `fill="${c}" stroke="var(--background-primary, #1e1e1e)" stroke-width="2"`);

/**
 * A round Quarter button in its hours' colours as three bands, top to bottom in time order, like the square's own
 * hour rows (the ring's buttons are cut like a pie instead). One disc when they match.
 */
export function bandDot(x: number, y: number, r: number, cols: string[]): string {
  if (new Set(cols).size <= 1) return '';
  const id = `pl-sqd-${Math.round(x)}-${Math.round(y)}`, h = (2 * r) / 3;
  const bands = cols.map((c, k) => `<rect x="${f(x - r)}" y="${f(y - r + k * h)}" width="${f(2 * r)}" height="${f(h + (k < 2 ? 0.5 : 0))}" ${c === NONE_COLOUR ? `fill="var(--background-primary, #1e1e1e)"` : `fill="${c}"`}/>`).join('');
  return `<clipPath id="${id}"><circle cx="${f(x)}" cy="${f(y)}" r="${r - 1}"/></clipPath><g class="pl-qpart" clip-path="url(#${id})" pointer-events="none">${bands}</g>`;
}

export const SQ_SIZE = 540;
const C = SQ_SIZE / 2;
const M = 64; // margin around the grid: room for the Quarter buttons
const GAP = 8; // between quarters
const QS = (SQ_SIZE - 2 * M - GAP) / 2; // one quarter's side
const COL_GAP = 4; // between the two columns of a quarter on 24h
const MID_R = 34; // the middle button
const BTN = 22, BTN_OUTER = 16, BTN_DOT = 11, SLOP = 6;

export interface Cell { hour: number; ring: number; x: number; y: number; w: number; h: number }

/** Top-left corner of face quarter q (0 = top-right, then clockwise). */
const quarterOrigin = (q: number): [number, number] => {
  const right = q === 0 || q === 1, bottom = q === 1 || q === 2;
  return [M + (right ? QS + GAP : 0), M + (bottom ? QS + GAP : 0)];
};
const isRight = (q: number) => q === 0 || q === 1;
const isTop = (q: number) => q === 0 || q === 3;

/** Column (x, width) of ring `ring` inside quarter q. One ring: the whole quarter. */
function column(q: number, ring: number, rings: number): [number, number] {
  const [x] = quarterOrigin(q);
  if (rings === 1) return [x, QS];
  const w = (QS - COL_GAP) / 2;
  const outerOnRight = isRight(q); // outer ring away from the middle
  const right = ring === 0 ? outerOnRight : !outerOnRight;
  return [right ? x + w + COL_GAP : x, w];
}

/** Every hour cell of the mode. */
export function cells(mode: ClockMode): Cell[] {
  const rs = ringHours(mode);
  const out: Cell[] = [];
  const rowH = QS / 3;
  rs.forEach((hours, ring) => hours.forEach((hour, p) => {
    const q = Math.floor(p / 3);
    const [, y] = quarterOrigin(q);
    const [x, w] = column(q, ring, rs.length);
    out.push({ hour, ring, x, y: y + (p % 3) * rowH, w, h: rowH });
  }));
  return out;
}

export interface SqButton { q: number; ring: number; x: number; y: number; r: number }

/** Quarter buttons: one per column, just outside the grid (above the top quarters, below the bottom ones). */
export function squareButtons(mode: ClockMode): SqButton[] {
  const n = ringHours(mode).length;
  const out: SqButton[] = [];
  for (let q = 0; q < 4; q++) for (let ring = 0; ring < n; ring++) {
    const [x, w] = column(q, ring, n);
    out.push({ q, ring, x: x + w / 2, y: isTop(q) ? M - 28 : SQ_SIZE - M + 28, r: n === 1 ? BTN : ring === 0 ? BTN_OUTER : BTN_DOT });
  }
  return out;
}

export function squareHitTest(x: number, y: number, mode: ClockMode, quarters = false): Hit | null {
  if (!quarters) for (const b of squareButtons(mode)) if (Math.hypot(x - b.x, y - b.y) <= b.r + SLOP) return { kind: 'quarter', start: faceQuarterStart(mode, b.ring, b.q) };
  if (Math.hypot(x - C, y - C) <= MID_R) return { kind: 'centre' };
  for (const c of cells(mode)) if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) {
    if (!quarters) return { kind: 'hour', hour: c.hour, ring: c.ring };
    const p = ringHours(mode)[c.ring].indexOf(c.hour);
    return { kind: 'quarter', start: faceQuarterStart(mode, c.ring, Math.floor(p / 3)) }; // the whole block is the Quarter
  }
  return null;
}

/** Hours `a`..`b` can be one drag: all on one ring (column set), no gap. */
export function squareConnected(mode: ClockMode, a: number, b: number): boolean {
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  return ringHours(mode).some((hs) => { for (let h = lo; h <= hi; h++) if (!hs.includes(h)) return false; return true; });
}

export function renderSquare(day: Parameters<Face['render']>[0], o: FaceOptions & { mode: ClockMode }): string {
  const out: string[] = [];
  const all = cells(o.mode);
  const two = ringHours(o.mode).length > 1;
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SQ_SIZE} ${SQ_SIZE}" class="planner-square" font-family="sans-serif">${HATCH_DEFS}`);
  const n = ringHours(o.mode).length;
  if (o.quarters) for (let q = 0; q < 4; q++) for (let ring = 0; ring < n; ring++) { // Quarter view: one block per Quarter
    const [x, w] = column(q, ring, n);
    const [, y] = quarterOrigin(q);
    const start = faceQuarterStart(o.mode, ring, q);
    const cp = checkpointAt(day, start);
    const done = cp?.done === true;
    out.push(`<rect class="pl-quarter" data-quarter="${start}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(QS)}" rx="6" ${boxFill(quarterTint(day, o.template, start).base)}/>`);
    const cols = quarterColours(day, o.template, start); // the block shows its hours' colours, as the Hours view does
    if (new Set(cols).size > 1) cols.forEach((c, k) => out.push(`<rect class="pl-qpart" x="${f(x + 1.5)}" y="${f(y + 1.5 + (k * (QS - 3)) / 3)}" width="${f(w - 3)}" height="${f((QS - 3) / 3)}" fill="${c}" pointer-events="none"/>`));
    if (done) out.push(`<rect class="pl-done" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(QS)}" rx="6" fill="url(#pl-hatch)" pointer-events="none"/>`);
    const cx = x + w / 2, cy = y + QS / 2;
    const deliv = o.activities === false ? '' : cp?.deliverable ?? '';
    // # shows Q1–Q4, Aa the deliverable; without the label the deliverable gets up to 3 lines
    const num = o.numbers !== false;
    if (num) out.push(`<text x="${f(cx)}" y="${f(cy - (deliv ? 12 : 0))}" font-size="${n === 1 ? 20 : 15}" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="central" pointer-events="none">Q${quarterName(o.mode, start).q}</text>`);
    if (deliv) {
      // as big as it fits: short text large, long text wraps smaller
      const fit = fitText(deliv, w - 24, num ? 2 : 3, n === 1 ? (num ? 22 : 30) : 18, 12, QS - (num ? 60 : 24));
      const lh = fit.size * 1.15;
      const y0 = num ? cy + 14 + fit.size / 2 : cy - ((fit.lines.length - 1) * lh) / 2;
      fit.lines.forEach((l, k) => out.push(`<text class="pl-act" x="${f(cx)}" y="${f(y0 + k * lh)}" font-size="${fit.size}" fill="#fff" text-anchor="middle" dominant-baseline="central" pointer-events="none">${esc(l)}</text>`));
    }
  }
  else for (const c of all) {
    const cat = hourCategory(day, o.template, c.hour);
    const label = o.activities === false ? undefined : hourAt(day, c.hour)?.label;
    const title = `${hh(c.hour)}:00${cat ? ' ' + CATEGORY_NAME[cat] : ''}${label ? ' · ' + label : ''}`;
    out.push(`<rect class="pl-hour" data-hour="${c.hour}" x="${f(c.x)}" y="${f(c.y)}" width="${f(c.w)}" height="${f(c.h)}" ${boxFill(colourOf(cat))}><title>${esc(title)}</title></rect>`);
    if (hourAt(day, c.hour)?.done) out.push(`<rect class="pl-done" x="${f(c.x)}" y="${f(c.y)}" width="${f(c.w)}" height="${f(c.h)}" fill="url(#pl-hatch)" pointer-events="none"/>`); // ticked hour
    const cy = c.y + c.h / 2, op = cat ? 1 : 0.6;
    const num = o.numbers !== false;
    if (num) out.push(`<text class="pl-num" x="${f(c.x + 8)}" y="${f(cy)}" font-size="14" fill="#fff" fill-opacity="${op}" dominant-baseline="central" pointer-events="none">${hh(c.hour)}</text>`);
    if (label) {
      const room = Math.floor((c.w - (num ? 36 : 12)) / 8); // ~8 px per character at 13 px
      const short = [...label].length > room ? [...label].slice(0, Math.max(1, room - 1)).join('') + '…' : label;
      out.push(`<text class="pl-act" x="${f(c.x + (num ? 34 : 8))}" y="${f(cy)}" font-size="13" fill="#fff" dominant-baseline="central" pointer-events="none">${esc(short)}</text>`);
    }
  }
  // selection: an outline on each selected hour
  if (o.sel) for (const c of all) if (c.hour >= o.sel[0] && c.hour <= o.sel[1])
    out.push(`<rect class="pl-sel" x="${f(c.x + 1)}" y="${f(c.y + 1)}" width="${f(c.w - 2)}" height="${f(c.h - 2)}" fill="none" stroke="var(--interactive-accent, #7b6cd9)" stroke-width="3" pointer-events="none"/>`);
  // Quarter buttons
  if (!o.quarters) for (const b of squareButtons(o.mode)) {
    const start = faceQuarterStart(o.mode, b.ring, b.q);
    const done = checkpointAt(day, start)?.done === true;
    out.push(`<g class="pl-qbtn" data-quarter="${b.q}" data-ring="${b.ring}">`);
    out.push(`<circle cx="${f(b.x)}" cy="${f(b.y)}" r="${b.r}" ${boxFill(quarterTint(day, o.template, start).base)}/>`);
    out.push(bandDot(b.x, b.y, b.r, quarterColours(day, o.template, start)));
    if (done) out.push(`<circle class="pl-done" cx="${f(b.x)}" cy="${f(b.y)}" r="${b.r}" fill="url(#pl-hatch)" pointer-events="none"/>`);
    if (b.r >= BTN_OUTER) out.push(`<text x="${f(b.x)}" y="${f(b.y)}" font-size="${b.r >= BTN ? 12 : 10}" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="central" pointer-events="none">Q${quarterName(o.mode, start).q}</text>`);
    out.push('</g>');
  }
  // now: a red line across the current hour's cell
  const now = o.now;
  if (now !== undefined) {
    const c = all.find((x) => x.hour === Math.floor(now));
    if (c) { const y = c.y + (now - Math.floor(now)) * c.h; out.push(`<line class="pl-now" x1="${f(c.x)}" y1="${f(y)}" x2="${f(c.x + c.w)}" y2="${f(y)}" stroke="#e03131" stroke-width="3" pointer-events="none"/>`); }
  }
  // middle: the mode's name (tap = the day view in the list)
  out.push(`<circle class="pl-centre is-button" cx="${C}" cy="${C}" r="${MID_R}" fill="var(--background-primary-alt, #262626)"/>`);
  out.push(centreMark(o.mode, C, C, MID_R, 15));
  out.push('</svg>');
  return out.join('');
}

/** The square as a swappable Face for one clock mode. */
export const squareFace = (mode: ClockMode, quarters = false): Face => ({
  size: SQ_SIZE,
  render: (day, o) => renderSquare(day, { ...o, mode, quarters }),
  hitTest: (x, y) => squareHitTest(x, y, mode, quarters),
  connected: (a, b) => !quarters && squareConnected(mode, a, b),
});
