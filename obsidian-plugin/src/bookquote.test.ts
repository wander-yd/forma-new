// Words from a book as a note's text (bookquote.ts): read back as the same words, with one link to their place, whatever
// the book's words and the file's name hold. Run with `npm test`.
import assert from 'node:assert/strict';
import { quoteNote } from './bookquote';
import { type BookQuote, bookLink } from './books/spot';
import { inlineText, readMarkdown } from './note/markdown';
import { parseWiki, wikiOf } from './note/wikilink';

const quote = (lines: string[], title = 'The Clocks', name = 'Two'): BookQuote => ({ lines, title, name, chapter: 'OPS/c2.xhtml', at: 0.25 });
/** The note's lines as words, and the address of the last one. */
const read = (text: string): { words: string[]; href: string } => {
  const blocks = readMarkdown(text).blocks;
  assert.ok(blocks.every((b) => b.type === 'paragraph'), `only lines of words: ${text}`);
  const runs = blocks.map((b) => (b.type === 'paragraph' ? b.content : []));
  const last = runs[runs.length - 1];
  assert.ok(last.length > 0 && last.every((r) => r.href === last[0].href && r.href !== undefined), 'the last line is one link');
  return { words: runs.map(inlineText), href: last[0].href! };
};

{
  const text = quoteNote(quote(['He counted the waves.', 'Then the tide came in.']), 'The Clocks.epub');
  assert.equal(text, 'He counted the waves.\nThen the tide came in.\n[[The Clocks.epub#chapter=OPS/c2.xhtml&at=0.25|The Clocks, Two]]');
}

{
  const words = ['# not a heading', '- not a list', '1. nor this', '[[not a link]] and **not bold** <u>x</u>', '| a | b |', '|---|---|', '![[not.png]]', '```', 'a <!--bg:red--> b'];
  const got = read(quoteNote(quote(words), 'A.epub'));
  assert.deepEqual(got.words.slice(0, -1), words, 'the words of the book stay words');
}

{
  assert.ok(quoteNote(quote(['x'], '時鐘', '第二章'), '時鐘.epub').endsWith('|時鐘，第二章]]'));
  assert.ok(quoteNote(quote(['x'], '', ''), 'Books/Tides.epub').endsWith('|Tides]]'), 'a book with no title goes by its file');
  const long = quoteNote(quote(['x'], 'A very long title of a book that goes on and on and on', 'Chapter Twelve'), 'a.epub');
  const label = long.slice(long.indexOf('|') + 1, -2);
  assert.ok(label.length <= 60 && label.endsWith('…, Chapter Twelve'), `the chapter stays: ${label}`);
}

// Where the link leads, as the space reads it: the file and the place, with every kind of name.
for (const file of ['Books/The Clocks.epub', 'Clocks [Ann Lee] (z-lib).epub', 'C# in a week #2.epub', '海邊 | 鐘 ^1 100%.epub']) {
  const href = read(quoteNote(quote(['x']), file)).href;
  const target = wikiOf(href);
  // (As space/links.ts follows it: a wiki link's target as written, an address decoded.)
  const link = target !== null ? target : decodeURI(href);
  if (target !== null) assert.equal(parseWiki(target).id, null);
  const found = bookLink(link, (name) => (name === file ? file : null));
  assert.deepEqual(found, { path: file, spot: { chapter: 'OPS/c2.xhtml', at: 0.25 } }, `${file}: ${href}`);
}
