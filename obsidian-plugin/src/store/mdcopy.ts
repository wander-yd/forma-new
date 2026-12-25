// Merging Syncthing's own conflict copy of an .md that a space shows (docs/design/file-sync.md §7, review 2026-12-24,
// finding 2): two devices wrote the file before they met, and Syncthing kept the later text as the file and the other one
// beside it. An .md carries no save ids, so which text both started from is looked for among those this device kept; and
// since that is a guess, whatever words the merged text lacks of either one are named, and unless the guess is a sure one
// that text is kept. A pure calculation.

import { align } from '../core/align';
import { reworded, said } from '../core/reworded';
import { mergeLines } from './linemerge';

export interface CopyMerged {
  text: string;
  /** Both changed the same lines (or it cannot be told where a line belongs): the file's version is there. */
  clash: boolean;
  /** The lines of the file, and of the copy, that the merged text does not have. */
  lost: { file: string[]; copy: string[] };
  /**
   * What is known of the text both started from. 'sure': both have words that came with it, so what is not in the merged text
   * was taken out on purpose. 'likely': nothing speaks against it. 'none': none is known, and nothing was taken as deleted.
   */
  start: 'sure' | 'likely' | 'none';
}

const words = (text: string): string[] => text.split('\n').map(said).filter((w) => w !== '');
const lines = (text: string): string[] => text.split('\n').map((l) => l.trimEnd()).filter((l) => said(l) !== '');

/** Has each of [texts] all that changed from [before] to [after], and new words among that? (Other changes say too little.) */
function allHave(before: string, after: string, texts: readonly string[]): boolean {
  const [was, now] = [new Set(lines(before)), new Set(lines(after))], [old, own] = [new Set(words(before)), new Set(words(after))];
  const fresh = [...now].filter((l) => !was.has(l)), gone = [...old].filter((w) => !own.has(w));
  if (!fresh.some((l) => !old.has(said(l)))) return false;
  return texts.every((t) => {
    const [l, w] = [new Set(lines(t)), new Set(words(t))];
    return fresh.every((x) => (old.has(said(x)) ? l.has(x) : w.has(said(x)))) && gone.every((x) => !w.has(x));
  });
}

/**
 * The text [file] and [copy] both started from, as far as [kept] says (the texts this device had, oldest first): the newest
 * one whose own change both have. An older one than the right one is harmless (what both have since is the same change on both);
 * with a newer one, what one device never saw would read as deleted there. So where nothing speaks for one, it is the oldest.
 */
export function startOf(kept: readonly string[], file: string, copy: string): { text: string; sure: boolean } | null {
  const can = (t: string): boolean => t !== file && t !== copy; // (both wrote it: neither is where they started)
  for (let i = kept.length - 1; i > 0; i--) if (can(kept[i]) && allHave(kept[i - 1], kept[i], [file, copy])) return { text: kept[i], sure: true };
  const text = kept.find(can);
  return text === undefined ? null : { text, sure: false };
}

/**
 * [start] with the lines in it that [file] and [copy] both have since, where the copy has them: a text both know may be older
 * than the one they started from, and what came in between is then no line that each of them put in. One with another
 * box on the two is in it as it is without a tick, so the tick counts as what was done.
 */
function withBoth(start: string, file: string, copy: string): string {
  const s = start.split('\n'), c = copy.split('\n'), f = file.split('\n');
  const known = new Set(align(s, f).pairs.map(([, j]) => j)), left = f.filter((l, j) => !known.has(j) && said(l) !== '');
  const both = (line: string): string | null => {
    if (said(line) === '') return null;
    let k = left.indexOf(line);
    if (k < 0) k = left.findIndex((l) => said(l) === said(line));
    if (k < 0) return null;
    const [there] = left.splice(k, 1);
    return /^\s*[-*+]\s+\[ \]/.test(there) ? there : line;
  };
  const out: string[] = [];
  let i = 0, j = 0;
  for (const [a, b] of [...align(s, c).pairs, [s.length, c.length]]) {
    while (i < a) out.push(s[i++]);
    for (; j < b; j++) { const line = both(c[j]); if (line !== null) out.push(line); }
    if (a < s.length) out.push(s[a]);
    i = a + 1;
    j = b + 1;
  }
  return out.join('\n');
}

/** How many lines the properties at the start of a text take; 0 without any. */
function propsEnd(list: readonly string[]): number {
  const end = list[0]?.trimEnd() === '---' ? list.findIndex((l, i) => i > 0 && l.trimEnd() === '---') : -1;
  return end < 0 ? 0 : end + 1;
}

/**
 * A text to merge from when none is known: what of [copy] is in [file] too, at another place, with another box or reworded
 * there. So all that only one of them has stays, and of a line both have the file's version does.
 */
function shared(file: string, copy: string): string {
  const f = file.split('\n'), c = copy.split('\n');
  const { pairs } = align(c, f), both = new Set(pairs.map(([i]) => i)), used = new Set(pairs.map(([, j]) => j));
  const pair = (is: (a: string, b: string, i: number, j: number) => boolean): void => {
    c.forEach((line, i) => {
      if (both.has(i) || said(line) === '') return;
      const j = f.findIndex((l, k) => !used.has(k) && said(l) !== '' && is(line, l, i, k));
      if (j >= 0) { both.add(i); used.add(j); }
    });
  };
  const [pc, pf] = [propsEnd(c), propsEnd(f)], key = (l: string): string | undefined => /^[^\s:#-][^:]*(?=:)/.exec(l)?.[0];
  pair((a, b, i, j) => i < pc && j < pf && key(a) !== undefined && key(a) === key(b));
  pair((a, b) => a === b);
  pair((a, b) => said(a) === said(b));
  // (Reworded only between the same two lines: elsewhere it may be another one that is alike.)
  const gap = (n: number, side: 0 | 1): number => { let k = 0; while (k < pairs.length && pairs[k][side] < n) k++; return k; };
  pair((a, b, i, j) => gap(i, 0) === gap(j, 1) && reworded(a, b));
  return c.filter((_, i) => both.has(i)).join('\n');
}

/** The lines of [side] whose words the merged [text] has not; with [exact] also those with another box or place in the list. */
function missing(side: string, text: string, exact: boolean): string[] {
  const left = exact ? lines(text) : words(text), had = new Set(words(side)), out: string[] = [];
  for (const l of lines(side)) {
    const i = left.indexOf(exact ? l : said(l));
    if (i >= 0) left.splice(i, 1);
    else out.push(l);
  }
  if (exact) return out;
  // (A line that says all this one said and more, and is new to this side, is this one reworded.)
  const more = left.filter((w) => !had.has(w));
  return out.filter((l) => { const i = more.findIndex((w) => w.includes(said(l))); if (i >= 0) more.splice(i, 1); return i < 0; });
}

/** Merges [copy], a conflict copy, into the text [file] (which was changed last: Syncthing renames the older one). [kept]: see startOf. */
export function mergeCopy(kept: readonly string[], file: string, copy: string): CopyMerged {
  // (An emptied text says nothing about which lines were meant to go.)
  if (file === copy || words(copy).length === 0) return { text: file, clash: false, lost: { file: [], copy: [] }, start: 'sure' };
  const start = startOf(kept, file, copy);
  const r = mergeLines(start ? withBoth(start.text, file, copy) : shared(file, copy), file, copy, 'mine');
  return {
    text: r.text,
    clash: r.lost !== null,
    lost: { file: missing(file, r.text, false), copy: missing(copy, r.text, start === null) },
    start: start === null ? 'none' : start.sure ? 'sure' : 'likely',
  };
}
