// Merging Syncthing's own conflict copy of an .md that a space shows (docs/design/file-sync.md §7, review 2026-12-24,
// finding 2): two devices wrote the file before they met, and Syncthing kept the later text as the file and the other one
// beside it. An .md carries no save ids, so which text both started from is looked for among those this device has seen.
// Only where it is sure is a line taken out because one of the two has it no more: otherwise that device may never have had
// it, and it stays. Whatever words the merged text lacks of either one are named. A pure calculation.

import { align } from '../core/align';
import { reworded, said } from '../core/reworded';
import { mergeLines } from './linemerge';

/** A text this device has seen of the file; [outside]: read there, not written by Forma here. */
export interface SeenText { text: string; outside: boolean }

export interface CopyMerged {
  text: string;
  /** Both changed the same lines (or it cannot be told where a line belongs): the file's version is there. */
  clash: boolean;
  /** The lines of the file, and of the copy, that the merged text does not have: that whole text is to be kept. */
  lost: { file: string[]; copy: string[] };
  /** The text both started from is known. */
  sure: boolean;
  /** If not: the lines that only one of the two still has and that were there before. They may have been deleted on the other, and stay. */
  stays: string[];
}

/** How many lines off a line is still looked for as the same one reworded. */
const NEAR = 20;

const words = (text: string): string[] => text.split('\n').map(said).filter((w) => w !== '');
const lines = (text: string): string[] => text.split('\n').map((l) => l.trimEnd()).filter((l) => said(l) !== '');
const unticked = (line: string): boolean => /^\s*(?:[-*+]|\d+[.)])\s+\[ \]\s/.test(line);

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
 * The text [file] and [copy] both started from, where [kept] (oldest first) says it: the newest one that came to this
 * device and whose own change, new words among it, both have. An older one than the right one is harmless: what both have since is the same
 * change on both. Null when none is sure: with one that is too new, what a device never saw would read as deleted there.
 */
export function startOf(kept: readonly SeenText[], file: string, copy: string): string | null {
  for (let i = kept.length - 1; i > 0; i--) {
    const { text, outside } = kept[i];
    if (outside && text !== file && text !== copy && allHave(kept[i - 1].text, text, [file, copy])) return text;
  }
  return null;
}

/** Takes the first of the places kept for [key] in [at]. */
function take(at: Map<string, number[]>, key: string): number | undefined { return at.get(key)?.shift(); }
function placesBy(list: readonly string[], key: (line: string, i: number) => string | null): Map<string, number[]> {
  const out = new Map<string, number[]>();
  list.forEach((l, i) => { const k = key(l, i); if (k !== null) out.set(k, [...(out.get(k) ?? []), i]); });
  return out;
}

/**
 * [start] with the lines in it that [file] and [copy] both have since, where the copy has them: a text both know may be older
 * than the one they started from, and what came in between is then no line that each of them put in. One with another
 * box on the two is in it as it is without a tick, so the tick counts as what was done.
 */
function withBoth(start: string, file: string, copy: string): string {
  const s = start.split('\n'), c = copy.split('\n'), f = file.split('\n');
  const known = new Set(align(s, f).pairs.map(([, j]) => j)), used = new Set<number>();
  const free = (key: (l: string) => string): Map<string, number[]> => placesBy(f, (l, j) => (known.has(j) || said(l) === '' ? null : key(l)));
  const equal = free((l) => l), alike = free(said);
  const next = (at: Map<string, number[]>, key: string): number | undefined => { let j = take(at, key); while (j !== undefined && used.has(j)) j = take(at, key); return j; };
  const both = (line: string): string | null => {
    if (said(line) === '') return null;
    const j = next(equal, line) ?? next(alike, said(line));
    if (j === undefined) return null;
    used.add(j);
    return unticked(f[j]) ? f[j] : line;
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
 * A text to merge from when it is not sure which one it was: what of [copy] is in [file] too, at another place, with another box
 * or reworded there. So all that only one of them has stays. Of a line both have, a tick stays; else the one that is not as this
 * device saw it last ([seen]) counts as changed; else the file's version does.
 */
function shared(file: string, copy: string, seen: string | null): string {
  const f = file.split('\n'), c = copy.split('\n');
  const { pairs } = align(c, f), of = new Map(pairs), used = new Set(pairs.map(([, j]) => j));
  const pair = (keyC: (l: string, i: number) => string | null, keyF: (l: string, j: number) => string | null): void => {
    const at = placesBy(f, (l, j) => (used.has(j) || said(l) === '' ? null : keyF(l, j)));
    c.forEach((line, i) => {
      if (of.has(i) || said(line) === '') return;
      const key = keyC(line, i), j = key === null ? undefined : take(at, key);
      if (j !== undefined) { of.set(i, j); used.add(j); }
    });
  };
  const prop = (list: string[]): ((l: string, i: number) => string | null) => { const end = propsEnd(list); return (l, i) => (i < end ? /^[^\s:#-][^:]*(?=:)/.exec(l)?.[0] ?? null : null); };
  pair(prop(c), prop(f));
  pair((l) => l, (l) => l);
  pair(said, said);
  // (Reworded only between the same two lines and about as far down: elsewhere it may be another one that is alike.)
  let [i, j] = [0, 0];
  for (const [a, b] of [...pairs, [c.length, f.length]]) {
    const from = i;
    for (; i < a; i++) {
      if (of.has(i) || said(c[i]) === '') continue;
      for (let k = Math.max(j, j + i - from - NEAR); k < Math.min(b, j + i - from + NEAR); k++) if (!used.has(k) && reworded(c[i], f[k])) { of.set(i, k); used.add(k); break; }
    }
    [i, j] = [a + 1, b + 1];
  }
  const before = new Set(seen?.split('\n'));
  return c.flatMap((line, k) => {
    const at = of.get(k);
    if (at === undefined) return [];
    const there = f[at];
    if (there === line) return [line];
    if (said(there) === said(line) && unticked(there) !== unticked(line)) return [unticked(there) ? there : line];
    return [before.has(there) && !before.has(line) ? there : line];
  }).join('\n');
}

/** The lines of [side] whose words the merged [text] has not; with [exact] also those that are there with another box or further in. */
function missing(side: string, text: string, exact: boolean): string[] {
  const key = exact ? (l: string): string => l : said, left = new Map<string, number>();
  for (const l of lines(text)) left.set(key(l), (left.get(key(l)) ?? 0) + 1);
  const out = lines(side).filter((l) => { const n = left.get(key(l)) ?? 0; if (n > 0) left.set(key(l), n - 1); return n === 0; });
  if (exact || out.length === 0) return out;
  // (A line that says all this one said and more, and is new to this side, is this one reworded.)
  const had = new Set(words(side)), more = [...left].filter(([w, n]) => n > 0 && !had.has(w)).map(([w]) => w);
  return out.filter((l) => { const i = more.findIndex((w) => w.includes(said(l))); if (i >= 0) more.splice(i, 1); return i < 0; });
}

/** The words of the lines the file once had: what came to this device, and what it took out itself. (Not all it wrote: a line may be new.) */
function hadOnce(kept: readonly SeenText[], file: string, copy: string): Set<string> {
  const out = new Set(kept.filter((k) => k.outside && k.text !== file && k.text !== copy).flatMap((k) => words(k.text)));
  kept.forEach((k, i) => {
    if (i === 0 || k.outside) return;
    const now = new Set(words(k.text));
    for (const w of words(kept[i - 1].text)) if (!now.has(w)) out.add(w);
  });
  return out;
}

/** Merges [copy], a conflict copy, into the text [file] (which was changed last: Syncthing renames the older one). [kept]: see startOf. */
export function mergeCopy(kept: readonly SeenText[], file: string, copy: string): CopyMerged {
  // (An emptied text says nothing about which lines were meant to go.)
  if (file === copy || words(copy).length === 0) return { text: file, clash: false, lost: { file: [], copy: [] }, sure: true, stays: [] };
  const start = startOf(kept, file, copy);
  const seen = kept.filter((k) => k.outside && k.text !== file && k.text !== copy).pop()?.text ?? null;
  const r = mergeLines(start === null ? shared(file, copy, seen) : withBoth(start, file, copy), file, copy, 'mine');
  // (A tick that was taken for the later state is no loss.)
  const ticks = new Set(lines(r.text).filter((l) => !unticked(l)).map(said));
  const gone = missing(copy, r.text, start === null).filter((l) => start !== null || !(unticked(l) && ticks.has(said(l))));
  const [inFile, inCopy, there] = [file, copy, r.text].map((t) => new Set(words(t)));
  const stays = start === null ? [...hadOnce(kept, file, copy)].filter((w) => inFile.has(w) !== inCopy.has(w) && there.has(w)) : [];
  return { text: r.text, clash: r.lost !== null, lost: { file: missing(file, r.text, false), copy: gone }, sure: start !== null, stays };
}
