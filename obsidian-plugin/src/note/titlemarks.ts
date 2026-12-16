// The phone's typing bar for a Node title typed in the plain text box (design node-title-editing.md, A3): B and I put
// ** and * around the picked words (pressed again they take them off), and 🔗 turns the picked words into a link, written
// as Markdown the way the note editor writes it. Only calculates: the text box itself is space/editing.ts's.

import { Run, inlineText, readInline, tidyRuns, writeInline } from './markdown';
import { wikiOf } from './wikilink';

/** One change to the text box: what replaces [from, to), and what is picked after it (in the new text). */
export interface TitleEdit { from: number; to: number; insert: string; selFrom: number; selTo: number }

const SIGN = { bold: '**', italic: '*' } as const;

/**
 * Two marks put around the picked words to read how the line draws them: characters no one types (private use), which
 * Markdown reads as letters, so the stars beside them are read as they would be beside the words.
 */
const OPEN = '\uE000', CLOSE = '\uE001';

/** How [line], with OPEN and CLOSE in it, draws: its pieces before, between and after them (each with its marks). */
function pieces(line: string): { before: Run[]; inside: Run[]; after: Run[] } | null {
  const parts: Run[][] = [[], [], []];
  let at = 0;
  for (const r of readInline(line)) {
    const bits = r.text.split(/([\uE000\uE001])/);
    for (const bit of bits) {
      if (bit === OPEN) { if (at !== 0) return null; at = 1; } else if (bit === CLOSE) { if (at !== 1) return null; at = 2; } else if (bit !== '') parts[at].push({ ...r, text: bit });
    }
  }
  return at === 2 ? { before: tidyRuns(parts[0]), inside: tidyRuns(parts[1]), after: tidyRuns(parts[2]) } : null;
}

const same = (a: Run[], b: Run[]): boolean => JSON.stringify(tidyRuns(a)) === JSON.stringify(tidyRuns(b));

/** [runs] with [mark] on or off. */
const withMark = (runs: Run[], mark: 'bold' | 'italic', on: boolean): Run[] => runs.map((r) => {
  const marks = (r.marks ?? []).filter((m) => m !== mark);
  if (on) marks.push(mark);
  const { marks: _, ...rest } = r;
  return marks.length ? { ...rest, marks } : rest;
});

/**
 * [line] with [mark] on or off for its words [s, e) (no spaces at their edges), written with OPEN and CLOSE around them;
 * null when no way of writing it draws just that. The signs are added or taken away as typed where that does it (the
 * stars just outside the words, or at their own ends); else the words are written again with the mark ([**a** and **b**]
 * made bold becomes **a and b**); else the whole line is. Whatever is written, the rest of the line draws as before.
 */
function markWords(line: string, s: number, e: number, mark: 'bold' | 'italic', on: boolean): string | null {
  const sign = SIGN[mark], w = sign.length;
  const pre = line.slice(0, s), core = line.slice(s, e), post = line.slice(e);
  const was = pieces(pre + OPEN + core + CLOSE + post);
  if (!was) return null;
  const want = withMark(was.inside, mark, on);
  const tries: string[] = on
    ? [pre + sign + OPEN + core + CLOSE + sign + post]
    : [
      ...(pre.endsWith(sign) && post.startsWith(sign) ? [pre.slice(0, -w) + OPEN + core + CLOSE + post.slice(w)] : []),
      ...(core.length > 2 * w && core.startsWith(sign) && core.endsWith(sign) ? [pre + OPEN + core.slice(w, -w) + CLOSE + post] : []),
    ];
  tries.push(pre + OPEN + writeInline(want) + CLOSE + post);
  // Last: the whole line written again from how it should draw (*a*b*c* with I on b becomes *abc*).
  if (want.length > 0) {
    const ends = want.map((r, i) => ({ ...r, text: `${i === 0 ? OPEN : ''}${r.text}${i === want.length - 1 ? CLOSE : ''}` }));
    tries.push(writeInline(tidyRuns([...was.before, ...ends, ...was.after])));
  }
  // The line as it will be (without OPEN and CLOSE) must draw the same words before and after, and the words as wanted.
  const whole = [...was.before, ...want, ...was.after];
  return tries.find((t) => same(readInline(t.replace(/[\uE000\uE001]/g, '')), whole)) ?? null;
}

/** Are all the words [s, e) of [line] marked [mark] as the line draws them? */
function markedIn(line: string, s: number, e: number, mark: 'bold' | 'italic'): boolean {
  const p = pieces(line.slice(0, s) + OPEN + line.slice(s, e) + CLOSE + line.slice(e));
  return !!p && p.inside.length > 0 && p.inside.every((r) => r.marks?.includes(mark));
}

/** The words of [line] between [from] and [to], without the spaces at their edges: their start and end (empty: none). */
function wordsOf(line: string, from: number, to: number): [number, number] {
  const bit = line.slice(from, to);
  const s = from + (bit.length - bit.trimStart().length);
  return [s, Math.max(s, to - (bit.length - bit.trimEnd().length))];
}

/**
 * B or I on the words [from, to) of title [value]. Words that already have the mark (all of them, as the line draws
 * them) lose it; others get it. With nothing picked the two signs go in with the caret between them. Several lines are
 * marked line by line (a mark never reaches over a line break). The words stay picked.
 */
export function toggleMark(value: string, from: number, to: number, mark: 'bold' | 'italic'): TitleEdit {
  const sign = SIGN[mark], w = sign.length;
  if (value.slice(from, to).trim() === '') return { from: to, to, insert: sign + sign, selFrom: to + w, selTo: to + w };
  // The whole lines the picked words are in, and the words in each.
  const lineFrom = value.lastIndexOf('\n', from - 1) + 1;
  const end = value.indexOf('\n', to);
  const lineTo = end < 0 ? value.length : end;
  const lines = value.slice(lineFrom, lineTo).split('\n');
  let at = lineFrom;
  const spans = lines.map((line) => {
    const start = at;
    at += line.length + 1;
    const [s, e] = wordsOf(line, Math.max(0, from - start), Math.min(line.length, to - start));
    return { line, s, e };
  });
  const words = spans.filter((x) => x.e > x.s);
  const on = !words.every((x) => markedIn(x.line, x.s, x.e, mark));
  const out = spans.map((x) => {
    if (x.e <= x.s || markedIn(x.line, x.s, x.e, mark) === on) return x.line;
    return markWords(x.line, x.s, x.e, mark, on) ?? x.line;
  });
  // Where the first words start and the last ones end, in the new text (OPEN and CLOSE come out).
  let text = '', selFrom = -1, selTo = -1;
  out.forEach((line, i) => {
    if (i > 0) text += '\n';
    const x = spans[i];
    const marked = line.includes(OPEN) ? line : x.e > x.s ? x.line.slice(0, x.s) + OPEN + x.line.slice(x.s, x.e) + CLOSE + x.line.slice(x.e) : line;
    for (const ch of marked) {
      if (ch === OPEN) { if (selFrom < 0) selFrom = lineFrom + text.length; } else if (ch === CLOSE) selTo = lineFrom + text.length;
      else text += ch;
    }
  });
  return { from: lineFrom, to: lineTo, insert: text, selFrom, selTo };
}

/** Does title text [s] hold a picture: ![[file]] or ![words](address)? It is never made the words of a link. */
export const holdsPicture = (s: string): boolean => /!\[/.test(s);

/** Add link… on a title in the text box: is the whole title picked (one line of words), or does the link go in at its end? */
export const pickWholeForLink = (title: string): boolean => !title.includes('\n') && title.trim() !== '' && !holdsPicture(title);

/**
 * Can the picked words [from, to) of title [value] be made a link as they are? Not when they cross a line break or cut
 * through signs (half of `**milk**`, part of a link): written as a link, the rest of the line would draw otherwise. Then
 * the link goes in after them instead.
 */
export function linkablePicked(value: string, from: number, to: number): boolean {
  if (from === to) return true;
  const picked = value.slice(from, to);
  if (picked.includes('\n')) return false;
  const lineFrom = value.lastIndexOf('\n', from - 1) + 1;
  const end = value.indexOf('\n', to);
  const line = value.slice(lineFrom, end < 0 ? value.length : end);
  const s = from - lineFrom, e = to - lineFrom;
  const was = pieces(line.slice(0, s) + OPEN + picked + CLOSE + line.slice(e));
  if (!was) return false;
  const address = 'https://forma.invalid/';
  const linked = line.slice(0, s) + linkedText(picked, inlineText(readInline(picked)), address) + line.slice(e);
  const want = [...was.before, ...was.inside.map((r) => ({ ...r, href: address })), ...was.after];
  return same(readInline(linked), want);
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
  // Words emptied in the box keep the picked ones (linkdialog.ts: '' keeps the words as they are).
  const same = picked !== '' && (words === '' || words === inlineText(own));
  let runs: Run[] = same ? own.map((r) => ({ ...r, href: h })) : [{ text: words || (wikiOf(h) ?? h), href: h }];
  if (h === '') runs = runs.map(({ href: _, ...r }) => r);
  // A link to a note is one piece with no marks ([[target|words]]).
  else if (wikiOf(h) !== null) runs = [{ text: inlineText(runs), href: h }];
  return writeInline(runs);
}
