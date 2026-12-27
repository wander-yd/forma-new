// Where the words of a highlight are in a book (books/markplace.ts, docs/design/read-highlights.md §4). Run with `npm test`.
import assert from 'node:assert/strict';
import { makeBook, page } from './book.samples';
import type { CleanEl } from './clean';
import { openBook } from './epub';
import type { Spot } from './find';
import { MarkFinder, compareSpots } from './markplace';
import type { MarkPlace } from './marks';

const textAt = (tree: CleanEl, s: Spot): string => s.path.reduce<CleanEl | string>((e, i) => (e as CleanEl).kids[i], tree) as string;
const c1 = `<h1>One</h1>
  <p>他說<ruby>時計<rt>とけい</rt></ruby>壞了，<b>沒有</b>人會修。</p>
  <p>The sea &amp; the clock. The sea &amp; the clock.</p><p>No. No. No.</p>
  <aside id="n" hidden="">A hidden note about tides.</aside>
  <p>A long sentence that stands here for the first time, before the keeper came. The tide came in. Then the clocks stopped and nobody knew why.</p>
  <p>Another sentence that stands here for the second time, after the keeper left. The tide came in. Then the clocks went on as if nothing was.</p>
  <p>end 😀</p>`;
const book = openBook(makeBook({ files: { 'c1.xhtml': page(c1), 'c2.xhtml': page('<h1>Two</h1><p>The tide came in. Only here is a lighthouse. The keeper left.</p>'), 'c3 x.xhtml': page(`<p>${'la '.repeat(50)}</p>`) } }), false);
const finder = new MarkFinder(book.chapters, (i) => book.chapter(i));
const none: MarkPlace = { href: null, spine: null, progression: null, text: '', before: '', after: '' };
const says = (m: Partial<MarkPlace>): string | null => {
  const at = finder.find({ ...none, ...m });
  if (!at) return null;
  const tree = book.chapter(at.chapter), from = textAt(tree, at.from), to = textAt(tree, at.to);
  return `${at.chapter} ${at.from.path.join('.')}: ${from === to ? from.slice(at.from.offset, at.to.offset) : `${from.slice(at.from.offset)}…${to.slice(0, at.to.offset)}`}`;
};
const One = { href: 'OPS/c1.xhtml' };

// ---------------------------------------------------------------- found by its words
assert.equal(says({ ...One, text: 'keeper came' })?.split(': ')[1], 'keeper came');
assert.equal(says({ ...One, text: 'keeper\n  c\u00adame' })?.split(': ')[1], 'keeper came', 'blanks do not count, nor what is not seen');
assert.equal(says({ ...One, text: 'The  sea  the clock. The' })?.split(': ')[1], 'The sea & the clock. The', 'nor the & that KOReader leaves out');
assert.equal(says({ ...One, text: '時計壞了，沒有人' })?.split(': ')[1], '時計…人', 'over a word with its reading written above, and into other elements');
assert.equal(says({ ...One, text: '時計とけい壞了' })?.split(': ')[1], '時計…壞了', 'a program that wrote the reading down too');
assert.equal(says({ ...One, text: 'why. Another' })?.split(': ')[1].slice(-7), 'Another', 'over two paragraphs');
assert.equal(says({ ...One, text: 'note about' })?.split(': ')[1], 'note about', 'in a note the book hides');
assert.deepEqual([says({ ...One, text: 'no such words' }), says({ ...One, text: ' ' }), says({ ...One, text: 'lighthouse' })], [null, null, null], 'not there, or in another chapter');

// the same words more than once
const first = says({ ...One, text: 'The tide came in.', before: 'before the keeper came. ', after: ' Then the clocks stopped' }), second = says({ ...One, text: 'The tide came in.', before: 'after the keeper left. ', after: ' Then the clocks went on' });
assert.ok(first && second && first !== second, 'what is around them tells');
assert.equal(says({ ...One, text: 'The tide came in.', progression: 0.2 }), null, 'without that nothing is guessed');
assert.equal(says({ ...One, text: 'No.', before: 'No.' }), null, 'nor with a little of it');
const sea = 'The sea & the clock.';
assert.notEqual(says({ ...One, text: 'clock', before: 'The sea & the ', after: '. ', progression: 0 }), null);
assert.equal(says({ ...One, text: 'clock', before: 'The sea & the ' }), null, 'as much the same at both, and not said how far');
assert.ok(sea);

// which chapter
assert.equal(says({ text: 'lighthouse' })?.[0], '1', 'no chapter is named: all are looked through');
assert.equal(says({ href: 'other.xhtml', text: 'lighthouse' })?.[0], '1', 'nor one that this copy has');
assert.equal(says({ spine: 2, text: 'lighthouse' })?.[0], '1');
assert.equal(says({ text: 'The tide came in.', after: ' Only here is' })?.[0], '1');
assert.equal(says({ text: 'The tide came in.' }), null);
assert.equal(says({ href: 'OPS/c3%20x.xhtml', text: 'la', before: 'la la la la la la', after: 'la la la la la', progression: 0.5 })?.[0], '2', 'the nearest, where it says one thing again and again');

// ---------------------------------------------------------------- written down, and found again
for (let chapter = 0; chapter < 3; chapter++) {
  const tree = book.chapter(chapter), spots: Spot[] = [];
  const walk = (el: CleanEl, path: number[]): void => { el.kids.forEach((k, i) => { if (typeof k === 'string') for (let o = 0; o <= k.length; o += 3) spots.push({ path: [...path, i], offset: o }); else walk(k, [...path, i]); }); };
  walk(tree, []);
  let named = 0;
  for (let i = 0; i < spots.length; i += 2) for (const n of [1, 2, 5, 40]) {
    const to = spots[i + n], m = to && finder.name(chapter, spots[i], to);
    if (!m) continue;
    named++;
    const at = finder.find(JSON.parse(JSON.stringify(m)) as MarkPlace)!;
    // (At most blanks and what is not counted lie between what was selected and what is found.)
    assert.ok(at.chapter === chapter && compareSpots(at.from, spots[i]) >= 0 && compareSpots(at.to, to) <= 0, `${chapter} ${i} ${n}: ${m.text}`);
    assert.ok(!m.text.includes('とけい') && m.text === m.text.trim(), 'without the reading above a word, and no blanks at its ends');
  }
  assert.ok(named > spots.length / 2, `${named} of ${spots.length}`);
}
{ // as the design says it: the words, a line a paragraph, and what stands around them
  const tree = book.chapter(1), p = tree.kids.findIndex((k) => typeof k !== 'string' && k.tag === 'p'), m = finder.name(1, { path: [0], offset: 0 }, { path: [p, 0], offset: 17 })!;
  assert.deepEqual(m, { href: 'OPS/c2.xhtml', spine: 2, progression: 0, text: 'Two\nThe tide came in.', before: '', after: ' Only here is a lighthouse. The keeper left.' });
  assert.equal(finder.name(1, { path: [p, 0], offset: 17 }, { path: [p, 0], offset: 18 }), null, 'only a blank');
  assert.equal(finder.name(1, { path: [p, 0], offset: 9 }, { path: [p, 0], offset: 3 }), null);
}
const note = book.chapter(0).kids.findIndex((k) => typeof k !== 'string' && k.tag === 'aside');
assert.equal(finder.name(0, { path: [note, 0], offset: 0 }, { path: [note, 0], offset: 13 })?.text, 'A hidden note', 'a note that a link has shown');

// ---------------------------------------------------------------- a chapter that is damaged, and one made to take forever
assert.equal(new MarkFinder(book.chapters, () => { throw new Error('damaged'); }).find({ ...none, ...One, text: 'sea' }), null);
{
  const big: CleanEl = { tag: 'div', attrs: {}, kids: ['a'.repeat(1_000_000)] }, slow = new MarkFinder(book.chapters, () => big), t = Date.now();
  for (let i = 1; i <= 20; i++) slow.find({ ...none, ...One, text: 'a'.repeat(i * 10), before: 'a'.repeat(64), after: 'a'.repeat(64), progression: 0.5 });
  assert.ok(Date.now() - t < 10_000, `took ${Date.now() - t} ms`);
}
{ // over the edge of a note that a link has shown, either way; and over one that may not show
  const edge = openBook(makeBook({ files: { 'c1.xhtml': page('<p>Before it.</p><aside id="n" hidden=""><p>The note says so.</p></aside><p>After it.</p>') } }), false), f = new MarkFinder(edge.chapters, (i) => edge.chapter(i));
  const kids = edge.chapter(0).kids, [p, n] = ['p', 'aside'].map((tag) => kids.findIndex((k) => typeof k !== 'string' && k.tag === tag)), last = kids.findLastIndex((k) => typeof k !== 'string' && k.tag === 'p');
  const text = (from: Spot, to: Spot): string | undefined => { const m = f.name(0, from, to); assert.ok(m && f.find(m)); return m.text; };
  assert.equal(text({ path: [n, 0, 0], offset: 4 }, { path: [last, 0], offset: 5 }), 'note says so.\nAfter');
  assert.equal(text({ path: [p, 0], offset: 0 }, { path: [n, 0, 0], offset: 8 }), 'Before it.\nThe note');
  assert.equal(text({ path: [p, 0], offset: 0 }, { path: [last, 0], offset: 5 }), 'Before it.\nAfter');
  assert.equal(text({ path: [p, 0], offset: 0 }, { path: [n], offset: 0 }), 'Before it.', 'up to a note that may not show');
}
{ // a whole book in one chapter
  const long: CleanEl = { tag: 'div', attrs: {}, kids: Array.from({ length: 8000 }, (_, i) => ({ tag: 'p', attrs: {}, kids: [`Paragraph ${i} has some words of its own, and then a few more that are the same.`] })) }, f = new MarkFinder(book.chapters, () => long), t = Date.now();
  assert.equal(f.name(0, { path: [7000, 0], offset: 0 }, { path: [7000, 0], offset: 14 })?.text, 'Paragraph 7000');
  assert.ok(Date.now() - t < 3000, `took ${Date.now() - t} ms`);
}
{ // a chapter is unpacked once, also when all are looked through in every way
  let opened = 0;
  const f = new MarkFinder(book.chapters, (i) => { opened++; if (i === 2) throw new Error('damaged'); return book.chapter(i); });
  for (const text of ['no such words', 'lighthouse']) f.find({ ...none, text, before: 'something else' });
  assert.equal(opened, 3);
}
{ // one chapter has the words too often to compare, another once: not certain
  const many: CleanEl = { tag: 'div', attrs: {}, kids: ['ab'.repeat(400_000)] }, once: CleanEl = { tag: 'div', attrs: {}, kids: ['one ab here'] };
  assert.equal(new MarkFinder(book.chapters, (i) => (i === 0 ? many : once)).find({ ...none, text: 'ab', before: 'ab'.repeat(20), after: 'ab'.repeat(20) }), null);
}
{ // the same words in the page and in a note it hides
  const both = openBook(makeBook({ files: { 'c1.xhtml': page('<p>It says abc visible words here.</p><aside id="n" hidden="">visible words</aside><p>And more of it.</p>') } }), false), f = new MarkFinder(both.chapters, (i) => both.chapter(i));
  const kids = both.chapter(0).kids, at = (tag: string): number => kids.findIndex((k) => typeof k !== 'string' && k.tag === tag);
  const hidden = f.name(0, { path: [at('aside'), 0], offset: 0 }, { path: [at('aside'), 0], offset: 13 }), shown = f.name(0, { path: [at('p'), 0], offset: 12 }, { path: [at('p'), 0], offset: 25 });
  assert.deepEqual([hidden, shown].map((m) => m && [m.text, f.find(m)!.from.path[0]]), [['visible words', at('aside')], ['visible words', at('p')]]);
}
console.log('books: where marks are ok');
