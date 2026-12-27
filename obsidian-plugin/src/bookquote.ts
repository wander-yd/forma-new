// Words from a book as they go to a note (docs/design/read-books.md §3, §6): the words, a line a paragraph, and under them
// one link back to where they are, [[Book.epub#chapter=OPS/c3.xhtml&at=0.42|Title, chapter]]. Highlights go in their colour,
// with what was written about them (read-highlights.md §2); all of a book's together, by chapter, each with a ↗ back.
// Only calculates.

import { type BookQuote, type BookSpot, type MarkQuote, type MarkedQuotes, spotPart } from './books/spot';
import { type Block, type Run, writeMarkdown } from './note/markdown';
import { linkText, wikiHref } from './note/wikilink';
import { parseEmbedLine } from './note/syntax/embed';
import { hlOf } from './note/syntax/highlight';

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

const hrefOf = (spot: BookSpot, file: string): string => (NOT_WIKI.test(file) ? `${address(file)}${spotPart(spot)}` : wikiHref(`${file}${spotPart(spot)}`));
const bookName = (file: string): string => file.slice(file.lastIndexOf('/') + 1).replace(/\.epub$/i, '');
const paragraph = (content: Run[]): Block => ({ type: 'paragraph', depth: 0, content });
const line = (text: string, href?: string): Block => paragraph([href === undefined ? { text } : { text, href }]);

function write(blocks: Block[]): string {
  const text = writeMarkdown({ blocks }, { fresh: true });
  // (A line of the book that reads like a picture's own line stays words: the writer looks only within a line.)
  return text.split('\n').map((l) => (parseEmbedLine(l) ? l.replace(/[![\]]/g, '\\$&') : l)).join('\n');
}

/** The line that leads back, "Title, chapter". */
const linkLine = (title: string, chapter: string, spot: BookSpot, file: string): Block => line(label(title || bookName(file), chapter), hrefOf(spot, file));

/** [file]: the book as a link written anywhere in the vault names it. */
export function quoteNote(quote: BookQuote, file: string): string {
  return write([...quote.lines.map((l) => line(l)), linkLine(quote.title, quote.name, quote, file)]);
}

/** A highlight's words in its colour; [after] follows the last of them. Then what was written about them. */
function markBlocks(mark: MarkQuote, after: Run[] = []): Block[] {
  const hl = hlOf(mark.colour);
  const words = mark.lines.map((text, i) => paragraph([
    { text, marks: ['highlight'], ...(hl === undefined ? {} : { hl }) },
    ...(i === mark.lines.length - 1 ? after : []),
  ]));
  const note = mark.note.split('\n').map((l) => l.trim()).filter((l) => l !== '').map((l) => line(l));
  return [...words, ...note];
}

/** One highlight, as it is dragged to a space. */
export function highlightNote(mark: MarkQuote, file: string): string {
  return write([...markBlocks(mark), ...(mark.spot ? [linkLine(mark.title, mark.name, mark.spot, file)] : [])]);
}

/** All the highlights of a book: its title, then each chapter's. */
export function highlightsNote(book: MarkedQuotes, file: string): string {
  const blocks: Block[] = [line(book.title || bookName(file))];
  for (const group of book.groups) {
    blocks.push({ type: 'blank' });
    if (group.name) blocks.push({ type: 'heading', level: 4, content: [{ text: group.name }] });
    for (const mark of group.marks) blocks.push(...markBlocks(mark, mark.spot ? [{ text: ' ' }, { text: '↗', href: hrefOf(mark.spot, file) }] : []));
  }
  return write(blocks);
}
