// The plain words of a map's central Node (FN5): what its file name is made from. The first sheet's root topic, first
// line only, in the same words cards and search show (note/words.ts), pictures left out. A table gives none.

import type { XmindDoc } from '../xmind';
import { plainTitle } from '../note/words';
import { titlePieces } from '../note/titletext';
import { splitLineId } from '../note/syntax/lineid';
import { linkAt } from '../note/syntax/link';
import { readMarks } from '../note/syntax/marks';
import { rowCells } from '../note/syntax/table';

/** The words a file is named from a title: its first line, as shown ('' for none, or a table). */
export function nameWords(title: string): string {
  if (title.trimStart().startsWith('|')) return '';
  return plainTitle(title.split(/\r?\n/)[0] ?? '', false).split('\n')[0];
}

/**
 * A title as file names were made before note/words.ts (links show their words, cell markers, <mark> tags and the line
 * id go; other marks stay). Kept only to know what an older file or door was given: a file named that way still follows.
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

const firstSheetTitle = (doc: XmindDoc): string => {
  const raw: unknown = doc.sheets[0]?.rootTopic?.title;
  return typeof raw === 'string' ? raw : '';
};

/** The central Node's words ('' when it has none, or is a table). */
export function rootTitle(doc: XmindDoc): string {
  return nameWords(firstSheetTitle(doc));
}

/** The central Node's words as the rule before made them (see fileWords): what an existing file's name may match. */
export function oldRootTitle(doc: XmindDoc): string {
  const raw = firstSheetTitle(doc);
  if (raw.trimStart().startsWith('|')) return '';
  const line = raw.split(/\r?\n/)[0] ?? '';
  const words = (titlePieces(line) ?? [{ text: line }]).map((p) => ('text' in p ? p.text : ' ')).join('');
  return fileWords(words);
}
