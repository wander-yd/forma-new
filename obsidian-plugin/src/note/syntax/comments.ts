// The words of a note that are hidden on purpose: <!-- ... --> (HTML, Obsidian) and %% ... %% (Obsidian). A clean copy of
// a space leaves them out (src/share/text.ts). Forma's own marks are written as comments too, a cell's colour and size
// (marks.ts) and a picture's crop (crop.ts): those stay, they hold a colour's name or numbers and nothing else.
// Plain strings only.

import { cropMarkAt } from './crop';
import { readMarks } from './marks';

const OPEN = '<!--', CLOSE = '-->';

/** How long the mark of Forma's own that starts at [i] of [s] is; 0 for any other comment. */
const ownMark = (s: string, i: number): number => {
  const crop = cropMarkAt(s, i);
  return crop ? crop.end - i : readMarks(s.slice(i, s.indexOf(CLOSE, i) + CLOSE.length)).lead.length;
};

/** [code] without the comments that open and close in it (nobody meant to show one); one that only opens is shown code. */
function inCode(code: string): string {
  let out = '', from = 0;
  for (let i = code.indexOf(OPEN); i >= 0; i = code.indexOf(OPEN, i)) {
    const mine = ownMark(code, i), end = code.indexOf(CLOSE, i + 2);
    if (mine > 0) { i += mine; continue; }
    if (end < 0) break;
    out += code.slice(from, i);
    from = i = end + CLOSE.length;
  }
  return out + code.slice(from);
}

const FENCE = /[ \t]*(?:(`{3,})[^`\n]*|(~{3,})[^\n]*)(?:\n|$)/y;

/** Where the code block ends that starts at line start [i] of [s] (the text's end when it is never closed); -1 when none starts there. */
function fenceEnd(s: string, i: number): number {
  FENCE.lastIndex = i;
  const m = FENCE.exec(s);
  if (!m) return -1;
  const mark = m[1] ?? m[2], close = new RegExp(`^[ \\t]*${mark[0]}{${mark.length},}[ \\t]*$`, 'gm');
  close.lastIndex = i + m[0].length;
  return close.exec(s) ? close.lastIndex : s.length;
}

/** Where the `code` ends that starts at [i] of [s]: as many ` again on its line; -1 when there are none, then the ` are words. */
function codeEnd(s: string, i: number, ticks: number): number {
  const line = s.indexOf('\n', i), stop = line < 0 ? s.length : line;
  for (let j = i + ticks; j < stop;) {
    if (s[j] !== '`') { j++; continue; }
    let k = j;
    while (s[k] === '`') k++;
    if (k - j === ticks) return k;
    j = k;
  }
  return -1;
}

/** One pass of [stripHidden], from left to right: whatever opens first, code or a comment, holds what is in it. */
function strip(s: string): string {
  let out = '';
  for (let i = 0; i < s.length;) {
    const start = i === 0 || s[i - 1] === '\n', fence = start ? fenceEnd(s, i) : -1;
    if (fence >= 0) { out += inCode(s.slice(i, fence)); i = fence; continue; }
    if (s[i] === '\\' && s[i + 1] === '`') { out += '\\`'; i += 2; continue; }
    if (s[i] === '`') {
      let ticks = 1;
      while (s[i + ticks] === '`') ticks++;
      const end = codeEnd(s, i, ticks);
      out += end < 0 ? s.slice(i, i + ticks) : inCode(s.slice(i, end));
      i = end < 0 ? i + ticks : end;
      continue;
    }
    if (s.startsWith('%%', i)) {
      const end = s.indexOf('%%', i + 2);
      if (end >= 0) { i = end + 2; continue; }
      out += '%%'; // (with no second one it is typed words: 100%% sure)
      i += 2;
      continue;
    }
    if (s.startsWith(OPEN, i)) {
      const mine = ownMark(s, i);
      if (mine > 0) { out += s.slice(i, i + mine); i += mine; continue; }
      // (<!--> and <!---> are whole comments: the end may share the dashes.)
      const end = s.indexOf(CLOSE, i + 2);
      if (end >= 0) { i = end + CLOSE.length; continue; }
      // Never closed: at the start of a line it hides all that follows, among words the rest of its line.
      const line = s.slice(s.lastIndexOf('\n', i - 1) + 1, i), next = s.indexOf('\n', i);
      i = line.trim() === '' || next < 0 ? s.length : next;
      continue;
    }
    out += s[i++];
  }
  return out;
}

/** [text] without its comments: <!-- ... --> wherever one stands, and %% ... %% outside code. */
export function stripHidden(text: string): string {
  for (let s = text; ;) {
    const next = s.includes(OPEN) || s.includes('%%') ? strip(s) : s; // (what is left may make a new comment)
    if (next === s) return s;
    s = next;
  }
}
