// The plain words of a map's central Node (FN5): what its file name is made from. The first sheet's root topic, as the
// reader sees it (marks, link brackets and line ids dropped), first line only, pictures left out. A table gives none.

import type { XmindDoc } from '../xmind';
import { titlePieces } from '../note/titletext';
import { splitLineId } from '../note/syntax/lineid';
import { linkAt } from '../note/syntax/link';
import { readMarks } from '../note/syntax/marks';
import { rowCells } from '../note/syntax/table';

/**
 * A title as the words a file name is made from: links show their words, cell markers, <mark> tags and the line id go.
 * Not note/words.ts yet: a changed result would rename files, so that move is a step of its own.
 */
export function fileWords(title: string): string {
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

/** The central Node's words ('' when it has none, or is a table). */
export function rootTitle(doc: XmindDoc): string {
  const raw = doc.sheets[0]?.rootTopic?.title;
  if (typeof raw !== 'string' || raw.trimStart().startsWith('|')) return '';
  const line = raw.split(/\r?\n/)[0] ?? '';
  const words = (titlePieces(line) ?? [{ text: line }]).map((p) => ('text' in p ? p.text : ' ')).join('');
  return fileWords(words);
}
