// Tab / Shift+Tab inside an editing box: indent or outdent the lines the caret or selection touches.
// Spaces, not a tab character, so the box measures and wraps them as it does any other indent.

export const INDENT = '    ';

export interface Edit { value: string; start: number; end: number }

/** Where the line holding offset [i] starts. */
const lineStart = (v: string, i: number): number => i <= 0 ? 0 : v.lastIndexOf('\n', i - 1) + 1;

/**
 * Indents (or, with [back], outdents) every line touched by the selection [start]..[end] of [value]. Outdent takes one
 * indent step (up to four spaces, or one tab) off each line. The selection keeps covering the same text.
 */
export function indentLines(value: string, start: number, end: number, back: boolean): Edit {
  const from = lineStart(value, start);
  // A selection that ends right after a line break does not touch the next line.
  const last = end > start && value[end - 1] === '\n' ? end - 1 : end;
  let to = value.indexOf('\n', last);
  if (to < 0) to = value.length;
  const lines = value.slice(from, to).split('\n');
  let s = start, e = end, pos = from;
  const out = lines.map((line) => {
    let cut = 0; // characters added (+) or removed (-) at this line's start
    let next = line;
    if (!back) { next = INDENT + line; cut = INDENT.length; }
    else {
      const m = /^( {1,4}|\t)/.exec(line);
      if (m) { next = line.slice(m[0].length); cut = -m[0].length; }
    }
    const at = pos;
    pos += line.length + 1;
    // An offset inside the line moves with its text (never before the line's start). One at the line's very start
    // moves when text is added, as a caret does; a selection's end there is the line before's, so it stays.
    const move = (p: number, isEnd: boolean): number =>
      p > at ? (cut < 0 ? -Math.min(-cut, p - at) : cut) : p === at && cut > 0 && !(isEnd && end > start) ? cut : 0;
    s += move(start, false);
    e += move(end, true);
    return next;
  });
  return { value: value.slice(0, from) + out.join('\n') + value.slice(to), start: s, end: e };
}
