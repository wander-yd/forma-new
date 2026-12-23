// The plain words of a Node's title and of a note's text: what cards, the outline, the path and search show. None of
// the symbols the file stores it with (**, ==, backslashes, <br>, tags, cell markers, a picture's ![[...]]). Nothing
// in the file changes: editing still shows the text as written. (A copy to other apps keeps more: share.ts.)

import { baseName, fileKind } from '../attach/embed';
import { Run, plainText, readInline, readMarkdown } from './markdown';
import { replaceEmbeds } from './syntax/embed';
import { splitLineId } from './syntax/lineid';
import { readMarks } from './syntax/marks';
import { rowCells } from './syntax/table';
import { wikiOf } from './wikilink';

/** Where pictures and files were, with the spaces around them. */
const GAP = /[ \t]*(?:\uE000\d*\uE001[ \t]*)+/g;

/**
 * The words of one line's runs, and the names of its pictures. A picture leaves no words (no "![[pic.png|300]]"); a
 * file written among words is named, as the Node shows it as words.
 */
function say(runs: Run[]): { words: string; pictures: string[] } {
  const pictures: string[] = [];
  const files: string[] = [];
  let out = '';
  runs.forEach((r, i) => {
    let text = r.text;
    if (r.marks?.includes('code')) { out += text; return; }
    if (wikiOf(r.href) === text) text = text.replace(/^.*#\^?/, ''); // a link with no words of its own
    const next = runs[i + 1]?.href;
    if (next !== undefined && wikiOf(next) === null && text.endsWith('!')) text = text.slice(0, -1); // ![alt](address)
    out += replaceEmbeds(text, (e) => {
      const name = e.alias ?? baseName(e.target);
      if (fileKind(e.target) === 'image') { pictures.push(name); return '\uE000\uE001'; }
      files.push(name);
      return `\uE000${files.length - 1}\uE001`;
    });
  });
  const words = out.replace(GAP, (gap: string) => {
    const named = [...gap.matchAll(/\uE000(\d+)\uE001/g)].map((m) => files[Number(m[1])]);
    if (!named.length) return /[ \t]/.test(gap) ? ' ' : '';
    return `${/^[ \t]/.test(gap) ? ' ' : ''}${named.join(' ')}${/[ \t]$/.test(gap) ? ' ' : ''}`;
  });
  return { words: words.trim(), pictures };
}

/** The words of parsed runs; pictures with no words beside them are named. */
export function runWords(runs: Run[]): string {
  const { words, pictures } = say(runs);
  return words || pictures.join(' ');
}

const MARK_TAG = /(\\)?<\/?mark(?:\s[^<>]*)?>/gi;
const DELIMITER = /^[\s|:-]*-[\s|:-]*$/;

/**
 * A Node's title as words to read, a line a line: marks go, links show their words, pictures are left out (named
 * when the title has no words) and a table reads "Day | Plan", one row a line.
 */
export function plainTitle(title: string): string {
  if (!/[\\*_~=`<[|^]/.test(title)) return title.trim(); // nothing in it could be a symbol
  const pictures: string[] = [];
  const words = (s: string): string => {
    const line = readMarks(s).rest.replace(MARK_TAG, (tag: string, escaped?: string) => (escaped ? tag : ''));
    const said = say(readInline(line));
    pictures.push(...said.pictures);
    return said.words;
  };
  const out: string[] = [];
  let inTable = false;
  // (a title's own line id, ^k3x9ab, is not words)
  for (const line of splitLineId(title.trim()).text.split('\n')) {
    const row = line.trimStart().startsWith('|');
    if (row && inTable && DELIMITER.test(line)) continue;
    inTable = row;
    out.push(row ? rowCells(line.trim()).map((c) => words(c).replace(/\n/g, ' ')).join(' | ') : words(line));
  }
  return out.filter((l) => l !== '').join('\n').trim() || pictures.join(' ');
}

/** A note's text as words, a line a block: list numbers and bullets stay, table cells are split by tabs. */
export function plainNote(markdown: string): string {
  return markdown.trim() === '' ? '' : plainText(readMarkdown(markdown), runWords);
}
