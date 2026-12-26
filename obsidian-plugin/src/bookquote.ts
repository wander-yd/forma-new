// Words from a book as they go to a note (docs/design/read-books.md §3, §6): the words, a line a paragraph, and under them
// one link back to where they are, [[Book.epub#chapter=OPS/c3.xhtml&at=0.42|Title, chapter]]. Only calculates.

import { type BookQuote, spotPart } from './books/spot';
import { type Block, writeMarkdown } from './note/markdown';
import { linkText, wikiHref } from './note/wikilink';
import { parseEmbedLine } from './note/syntax/embed';

/** What a [[...]] link cannot have in a file's name (books from elsewhere often have "[…]"). */
const NOT_WIKI = /[[\]#^|\n]/;
/** As linkText keeps it: a longer text is cut at its end, where the chapter is. */
const LONGEST = 60;
const CJK = /[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/;

/** A name as part of the address of an ordinary Markdown link. */
const address = (path: string): string => path.split('/').map((part) => encodeURIComponent(part).replace(/[()']/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join('/');

/** "Title, chapter", with the title cut when both do not fit. */
function label(title: string, chapter: string): string {
  if (!chapter || chapter === title) return linkText(title);
  const comma = CJK.test(title + chapter) ? '，' : ', ';
  const room = Math.max(12, LONGEST - comma.length - chapter.length);
  return linkText(`${title.length > room ? `${title.slice(0, room - 1)}…` : title}${comma}${chapter}`);
}

/** [file]: the book as a link written anywhere in the vault names it. */
export function quoteNote(quote: BookQuote, file: string): string {
  const name = file.slice(file.lastIndexOf('/') + 1).replace(/\.epub$/i, '');
  const href = NOT_WIKI.test(file) ? `${address(file)}${spotPart(quote)}` : wikiHref(`${file}${spotPart(quote)}`);
  const line = (text: string, to?: string): Block => ({ type: 'paragraph', depth: 0, content: [to === undefined ? { text } : { text, href: to }] });
  const text = writeMarkdown({ blocks: [...quote.lines.map((l) => line(l)), line(label(quote.title || name, quote.name), href)] }, { fresh: true });
  // (A line of the book that reads like a picture's own line stays words: the writer looks only within a line.)
  return text.split('\n').map((l) => (parseEmbedLine(l) ? l.replace(/[![\]]/g, '\\$&') : l)).join('\n');
}
