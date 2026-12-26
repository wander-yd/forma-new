// Where the words of a highlight are in this copy of a book, and what to write down of words that are selected
// (docs/design/read-highlights.md §4). A highlight is found by its words, not by a number: every program counts in its own
// way, but the words of a book are the same. Blanks are passed over, as programs differ in them. Only calculates.

import type { CleanEl } from './clean';
import { type ChapterText, type Spot, chapterText } from './find';
import { BLANK, type MarkPlace, letters } from './marks';
import type { Chapter } from './percent';
import { chapterOf } from './progressfile';

/** Words in a chapter (its index), from before the first letter to behind the last. */
export interface Passage { chapter: number; from: Spot; to: Spot }

/** So many letters before and after are written down… */
const AROUND = 64;
/** …and so many must be the same where the words are in the chapter more than once. */
const ENOUGH = 8;
/** So many letters are compared, and no more: a chapter can be one letter again and again. */
const MOST = 2_000_000;

/** The letters of a chapter without the blanks, and where each is in its text. */
interface Letters { text: ChapterText; all: string; at: Uint32Array }

/**
 * What counts as the words of a chapter, in the order it is tried. The reading written over a word (ruby) and what the book
 * hides do not; but a program may have written the first down, and a hidden note can be marked once a link has shown it.
 */
const VIEWS = [{}, { ruby: true }, { hidden: true }, { ruby: true, hidden: true }];
/** Those that words are written down by: never with the ruby. */
const WRITTEN = [0, 2];

function lettersOf(text: ChapterText): Letters {
  const at = new Uint32Array(text.plain.length), all: string[] = [];
  for (let i = 0; i < text.plain.length; i++) if (!BLANK.test(text.plain[i])) { at[all.length] = i; all.push(text.plain[i]); }
  return { text, all: all.join(''), at: at.slice(0, all.length) };
}

/** Which of two places in a chapter comes first (negative: [a]). A place in an element is before what is in its child there. */
export function compareSpots(a: Spot, b: Spot): number {
  const n = Math.min(a.path.length, b.path.length);
  for (let i = 0; i < n; i++) if (a.path[i] !== b.path[i]) return a.path[i] - b.path[i];
  return a.path.length === b.path.length ? a.offset - b.offset : a.path.length - b.path.length;
}

/** Where words are in some letters ('many': more often than can be compared), how much of what is around them is the same, and whether another place is as good. */
interface Best { start: number; same: number; tie: boolean; count: number }

function bestIn(all: string, words: string, before: string, after: string, progression: number | null): Best | 'many' | null {
  let best: Best | null = null, count = 0, compared = 0;
  const want = progression === null ? null : progression * all.length;
  for (let i = all.indexOf(words); i >= 0; i = all.indexOf(words, i + 1)) {
    count++;
    let b = 0, a = 0;
    while (b < before.length && b < i && before[before.length - 1 - b] === all[i - 1 - b]) b++;
    while (a < after.length && after[a] === all[i + words.length + a]) a++;
    const same = a + b;
    if ((compared += same + 1) > MOST) return 'many';
    const off = want === null ? 0 : Math.abs(i - want), was = best && want !== null ? Math.abs(best.start - want) : 0;
    if (!best || same > best.same || (same === best.same && off < was)) best = { start: i, same, tie: false, count };
    else if (same === best.same && off === was) best.tie = true;
  }
  return best && { ...best, count };
}

/** Finds the highlights of one book. What it worked out is kept: it is asked again at every page. */
export class MarkFinder {
  /** The letters of a chapter by view; null: it is damaged. */
  private readonly views = new Map<number, (Letters | null)[]>();
  /** The paths of what each hides. */
  private readonly hidden = new Map<number, number[][]>();
  private readonly found = new Map<string, Passage | null>();

  /** [tree]: the cleaned chapter; it may throw (a chapter that is damaged). */
  constructor(private readonly chapters: Chapter[], private readonly tree: (chapter: number) => CleanEl) {}

  /** Where the words of [m] are; null when they are not there, or it is not certain where. */
  find(m: MarkPlace): Passage | null {
    const key = JSON.stringify([m.href, m.spine, m.progression, m.text, m.before, m.after]);
    let at = this.found.get(key);
    if (at === undefined) { at = this.look(m); this.found.set(key, at); }
    return at;
  }

  /** The same, with a key that says whether two are on the same words (marks.ts). */
  readonly place = (m: MarkPlace): { key: string; place: Passage } | null => {
    const at = this.find(m), say = (s: Spot): string => `${s.path.join('.')}:${s.offset}`;
    return at && { key: `at ${at.chapter} ${say(at.from)} ${say(at.to)}`, place: at };
  };

  /** What to write down of the words of [chapter] between two places on its page; null when there are none, or they could not be found again. */
  name(chapter: number, from: Spot, to: Spot): MarkPlace | null {
    // (From or into a note that a link has shown: what is hidden counts. Between two places on the page it may not show.)
    const shown = [from, to].some((s) => this.inHidden(chapter, s));
    for (const view of shown ? [...WRITTEN].reverse() : WRITTEN) {
      const l = this.letters(chapter, view), a = l ? this.behind(l, from) : 0, b = l ? this.behind(l, to) : 0;
      if (!l || a >= b) continue;
      const c = this.chapters[chapter], plain = l.text.plain, start = l.at[a], end = l.at[b - 1] + 1;
      const first = Math.max(0, a - AROUND), last = Math.min(l.all.length, b + AROUND);
      const m: MarkPlace = {
        href: c.path, spine: c.spine, progression: a / l.all.length, text: plain.slice(start, end),
        // (With the blank between them and the words, so that the three read on as in the book.)
        before: a === first ? '' : uncut(plain.slice(l.at[first], start)), after: b === last ? '' : uncut(plain.slice(end, l.at[last - 1] + 1)),
      };
      const again = this.find(m);
      return again && again.chapter === chapter && compareSpots(again.from, l.text.spot(start)) === 0 ? m : null;
    }
    return null;
  }

  private look(m: MarkPlace): Passage | null {
    const words = letters(m.text), before = letters(m.before), after = letters(m.after), named = chapterOf(this.chapters, m);
    if (words === '') return null;
    const chapters = named >= 0 ? [named] : this.chapters.map((_, i) => i);
    // Of all views the one where most of what is around the words is the same: they can stand in the page and in a hidden note.
    let found: (Best & { chapter: number; l: Letters; sure: boolean }) | null = null;
    for (let view = 0; view < VIEWS.length; view++) {
      if (view > 0 && chapters.every((c) => this.letters(c, view) === this.letters(c, 0))) continue;
      let best: (Best & { chapter: number }) | null = null, count = 0;
      for (const chapter of chapters) {
        const l = this.letters(chapter, view);
        // (How far in a chapter says nothing when it is not known which.)
        const here = l && bestIn(l.all, words, before, after, named >= 0 ? m.progression : null);
        if (here === 'many') return null;
        if (!here) continue;
        count += here.count;
        if (!best || here.same > best.same) best = { ...here, chapter }; else if (here.same === best.same) best.tie = true;
      }
      if (best && (!found || best.same > found.same)) found = { ...best, l: this.letters(best.chapter, view)!, sure: count === 1 || (!best.tie && best.same >= ENOUGH) };
      if (found?.same === before.length + after.length) break;
    }
    if (!found?.sure) return null;
    const { l, start } = found, to = l.text.spot(l.at[start + words.length - 1]);
    return { chapter: found.chapter, from: l.text.spot(l.at[start]), to: { path: to.path, offset: to.offset + 1 } };
  }

  /** The number of the first letter at or behind [spot]. */
  private behind(l: Letters, spot: Spot): number {
    let lo = 0, hi = l.all.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (compareSpots(l.text.spot(l.at[mid]), spot) < 0) lo = mid + 1; else hi = mid; }
    return lo;
  }

  /** Whether [spot] is in something that the book hides (one with its very path is before it). */
  private inHidden(chapter: number, spot: Spot): boolean {
    this.letters(chapter, 0);
    return this.hidden.get(chapter)?.some((h) => h.length < spot.path.length && h.every((n, i) => spot.path[i] === n)) === true;
  }

  private letters(chapter: number, view: number): Letters | null {
    let views = this.views.get(chapter);
    if (!views) {
      // (To unpack and clean a chapter is the slow part: once.)
      let tree: CleanEl | null = null;
      try { tree = this.tree(chapter); } catch { /* damaged */ }
      const of = (v: number): Letters | null => tree && lettersOf(chapterText(tree, VIEWS[v]));
      const hidden: number[][] = [];
      let ruby = false;
      const walk = (el: CleanEl, path: number[]): void => { el.kids.forEach((k, i) => {
        if (typeof k === 'string') return;
        if ('hidden' in k.attrs) hidden.push([...path, i]);
        ruby ||= k.tag === 'rt' || k.tag === 'rp';
        walk(k, [...path, i]);
      }); };
      if (tree) walk(tree, []);
      // (Most chapters have neither ruby nor what is hidden: then all four are one.)
      const plain = of(0), read = ruby ? of(1) : plain, notes = hidden.length > 0 ? of(2) : plain;
      views = [plain, read, notes, !ruby ? notes : hidden.length > 0 ? of(3) : read];
      this.hidden.set(chapter, hidden);
      this.views.set(chapter, views);
    }
    return views[view];
  }
}

/** Without the half of a character at either end. */
const uncut = (s: string): string => s.replace(/^[\udc00-\udfff]/, '').replace(/[\ud800-\udbff]$/, '');
