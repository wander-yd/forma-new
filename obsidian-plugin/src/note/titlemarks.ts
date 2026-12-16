// The phone's typing bar for a Node title typed in the plain text box (design node-title-editing.md, A3): B and I put
// ** and * around the picked words (pressed again they take them off), and 🔗 turns the picked words into a link, written
// as Markdown the way the note editor writes it. Only calculates: the text box itself is space/editing.ts's.

import { Run, inlineText, readInline, writeInline } from './markdown';
import { wikiOf } from './wikilink';

/** One change to the text box: what replaces [from, to), and what is picked after it (in the new text). */
export interface TitleEdit { from: number; to: number; insert: string; selFrom: number; selTo: number }

const SIGN = { bold: '**', italic: '*' } as const;

/** Does a run of [n] stars on both sides say [mark]? One is italic, two bold, three both. */
const says = (n: number, mark: 'bold' | 'italic'): boolean => (mark === 'bold' ? n === 2 || n === 3 : n === 1 || n === 3);

/** How many stars [s] starts with, and ends with. */
const lead = (s: string): number => /^\**/.exec(s)![0].length;
const trail = (s: string): number => /\**$/.exec(s)![0].length;

/** [line] with [mark] on (it has none) or off (it is marked by its own stars); spaces at its edges stay outside. */
function markLine(line: string, mark: 'bold' | 'italic', on: boolean): string {
  const [, before, core, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(line)!;
  if (core === '') return line;
  const w = SIGN[mark].length;
  return on ? `${before}${SIGN[mark]}${core}${SIGN[mark]}${after}` : `${before}${core.slice(w, core.length - w)}${after}`;
}

/** Is [line] (without its edge spaces) marked [mark] by stars at both its ends? */
function marked(line: string, mark: 'bold' | 'italic'): boolean {
  const core = line.trim();
  const n = Math.min(lead(core), trail(core));
  return core.length > 2 * n && says(n, mark);
}

/**
 * B or I on the words [from, to) of title [value]. Words that already have the mark, by the stars just outside them or
 * at their own ends, lose it; others get it. With nothing picked the two signs go in with the caret between them.
 * Several lines are marked line by line (a mark never reaches over a line break).
 */
export function toggleMark(value: string, from: number, to: number, mark: 'bold' | 'italic'): TitleEdit {
  const sign = SIGN[mark], w = sign.length;
  const picked = value.slice(from, to);
  if (picked.trim() === '') return { from: to, to, insert: sign + sign, selFrom: to + w, selTo: to + w };
  if (picked.includes('\n')) {
    const lines = picked.split('\n');
    const off = lines.every((l) => l.trim() === '' || marked(l, mark));
    const insert = lines.map((l) => (l.trim() === '' || marked(l, mark) !== off ? l : markLine(l, mark, !off))).join('\n');
    return { from, to, insert, selFrom: from, selTo: from + insert.length };
  }
  // Spaces at the edges of the picked words stay where they are.
  const s = from + (picked.length - picked.trimStart().length), e = to - (picked.length - picked.trimEnd().length);
  const core = value.slice(s, e);
  if (marked(core, mark)) {
    const insert = core.slice(w, core.length - w);
    return { from: s, to: e, insert, selFrom: s, selTo: s + insert.length };
  }
  const n = Math.min(trail(value.slice(0, s)), lead(value.slice(e)));
  if (says(n, mark)) return { from: s - w, to: e + w, insert: core, selFrom: s - w, selTo: e - w };
  return { from: s, to: e, insert: sign + core + sign, selFrom: s + w, selTo: e + w };
}

/** What the link box shows for the picked words [picked] of a title: their words without signs, and their address when they are one link. */
export function linkOfPicked(picked: string): { text: string; href: string } {
  const runs = readInline(picked);
  const href = runs.length > 0 && runs.every((r) => r.href !== undefined && r.href === runs[0].href) ? runs[0].href! : '';
  return { text: inlineText(runs), href };
}

/**
 * What takes the place of the picked words [picked] when the link box says OK with [words] and address [href]: the
 * words as a link (keeping their own marks when they were not changed); an empty address takes the link off.
 */
export function linkedText(picked: string, words: string, href: string): string {
  const h = href.trim();
  const own = readInline(picked);
  const same = words === inlineText(own) && words !== '';
  let runs: Run[] = same ? own.map((r) => ({ ...r, href: h })) : [{ text: words || (wikiOf(h) ?? h), href: h }];
  if (h === '') runs = runs.map(({ href: _, ...r }) => r);
  // A link to a note is one piece with no marks ([[target|words]]).
  else if (wikiOf(h) !== null) runs = [{ text: inlineText(runs), href: h }];
  return writeInline(runs);
}
