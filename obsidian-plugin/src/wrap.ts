// Breaking a title into lines that fit a width. Pure: the caller passes the
// text measurer, so it can be tested without a canvas.
//
// Xmind (the XMind research notes (not published), "Topic width"): titles wrap at 300 px of
// text by default; a topic with customWidth wraps to fit that box.

/** Xmind's default title wrap width (Bd), text only. */
export const DEFAULT_WRAP = 300;

// CJK and full-width characters can break anywhere; other text breaks at spaces.
const CJK = '⺀-鿿가-힯豈-﫿＀-￯';
const TOKENS = new RegExp(`[${CJK}]|\\s+|[^\\s${CJK}]+`, 'g');

/**
 * Splits [text] into lines no wider than [maxW] (as measured by [widthOf]).
 * Existing line breaks are kept; a word wider than [maxW] is cut by letters.
 *
 * Without [memo] every word added to a line measures the whole line so far (exact, and slow for a long title: a Chinese
 * title of 25 characters reads 25 growing texts). With a [memo] (word -> its width, kept by the caller for one font and
 * as long as that font lasts) each word is measured once and the line's width is the words' widths added up; only a line
 * that comes within a hair of the edge is measured whole, so the break is where the exact way puts it (V4b).
 */
export function wrapLines(text: string, maxW: number, widthOf: (s: string) => number, memo?: Map<string, number>): string[] {
  return memo ? wrapFast(text, maxW, [widthOf], [memo]) : wrapExact(text, maxW, widthOf);
}

/**
 * wrapLines for text that has several looks (plain, bold, code): a line is as wide as its widest look. [widths] says how
 * wide a text is in each look, [memos] keeps each look's words.
 */
export function wrapLooks(text: string, maxW: number, widths: readonly ((s: string) => number)[], memos: readonly Map<string, number>[]): string[] {
  return wrapFast(text, maxW, widths, memos);
}

function wrapExact(text: string, maxW: number, widthOf: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    const push = (): void => {
      out.push(line.trimEnd());
      line = '';
    };
    for (const tok of para.match(TOKENS) ?? []) {
      if (/^\s+$/.test(tok)) {
        if (line !== '') line += tok;
        continue;
      }
      if (widthOf((line + tok).trimEnd()) <= maxW) {
        line += tok;
        continue;
      }
      if (line.trim() !== '') push();
      line = '';
      if (widthOf(tok) <= maxW) {
        line = tok;
        continue;
      }
      // One word too long for a line: cut it by letters.
      for (const ch of tok) {
        if (line !== '' && widthOf(line + ch) > maxW) push();
        line += ch;
      }
    }
    push();
  }
  return out;
}

/**
 * The widths of two texts side by side differ a little from the width of the two together (kerning, rounding). A line
 * whose words add up to within this much of the edge is measured whole; farther from the edge the sum decides.
 */
const NEAR_PX = 2;
const NEAR_REL = 0.02;
/** A memo holds at most this many words; past it, it starts again (a map in many scripts has more distinct words than any page needs). */
const MEMO_MAX = 40_000;

function wrapFast(text: string, maxW: number, looks: readonly ((s: string) => number)[], memos: readonly Map<string, number>[]): string[] {
  const n = looks.length;
  const out: string[] = [];
  /** [s] as wide as its widest look, measured whole. */
  const exact = (s: string): number => {
    let w = 0;
    for (let i = 0; i < n; i++) w = Math.max(w, looks[i](s));
    return w;
  };
  /** The word [s] in each look, into [into]. */
  const wordIn = (s: string, into: number[]): void => {
    for (let i = 0; i < n; i++) {
      const memo = memos[i];
      let w = memo.get(s);
      if (w === undefined) {
        if (memo.size >= MEMO_MAX) memo.clear();
        w = looks[i](s);
        memo.set(s, w);
      }
      into[i] = w;
    }
  };
  const sums = new Array<number>(n).fill(0); // the line so far, each look
  const add = new Array<number>(n).fill(0); // the word to add, each look
  const widest = (a: readonly number[]): number => { let w = 0; for (let i = 0; i < n; i++) w = Math.max(w, a[i]); return w; };
  /** Does [line] + [piece] (the word measured into [add]) fit? Added up, and measured whole only close to the edge. */
  const fits = (line: string, piece: string): boolean => {
    if (line === '') return widest(add) <= maxW;
    let sum = 0;
    for (let i = 0; i < n; i++) sum = Math.max(sum, sums[i] + add[i]);
    const near = NEAR_PX + NEAR_REL * sum;
    if (sum + near <= maxW) return true;
    if (sum - near > maxW) return false;
    return exact(line + piece) <= maxW;
  };
  for (const para of text.split('\n')) {
    // A tab is as wide as the stops it reaches, so it is not the same width beside other words: measured whole, as before.
    if (para.includes('\t')) { out.push(...wrapExact(para, maxW, exact)); continue; }
    let line = '';
    const push = (): void => {
      out.push(line.trimEnd());
      line = '';
      sums.fill(0);
    };
    const take = (piece: string): void => {
      line += piece;
      for (let i = 0; i < n; i++) sums[i] += add[i];
    };
    for (const tok of para.match(TOKENS) ?? []) {
      wordIn(tok, add);
      if (/^\s+$/.test(tok)) {
        if (line !== '') take(tok);
        continue;
      }
      if (fits(line, tok)) { take(tok); continue; }
      if (line.trim() !== '') push();
      line = '';
      sums.fill(0);
      if (widest(add) <= maxW) { take(tok); continue; }
      // One word too long for a line (a long address): cut it by letters, each measured with the line (rare, and the
      // letters of one word kern each other, so these are not added up).
      for (const ch of tok) {
        if (line !== '' && exact(line + ch) > maxW) push();
        line += ch;
      }
      sums.fill(0);
      for (let i = 0; i < n; i++) sums[i] = looks[i](line);
    }
    push();
  }
  return out;
}

/** Width of the spaces at the end of [text]'s last line (wrapLines drops them): the box must reach the caret while typing. */
export function trailingSpaceWidth(text: string, widthOf: (s: string) => number): number {
  const m = /[ \t]+$/.exec(text.slice(text.lastIndexOf('\n') + 1));
  return m ? widthOf(m[0]) : 0;
}

/**
 * [text] wrapped like wrapLines, with each line's width. The spaces at the end of a line break (wrapLines drops them)
 * count in that line's last wrapped line, wherever the caret is, so typing a space in the first of two lines widens
 * the box too. Used only for the text being typed in.
 */
export function wrapWithTails(text: string, maxW: number, widthOf: (s: string) => number): { lines: string[]; widths: number[] } {
  const lines: string[] = [];
  const widths: number[] = [];
  for (const para of text.split('\n')) {
    const wrapped = wrapLines(para, maxW, widthOf);
    const w = wrapped.map(widthOf);
    w[w.length - 1] += trailingSpaceWidth(para, widthOf);
    lines.push(...wrapped);
    widths.push(...w);
  }
  return { lines, widths };
}

/**
 * About how wide one line is: its words' widths added up from [memo] (each word measured once with [widthOf], as the
 * wrapping does). Used where a hair does not matter (the grey bars of words too small to read, space/far.ts).
 */
export function wordsWidth(line: string, widthOf: (s: string) => number, memo: Map<string, number>): number {
  let w = 0;
  for (const tok of line.match(TOKENS) ?? []) {
    let k = memo.get(tok);
    if (k === undefined) {
      if (memo.size >= MEMO_MAX) memo.clear();
      k = widthOf(tok);
      memo.set(tok, k);
    }
    w += k;
  }
  return w;
}
