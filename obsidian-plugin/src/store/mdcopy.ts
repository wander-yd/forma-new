// Merging Syncthing's own conflict copy of an .md that a space shows (docs/design/file-sync.md §7, review 2026-12-24,
// finding 2): two devices wrote the file before they met, and Syncthing kept the later text as the file and the other one
// beside it. An .md carries no save ids, so which text both started from is looked for among those this device has seen.
// Only where it is sure is a line taken out because one of the two has it no more: otherwise that device may never have had
// it, and it stays. Whatever words the merged text lacks of either one are named. A pure calculation.

import { align } from '../core/align';
import { reworded, said as wordsOf } from '../core/reworded';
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
  /** The lines that only one of the two still has, that were there before, and of which it is not sure that they were deleted on the other: they stay. */
  stays: string[];
}

/** How many lines off a line is still looked for as the same one reworded. */
const NEAR = 20;

/** What a line says (core/reworded.ts), also one without a letter ("🎉", "???"); '' for an empty one, a rule, a fence, or a box with nothing. */
export const said = (line: string): string => wordsOf(line) || line.trim().replace(/^(?:[-*+]|\d+[.)])(?:\s+(?:\[.\](?:\s+|$))?|$)/, '').replace(/^[-*_=#>|:`~$\s]+$/, '');

const words = (text: string): string[] => text.split('\n').map(said).filter((w) => w !== '');
const lines = (text: string): string[] => text.split('\n').map((l) => l.trimEnd()).filter((l) => said(l) !== '');
const unticked = (line: string): boolean => /^\s*(?:[-*+]|\d+[.)])\s+\[ \]\s/.test(line);

const boxOf = (line: string): string | undefined => /^\s*(?:[-*+]|\d+[.)])\s+\[(.)\]\s/.exec(line)?.[1];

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
 * May every line of [kept] number [at] that one of the [texts] lacks have been there on its device, to be taken out? Two later changes that
 * both have say so: one alone may be the same words written on both. (The first text that is kept says nothing: older ones may be gone.)
 */
function hadAll(kept: readonly SeenText[], at: number, texts: readonly string[]): boolean {
  const have = texts.map((t) => new Set(words(t))), lacks = words(kept[at].text).filter((w) => !have.every((h) => h.has(w)));
  if (lacks.length === 0) return true;
  const all = kept.slice(0, at + 1).map((k) => new Set(words(k.text)));
  const last = Math.max(...lacks.map((w) => all.findIndex((s) => s.has(w))));
  let both = 0;
  for (let i = at; i > last && both < 2; i--) if (allHave(kept[i - 1].text, kept[i].text, texts)) both++;
  return both > 1;
}

/**
 * The text [file] and [copy] both started from, where [kept] (oldest first) says it: the newest one that came to this
 * device and whose own change, new words among it, both have. An older one than the right one is harmless: what both have since is the same
 * change on both. Null when none is sure: with one that is too new, what a device never saw would read as deleted there.
 */
export function startOf(kept: readonly SeenText[], file: string, copy: string): string | null {
  for (let i = kept.length - 1; i > 0; i--) {
    const { text, outside } = kept[i];
    if (outside && text !== file && text !== copy && allHave(kept[i - 1].text, text, [file, copy]) && hadAll(kept, i, [file, copy])) return text;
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
    if (boxOf(f[j]) === boxOf(line)) return line;
    return unticked(f[j]) ? f[j] : line.replace(/\[.\]/, '[ ]'); // (two that say something else are a clash)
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

/** A text with its properties apart: the value of each by its name, with the lines under it. */
interface Parts { head: Map<string, string[]> | null; fence: string; body: string }

function props(text: string): Parts {
  const list = text.split('\n'), end = propsEnd(list), head = new Map<string, string[]>();
  let last: string[] = [];
  for (const l of list.slice(1, Math.max(1, end - 1))) {
    const key = /^[^\s:#-][^:]*(?=:)/.exec(l)?.[0];
    if (key !== undefined && !head.has(key)) head.set(key, (last = [l]));
    else if (head.size === 0) head.set('', (last = [...(head.get('') ?? []), l])); // (a remark above the first)
    else last.push(l);
  }
  return end === 0 ? { head: null, fence: '---', body: text } : { head, fence: list[0], body: list.slice(end).join('\n') };
}

/** The properties of both as one block (Obsidian knows them only at the very top): each by its name, from [start] where it is sure, else as [shared] does. */
function mergeProps(file: Parts, copy: Parts, start: Parts | null, seen: Parts | null): { text: string; clash: boolean } {
  if (!file.head && !copy.head) return { text: '', clash: false };
  const out: string[] = [];
  let clash = false;
  for (const k of new Set([...(file.head?.keys() ?? []), ...(copy.head?.keys() ?? [])])) {
    const [f, c, s] = [file, copy, start ?? seen].map((p) => p?.head?.get(k)), [F, C, S] = [f, c, s].map((v) => v?.map((l) => l.trimEnd()).join('\n'));
    if (F === C) out.push(...f!);
    else if (start === null && (F === undefined || C === undefined)) out.push(...(f ?? c)!);
    else if (F === S) out.push(...(c ?? []));
    else if (C === S) out.push(...(f ?? []));
    else { clash ||= start !== null && F !== undefined && C !== undefined; out.push(...(f ?? c)!); }
  }
  const { fence } = file.head ? file : copy;
  return { text: out.length > 0 ? `${[fence, ...out, fence].join('\n')}\n` : '', clash };
}

/**
 * A text to merge from when it is not sure which one it was: what of [copy] is in [file] too, at another place, with another box
 * or reworded there. So all that only one of them has stays. Of a line both have, a tick stays; else the one that is not as this
 * device saw it last ([seen]) counts as changed; else the file's version does.
 */
function shared(file: string, copy: string, seen: string | null): string {
  const f = file.split('\n'), c = copy.split('\n');
  const { pairs } = align(c, f), of = new Map(pairs), used = new Set(pairs.map(([, j]) => j));
  const pair = (key: (l: string) => string): void => {
    const at = placesBy(f, (l, j) => (used.has(j) || said(l) === '' ? null : key(l)));
    c.forEach((line, i) => {
      if (of.has(i) || said(line) === '') return;
      const j = take(at, key(line));
      if (j !== undefined) { of.set(i, j); used.add(j); }
    });
  };
  pair((l) => l);
  pair(said);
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

/** Does the line [now] say all that [was] said (whole words), and maybe more? */
function holds(now: string, was: string): boolean {
  const letter = (c: string | undefined): boolean => c !== undefined && /[\p{L}\p{N}]/u.test(c) && !/\p{Script=Han}/u.test(c);
  const cut = (a: string | undefined, b: string | undefined): boolean => !(letter(a) && letter(b));
  for (let i = now.indexOf(was); i >= 0; i = now.indexOf(was, i + 1)) if (cut(now[i - 1], was[0]) && cut(was[was.length - 1], now[i + was.length])) return true;
  return false;
}

/** The lines of [side] whose words the merged [text] has not; with [exact] also those that are there with another box or further in. */
function missing(side: string, text: string, exact: boolean): string[] {
  const key = exact ? (l: string): string => l : said, left = new Map<string, number>();
  for (const l of lines(text)) left.set(key(l), (left.get(key(l)) ?? 0) + 1);
  const out = lines(side).filter((l) => { const n = left.get(key(l)) ?? 0; if (n > 0) left.set(key(l), n - 1); return n === 0; });
  if (exact || out.length === 0) return out;
  // (A line that says all this one said and more, and is new to this side, is this one reworded.)
  const had = new Set(words(side)), more = [...left].filter(([w, n]) => n > 0 && !had.has(w)).map(([w]) => w);
  return out.filter((l) => { const i = more.findIndex((w) => holds(w, said(l))); if (i >= 0) more.splice(i, 1); return i < 0; });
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

/**
 * [text], merged from both, with an empty line between a paragraph of one and that of the other that is right under it now: without one they
 * are one paragraph. (Each was the last, or the first, line of its own.)
 */
function paragraphs(text: string, file: string, copy: string): string {
  const read = (t: string): { all: Set<string>; first: Set<string>; last: Set<string> } => {
    const l = t.split('\n'), empty = (i: number): boolean => (l[i] ?? '').trim() === '';
    return { all: new Set(l), first: new Set(l.filter((_, i) => empty(i - 1))), last: new Set(l.filter((_, i) => empty(i + 1))) };
  };
  const f = read(file), c = read(copy), plain = (l: string): boolean => l.trim() !== '' && !/^\s*(?:[-*+]\s|\d+[.)]\s|#|>|```|~~~)/.test(l);
  const parts = (a: string, b: string): boolean => [[f, c], [c, f]].some(([x, y]) => x.last.has(a) && !y.all.has(a) && y.first.has(b) && !x.all.has(b));
  return text.split('\n').flatMap((l, i, all) => (i > 0 && all[i - 1].trim() !== '' && plain(l) && parts(all[i - 1], l) ? ['', l] : [l])).join('\n');
}

const unix = (text: string): string => text.replace(/\r\n/g, '\n');

/** Merges [copy], a conflict copy, into the text [file] (which was changed last: Syncthing renames the older one). [kept]: see startOf. */
export function mergeCopy(kept: readonly SeenText[], file: string, copy: string): CopyMerged {
  // (The lines end as those of the file do, whatever program wrote which text.)
  const now = unix(file), r = mergeLinesOf(kept.map((k) => ({ ...k, text: unix(k.text) })), now, unix(copy));
  return { ...r, text: r.text === now ? file : now.length < file.length ? r.text.replace(/\n/g, '\r\n') : r.text };
}

function mergeLinesOf(kept: readonly SeenText[], file: string, copy: string): CopyMerged {
  // (An emptied text says nothing about which lines were meant to go.)
  if (file === copy || copy.trim() === '') return { text: file, clash: false, lost: { file: [], copy: [] }, sure: true, stays: [] };
  const start = startOf(kept, file, copy);
  const seen = kept.filter((k) => k.outside && k.text !== file && k.text !== copy).pop()?.text ?? null;
  const [f, c, s, k] = [file, copy, start, seen].map((t) => (t === null ? null : props(t)));
  const head = mergeProps(f!, c!, s, k), body = mergeLines(s === null ? shared(f!.body, c!.body, k?.body ?? null) : withBoth(s.body, f!.body, c!.body), f!.body, c!.body, 'mine');
  const r = { text: head.text + paragraphs(body.text, f!.body, c!.body), clash: head.clash || body.lost !== null };
  // (A tick that was taken for the later state is no loss.)
  const ticks = new Set(lines(r.text).filter((l) => !unticked(l)).map(said));
  const gone = missing(copy, r.text, start === null).filter((l) => start !== null || !(unticked(l) && ticks.has(said(l))));
  const [inFile, inCopy, there] = [file, copy, r.text].map((t) => new Set(words(t)));
  const known = new Set(words(start ?? ''));
  const stays = [...hadOnce(kept, file, copy)].filter((w) => inFile.has(w) !== inCopy.has(w) && there.has(w) && !known.has(w));
  return { text: r.text, clash: r.clash, lost: { file: missing(file, r.text, false), copy: gone }, sure: start !== null, stays };
}
