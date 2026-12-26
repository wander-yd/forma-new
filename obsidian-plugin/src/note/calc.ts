// What a table's formula cells come to (design tables-and-excel.md section 3). Only calculates.
//
// A formula looks only up or left, so one pass, top to bottom and left to right, has every value before it is used.
// Rules that keep it from being quietly wrong:
// - the header row is not added up by "above";
// - a total is not added again (an "above" skips the "above" formulas over it, a "left" the "left" ones before it);
// - cells with words or dates are skipped and counted as skipped, empty ones are just empty;
// - two units (RM and $), or percents among other numbers, a division by zero, or an answer built on a "#?" is "#?".

import type { Run } from './markdown';
import { Formula, parseFormula } from './syntax/formula';
import { CellNumber, readNumber } from './tablenumber';

export const CALC_ERROR = '#?';

export interface CellResult {
  /** What the cell says now. */
  text: string;
  /** For the five words: the numbers that went in, and the cells with something else in them. */
  counted: number;
  skipped: number;
}

/** A cell's words, as a formula reads them. */
export const runsText = (runs: readonly Run[]): string => runs.map((r) => r.text).join('');

/** [runs] saying [text]: as they were when they already do, else one run dressed like the first (a bold total stays bold). */
export const withResult = (runs: Run[], text: string): Run[] => (runsText(runs) === text ? runs : [{ ...runs[0], text }]);

/**
 * May a formula write over [words]? Only over nothing, an earlier answer or a number: words someone typed there (in
 * Obsidian, say) are theirs, and the cell is then no formula any more.
 */
const isAnswer = (words: string): boolean => {
  const s = words.trim();
  return s === '' || s === CALC_ERROR || readNumber(s) !== null;
};

const grouped = (digits: string): string => {
  const [whole, part] = digits.split('.');
  const out = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  return part === undefined ? out : `${out}.${part}`;
};

/** [scaled] / 10^[decimals], written like [like] (its unit, where the unit and the minus stand). */
function write(scaled: number, decimals: number, like: Pick<CellNumber, 'unit' | 'before' | 'space' | 'percent' | 'signInside'>, commas: boolean): string {
  const raw = String(Math.abs(scaled)).padStart(decimals + 1, '0');
  const plain = decimals ? `${raw.slice(0, -decimals)}.${raw.slice(-decimals)}` : raw;
  const digits = commas ? grouped(plain) : plain;
  const sign = scaled < 0 ? '-' : '';
  if (like.percent) return `${sign}${digits}%`;
  if (!like.unit) return `${sign}${digits}`;
  if (!like.before) return `${sign}${digits}${like.space}${like.unit}`;
  return like.signInside ? `${like.unit}${like.space}${sign}${digits}` : `${sign}${like.unit}${like.space}${digits}`;
}

const BARE = { unit: '', before: false, space: '', percent: false, signInside: false };

/** ￥ and ¥ are one unit, rm is RM. */
const unitKey = (unit: string): string => unit.toUpperCase().replace('￥', '¥');

/** sum, avg, min or max of [numbers], written like them; "#?" when they cannot go together. */
function total(fn: 'sum' | 'avg' | 'min' | 'max', numbers: CellNumber[]): string {
  if (numbers.length === 0) return fn === 'sum' ? '0' : CALC_ERROR;
  if (new Set(numbers.map((n) => unitKey(n.unit)).filter(Boolean)).size > 1) return CALC_ERROR;
  const percent = numbers[0].percent;
  if (numbers.some((n) => n.percent !== percent || (percent && n.unit))) return CALC_ERROR;
  // Added up as whole numbers of the smallest decimal there is, so 0.1 + 0.2 is 0.3.
  let decimals = Math.max(...numbers.map((n) => n.digits.split('.')[1]?.length ?? 0));
  const scaled = numbers.map((n) => {
    const [whole, part = ''] = n.digits.split('.');
    return (n.negative ? -1 : 1) * Number(whole + part.padEnd(decimals, '0'));
  });
  const sum = scaled.reduce((a, b) => a + b, 0);
  if (![sum, ...scaled].every((v) => Number.isSafeInteger(v))) return CALC_ERROR;
  let answer = fn === 'min' ? Math.min(...scaled) : fn === 'max' ? Math.max(...scaled) : sum;
  if (fn === 'avg') {
    // At most two decimals, halves away from zero; no more than were written unless the average needs them.
    const written = Math.min(decimals, 2);
    const top = Math.abs(sum) * 100, bottom = numbers.length * 10 ** decimals;
    if (!Number.isSafeInteger(2 * top + bottom)) return CALC_ERROR;
    answer = (sum < 0 ? -1 : 1) * Math.floor((2 * top + bottom) / (2 * bottom));
    for (decimals = 2; decimals > written && answer % 10 === 0; decimals--) answer /= 10;
  }
  const like = numbers.find((n) => n.unit) ?? numbers[0];
  return write(answer, decimals, { ...like, signInside: numbers.some((n) => n.signInside) }, numbers.some((n) => n.commas));
}

/** Plain arithmetic's answer: at most four decimals. */
function arithmeticText(value: number, commas: boolean): string {
  let scaled = Math.round(value * 1e4), decimals = 4;
  if (!Number.isSafeInteger(scaled)) return CALC_ERROR;
  while (decimals > 0 && scaled % 10 === 0) { scaled /= 10; decimals--; }
  return write(scaled || 0, decimals, BARE, commas);
}

/**
 * [words]: a table's cells, rows of the header first. [formulas]: each cell's formula marker, or null. The answer for
 * every cell that has one and may be written over; null for every other cell.
 */
export function calcTable(words: readonly (readonly string[])[], formulas: readonly (readonly (string | null)[])[]): (CellResult | null)[][] {
  const parsed: (Formula | null)[][] = words.map((row, r) => row.map((w, c) => {
    const f = formulas[r]?.[c];
    return f && isAnswer(w) ? parseFormula(f) : null;
  }));
  const out: (CellResult | null)[][] = words.map((row) => row.map(() => null));
  const now = (r: number, c: number): string => (out[r][c]?.text ?? words[r][c] ?? '').trim();
  words.forEach((row, r) => row.forEach((_, c) => {
    const f = parsed[r][c];
    if (!f) return;
    if (!('fn' in f)) {
      out[r][c] = { text: arithmeticText(f.value, f.commas), counted: 0, skipped: 0 };
      return;
    }
    const cells: [number, number][] = f.dir === 'left'
      ? Array.from({ length: c }, (_, i): [number, number] => [r, i])
      : Array.from({ length: Math.max(0, r - 1) }, (_, i): [number, number] => [i + 1, c]);
    const numbers: CellNumber[] = [];
    let skipped = 0, broken = false;
    for (const [sr, sc] of cells) {
      const from = parsed[sr][sc];
      if (from && 'fn' in from && from.dir === f.dir) continue;
      const text = now(sr, sc);
      if (text === '') continue;
      if (from && text === CALC_ERROR) broken = true;
      const n = readNumber(text);
      if (n) numbers.push(n);
      else skipped++;
    }
    const text = broken ? CALC_ERROR : f.fn === 'count' ? String(numbers.length) : total(f.fn, numbers);
    out[r][c] = { text, counted: numbers.length, skipped };
  }));
  return out;
}
