// The plain words of a Node's title and of a note's text: what cards, the outline, the path and search show. None of
// the symbols the file stores it with (**, ==, backslashes, <br>, tags, cell markers, a picture's ![[...]]). Nothing
// in the file changes: editing still shows the text as written. (A copy to other apps keeps more: share.ts.)

import { baseName, fileKind } from '../attach/embed';
import { Run, plainText, readInline, readMarkdown } from './markdown';
import { replaceEmbeds } from './syntax/embed';
import { stripLineIds } from './syntax/lineid';
import { readMarks } from './syntax/marks';
import { rowCells } from './syntax/table';
import { wikiOf } from './wikilink';

/** Where pictures and files were, with the spaces around them. */
const GAP = /[ \t]*(?:\uE000\d*\uE001[ \t]*)+/g;

/** Runs with the white space at the two ends of what they say taken off, and no empty ones. */
function trimRuns(runs: Run[]): Run[] {
  const out = runs.filter((r) => r.text !== '');
  while (out.length && out[0].text.trimStart() === '') out.shift();
  while (out.length && out[out.length - 1].text.trimEnd() === '') out.pop();
  if (out.length) out[0] = { ...out[0], text: out[0].text.trimStart() };
  if (out.length) out[out.length - 1] = { ...out[out.length - 1], text: out[out.length - 1].text.trimEnd() };
  return out;
}

const textOf = (runs: Run[]): string => runs.map((r) => r.text).join('');

/**
 * The words of one line's runs, each still with its formatting, and the names of its pictures. A picture leaves no words
 * (no "![[pic.png|300]]"); a file written among words is named, as the Node shows it as words.
 */
function say(runs: Run[]): { said: Run[]; pictures: string[] } {
  const pictures: string[] = [];
  const files: string[] = [];
  const parts = runs.map((r, i) => {
    let text = r.text;
    if (r.marks?.includes('code')) return text;
    if (wikiOf(r.href) === text) text = text.replace(/^.*#\^?/, ''); // a link with no words of its own
    const next = runs[i + 1]?.href;
    if (next !== undefined && next !== r.href && wikiOf(next) === null && text.endsWith('!')) text = text.slice(0, -1); // ![alt](address)
    return replaceEmbeds(text, (e) => {
      const name = e.alias ?? baseName(e.target);
      if (fileKind(e.target) === 'image') { pictures.push(name); return '\uE000\uE001'; }
      files.push(name);
      return `\uE000${files.length - 1}\uE001`;
    });
  });
  // The gaps are found in the whole line (one can run over two pieces); each is written in the piece it starts in.
  const whole = parts.join('');
  const gaps = [...whole.matchAll(GAP)].map((m) => {
    const gap = m[0], named = [...gap.matchAll(/\uE000(\d+)\uE001/g)].map((n) => files[Number(n[1])]);
    const as = !named.length ? (/[ \t]/.test(gap) ? ' ' : '')
      : `${/^[ \t]/.test(gap) ? ' ' : ''}${named.join(' ')}${/[ \t]$/.test(gap) ? ' ' : ''}`;
    return { from: m.index, to: m.index + gap.length, as };
  });
  let start = 0;
  const said = runs.map((r, i) => {
    const end = start + parts[i].length;
    let text = '', at = start;
    for (const g of gaps) {
      if (g.to <= start || g.from >= end) continue;
      if (g.from >= start) text += whole.slice(at, g.from) + g.as;
      at = g.to;
    }
    if (at < end) text += whole.slice(at, end);
    start = end;
    return { ...r, text };
  });
  return { said: trimRuns(said), pictures };
}

/** The words of parsed runs; pictures with no words beside them are named. */
export function runWords(runs: Run[]): string {
  const { said, pictures } = say(runs);
  return textOf(said) || pictures.join(' ');
}

/** A web picture with no words of its own: ![](address). It leaves no run to tell it by. */
const BARE_PICTURE = / ?!\[\]\([^()\s]*\)/g;
const MARK_TAG = /(\\)?<\/?mark(?:\s[^<>]*)?>/gi;
const DELIMITER = /^[\s|:-]*-[\s|:-]*$/;

/**
 * A Node's title as words to read, each with its formatting, for where it is drawn formatted (cards/title.ts). A line a
 * line ("\n"): marks are no words, links show their words, pictures are left out (named when the title has no words,
 * unless [namePictures] is off) and a table reads "Day | Plan", one row a line.
 */
export function titleWords(title: string, namePictures = true): Run[] {
  if (!/[\\*_~=`<[|^]/.test(title)) return trimRuns([{ text: title }]); // nothing in it could be a symbol
  const pictures: string[] = [];
  const words = (s: string): Run[] => {
    const line = readMarks(s).rest.replace(BARE_PICTURE, '').replace(MARK_TAG, (tag: string, escaped?: string) => (escaped ? tag : ''));
    const spoken = say(readInline(line));
    pictures.push(...spoken.pictures);
    return spoken.said;
  };
  const out: Run[] = [];
  let tableLine = 0; // the line of a table we are on, from 1 (0: not in one)
  // (a line's own id, ^k3x9ab, is not words: a Node made from a note has its lines here)
  for (const line of stripLineIds(title.trim()).split('\n')) {
    const row = line.trimStart().startsWith('|');
    tableLine = row ? tableLine + 1 : 0;
    if (tableLine === 2 && DELIMITER.test(line)) continue;
    const said = row
      ? rowCells(line.trim()).flatMap((c, i) => [...(i ? [{ text: ' | ' }] : []), ...words(c).map((r) => ({ ...r, text: r.text.replace(/\n/g, ' ') }))])
      : words(line);
    if (textOf(said) === '') continue;
    if (out.length) out.push({ text: '\n' });
    out.push(...said);
  }
  const spoken = trimRuns(out);
  return spoken.length || !namePictures ? spoken : trimRuns([{ text: pictures.join(' ') }]);
}

/** A Node's title as words to read: [titleWords] without its formatting. */
export function plainTitle(title: string, namePictures = true): string {
  return textOf(titleWords(title, namePictures));
}

/** A title where one line is shown (a path step, a card's name): a <br> reads as a space. */
export function plainOneLine(title: string): string {
  return plainTitle(title).replace(/\n/g, ' ');
}

/** The names of the pictures written in [text]: they are no words to read, but a search still finds them. */
export function pictureNames(text: string): string[] {
  const names: string[] = [];
  replaceEmbeds(text, (e) => {
    if (fileKind(e.target) === 'image') names.push(e.alias ?? baseName(e.target));
    return '';
  });
  return names;
}

/** A note's text as words, a line a block: list numbers and bullets stay, table cells are split by tabs. */
export function plainNote(markdown: string): string {
  return markdown.trim() === '' ? '' : plainText(readMarkdown(markdown), runWords);
}
