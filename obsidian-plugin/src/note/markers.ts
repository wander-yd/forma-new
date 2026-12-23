// The line markers a note understands: # headings, bullets and numbers, as typed or as Word and OneNote copy them.
// Shared by parse.ts (note text into a map) and markdown.ts (note text into formatted blocks), so a note shows the
// same structure on the canvas as "Turn into mind map" finds in it.

import { Style } from './source';

/** "# Title" (one to six #, then a space). Closing #s are dropped. */
export const HEADING = /^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/; // (closing #s go only after a space: "# Learn C#" keeps its #)
// Word and OneNote copy their deeper bullets as "o" and "§" plus a tab.
export const BULLET = /^(?:[-*+•◦▪▫‣·–]\s+|[o§]\t\s*)/;
export const ORDERED_ITEM = /^(?:\(([0-9]+|[a-zA-Z]+)\)|([0-9]+|[a-zA-Z]+)[.)])\s+/;
export const ROMAN = /^(?=[ivxlcdm]+$)m{0,3}(cm|cd|d?c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/;
// "[ ]" Backlog, "[/]" WIP, "[x]" Done (checkbox.ts).
export const CHECKBOX = /^\[[ xX/]\]\s+/;
// A list marker with nothing after it (an empty list item) is not text.
export const EMPTY_ITEM = /^(?:[-*+•◦▪▫‣·–]|(?:[0-9]+|[a-zA-Z])[.)]|\([0-9a-zA-Z]+\))$/;

/** Width of a line's indent in columns: a tab is 4, a full-width space 2. */
export function indentOf(s: string): number {
  let n = 0;
  for (const ch of s) {
    if (ch === ' ') n += 1;
    else if (ch === '\t') n += 4;
    else if (ch === '　') n += 2; // full-width space
    else if (ch === '\u00a0') n += 1; // Word and OneNote copy indents as no-break spaces
    else break;
  }
  return n;
}

/** The indent as typed: spaces, tabs, full-width and no-break spaces. */
export function indentStrOf(s: string): string {
  return /^[\s　]*/.exec(s)![0];
}

export interface ItemMarker {
  style: Style;
  /** Length of the marker with its spacing ("1. " is 3). */
  len: number;
  /** For numbered items: the number or letters ("12", "b", "iv"). */
  mark?: string;
}

/**
 * The list marker at the start of [s] (no indent), or null when the line is not a list item. A word like "etc." is
 * not a marker. A lone letter is a letter ("a.", "i."); parse.ts and markdown.ts decide from the item above whether
 * "i." is a letter or a roman numeral.
 */
export function itemMarker(s: string): ItemMarker | null {
  const b = BULLET.exec(s);
  // Word and OneNote's three bullet levels (•, o, §) are three styles, so
  // they nest like 1. a. i. even when the indent was lost. - * • are one.
  if (b) return { style: /^[o◦]/.test(s) ? 'bullet2' : /^[§▪▫]/.test(s) ? 'bullet3' : 'bullet', len: b[0].length };
  const o = ORDERED_ITEM.exec(s);
  if (!o) return null;
  const m = o[1] ?? o[2];
  let style: Style;
  if (/^[0-9]+$/.test(m)) style = 'num';
  else if (m.length > 1 && !ROMAN.test(m.toLowerCase())) return null; // a word like "etc."
  else if (m.length > 1) style = m === m.toLowerCase() ? 'roman' : 'ROMAN';
  else style = m === m.toLowerCase() ? 'alpha' : 'ALPHA';
  return { style, len: o[0].length, mark: m };
}

/** Is a lone letter [mark] of style [style] really a roman numeral, given the letter item above it at the same level? */
export function lettersAreRoman(mark: string, style: Style, prevSameLevel: { style: Style; ordinal: number } | undefined): boolean {
  if ((style !== 'alpha' && style !== 'ALPHA') || !/^[ivx]$/i.test(mark)) return false;
  const alphaIndex = mark.toLowerCase().charCodeAt(0) - 96;
  return !prevSameLevel || prevSameLevel.style !== style || prevSameLevel.ordinal !== alphaIndex - 1;
}
