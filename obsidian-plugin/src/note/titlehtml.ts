// A Node's title drawn by the note renderer (refactor step 4): the title as the small tree of HTML a note is drawn from
// (html.ts), so a bold word, a link, a picture, a video or a PDF looks the same in a Node as in a note box. Only titles
// that have something to draw come here ([isRich]); a title of plain words is SVG text (space/render.ts), which is what
// keeps a big map fast. Plain data, no page.
//
// Unlike a note, every line of a title is a line of words: "# ", "- " and "1. " are what was typed, not a heading or a
// list. A picture, video, sound, PDF or other file written anywhere in a line stands on a row of its own, in order.
// (A picture written the standard way, ![alt](path), is still words, as in a note box: embedded-markdown.md, EM3.)

import { fileKind } from '../attach/embed';
import { embedNode } from '../attach/markup';
import { type Attached, type Pictures, shownKey } from '../attach/shown';
import { lineKids } from './html';
import { type HNode, el } from './htree';
import { type Run, inlineText, tidyRuns } from './markdown';
import { type Embed, embedsIn } from './syntax/embed';
import { CHECK_GLYPH, type Check, titleRuns } from './titletext';

/** One row of a title: words, or an attachment. */
type Row = { runs: Run[] } | { embed: Embed };

/** The attachments a title line shows, with where each is written. Nothing for a row of a table; a note (![[Plan]]) stays words. */
function shownIn(line: string): { start: number; end: number; embed: Embed }[] {
  if (!line.includes('![[') || line.trimStart().startsWith('|')) return [];
  return embedsIn(line).filter((e) => e.form === 'wiki' && fileKind(e.embed.target) !== 'note');
}

/** The attachments of a title, in order. */
function titleEmbeds(text: string): Attached[] {
  return text.includes('![[') ? text.split('\n').flatMap((line) => shownIn(line).map((e) => e.embed)) : [];
}

/** The rows a title shows, top to bottom. [files]: its attachments are drawn (else they are words). */
function rowsOf(text: string, check: Check | undefined, files: boolean): Row[] {
  const out: Row[] = [];
  text.split('\n').forEach((line, n) => {
    const found = files ? shownIn(line) : [];
    const words = (from: number, to: number): string => {
      let s = line.slice(from, to);
      // Words next to an attachment lose the spaces there.
      if (from > 0) s = s.trimStart();
      if (to < line.length) s = s.trimEnd();
      return s;
    };
    const mine: Row[] = [];
    let from = 0;
    const add = (s: string): void => { if (s.trim() !== '' || found.length === 0) mine.push({ runs: titleRuns(s) ?? [{ text: s }] }); };
    for (const e of found) {
      add(words(from, e.start));
      mine.push({ embed: e.embed });
      from = e.end;
    }
    add(words(from, line.length));
    // The to-do's box goes before the first words; before a first picture, in a row of its own.
    if (n === 0 && check !== undefined) {
      const first = mine[0];
      if ('runs' in first) first.runs = tidyRuns([{ text: `${CHECK_GLYPH[check]} ` }, ...first.runs]);
      else mine.unshift({ runs: [{ text: CHECK_GLYPH[check] }] });
    }
    out.push(...mine);
  });
  return out;
}

/** Has the title something to draw that plain words do not have: a mark, a link, a to-do's box, an attachment ([files]: they are drawn)? */
export function isRich(text: string, check: Check | undefined, files: boolean): boolean {
  return check !== undefined || text.split('\n').some((line) => titleRuns(line) !== null || (files && shownIn(line).length > 0));
}

/** The words a title shows, without the symbols: one for each row of words. */
export function titleWords(text: string, check: Check | undefined, files: boolean): string[] {
  return rowsOf(text, check, files).flatMap((r) => ('runs' in r ? [inlineText(r.runs)] : []));
}

/** Does the title show an attachment (a picture or a file card)? */
export const hasFiles = (text: string): boolean => text.includes('![[') && text.split('\n').some((line) => shownIn(line).length > 0);

/** What besides its text decides how a title is drawn: which of its files the vault has, and the picture sizes learned (html.ts pictureKey). */
export function titleKey(text: string, pics: Pictures | undefined): string {
  return pics && text.includes('![[') ? shownKey(titleEmbeds(text), pics) : '';
}

/** How a title is told from the page: its pictures are numbered in this order (titletext.ts titlePictureCount). */
export const TITLE_PICTURE = 'title-picture';

/** The title as the tree the map draws. A picture is no wider than [room], the width the words wrap at. */
export function titleTree(text: string, check: Check | undefined, room: number, pics?: Pictures): HNode {
  return el('div', rowsOf(text, check, pics !== undefined).map((r) => {
    if ('runs' in r) return el('p', lineKids(r.runs), { class: 'fn-p' });
    const line = embedNode({ ...r.embed, depth: 0 }, pics, room);
    // A picture can be picked and resized (space/titlepictures.ts); the browser must not start a drag of its own with it.
    const inside = typeof line === 'string' ? null : line.kids[0];
    if (inside && typeof inside !== 'string' && fileKind(r.embed.target) === 'image') inside.attrs = { ...inside.attrs, 'data-forma': TITLE_PICTURE, draggable: 'false' };
    return line;
  }), { class: 'fn-note fn-title' });
}
