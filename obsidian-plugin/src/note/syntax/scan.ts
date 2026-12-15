// Small scanning pieces the note syntax shares: where an inline code span ends, and the bar escaped in a table
// (a | that is a word, not a cell border, is written \|). Plain strings only: no Obsidian, no DOM.

/** Where the code span opened by [n] backticks at [i] closes (the closing run's start), or -1. */
export function codeClose(s: string, i: number, n: number): number {
  for (let j = i + n; j < s.length;) {
    const at = s.indexOf('`', j);
    if (at < 0) return -1;
    let m = 1;
    while (s[at + m] === '`') m++;
    if (m === n) return at;
    j = at + m;
  }
  return -1;
}

/** The index just past the code span (or the lone backtick run) starting at [i]. */
export function codeEnd(s: string, i: number): number {
  let n = 1;
  while (s[i + n] === '`') n++;
  const close = codeClose(s, i, n);
  return close < 0 ? i + n : close + n;
}

/** Every bar written \| (the text of a table cell). */
export const escapeBars = (s: string): string => s.replace(/\|/g, '\\|');

/** Every \| read as a bar. */
export const unescapeBars = (s: string): string => s.replace(/\\\|/g, '|');
