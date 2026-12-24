// Merging two versions of a text by line (docs/design/embedded-markdown.md §7.3, EM2): an .md file that a space shows
// was changed in the space and outside it since the text both know. Lines only one side changed are taken from that
// side; where both changed the same line, the side changed later is kept and the caller keeps the other whole text in a
// conflict copy. Every other line stays as it is, byte for byte. A pure calculation.

import { align } from '../core/align';
import type { Side } from './merge';

export interface LinesMerged {
  text: string;
  /** Both sides changed the same line: the side that lost there (its whole text goes into a copy). Null: nothing lost. */
  lost: Side | null;
}

/** Lines [from]..[to) of the base are [lines] on one side. */
interface Hunk { from: number; to: number; lines: string[] }

/** One line that says more about where it is outweighs all that say less (a table has at most 2,000 lines on its short side). */
const MORE = 4096;

/**
 * How sure it is that an equal line on both sides is the same line: words that are there once say it, a line that is
 * there more often less, an empty one hardly. Lined up by empty lines, a line changed on one side and taken away on the
 * other read as two changes apart, and the merge came out in a wrong order without a word.
 */
function sureness(base: string[], side: string[]): (line: string) => number {
  const twice = new Set<string>();
  for (const list of [base, side]) { const seen = new Set<string>(); for (const l of list) { if (seen.has(l)) twice.add(l); seen.add(l); } }
  return (l) => (l.trim() === '' ? 1 : twice.has(l) ? MORE : MORE * MORE);
}

/** What changed from [base] to [side]. */
function hunks(base: string[], side: string[]): Hunk[] {
  const out: Hunk[] = [];
  let i = 0, j = 0;
  for (const [a, b] of [...align(base, side, sureness(base, side)).pairs, [base.length, side.length]]) {
    if (a > i || b > j) out.push({ from: i, to: a, lines: side.slice(j, b) });
    i = a + 1;
    j = b + 1;
  }
  return out;
}

/** Do two changes touch the same lines? Side by side is not the same; two insertions at one spot are not either. */
const overlap = (a: Hunk, b: Hunk): boolean => a.from < b.to && b.from < a.to;

/** How far in [line] stands, a tab as four spaces. */
const inset = (line: string): number => /^[ \t]*/.exec(line)![0].replace(/\t/g, '    ').length;
/** The level of a heading; 0 for any other line. */
const heading = (line: string): number => /^(#{1,6})\s/.exec(line)?.[1].length ?? 0;

/** Does [line] belong to [above], when nothing between them does: is it further in, or under that heading? */
const belongs = (line: string, above: string): boolean => {
  const [l, a] = [heading(line), heading(above)];
  return l > 0 ? a > 0 && a < l : a > 0 || inset(above) < inset(line);
};

/** What [line] says, without how far in it stands, its marker and its box: a card that was moved keeps it. '' when it has no words. */
const said = (line: string): string => { const w = line.trim().replace(/^(?:#{1,6}|[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, ''); return /[\p{L}\p{N}]/u.test(w) ? w : ''; };
/** The words of [line]; of Chinese, each character. */
const tokens = (line: string): string[] => said(line).toLowerCase().match(/\p{Script=Han}|[\p{L}\p{N}]+/gu) ?? [];

/**
 * Is there a line among the [added] of one side that belongs to one right above it which the other side ([changes]) took
 * away? It is under whatever is above that now, a card in another card. (One with a word of it in its place: it was reworded.)
 */
function orphaned(base: string[], changes: Hunk[], added: Hunk[]): boolean {
  let c = 0;
  return added.some(({ from, lines }) => {
    while (c < changes.length && changes[c].to <= from) c++;
    const gone = changes[c - 1] as Hunk | undefined;
    if (!gone || !base.slice(gone.to, from).every((l) => l.trim() === '')) return false;
    const now = new Set(gone.lines.flatMap(tokens));
    const above = base.slice(gone.from, gone.to).filter((l) => said(l) !== '' && !tokens(l).some((w) => now.has(w)));
    return lines.some((line, i) => line.trim() !== '' && above.some((l) => belongs(line, l)) && !lines.slice(0, i).some((l) => l.trim() !== '' && belongs(line, l)));
  });
}

/** Puts [lines] at the end of [out] (one by one: as arguments of push() too many are too much for the stack). */
function add(out: string[], lines: readonly string[]): string[] {
  for (const l of lines) out.push(l);
  return out;
}

/** Lines [from]..[to) of the base as one side has them. */
function applied(base: string[], from: number, to: number, side: Hunk[]): string[] {
  const out: string[] = [];
  let i = from;
  for (const h of side) {
    add(out, base.slice(i, h.from));
    add(out, h.lines);
    i = h.to;
  }
  return add(out, base.slice(i, to));
}

/** Are all of [part] in [whole], in the same order? */
const within = (part: string[], whole: string[]): boolean => align(part, whole).pairs.length === part.length;

const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** The lines with words that are once in [list], and where. */
function places(list: string[]): Map<string, number> {
  const at = new Map<string, number>(), twice = new Set<string>();
  list.forEach((l, i) => { if (at.has(l)) twice.add(l); else if (l.trim() !== '') at.set(l, i); });
  for (const l of twice) at.delete(l);
  return at;
}

function counted(list: string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const l of list) { const w = said(l); if (w !== '') out.set(w, (out.get(w) ?? 0) + 1); }
  return out;
}

/**
 * Is a line in [out] that one side took away and the other moved (it may be what is somewhere else in the map now), or one
 * more often than on either side (both put it in, or each moved something past the other's, so it is at two places)?
 */
function twice(base: string[], mine: string[], theirs: string[], out: string[]): boolean {
  const [b, m, t, o] = [base, mine, theirs, out].map(counted);
  for (const [w, n] of o) {
    const [was, inM, inT] = [b.get(w) ?? 0, m.get(w) ?? 0, t.get(w) ?? 0];
    if (was === 1 && (inM === 0 || inT === 0)) return true;
    if (n > Math.max(was, inM, inT)) return true;
  }
  return false;
}

/**
 * Did the merge put lines in an order that neither side has, or bring back a line one side took away? It can when a
 * line was moved or is there more often: the two sides then line up differently and no change touches another.
 */
function unsure(base: string[], mine: string[], theirs: string[], out: string[]): boolean {
  const at = places(out), sides = [places(mine), places(theirs)], has = [new Set(mine), new Set(theirs)];
  for (const l of places(base).keys()) if (at.has(l) && !(has[0].has(l) && has[1].has(l))) return true;
  return sides.some((side, s) => {
    const other = sides[1 - s];
    let last: string | null = null;
    for (const l of side.keys()) {
      if (!at.has(l)) continue;
      if (last !== null && at.get(last)! > at.get(l)! && !(other.has(last) && other.has(l) && other.get(last)! > other.get(l)!)) return true;
      last = l;
    }
    return false;
  });
}

/**
 * [mine] and [theirs], both made from [base]. [later]: the side changed last. Null for [base]: no shared version is
 * known, so two different texts clash as a whole.
 */
export function mergeLines(base: string | null, mine: string, theirs: string, later: Side): LinesMerged {
  if (mine === theirs || theirs === base) return { text: mine, lost: null };
  if (mine === base) return { text: theirs, lost: null };
  const loser: Side = later === 'mine' ? 'theirs' : 'mine';
  if (base === null) return { text: later === 'mine' ? mine : theirs, lost: loser };

  const b = base.split('\n');
  const mineLines = mine.split('\n'), theirLines = theirs.split('\n');
  const M = hunks(b, mineLines), T = hunks(b, theirLines);
  const out: string[] = [];
  let at = 0, m = 0, t = 0;
  let clash = false;
  while (m < M.length || t < T.length) {
    // The next group of changes that touch each other.
    const ms: Hunk[] = [], ts: Hunk[] = [];
    const mineFirst = t >= T.length || (m < M.length && before(M[m], T[t]));
    const first = mineFirst ? M[m++] : T[t++];
    (mineFirst ? ms : ts).push(first);
    let from = first.from, to = first.to;
    for (let more = true; more;) {
      more = false;
      const now: Hunk = { from, to, lines: [] };
      if (m < M.length && overlap(now, M[m])) { to = Math.max(to, M[m].to); from = Math.min(from, M[m].from); ms.push(M[m++]); more = true; }
      if (t < T.length && overlap({ from, to, lines: [] }, T[t])) { to = Math.max(to, T[t].to); from = Math.min(from, T[t].from); ts.push(T[t++]); more = true; }
    }
    add(out, b.slice(at, from));
    at = to;
    const was = b.slice(from, to), x = applied(b, from, to, ms), y = applied(b, from, to, ts);
    // Lines added at the same spot on both sides: those of one side once more in the other's are there once.
    if (!mineFirst && ms.length === 0 && from === to && m < M.length && M[m].from === from && M[m].to === to) {
      const mineToo = M[m].lines;
      if (within(mineToo, y)) m++;
      else if (within(y, mineToo)) continue; // mine, next, has them all
    }
    if (ts.length === 0) add(out, x);
    else if (ms.length === 0 || same(x, y)) add(out, y);
    else if (x.length === was.length && y.length === was.length) {
      // As many lines as before on both sides: line by line, so two neighbours changed apart are no clash.
      x.forEach((line, i) => {
        if (line === y[i] || y[i] === was[i]) out.push(line);
        else if (line === was[i]) out.push(y[i]);
        else { clash = true; out.push(later === 'mine' ? line : y[i]); }
      });
    } else {
      clash = true;
      add(out, later === 'mine' ? x : y);
    }
  }
  add(out, b.slice(at));
  clash ||= orphaned(b, T, M) || orphaned(b, M, T) || unsure(b, mineLines, theirLines, out) || twice(b, mineLines, theirLines, out);
  return { text: out.join('\n'), lost: clash ? loser : null };
}

/** Which of two changes comes first: the one higher up; at one spot an insertion before a change, and theirs (on disk already) before mine. */
function before(mine: Hunk, theirs: Hunk): boolean {
  if (mine.from !== theirs.from) return mine.from < theirs.from;
  if (mine.from === mine.to && theirs.from === theirs.to) return false;
  return mine.from === mine.to;
}
