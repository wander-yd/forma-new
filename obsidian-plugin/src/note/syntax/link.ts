// The one grammar of a link in a note's text, as Obsidian writes it: [[target]] or [[target|text]]. A picture or
// file line is the same with "!" in front (embed.ts). Design 2026-12-14, docs/design/internal-links.md.
//
// The target has no brackets, bar or line break, and no backslash right before the bar. The bar may be written \| :
// in a table cell, and in a line right under a table, every bar is (table.ts), and the link still reads the same.
// Plain strings only: no Obsidian, no DOM.

import { unescapeBars } from './scan';

const LINK = /^\[\[((?:[^[\]\n|\\]|\\(?!\|))*)(?:\\?\|([^[\]\n]*))?\]\]/;
/** A link whose last bracket was just typed, at the end of the words before the caret: what is before it, the target, the words after the bar. Not a picture (![[...]]). */
export const TYPED_LINK = /(^|[^!\\[])\[\[([^[\]|\n\\\ufffc]+)(?:\|([^[\]\n\ufffc]*))?\]\]$/;
/** How far a [[...]] is looked for inside a line of text (a link there is not longer than this). */
const MAX = 600;

/** A link read from text: what is between [[ and the bar, the words after the bar (none: no bar), where it ends. */
export interface Link { target: string; text?: string; end: number }

/** The link that starts at [i] of [s] ("[["), or null: not one, or its target is empty. [max]: how far to look. */
export function linkAt(s: string, i: number, max = MAX): Link | null {
  if (s[i] !== '[' || s[i + 1] !== '[') return null;
  const m = LINK.exec(s.slice(i, i + max));
  if (!m || m[1].trim() === '') return null;
  return { target: m[1], ...(m[2] !== undefined ? { text: unescapeBars(m[2]) } : {}), end: i + m[0].length };
}

/** [text] when it is one link and nothing else (spaces around it aside), else null. */
export function wholeLink(text: string): Link | null {
  const t = text.trim();
  const l = linkAt(t, 0, t.length);
  return l && l.end === t.length ? l : null;
}

/** Every link written in [text], in order (the shown words of one are its text, else its target). */
export function linksIn(text: string): Link[] {
  const out: Link[] = [];
  for (let i = text.indexOf('[['); i >= 0; i = text.indexOf('[[', i)) {
    const l = linkAt(text, i);
    if (l) out.push(l);
    i = l ? l.end : i + 1;
  }
  return out;
}

/** [[target|text]], or [[target]] when the text is the target or empty; brackets and line breaks cannot be in the text. */
export function writeLink(target: string, text: string): string {
  const t = text.replace(/[[\]]+/g, ' ').replace(/\s*\n\s*/g, ' ');
  return t === target || t === '' ? `[[${target}]]` : `[[${target}|${t}]]`;
}

/**
 * [text] with the target of each link changed where [to] says (null: left as it is). Only the target changes: the
 * bar, as written, and the words after it stay. Picture and file lines (![[...]]) are links too.
 */
export function retarget(text: string, to: (target: string) => string | null): string {
  let out = '';
  let from = 0;
  for (let i = text.indexOf('[['); i >= 0; i = text.indexOf('[[', i)) {
    const l = linkAt(text, i);
    if (!l) { i++; continue; }
    const next = to(l.target);
    if (next !== null && next !== l.target) {
      out += text.slice(from, i + 2) + next;
      from = i + 2 + l.target.length;
    }
    i = l.end;
  }
  return from === 0 ? text : out + text.slice(from);
}

/**
 * "[[Name]](" or its brackets escaped ("\\[\\[Name\\]\\](") at [i]: the name and where the "(" ends. What an earlier paste left of a
 * [[Name]](url) written as plain words; markdown.ts reads it with the address after it.
 */
export function plainWikiHead(s: string, i: number): { name: string; end: number } | null {
  const m = /^(?:\[\[|\\\[\\\[)([^[\]\\\n|]+)(?:\]\]|\\\]\\\])\(/.exec(s.slice(i, i + 400));
  return m && m[1].trim() !== '' ? { name: m[1].trim(), end: i + m[0].length } : null;
}
