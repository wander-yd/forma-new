// How numbered lists show their numbers by depth, like OneNote (src/note/levels.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { NOTE_CSS } from './css';
import { noteTree } from './html';
import { htmlOf } from './htree';
import { isPlainNumber, levelMark } from './levels';
import { writeMarkdown, readMarkdown } from './markdown';
import { blocksToHtml } from './tohtml';

// 1. The eight levels, as the owner's OneNote shows them (words from level 7: One. Two. / First. Second.), then the
// pattern starts again.
assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((d) => levelMark(1, d)), ['1.', 'a.', 'i.', '1)', 'a)', 'i)', 'One.', 'First.']);
assert.deepEqual([6, 7].map((d) => levelMark(2, d)), ['Two.', 'Second.']);
assert.deepEqual([6, 7].map((d) => levelMark(3, d)), ['Three.', 'Third.']);
assert.equal(levelMark(3, 8), '3.', 'level 9 is level 1 again');
assert.equal(levelMark(4, 10), 'iv.');
assert.equal(levelMark(27, 1), 'aa.', 'letters go on past z');
assert.equal(levelMark(30, 6), '30.', 'no word for a big number: the number');

assert.ok(isPlainNumber('1.') && isPlainNumber('12.'));
assert.ok(!isPlainNumber('1)') && !isPlainNumber('a.') && !isPlainNumber('•'));

// 2. A note typed with "1." at every depth shows the level's number, and its Markdown does not change.
{
  const text = ['1. T', '\t1. Ds', '\t\t1. Asd', '\t\t\t1. Das', '\t\t\t\t1. Adsa', '\t\t\t\t\t1. Asdas', '\t\t\t\t\t\t1. Asdsa', '\t2. Ds2', '2. U'].join('\n');
  const marks = [...htmlOf(noteTree(text)).matchAll(/fn-mark">([^<]*)</g)].map((m) => m[1]);
  assert.deepEqual(marks, ['1.', 'a.', 'i.', '1)', 'a)', 'i)', 'One.', 'b.', '2.']);
  const md = readMarkdown(text);
  assert.equal(writeMarkdown(md), text, 'the text is written back as typed');
}

// 3. What was typed in another shape keeps it: letters, roman numerals, "1)".
{
  const text = '1) x\n\t1) y\n\ta. z\n\t\ti. w';
  const marks = [...htmlOf(noteTree(text)).matchAll(/fn-mark">([^<]*)</g)].map((m) => m[1]);
  assert.deepEqual(marks, ['1)', '1)', 'a.', 'i.']);
}

// 4. Outline numbering from map conversion (1. a. i.) is already by depth and reads the same.
{
  const marks = [...htmlOf(noteTree('1. A\n\ta. B\n\t\ti. C')).matchAll(/fn-mark">([^<]*)</g)].map((m) => m[1]);
  assert.deepEqual(marks, ['1.', 'a.', 'i.']);
}

// 5. Headings are blue, by level, for a light and a dark theme.
{
  for (const n of [1, 2, 3, 4, 5, 6]) assert.match(NOTE_CSS, new RegExp(`h${n}\\.fn-h \\{[^}]*color: var\\(--fn-h[123]\\)`), `h${n} has a heading colour`);
  assert.match(NOTE_CSS, /\.theme-dark \.fn-note[^{]*\{[^}]*--fn-h1: #b0d0e8/, 'dark theme colours');
  assert.match(NOTE_CSS, /h4\.fn-h \{[^}]*font-style: italic/);
  assert.match(NOTE_CSS, /h6\.fn-h \{[^}]*font-style: italic/);
}

// 6. Copied out for Word or OneNote, a list of plain numbers nests as 1, a, i, 1, a, i.
{
  const html = blocksToHtml(readMarkdown('1. A\n\t1. B\n\t\t1. C\n\t\t\t1. D').blocks);
  assert.match(html, /<ol type="1"><li>A<ol type="a"><li>B<ol type="i"><li>C<ol type="1"><li>D/);
  assert.match(blocksToHtml(readMarkdown('1. A\n\tI. B').blocks), /<ol type="I">/, 'a typed shape is kept');
  assert.match(blocksToHtml(readMarkdown('1) x\n\t1) y').blocks), /<ol type="1"><li>x<ol type="1"><li>y/, '1) at depth 1 stays 1, as the editor shows it');
  assert.equal(levelMark(0, 6), '0.', 'no empty word for 0');
}

console.log('ok - numbered list levels and heading colours');
