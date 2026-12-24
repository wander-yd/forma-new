// Day Planner Circle view (the ring Face): a 12-position clock face, position 0 at the top, clockwise.
// Which hour sits at each position comes from the clock mode (clock.ts): am, pm, sun, night → one ring, 4 Checkpoints;
// 24h → inner ring am, outer ring pm, 8 Checkpoints (each line ends an inner and an outer Quarter).
// Four lines at 0/3/6/9 o'clock split the face into the Quarters. Each line ends in a round
// Quarter Checkpoint button for the Quarter that ends there (3 → Q1, 6 → Q2, 9 → Q3, 0 → Q4).
// Hours are solid colours only; grey = nothing set.
// Pure geometry + an SVG string, so it is testable in node and previewable in a browser.

import { Day, checkpointAt, hourAt, hourCategory } from './model';
import { ClockMode, faceQuarterStart, quarterName, ringHours } from './clock';
import { Face, FaceOptions, Hit } from './face';
import { CATEGORY_NAME, NONE_COLOUR, colourOf, emptyStroke, quarterColours, quarterTint } from './colours';
import { HATCH_DEFS, esc, f, fitText, hh } from './svg';
import { centreMark } from './icons';
export type { Hit } from './face';

export const SIZE = 540; // room around the rings for the Quarter buttons and line labels
export const C = SIZE / 2;
export const QBTN_SIZE = 22; // button radius
export const QBTN_DOT = 11; // two rings: the inner ring's Quarter dot, on the gap between the rings
export const QBTN_OUTER = 16; // two rings: the outer ring's Quarter dot, at the line end
const QBTN_SLOP = 6;
const DOT_SLOP = 3;

/** A ring: its radii and the hour at each of its 12 positions. Index 0 is the outermost. */
export interface Ring { r0: number; r1: number; hours: number[] }

export function rings(mode: ClockMode): Ring[] {
  const hs = ringHours(mode);
  return hs.length === 1
    ? [{ r0: 64, r1: 212, hours: hs[0] }]
    : [{ r0: 150, r1: 226, hours: hs[0] }, { r0: 64, r1: 144, hours: hs[1] }]; // 24h: outer = pm, inner = am
}

/** Which ring of `rs` holds hour `h`, and at which position; null if the face does not show it. */
const find = (rs: Ring[], h: number): { g: Ring; i: number; p: number } | null => {
  for (let i = 0; i < rs.length; i++) { const p = rs[i].hours.indexOf(h); if (p >= 0) return { g: rs[i], i, p }; }
  return null;
};

const LINE_COLOUR = '#e8c98a';
const BG_COLOUR = '#07061a'; // deep navy behind the felt pieces
/**
 * A round Quarter button in its hours' colours, cut like a window onto the ring: the dividing lines come from a point
 * towards the clock's centre (face position `pos` 0..3 = Quarter top-right, bottom-right, bottom-left, top-left),
 * along the hour lines' directions, so the hours sit as they do on the ring. One disc when they match.
 */
/** The disc under a Quarter button: the hours' colour when all three match (they are what is shown), else the Quarter's. */
export const dotBase = (cols: string[], quarter: string): string => (cols.length && new Set(cols).size === 1 ? cols[0] : quarter);
/** Fill of a round Quarter button; empty = hollow ring. */
const dotFill = (c: string): string => (c === NONE_COLOUR ? `fill="${BG_COLOUR}" ${emptyStroke(1.5, null)}` : `fill="${c}" stroke="${BG_COLOUR}" stroke-width="2"`);

export function quarterDot(x: number, y: number, r: number, cols: string[], pos: number): string {
  if (new Set(cols).size <= 1) return '';
  const m = angleOf(pos * 3 + 1.5); // the Quarter's middle, seen from the clock's centre
  const vx = x - r * Math.cos(m), vy = y - r * Math.sin(m), L = 8 * r; // from the dot's edge on the centre side: the 3 hours get about a third each
  const cuts = [m - Math.PI / 2, angleOf(pos * 3 + 1), angleOf(pos * 3 + 2), m + Math.PI / 2];
  const id = `pl-qd-${Math.round(x)}-${Math.round(y)}`;
  const parts = cols.map((c, k) => {
    const [a0, a1] = [cuts[k], cuts[k + 1]];
    return `<path d="M${f(vx)} ${f(vy)} L${f(vx + L * Math.cos(a0))} ${f(vy + L * Math.sin(a0))} L${f(vx + L * Math.cos(a1))} ${f(vy + L * Math.sin(a1))} Z" fill="${c === NONE_COLOUR ? BG_COLOUR : c}"/>`;
  }).join('');
  return `<clipPath id="${id}"><circle cx="${f(x)}" cy="${f(y)}" r="${r - 1}"/></clipPath><g class="pl-qpart" clip-path="url(#${id})" pointer-events="none">${parts}</g>`;
}

/** Angle (radians) of a clock position 0..12; 0 at the top, clockwise. */
export const angleOf = (p: number): number => (p / 12) * 2 * Math.PI - Math.PI / 2;

export const polar = (r: number, a: number): [number, number] => [C + r * Math.cos(a), C + r * Math.sin(a)];


/** Closed ring-segment path between radii r0<r1 and clock positions p0<p1 (0..12). */
export function ringPath(r0: number, r1: number, p0: number, p1: number): string {
  if (p1 - p0 >= 12) p1 = p0 + 11.995; // a full ring would be a zero-length arc
  const a0 = angleOf(p0), a1 = angleOf(p1);
  const large = p1 - p0 > 6 ? 1 : 0;
  const [x0, y0] = polar(r1, a0), [x1, y1] = polar(r1, a1);
  const [x2, y2] = polar(r0, a1), [x3, y3] = polar(r0, a0);
  return `M${f(x0)} ${f(y0)}A${r1} ${r1} 0 ${large} 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${r0} ${r0} 0 ${large} 0 ${f(x3)} ${f(y3)}Z`;
}

/** How far each position's piece reaches (share of its ring's depth): fixed, for looks only. Index = clock position. */
export const PIECE_LEN: number[][] = [[0.78, 0.6, 0.93, 0.68, 1, 0.73, 0.83, 0.63, 0.9, 0.7, 0.98, 0.58], [0.85, 0.65, 0.97, 0.71, 0.94, 0.62, 0.9, 0.74, 1, 0.68, 0.87, 0.77]];
const PIECE_GAP = 4; // px between neighbouring pieces
const ROUND = 14; // corner rounding: pieces are inset by half of it and drawn with a round stroke this wide
/** One felt piece: ring segment p0..p1 with an even gap at each side; drawn with a round stroke of its fill for soft corners. */
export function piecePath(r0: number, r1: number, p0: number, p1: number): string {
  const a0 = angleOf(p0), a1 = angleOf(p1), g0 = (PIECE_GAP + ROUND / 2) / r0, g1 = (PIECE_GAP + ROUND / 2) / r1;
  const large = p1 - p0 > 6 ? 1 : 0;
  const [x0, y0] = polar(r1, a0 + g1), [x1, y1] = polar(r1, a1 - g1);
  const [x2, y2] = polar(r0, a1 - g0), [x3, y3] = polar(r0, a0 + g0);
  return `M${f(x0)} ${f(y0)}A${r1} ${r1} 0 ${large} 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${r0} ${r0} 0 ${large} 0 ${f(x3)} ${f(y3)}Z`;
}
/** A ring's piece for position p: inset for the round stroke, its length from PIECE_LEN. */
/**
 * The outline a piece shows on screen: `piecePath` grown by `d` on every side with round corners of radius `d`
 * (what the round stroke `ROUND` = 2d paints), as one path, so it can carry a dashed line.
 */
export function roundedPiecePath(r0: number, r1: number, p0: number, p1: number, d = ROUND / 2): string {
  const a0 = angleOf(p0), a1 = angleOf(p1), g0 = (PIECE_GAP + d) / r0, g1 = (PIECE_GAP + d) / r1;
  const large = p1 - p0 > 6 ? 1 : 0;
  const v = [polar(r1, a0 + g1), polar(r1, a1 - g1), polar(r0, a1 - g0), polar(r0, a0 + g0)];
  /** Outward unit normal of the side from p to q (`sign` +1: the side after the outer arc, -1: the one before it). */
  const normal = (p: [number, number], q: [number, number], sign: number): [number, number] => {
    const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy);
    return [(-dy / l) * sign, (dx / l) * sign];
  };
  const n12 = normal(v[1], v[2], -1), n30 = normal(v[3], v[0], -1);
  const add = (p: [number, number], n: [number, number]): string => `${f(p[0] + n[0] * d)} ${f(p[1] + n[1] * d)}`;
  const corner = (to: string) => `A${d} ${d} 0 0 1 ${to}`;
  const o0 = polar(r1 + d, a0 + g1), o1 = polar(r1 + d, a1 - g1), i2 = polar(r0 - d, a1 - g0), i3 = polar(r0 - d, a0 + g0);
  return `M${f(o0[0])} ${f(o0[1])}A${r1 + d} ${r1 + d} 0 ${large} 1 ${f(o1[0])} ${f(o1[1])}`
    + corner(add(v[1], n12)) + `L${add(v[2], n12)}` + corner(`${f(i2[0])} ${f(i2[1])}`)
    + `A${r0 - d} ${r0 - d} 0 ${large} 0 ${f(i3[0])} ${f(i3[1])}`
    + corner(add(v[3], n30)) + `L${add(v[0], n30)}` + corner(`${f(o0[0])} ${f(o0[1])}`) + 'Z';
}

/** The on-screen outline of a piece (see `roundedPiecePath`), for the same arguments as `pieceOf`. */
const roundedPieceOf = (rs: Ring[], ring: number, p0: number, p1: number, full = false): string => {
  const g = rs[ring], len = full ? 1 : PIECE_LEN[rs.length === 1 ? 0 : ring][p0 % 12];
  return roundedPiecePath(g.r0 + ROUND / 2, g.r0 + (g.r1 - g.r0) * len - ROUND / 2, p0, p1);
};

const pieceOf = (rs: Ring[], ring: number, p0: number, p1: number, full = false): string => {
  const g = rs[ring], len = full ? 1 : PIECE_LEN[rs.length === 1 ? 0 : ring][p0 % 12];
  return piecePath(g.r0 + ROUND / 2, g.r0 + (g.r1 - g.r0) * len - ROUND / 2, p0, p1);
};
const SOFT = `stroke-width="${ROUND}" stroke-linejoin="round"`;
/** A soft piece: `attrs` go on the tappable shape. Empty = hollow: background inside a dashed line along `outline` (its on-screen edge). */
function soft(attrs: string, d: string, c: string, inner = '', outline = d): string {
  if (c !== NONE_COLOUR) return `<path ${attrs} d="${d}" fill="${c}" stroke="${c}" ${SOFT}>${inner}</path>`;
  return `<path ${attrs} d="${outline}" fill="${BG_COLOUR}" ${emptyStroke()}>${inner}</path>`;
}
/** The felt look, as the filter [id] of one SVG. */
export const feltDefs = (id: string): string => `<defs><filter id="${id}" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="2" seed="3" result="n"/><feColorMatrix in="n" type="saturate" values="0" result="g"/><feComposite in="g" in2="SourceGraphic" operator="in" result="gm"/><feBlend in="SourceGraphic" in2="gm" mode="multiply" result="t"/><feDropShadow in="t" dx="0" dy="3" stdDeviation="3" flood-color="#000" flood-opacity=".6"/></filter></defs>`;

/** Quarter start ending at line position `p` (0/3/6/9) on ring `ring` of `mode`. */
export const quarterEndingAt = (p: number, mode: ClockMode, ring = 0): number => faceQuarterStart(mode, ring, ((p + 9) % 12) / 3);

/** Clock position of the line where Quarter `q` (0..3 = Q1..Q4) ends: Q1 → 3, Q2 → 6, Q3 → 9, Q4 → 0. */
export const lineOf = (q: number): number => ((q + 1) * 3) % 12;

/** Centre of the Quarter Checkpoint button for Quarter `q`, at the end of its line. */
export const quarterButton = (q: number, mode: ClockMode = 'am'): [number, number] => { const b = quarterButtons(rings(mode)).find((x) => x.q === q && x.ring === 0)!; return [b.x, b.y]; };

/** How long hour `h`'s piece is on the face of `mode` (share of its ring's depth); 1 if the face does not show it. */
export const hourPieceLen = (mode: ClockMode, h: number): number => {
  const rs = rings(mode), at = find(rs, h);
  return at ? PIECE_LEN[rs.length === 1 ? 0 : at.i][at.p] : 1;
};

/** Where the longer of the two pieces beside line `lp` ends on ring 0: the Quarter dot's centre sits on that corner. */
export const lineEnd = (rs: Ring[], lp: number, ring = 0): number => {
  const g = rs[ring], L = PIECE_LEN[rs.length === 1 ? 0 : ring];
  return g.r0 + (g.r1 - g.r0) * Math.max(L[lp % 12], L[(lp + 11) % 12]);
};

/** A Quarter button: one per line on one ring; on two rings two dots per line, one at each ring's end. */
export interface QButton { q: number; ring: number; x: number; y: number; r: number; slop: number }

export function quarterButtons(rs: Ring[]): QButton[] {
  const out: QButton[] = [];
  for (let q = 0; q < 4; q++) {
    const a = angleOf(lineOf(q));
    if (rs.length === 1) { const [x, y] = polar(lineEnd(rs, lineOf(q)), a); out.push({ q, ring: 0, x, y, r: QBTN_SIZE, slop: QBTN_SLOP }); continue; }
    const [ox, oy] = polar(lineEnd(rs, lineOf(q)), a);
    const [ix, iy] = polar(lineEnd(rs, lineOf(q), 1), a);
    out.push({ q, ring: 0, x: ox, y: oy, r: QBTN_OUTER, slop: QBTN_SLOP }, { q, ring: 1, x: ix, y: iy, r: QBTN_DOT, slop: DOT_SLOP });
  }
  return out;
}

/** What is under a point in SVG coordinates. Quarter buttons first: an inner dot sits over the slot corners. */
export function hitTest(x: number, y: number, mode: ClockMode, quarters = false): Hit | null {
  const rs = rings(mode);
  if (!quarters) for (const b of quarterButtons(rs)) {
    if (Math.hypot(x - b.x, y - b.y) <= b.r + b.slop) return { kind: 'quarter', start: faceQuarterStart(mode, b.ring, b.q) };
  }
  const dx = x - C, dy = y - C, r = Math.hypot(dx, dy);
  if (r <= centreR(rs)) return { kind: 'centre' };
  let p = ((Math.atan2(dy, dx) + Math.PI / 2) / (2 * Math.PI)) * 12; // clock position 0..12
  p = ((p % 12) + 12) % 12;
  for (let i = 0; i < rs.length; i++) {
    const g = rs[i];
    if (r < g.r0 || r > g.r1) continue;
    if (quarters) return { kind: 'quarter', start: faceQuarterStart(mode, i, Math.floor(p / 3) % 4) }; // the whole piece is the Quarter
    return { kind: 'hour', hour: g.hours[Math.floor(p) % 12], ring: i };
  }
  return null;
}

/** Radius of the centre disc (the clock-mode toggle). */
const centreR = (rs: Ring[]) => Math.min(...rs.map((g) => g.r0)) - 8;

/** Hours `a`..`b` can be one drag: every hour between them is on the same ring (night cannot cross midnight). */
export function connected(mode: ClockMode, a: number, b: number): boolean {
  const rs = rings(mode);
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  const ring = find(rs, lo)?.g;
  if (!ring) return false;
  for (let h = lo; h <= hi; h++) if (!ring.hours.includes(h)) return false;
  return true;
}


export interface CircleOptions extends FaceOptions { mode: ClockMode }


/** The Circle as an SVG string. */
export function renderCircle(day: Day, o: CircleOptions): string {
  const rs = rings(o.mode);
  const inner = Math.min(...rs.map((g) => g.r0));
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" class="planner-circle" font-family="sans-serif">${HATCH_DEFS}${feltDefs('pl-felt')}`);
  out.push(`<rect class="pl-bg" width="${SIZE}" height="${SIZE}" rx="16" fill="${BG_COLOUR}"/>`);
  out.push('<g class="pl-pieces" filter="url(#pl-felt)">');

  if (o.quarters) rs.forEach((g, ring) => { // Quarter view: one piece per Quarter, painted hours as stripes on its outer edge
    const one = rs.length === 1;
    for (let q = 0; q < 4; q++) {
      const start = faceQuarterStart(o.mode, ring, q);
      const cp = checkpointAt(day, start);
      const done = cp?.done === true;
      const qc = quarterTint(day, o.template, start).base;
      out.push(soft(`class="pl-quarter" data-quarter="${start}"`, pieceOf(rs, ring, q * 3, q * 3 + 3, true), qc, '', roundedPieceOf(rs, ring, q * 3, q * 3 + 3, true)));
      const cols = quarterColours(day, o.template, start); // the piece shows its hours' colours, as the Hours view does
      if (new Set(cols).size > 1) cols.forEach((c, k) => out.push(soft('class="pl-qpart" pointer-events="none"', pieceOf(rs, ring, q * 3 + k, q * 3 + k + 1, true), c, '', roundedPieceOf(rs, ring, q * 3 + k, q * 3 + k + 1, true))));
      if (done) out.push(`<path class="pl-done" d="${pieceOf(rs, ring, q * 3, q * 3 + 3, true)}" fill="url(#pl-hatch)" pointer-events="none"/>`);
      const a = angleOf(q * 3 + 1.5), mid = (g.r0 + g.r1) / 2;
      const deliv = o.activities === false ? '' : cp?.deliverable ?? '';
      // # shows Q1–Q4, Aa the deliverable; without the label the deliverable gets the room
      const num = o.numbers !== false;
      const txt = (x: number, y: number, size: number, s: string, cls = '', bold = false) =>
        out.push(`<text${cls ? ` class="${cls}"` : ''} x="${f(x)}" y="${f(y)}" font-size="${size}"${bold ? ' font-weight="700"' : ''} fill="#fff" text-anchor="middle" dominant-baseline="central" pointer-events="none">${esc(s)}</text>`);
      if (num) { const [x, y] = polar(mid + (deliv && one ? 12 : 0), a); txt(x, y, one ? 18 : 13, `Q${quarterName(o.mode, start).q}`, '', true); }
      if (deliv && one) { // as big as it fits: short text large, long text wraps smaller
        const fit = num ? fitText(deliv, 110, 1, 20, 13) : fitText(deliv, 110, 2, 26, 13, 70);
        const [cx, cy] = polar(num ? mid - 18 : mid, a);
        fit.lines.forEach((l, k) => txt(cx, cy + (k - (fit.lines.length - 1) / 2) * fit.size * 1.15, fit.size, l, 'pl-act'));
      } else if (deliv && num) { const [dx, dy] = polar(g.r1 - 14, a); out.push(`<circle class="pl-act" cx="${f(dx)}" cy="${f(dy)}" r="3" fill="#fff" pointer-events="none"/>`); }
      else if (deliv) { const [x, y] = polar(mid, a); const fit = fitText(deliv, 80, 1, 16, 11); txt(x, y, fit.size, fit.lines[0], 'pl-act'); }
    }
  });
  else rs.forEach((g, ring) => {
    const mid = (g.r0 + g.r1) / 2;
    const big = g.r1 - g.r0 > 80; // single ring: room for a bigger number
    for (let p = 0; p < 12; p++) {
      const h = g.hours[p];
      const cat = hourCategory(day, o.template, h);
      const label = o.activities === false ? undefined : hourAt(day, h)?.label;
      const title = `${hh(h)}:00${cat ? ' ' + CATEGORY_NAME[cat] : ''}${label ? ' · ' + label : ''}`;
      const hc = colourOf(cat), d = pieceOf(rs, ring, p, p + 1), edge = roundedPieceOf(rs, ring, p, p + 1);
      out.push(soft(`class="pl-hour" data-hour="${h}"`, d, hc, `<title>${esc(title)}</title>`, edge));
      if (hourAt(day, h)?.done) out.push(`<path class="pl-done" d="${d}" fill="url(#pl-hatch)" pointer-events="none"/>`); // ticked hour
      const a = angleOf(p + 0.5);
      const op = cat ? 1 : 0.6;
      const num = o.numbers !== false;
      if (label && big) { // single ring: the number outside, the activity (short) inside
        const [x, y] = polar(150, a), [lx, ly] = polar(106, a);
        const short = [...label].length > 6 ? [...label].slice(0, 5).join('') + '…' : label;
        if (num) out.push(`<text class="pl-num" x="${f(x)}" y="${f(y)}" font-size="14" fill="#fff" fill-opacity="${op}" text-anchor="middle" dominant-baseline="central" pointer-events="none">${hh(h)}</text>`);
        out.push(`<text class="pl-act" x="${f(lx)}" y="${f(ly)}" font-size="13" fill="#fff" text-anchor="middle" dominant-baseline="central" pointer-events="none">${esc(short)}</text>`);
      } else {
        const [x, y] = polar(mid, a);
        if (num) out.push(`<text class="pl-num" x="${f(x)}" y="${f(y)}" font-size="${big ? 16 : 13}" fill="#fff" fill-opacity="${op}" text-anchor="middle" dominant-baseline="central" pointer-events="none">${hh(h)}</text>`);
        if (label) { const [dx, dy] = polar(g.r0 + (g.r1 - g.r0) * PIECE_LEN[rs.length === 1 ? 0 : ring][p] - 10, a); out.push(`<circle class="pl-act" cx="${f(dx)}" cy="${f(dy)}" r="3" fill="#fff" pointer-events="none"/>`); }
      }
    }
  });
  out.push('</g>');

  // selection overlay while dragging a range (always within one ring)
  const sel = o.sel;
  if (sel) {
    const at = find(rs, sel[0]);
    if (at) out.push(`<path class="pl-sel" d="${ringPath(at.g.r0 - 3, at.g.r1 + 3, at.p, at.p + sel[1] - sel[0] + 1)}" fill="none" stroke="var(--forma-interactive-accent)" stroke-width="3" pointer-events="none"/>`);
  }

  // the 4 Quarter lines with their labels (lines are not tappable: the button at the end is)
  for (const lp of [0, 3, 6, 9]) {
    const a = angleOf(lp);
    const dotR = lineEnd(rs, lp), btnR = rs.length === 1 ? QBTN_SIZE : QBTN_OUTER;
    const [x0, y0] = polar(inner - 4, a), [x1, y1] = polar(dotR, a);
    out.push(`<line class="pl-line" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}" stroke="${LINE_COLOUR}" stroke-width="2" pointer-events="none"/>`);
    const side = lp === 3 || lp === 9;
    const [tx, ty] = polar(dotR + btnR + (side ? 4 : 12), a); // just outside the dot, along its line
    const anchor = lp === 3 ? 'start' : lp === 9 ? 'end' : 'middle'; // side labels grow away from the dot, so they stay inside the face
    out.push(`<text x="${f(tx)}" y="${f(ty)}" font-size="13" fill="var(--forma-text-muted)" text-anchor="${anchor}" dominant-baseline="central" pointer-events="none">${hh(rs[0].hours[lp])}</text>`);
    if (rs.length > 1) { // 24h: the inner ring's hour just outside its own dot, on the line in the gap between two outer pieces
      const [ix, iy] = polar(lineEnd(rs, lp, 1) + QBTN_DOT + 9, a);
      out.push(`<text class="pl-inner-label" x="${f(ix)}" y="${f(iy)}" font-size="11" font-weight="600" fill="var(--forma-text-muted)" stroke="${BG_COLOUR}" stroke-width="4" paint-order="stroke" text-anchor="middle" dominant-baseline="central" pointer-events="none">${hh(rs[1].hours[lp])}</text>`);
    }
  }

  // Quarter Checkpoint buttons: one ring = a disc at each line end with Q1..Q4; two rings = a dot at the end of each
  // ring (inner dot on the gap between the rings, outer dot at the line end). Done deliverable = blue rim.
  if (!o.quarters) for (const b of quarterButtons(rs)) {
    const start = faceQuarterStart(o.mode, b.ring, b.q);
    const done = checkpointAt(day, start)?.done === true;
    out.push(`<g class="pl-qbtn" data-quarter="${b.q}" data-ring="${b.ring}">`);
    out.push(`<circle cx="${f(b.x)}" cy="${f(b.y)}" r="${b.r}" ${dotFill(quarterTint(day, o.template, start).base)}/>`);
    out.push(quarterDot(b.x, b.y, b.r, quarterColours(day, o.template, start), b.q));
    if (done) out.push(`<circle class="pl-done" cx="${f(b.x)}" cy="${f(b.y)}" r="${b.r}" fill="url(#pl-hatch)" pointer-events="none"/>`);
    if (b.r >= QBTN_OUTER) out.push(`<text x="${f(b.x)}" y="${f(b.y)}" font-size="${b.r >= QBTN_SIZE ? 12 : 10}" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="central" pointer-events="none">Q${quarterName(o.mode, start).q}</text>`);
    out.push('</g>');
  }

  // now hand, on the ring that holds the current hour
  const now = o.now;
  if (now !== undefined) {
    const at = find(rs, Math.floor(now));
    if (at) {
      const a = angleOf(at.p + (now - Math.floor(now)));
      const [x0, y0] = polar(at.g.r0 - 6, a), [x1, y1] = polar(at.g.r1 + 6, a);
      out.push(`<line class="pl-now" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}" stroke="#e03131" stroke-width="3" stroke-linecap="round" pointer-events="none"/>`);
    }
  }

  // centre
  // the centre: just the clock's name (tap = the day view in the list)
  out.push(`<circle class="pl-centre is-button" cx="${C}" cy="${C}" r="${centreR(rs)}" fill="#0c0c10" filter="url(#pl-felt)"/>`);
  out.push(centreMark(o.mode, C, C, centreR(rs), 26));
  out.push('</svg>');
  return out.join('');
}

/** The ring as a swappable Face for one clock mode. */
export const ringFace = (mode: ClockMode, quarters = false): Face => ({
  size: SIZE,
  render: (day, o) => renderCircle(day, { ...o, mode, quarters }),
  hitTest: (x, y) => hitTest(x, y, mode, quarters),
  connected: (a, b) => !quarters && connected(mode, a, b),
});
