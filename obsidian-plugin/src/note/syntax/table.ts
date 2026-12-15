// The bars of a pipe table in a note's text: which ones are cell borders, and escaping the ones that are words (\|),
// in a cell and in a line right under a table (so it is not read as one more row). Plain strings only.

import { linkAt } from './link';
import { codeEnd } from './scan';

/** [s] split at every `|` that no backslash comes before (a regex lookbehind would do it, but iOS before 16.4 cannot read one). */
function splitBars(s: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (let i = 0; i < s.length; i++) if (s[i] === '|' && s[i - 1] !== '\\') { out.push(s.slice(from, i)); from = i + 1; }
  out.push(s.slice(from));
  return out;
}

/**
 * A link whose bar need not be escaped in a row: [[#^id|text]] as typed in a plain text box (a phone). Only a tight
 * one: no spaces around its target or its one bar, no code. Anything looser ([[a | b]]) splits at its bars, as before.
 */
function tightLink(s: string, i: number): number {
  const l = linkAt(s, i);
  if (!l) return -1;
  const raw = s.slice(i + 2, l.end - 2);
  const bars = splitBars(raw);
  if (bars.length > 2 || raw.includes('`') || l.target !== l.target.trim()) return -1;
  if (bars.length === 2 && (/\s$/.test(bars[0].replace(/\\$/, '')) || /^\s/.test(bars[1]))) return -1;
  return l.end;
}

/**
 * A table row's cells as written: the outer bars dropped, split at bars that are not escaped and not inside a tight
 * link (tightLink: [[#^id|text]] typed in a plain text box keeps its bar unescaped; it is still one cell).
 */
export function rowCells(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') { cur += '\\|'; i++; continue; }
    if (s[i] === '[' && s[i - 1] !== '\\') {
      const end = tightLink(s, i);
      if (end > 0) { cur += s.slice(i, end); i = end - 1; continue; }
    }
    if (s[i] === '|') { cells.push(cur); cur = ''; continue; }
    cur += s[i];
  }
  cells.push(cur);
  return cells;
}

/** Has a bar that is not escaped. */
export const hasBar = (line: string): boolean => /(^|[^\\])\|/.test(line);

/** Has a bar that is not escaped and not in a code span (what keeps a table's rows going). */
export function barOutsideCode(line: string): boolean {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\') i++;
    else if (line[i] === '`') i = codeEnd(line, i) - 1;
    else if (line[i] === '|') return true;
  }
  return false;
}

/** [line] with its bars outside code escaped, so it does not read as one more row of a table above it. */
export function escapeRowBars(line: string): string {
  let out = '';
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\') { out += line.slice(i, i + 2); i++; }
    else if (line[i] === '`') { const e = codeEnd(line, i); out += line.slice(i, e); i = e - 1; }
    else out += line[i] === '|' ? '\\|' : line[i];
  }
  return out;
}
