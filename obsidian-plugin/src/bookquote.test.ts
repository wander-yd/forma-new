// Words from a book as a note's text (bookquote.ts): read back as the same words, with one link to their place, whatever
// the book's words and the file's name hold. Run with `npm test`.
import assert from 'node:assert/strict';
import { highlightNote, highlightsNote, quoteNote } from './bookquote';
import { type BookQuote, type MarkQuote, bookLink } from './books/spot';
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

// Highlights (read-highlights.md §2): in their colour, with what was written, and a link back.
{
  const mark = (lines: string[], colour: MarkQuote['colour'], note = '', at: number | null = 0.5): MarkQuote =>
    ({ lines, colour, note, title: 'The Clocks', name: 'Two', spot: at === null ? null : { chapter: 'OPS/c2.xhtml', at } });
  assert.equal(highlightNote(mark(['He counted the waves.'], 'yellow'), 'C.epub'),
    '==He counted the waves.==\n[[C.epub#chapter=OPS/c2.xhtml&at=0.5|The Clocks, Two]]');
  assert.equal(highlightNote(mark(['one', 'two'], 'green', 'why?\n\n- not a list'), 'C.epub').split('\n').slice(0, 3).join('\n'),
    '<mark class="hl-green">one</mark>\n<mark class="hl-green">two</mark>\nwhy?');

  const all = highlightsNote({ title: 'The Clocks', groups: [
    { name: 'Two', marks: [mark(['He counted the waves.'], 'yellow', 'who?'), mark(['Then the tide', 'came in.'], 'pink', '', 0.75)] },
    { name: '', marks: [mark(['a == b <u>x</u> [[c]]'], 'blue')] },
    { name: 'Not found in this book', marks: [mark(['lost words'], 'orange', '![[not.png]]', null)] },
  ] }, 'C.epub');
  const blocks = readMarkdown(all).blocks;
  const words = blocks.map((b) => (b.type === 'paragraph' || b.type === 'heading' ? inlineText(b.content) : b.type));
  assert.deepEqual(words, ['The Clocks', 'blank', 'Two', 'He counted the waves. ↗', 'who?', 'Then the tide', 'came in. ↗', 'blank', 'a == b <u>x</u> [[c]] ↗', 'blank', 'Not found in this book', 'lost words', '![[not.png]]'], all);
  assert.equal(blocks[2].type === 'heading' && blocks[2].level, 4);
  assert.ok(blocks.every((b) => b.type !== 'embed'), 'what was written stays words');
  const runs = blocks.flatMap((b) => (b.type === 'paragraph' ? b.content : []));
  assert.deepEqual(runs.filter((r) => r.marks?.includes('highlight')).map((r) => r.hl), [undefined, 'pink', 'pink', 'blue', 'orange'], 'each in its colour');
  assert.equal(runs.filter((r) => r.text === '↗' && r.href !== undefined && !r.marks).length, 3, 'a link back for each that was found, outside the colour');
}
