// The wheel of a time level (docs/design/planner-levels.md §4.1, step B3w): the second look of a year, a quarter, a month
// or a week, in the style of the Daywheel (circle.ts). It has a piece for each part of the period, clockwise from the top:
// a year its 12 months with the 4 quarters at the ends of the lines, a quarter 3 months, a month its 4 or 5 weeks, a week
// 7 days. The colour is the quarter's, on every level; a piece with nothing in it is pale. What stands beside it (the same
// cards as the columns) is levelscreen.ts. Pure geometry and an SVG string; only calculates.
//
// Every piece, quarter and the middle carry data-col (the period a card let go there goes to) and, where a click goes in,
// data-go. The whole slice takes the press, not only the piece drawn in it.

import { type Span, childrenOf, daysLabel, daysOf, holds, levelOf, parentOf, pathLabel, periodLabel, spanOf, whenOf } from '../when';
import { daysBetween, monthShort } from '../core/days';
import type { LevelCard, LevelColumn } from './levels';
import { C, PIECE_LEN, QBTN_SIZE, angleOf, feltDefs, piecePath, polar, quarterButtons, ringPath, rings } from './circle';
import { GOOGLE_COLOURS, shown } from './colours';
import { esc, f } from './svg';

/** A piece of the wheel, or one of the four quarters round a year's. */
export interface WheelCell {
  key: string;
  /** The word in it, and the smaller ones under it. */
  name: string;
  sub: string;
  /** How many cards stand there, the pale copies of longer days too (as over a column). */
  count: number;
  current: boolean;
}

/** The colours of Q1 to Q4: the soft ones of the Daywheel's palette, toned down as they are there. */
const QUARTER_COLOURS = ['Lavender', 'Sage', 'Banana', 'Flamingo'].map((n) => shown(GOOGLE_COLOURS.find((c) => c.name === n)!.hex));

/** The quarter that period [key] is in, or is (0 to 3). Not for a year. */
function quarterOf(key: string): number {
  let at = key;
  while (levelOf(at) !== 'quarter') at = parentOf(at)!;
  return +at.slice(-1) - 1;
}

/** The days of a card on a year's page, when they say a month; null for some time in a quarter. */
function monthsOf(card: LevelCard): Span | null {
  const when = whenOf(card.card.topic);
  return when && !('in' in when && levelOf(when.in) === 'quarter') ? daysOf(when) : null;
}

/** The pieces of the page of [columns] (levels.ts), in order; of a year, its months. */
export function wheelCells(columns: readonly LevelColumn[], today: string): WheelCell[] {
  const parts = columns.filter((c) => !c.any);
  const current = (key: string): boolean => holds(spanOf(key), { start: today, end: today });
  if (parts.length === 0 || levelOf(parts[0].key) !== 'quarter') return parts.map((c) => ({ key: c.key, name: c.name, sub: c.sub, count: c.cards.length, current: c.current }));
  // (Each card once: it stands in the first of its quarters, the others have a pale copy.)
  const days = parts.flatMap((c) => c.cards.filter((k) => !k.shadow).map(monthsOf)).filter((d) => d !== null);
  return parts.flatMap((c) => childrenOf(c.key)).map((key) => {
    const { start, end } = spanOf(key);
    return { key, name: monthShort(+key.slice(5)), sub: '', count: days.filter((d) => d.start <= end && d.end >= start).length, current: current(key) };
  });
}

const R0 = 64, YEAR_R1 = 212, R1 = 244;
/** The round stroke that softens the corners of a piece (as circle.ts has it). */
const SOFT = 14;
/** The room round the rings: a year's quarters stick out of them. */
const ROOM = 14;
const LINE_COLOUR = '#e8c98a';
/** Nothing stands there: the colour stays to be seen. */
const PALE = 0.34;
const FELT = 'fpw-felt';

const text = (x: number, y: number, size: number, s: string, more = ''): string =>
  `<text x="${f(x)}" y="${f(y)}" font-size="${size}" fill="#fff" text-anchor="middle" dominant-baseline="central" pointer-events="none"${more}>${esc(s)}</text>`;
/** What the mouse says over a piece: "August · 2 – 29 Aug · 3 cards". */
const tip = (c: { key: string; count: number }): string => {
  const name = pathLabel(c.key), days = daysLabel(c.key);
  return `<title>${esc([name, ...(levelOf(c.key) === 'day' || days === name ? [] : [days]), ...(c.count ? [`${c.count} card${c.count === 1 ? '' : 's'}`] : [])].join(' · '))}</title>`;
};
/** The number of cards, in a round mark at ([x], [y]). */
const badge = (x: number, y: number, n: number): string => {
  const w = 12 + String(n).length * 8;
  return `<rect x="${f(x - w / 2)}" y="${f(y - 10)}" width="${w}" height="20" rx="10" fill="#000" fill-opacity=".34" pointer-events="none"/>${text(x, y, 13, String(n), ' class="fpw-count"')}`;
};

/** The wheel of period [page] with the cards of [columns], as an SVG string. */
export function renderLevelWheel(page: string, columns: readonly LevelColumn[], today: string): string {
  const cells = wheelCells(columns, today), n = cells.length, wide = 12 / n;
  const year = levelOf(page) === 'year';
  const r1 = year ? YEAR_R1 : R1;
  const reach = (year ? YEAR_R1 + QBTN_SIZE / 2 : R1) + ROOM; // (the longest pieces are not beside a quarter)
  const out: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(C - reach)} ${f(C - reach)} ${f(reach * 2)} ${f(reach * 2)}" class="fpw-wheel" font-family="sans-serif">${feltDefs(FELT)}`];

  // The pieces, under everything that takes a press.
  out.push(`<g filter="url(#${FELT})" pointer-events="none">`);
  const ends = cells.map((_, i) => (year ? R0 + (r1 - R0) * PIECE_LEN[0][i] : r1));
  cells.forEach((c, i) => {
    const colour = QUARTER_COLOURS[quarterOf(c.key)];
    out.push(`<path class="fpw-piece" d="${piecePath(R0 + SOFT / 2, ends[i] - SOFT / 2, i * wide, (i + 1) * wide)}" fill="${colour}" stroke="${colour}" stroke-width="${SOFT}" stroke-linejoin="round"${c.count ? '' : ` opacity="${PALE}"`}/>`);
  });
  out.push('</g>');

  // The hand points at today, under the words.
  const now = cells.findIndex((c) => c.current);
  if (now >= 0) {
    const { start, end } = spanOf(cells[now].key);
    const a = angleOf((now + (daysBetween(start, today) + 0.5) / (daysBetween(start, end) + 1)) * wide);
    const [x0, y0] = polar(R0 - 6, a), [x1, y1] = polar(r1 + 6, a);
    out.push(`<line class="fpw-now" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}" stroke="#e03131" stroke-width="3" stroke-linecap="round" pointer-events="none"/>`);
  }

  // The slices with their words.
  cells.forEach((c, i) => {
    const a = angleOf((i + 0.5) * wide);
    const at = (r: number): [number, number] => polar(r, a);
    out.push(`<g class="fpw-cell" data-col="${c.key}" data-go="${c.key}"${c.current ? ' data-current=""' : ''}>${tip(c)}<path class="fpw-hit" d="${ringPath(R0 - 6, r1 + 2, i * wide, (i + 1) * wide)}"/>`);
    // A short month has its number nearer the middle, so that both stay on the piece.
    const [x, y] = at(year ? (R0 + ends[i]) / 2 + 14 : 172);
    if (year) {
      out.push(text(x, y, 17, c.name, ' class="fpw-name"'));
      if (c.count) out.push(badge(...at((R0 + ends[i]) / 2 - 20), c.count));
    } else {
      out.push(text(x, y - (c.sub ? 9 : 0), 20, c.name, ' class="fpw-name" font-weight="600"'));
      if (c.sub) out.push(text(x, y + 12, 14, c.sub, ' fill-opacity=".85"'));
      if (c.count) out.push(badge(...at(104), c.count));
    }
    out.push('</g>');
  });

  // A year: the lines between its quarters, each with the quarter that ends there.
  if (year) {
    for (const b of quarterButtons(rings('am'))) {
      const c = columns.find((k) => k.key === `${page}-Q${b.q + 1}`);
      if (!c) continue;
      const [x0, y0] = polar(R0 - 4, angleOf(((b.q + 1) * 3) % 12));
      out.push(`<line x1="${f(x0)}" y1="${f(y0)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke="${LINE_COLOUR}" stroke-width="2" pointer-events="none"/>`);
      const count = c.cards.length;
      out.push(`<g class="fpw-cell fpw-quarter" data-col="${c.key}" data-go="${c.key}"${c.current ? ' data-current=""' : ''}>${tip({ key: c.key, count })}`
        + `<circle cx="${f(b.x)}" cy="${f(b.y)}" r="${QBTN_SIZE + 2}" fill="#07061a"/>`
        + `<circle cx="${f(b.x)}" cy="${f(b.y)}" r="${QBTN_SIZE}" fill="${QUARTER_COLOURS[b.q]}"${count ? '' : ` opacity="${PALE}"`}/>`
        + `<circle class="fpw-hit" cx="${f(b.x)}" cy="${f(b.y)}" r="${QBTN_SIZE + 2}"/>${text(b.x, b.y, 14, c.name, ' font-weight="700"')}</g>`);
    }
  }

  // The middle: some time in the whole of it.
  const any = columns.find((c) => c.any);
  out.push(`<g class="fpw-middle" data-col="${page}"><title>${esc(any?.name ?? periodLabel(page))}</title><circle class="fpw-hit" cx="${C}" cy="${C}" r="${R0 - 8}"/>`
    + `${text(C, C, 22, periodLabel(page), ' font-weight="700"')}</g></svg>`);
  return out.join('');
}
