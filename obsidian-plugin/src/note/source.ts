// Where a topic came from in a note's text: the line it was read from, as
// typed. textToTree stores this on every topic it makes (key formaSrc), so
// "Back to note" can write the note back exactly as it was (numbers, bullets,
// #, indents, blank lines), and only re-make what was edited in the map.
//
// It is the "keep the original text next to the tree" idea (a lossless syntax
// tree): an untouched topic gives back its line byte for byte; an edited one
// keeps its line's indent and marker around the new title.

import { RawTopic } from '../xmind';

export const SRC_KEY = 'formaSrc';

/** On a parent whose children show numbers (numbers.ts): true shows them, false was turned off by hand. */
export const NUMBERS_KEY = 'formaNumbers';

/** How a list item is numbered or bulleted. 'plain' is an indented line with no marker. */
export type Style = 'bullet' | 'bullet2' | 'bullet3' | 'num' | 'alpha' | 'ALPHA' | 'roman' | 'ROMAN' | 'plain';

export interface NoteLine {
  /** Blank lines right above it, as typed. */
  gap?: string[];
  /** The line as typed. */
  line: string;
}

export interface LineSrc extends NoteLine {
  /** The line's number in the text it was read from; [up] is its parent's (-1 at the top). */
  n: number;
  up: number;
  /** Its place among its parent's children (or the note's top-level parts) when it was read. */
  k: number;
  /** The title the line gave (an edited title no longer matches), without its line id. */
  title: string;
  /** The line's id (" ^k3x9ab" at its end in [line]): links to the line follow it into the map, and Back to note writes it again. */
  lid?: string;
  /** Leading white space, as typed. */
  indent: string;
  /** The marker with its spacing, as typed: "1. ", "a) ", "- ", "- [ ] ", "## ", or "" for a plain line. */
  head: string;
  style?: Style;
  /** For numbered items: the number or letters in [head], and what they count to (ii = 2). */
  mark?: string;
  ord?: number;
  /** The note the following lines gave, and those lines as typed. */
  note?: string;
  notes?: NoteLine[];
  /** The box in [head] ("- [x] ") was read into the card's status, so Back to note keeps it in step (checkbox.ts). */
  bx?: boolean;
  /** A top-level part of the note [from] (its id), and its place in it. */
  from?: string;
  part?: number;
}

/** The root that a map gets when its note starts with items at one level and nothing above them (see parse.ts withRoot). */
export const ROOT_TITLE = 'Central Node';

/** Does [s] belong to such a root? It has no line of its own (n is -1), so it is no part of the note's text. */
export const isMadeRoot = (s: LineSrc | undefined): boolean => !!s && s.n < 0;

export function srcOf(t: RawTopic): LineSrc | undefined {
  const s = t[SRC_KEY] as LineSrc | undefined;
  return s && typeof s === 'object' && typeof s.line === 'string' ? s : undefined;
}

export const ORDERED: ReadonlySet<Style> = new Set<Style>(['num', 'alpha', 'ALPHA', 'roman', 'ROMAN']);

const ROMANS: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'],
  [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];

export function alpha(n: number): string {
  let s = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(97 + ((n - 1) % 26)) + s;
  return s;
}

export function roman(n: number): string {
  let s = '';
  for (const [v, k] of ROMANS) for (; n >= v; n -= v) s += k;
  return s;
}

/** What a marker counts to: "3" = 3, "c" = 3, "iii" = 3. */
export function ordinalOf(mark: string, style: Style): number {
  const m = mark.toLowerCase();
  if (style === 'num') return Number(m);
  if (style === 'alpha' || style === 'ALPHA') {
    let n = 0;
    for (const ch of m) n = n * 26 + (ch.charCodeAt(0) - 96);
    return n;
  }
  let n = 0;
  for (let i = 0; i < m.length; i++) {
    const v = ROMANS.find(([, k]) => k === m[i])![0];
    const next = i + 1 < m.length ? ROMANS.find(([, k]) => k === m[i + 1])![0] : 0;
    n += v < next ? -v : v;
  }
  return n;
}

/** The marker for [n] in [style]: 3 → "3", "c", "C", "iii" or "III". */
export function markFor(n: number, style: Style): string {
  if (style === 'num') return String(n);
  if (style === 'alpha') return alpha(n);
  if (style === 'ALPHA') return alpha(n).toUpperCase();
  if (style === 'roman') return roman(n);
  if (style === 'ROMAN') return roman(n).toUpperCase();
  return '';
}
