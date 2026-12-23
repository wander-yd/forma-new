// Words typed in a Node's title that mean something (design docs/design/typing-tags-priority.md, I2): "#waiting" is a tag,
// "!1" to "!3" a priority. This finds one at the caret and says how to take it out of the words. Pure calculation: no
// page, no Obsidian. Both widths of the signs and digits work (a Chinese keyboard types ＃ ！ １). A "#" is often meant as
// itself ("# " a heading, "#1", "#ff8800", a link's "#part"), so those never start a tag.

/** What the caret is at the end of: a tag being typed ([query] so far) or a complete priority. [start] to [end] is the whole word. */
export type Trigger =
  | { kind: 'tag'; start: number; end: number; query: string }
  | { kind: 'priority'; start: number; end: number; priority: 1 | 2 | 3 };

/** What the Node being typed in can take. [bare]: a "#" alone at a line's start lists the tags too (quick capture's box; elsewhere it may be a heading). */
export interface Takes { tag: boolean; priority: boolean; bare?: boolean }

import { findLinkTrigger } from './note/syntax/linktrigger';

const HASH = /[#＃]/;
const SIGN = /[#＃@＠]/;
/** A sign may follow a Chinese character with no space between (the width of the text there is no word break). */
const CJK = /(?![Ａ-Ｚａ-ｚ０-９])[　-鿿豈-﫿＀-￯]/;
const WORD = /[\p{L}\p{N}_-]/u;
const BLANK = /\s/;
/** A tag has a letter (or a picture sign) in it: "#1", "#12)" and "#-" are numbers and punctuation. */
const NAMED = /\p{L}|\p{Extended_Pictographic}/u;
/** A colour code: 6 or 8 hex digits with a number among them ("#ff8800"; "#facade" stays a word). */
const COLOUR = /^(?=.*\d)(?:[0-9a-f]{6}|[0-9a-f]{8})$/i;

/**
 * May the sign at [j] of [word] (the run of letters since the last blank) start something? Right after a space or a line's
 * start, or after a Chinese character: never after a letter, a digit or . _ - / : ( ("C#", "me@mail.com", "page#part").
 */
export function mayStart(word: string, j: number): boolean {
  return j === 0 || (CJK.test(word[j - 1]) && !SIGN.test(word[j - 1]));
}

/** The trigger the caret is at the end of in [text], null when there is none. Only what [can] takes is found. */
export function findTrigger(text: string, caret: number, can: Takes): Trigger | null {
  if (caret < 1 || caret > text.length) return null;
  // A word still going on after the caret is not the end of the word: the rest would be left behind.
  const next = text[caret];
  if (next !== undefined && WORD.test(next)) return null;
  let ws = caret;
  while (ws > 0 && !BLANK.test(text[ws - 1])) ws--;
  const word = text.slice(ws, caret);
  const kind = (start: number): boolean => {
    // Not inside `code` or a [[link]] being typed.
    const before = text.slice(0, start);
    if ((before.split('`').length - 1) % 2 === 1) return false;
    return before.lastIndexOf('[[') <= before.lastIndexOf(']]') && findLinkTrigger(before, before.length) === null;
  };
  const p = /^[!！]([1-3１-３])$/.exec(word);
  if (p) {
    if (!can.priority || !kind(ws)) return null;
    const n = Number(p[1].replace(/[１-３]/, (d) => String(d.charCodeAt(0) - 0xff10)));
    return { kind: 'priority', start: ws, end: caret, priority: n as 1 | 2 | 3 };
  }
  if (!can.tag) return null;
  let j = word.length - 1;
  while (j >= 0 && !HASH.test(word[j])) j--;
  if (j < 0 || !mayStart(word, j)) return null;
  const start = ws + j;
  if (!kind(start)) return null;
  const query = text.slice(start + 1, caret);
  if (query === '') {
    // "#" first on a line is likely a heading being typed ("# "): the list waits for a letter.
    const lead = text.slice(0, start);
    if (!can.bare && lead.slice(lead.lastIndexOf('\n') + 1).trim() === '') return null;
  } else if (!NAMED.test(query) || COLOUR.test(query)) return null;
  return { kind: 'tag', start, end: caret, query };
}

const gap = (c: string | undefined): boolean => c === ' ' || c === '\t';

/**
 * [text] without the word from [start] to [end], and where the caret goes. The space beside it goes too, so no double
 * space is left ("buy milk @wait" is "buy milk"; "buy @wait milk" is "buy milk"); a line break stays.
 */
export function takeOut(text: string, start: number, end: number): { text: string; caret: number } {
  const before = text[start - 1], after = text[end];
  if (start > 0 && gap(before) && (after === undefined || gap(after) || after === '\n')) {
    return { text: text.slice(0, start - 1) + text.slice(end), caret: start - 1 };
  }
  // A space after goes with the word only at a line's start: after a character with no space, it separates the words.
  if (gap(after) && (start === 0 || before === '\n')) return { text: text.slice(0, start) + text.slice(end + 1), caret: start };
  return { text: text.slice(0, start) + text.slice(end), caret: start };
}
