// Links written the way Obsidian writes them, [[target]] or [[target|text]], and the target Forma gives a note box
// or a node: its id, as [[#^id|text]] (the same file) or [[File.forma#^id|text]] (another file). Design 2026-12-14,
// docs/design/internal-links.md. Plain strings only: no Obsidian, no DOM. The [[...]] text itself is read and written
// by syntax/link.ts.
//
// In a note's runs (markdown.ts) such a link is a run whose href is "wiki:" and the target, so it can never be
// mistaken for a real address (html.ts never makes it a real href anyway). The text shown is the text after the bar.

import { linkAt, retarget, wholeLink, writeLink } from './syntax/link';
import { readMarks } from './syntax/marks';
import { rowCells } from './syntax/table';
import { splitLineId } from './syntax/lineid';

/** What a link's href starts with when it was written [[...]]. */
export const WIKI = 'wiki:';

/** The href for target [target] (what is between [[ and the bar). */
export const wikiHref = (target: string): string => WIKI + target;

/** The target of href [href] if it is a [[...]] link, else null. */
export function wikiOf(href: string | undefined): string | null {
  return href !== undefined && href.startsWith(WIKI) ? href.slice(WIKI.length) : null;
}

/** A target taken apart: the file named (empty for this file), the id after #^, or a heading after #. */
export interface WikiParts { file: string; id: string | null; sub: string }

export function parseWiki(target: string): WikiParts {
  const t = target.trim();
  const at = t.indexOf('#');
  if (at < 0) return { file: t, id: null, sub: '' };
  const after = t.slice(at + 1).trim();
  const file = t.slice(0, at).trim();
  return after.startsWith('^') ? { file, id: after.slice(1), sub: '' } : { file, id: null, sub: after };
}

/**
 * Does a target mean the open file [own] (a path)? No file name does, and so does its full path. A bare name
 * ("Trip.forma") may be another file in another folder: the view asks Obsidian which file it means.
 */
export function isLocalTo(parts: WikiParts, own: string): boolean {
  return parts.file === '' || parts.file.toLowerCase() === own.toLowerCase();
}

const MAX_TITLE = 60;

/** A title as the text of a link: no brackets or line breaks, not too long, never empty. */
export function linkText(title: string): string {
  const t = title.replace(/[[\]\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (t === '') return 'Note';
  return t.length > MAX_TITLE ? `${t.slice(0, MAX_TITLE - 1)}…` : t;
}

/** What Copy link puts on the clipboard: [[File.forma#^id|title]] (no file name when [file] is null). */
export function copyLinkText(file: string | null, id: string, title: string): string {
  return writeLink(`${file ?? ''}#^${id}`, linkText(title));
}

/**
 * Text with the links that name the file [own] by its full path made links of the file itself
 * ([[Plans/Trip.forma#^id|x]] to [[#^id|x]]), so they still work after the file is renamed. A link that names only
 * the file's name stays: another file of the same name may be meant.
 */
export function stripOwnFile(text: string, own: string): string {
  const prefix = `${own}#^`;
  return retarget(text, (t) => (t.startsWith(prefix) ? t.slice(own.length) : null));
}

/** A link's address as the Ctrl+K box shows it: [[target]] for a link to a note, else the address itself. */
export const boxText = (href: string): string => {
  const w = wikiOf(href);
  return w === null ? href : writeLink(w, w);
};

/**
 * What the Ctrl+K box holds as a link: [[target]] (or [[target|text]]) is a link to a note, anything else is an
 * address. [text]: the words after the bar, when there are any.
 */
export function fromBox(value: string): { href: string; text: string | null } {
  const l = wholeLink(value);
  return l ? { href: wikiHref(l.target), text: l.text ? linkText(l.text) : null } : { href: value.trim(), text: null };
}

/** Is [text] one [[...]] link (a link copied with Copy link)? Its target, else null. */
export function singleWiki(text: string): string | null {
  return wholeLink(text)?.target ?? null;
}

/**
 * A Node's title as words to read (card, search list, hover): [[target|text]] links show their text, the cell markers
 * a table row carries (<!--bg:yellow-->) are dropped and a row written with bars reads "Day | Plan". Nothing in the
 * file changes: editing still shows the title as written.
 */
export function plainTitle(title: string): string {
  const cell = (c: string): string => {
    let out = '';
    const s = readMarks(c).rest;
    for (let i = 0; i < s.length; i++) {
      const l = s[i] === '[' ? linkAt(s, i) : null;
      if (l) { out += l.text ?? l.target.replace(/^.*#\^?/, ''); i = l.end - 1; } else out += s[i];
    }
    return out.replace(/(\\)?<\/?mark(?:\s[^<>]*)?>/gi, (tag: string, esc?: string) => (esc ? tag : '')).replace(/\\\|/g, '|').trim();
  };
  const t = splitLineId(title.trim()).text; // a title's own line id (^k3x9ab) is not words
  return t.startsWith('|') ? rowCells(t).map(cell).join(' | ') : cell(t);
}
