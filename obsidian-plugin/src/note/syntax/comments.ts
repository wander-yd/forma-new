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

/** One pass of [stripComments]: what is left may make a new comment. */
function strip(s: string): string {
  let out = '', from = 0;
  for (let i = s.indexOf(OPEN); i >= 0; i = s.indexOf(OPEN, i)) {
    const mine = ownMark(s, i);
    if (mine > 0) { i += mine; continue; }
    // (<!--> and <!---> are whole comments: the end may share the dashes.)
    let end = s.indexOf(CLOSE, i + 2);
    if (end >= 0) end += CLOSE.length;
    else {
      // Never closed: at the start of a line it hides all that follows, among words the rest of its line.
      const line = s.slice(s.lastIndexOf('\n', i - 1) + 1, i), next = s.indexOf('\n', i);
      end = line.trim() === '' || next < 0 ? s.length : next;
    }
    out += s.slice(from, i);
    from = i = end;
  }
  return out + s.slice(from);
}

/** [text] without its comments, wherever they stand (in a code block too: nobody meant to show one). */
export function stripComments(text: string): string {
  for (let s = text; ;) {
    const next = s.includes(OPEN) ? strip(s) : s;
    if (next === s) return s;
    s = next;
  }
}

const FENCE = /^[ \t]*(`{3,}|~{3,})/;

/** [text] without what stands between %% and %% on a line, or between lines that start and end with %%. Code keeps them, and so does a %% with no second one. */
export function stripPercents(text: string): string {
  if (!text.includes('%%')) return text;
  const lines = text.split('\n'), out: string[] = [];
  let fence = '';
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    const mark = FENCE.exec(line)?.[1] ?? '';
    if (fence ? mark.startsWith(fence) : mark) { fence = fence ? '' : mark; out.push(line); continue; }
    if (!fence) {
      // (Parts between ` marks are code: every second one.)
      line = line.split('`').map((part, n) => (n % 2 === 0 ? part.replace(/%%.*?%%/g, '') : part)).join('`');
      if (line.trimStart().startsWith('%%')) {
        const end = lines.findIndex((l, n) => n > i && l.includes('%%'));
        if (end > 0) { line = lines[end].slice(lines[end].indexOf('%%') + 2); i = end; }
      }
    }
    out.push(line);
  }
  return out.join('\n');
}
