// Find in a book: the words of a cleaned chapter (clean.ts) as one text, and where in its tree a match lies, so the
// reader can go to the same place on the page. draw.ts makes one node for each piece of the tree, in the same order.
// Only calculates.

import type { CleanEl } from './clean';

/** A place in a chapter: the child numbers that lead to a text, and how many characters into it. */
export interface Spot { path: number[]; offset: number }
export interface Match { from: Spot; to: Spot; before: string; match: string; after: string }

/** What a line ends at: words on both sides of it are not one. */
export const BLOCKS = new Set('aside blockquote br caption col dd div dl dt figcaption figure h1 h2 h3 h4 h5 h6 header hr li ol p pre section table tbody td tfoot th thead tr ul'.split(' '));
/** Not searched (nor is what the book hides): the reading written over a word. */
const SKIP = new Set(['rt', 'rp']);
const AROUND = 30;

export interface ChapterText {
  /** Lower case, one space for any run of white space, a line end between blocks. */
  folded: string;
  /** The same as written. */
  plain: string;
  /** Where character i of [plain] is. */
  spot(i: number): Spot;
}

const fold = (c: string): string => { const low = c.toLowerCase(); return low.length === c.length ? low : c; };

/** [also]: what else counts as words of the chapter: the reading written over a word, and what the book hides. */
export function chapterText(tree: CleanEl, also: { ruby?: boolean; hidden?: boolean } = {}): ChapterText {
  // (By the letter: to look at the end of a text that grows takes longer each time, and some books are one chapter.)
  const letters: string[] = [];
  /** For each piece: where it starts in the text, its path, and for each character kept its offset in the piece. */
  const pieces: { start: number; path: number[]; offsets: number[] }[] = [];
  const gap = (mark: ' ' | '\n'): void => {
    const last = letters.length === 0 ? undefined : letters[letters.length - 1];
    if (last === undefined || last === '\n') return;
    if (last === ' ') { if (mark === ' ') return; letters.pop(); pieces[pieces.length - 1]?.offsets.pop(); }
    letters.push(mark);
  };
  const walk = (el: CleanEl, path: number[]): void => {
    el.kids.forEach((k, i) => {
      if (typeof k === 'string') {
        const piece = { start: letters.length, path: [...path, i], offsets: [] as number[] };
        pieces.push(piece);
        for (let j = 0; j < k.length; j++) {
          if (/\s/.test(k[j])) {
            const before = letters.length;
            gap(' ');
            if (letters.length > before) piece.offsets.push(j);
          } else { letters.push(k[j]); piece.offsets.push(j); }
        }
        return;
      }
      if ((SKIP.has(k.tag) && !also.ruby) || ('hidden' in k.attrs && !also.hidden)) return;
      const block = BLOCKS.has(k.tag);
      if (block) gap('\n');
      walk(k, [...path, i]);
      if (block) gap('\n');
    });
  };
  walk(tree, []);
  const plain = letters.join(''), folded = letters.map(fold).join('');
  const spot = (i: number): Spot => {
    // The last piece that starts at or before i and has that character.
    let lo = 0, hi = pieces.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (pieces[mid].start <= i) lo = mid; else hi = mid - 1; }
    while (lo > 0 && pieces[lo].offsets.length <= i - pieces[lo].start) lo--;
    const p = pieces[lo];
    return { path: p.path, offset: p.offsets[i - p.start] };
  };
  return { folded, plain, spot };
}

/** The words to look for, folded as a chapter's are. */
export const foldQuery = (q: string): string => [...q.replace(/\s+/g, ' ').trim()].map(fold).join('');

/** Where [query] (from foldQuery) is in [text], at most [limit] times. */
export function findIn(text: ChapterText, query: string, limit: number): Match[] {
  const out: Match[] = [];
  if (query === '') return out;
  for (let i = text.folded.indexOf(query); i >= 0 && out.length < limit; i = text.folded.indexOf(query, i + query.length)) {
    const end = i + query.length, last = text.spot(end - 1);
    // The words around it are those of its own line.
    const before = text.plain.slice(Math.max(0, i - AROUND), i), after = text.plain.slice(end, end + AROUND);
    out.push({
      from: text.spot(i), to: { path: last.path, offset: last.offset + 1 },
      before: before.slice(before.lastIndexOf('\n') + 1), match: text.plain.slice(i, end).replace(/\n/g, ' '), after: after.split('\n')[0],
    });
  }
  return out;
}
