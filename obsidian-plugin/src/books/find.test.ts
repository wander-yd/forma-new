// Find in a book (books/find.ts): the words of a chapter and where they are in its tree. Run with `npm test`.
import assert from 'node:assert/strict';
import { type Clean, type CleanEl, cleanChapter } from './clean';
import { type Spot, chapterText, findIn, foldQuery } from './find';
import { page } from './book.samples';

const tree = (body: string): CleanEl => cleanChapter(page(body), { path: 'OPS/c.xhtml', picture: () => null, chapter: () => null });
/** The text at [spot], from there on. */
const at = (root: CleanEl, spot: Spot): string => (spot.path.reduce<Clean>((n, i) => (n as CleanEl).kids[i], root) as string).slice(spot.offset);
const find = (body: string, q: string): { root: CleanEl; hits: ReturnType<typeof findIn> } => {
  const root = tree(body);
  return { root, hits: findIn(chapterText(root), foldQuery(q), 10) };
};

{
  const { root, hits } = find('<p>The Harbour, the <em>har</em>bour.</p>', 'harbour');
  assert.deepEqual(hits.map((h) => h.match), ['Harbour', 'harbour'], 'capitals do not matter, and a word may lie in two elements');
  assert.equal(at(root, hits[0].from), 'Harbour, the ');
  assert.equal(at(root, hits[1].from), 'har');
  assert.equal(at(root, hits[1].to), '.', 'the end is after the last letter, in its own text');
  assert.deepEqual([hits[0].before, hits[0].after], ['The ', ', the harbour.']);
}
{
  // A line break in the source is a space; a block is an end.
  const { root, hits } = find('<p>one\n   two</p>\n<p>three</p>', 'one two');
  assert.equal(hits.length, 1);
  assert.ok(at(root, hits[0].from).startsWith('one'));
  assert.equal(at(root, hits[0].to), '');
  assert.equal(find('<p>one</p><p>two</p>', 'onetwo').hits.length, 0, 'the last word of a paragraph and the first of the next are not one');
  assert.equal(find('<p>a <b> </b> b</p>', 'a b').hits.length, 1, 'spaces of several texts are one');
}
{
  // Readings over words and what the book hides are passed over.
  const { hits } = find('<p><ruby>鐘<rt>zhōng</rt></ruby><ruby>錶<rt>biǎo</rt></ruby>匠</p><p hidden="">鐘錶匠</p>', '鐘錶匠');
  assert.equal(hits.length, 1);
}
assert.equal(findIn(chapterText(tree('<p>aaaaaa</p>')), 'a', 3).length, 3, 'no more than asked for');
assert.equal(findIn(chapterText(tree('<p>a</p>')), foldQuery('   '), 3).length, 0, 'spaces alone find nothing');
assert.equal(find('<p>İstanbul kedi</p>', 'kedi').hits[0]?.match, 'kedi', 'a letter whose small form is longer moves nothing');
