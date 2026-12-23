// A Node's title as the note renderer draws it (titlehtml.ts, refactor step 4): what comes there and what stays plain SVG
// text, the rows of words, pictures and file cards, the to-do's box. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Pictures } from '../attach/shown';
import { type HNode, htmlOf } from './htree';
import { hasFiles, isRich, noteTitleTree, titleKey, titleTree, titleWords } from './titlehtml';
import { titlePictureCount } from './titletext';

const pics: Pictures = {
  url: (t) => (t.startsWith('gone') ? null : `vault://${t}`),
  natural: (t) => (t === 'wide.png' ? { w: 400, h: 100 } : null),
  info: (t) => (t.startsWith('gone') ? null : { size: 2048 }),
};
const html = (text: string, check?: 'open' | 'wip' | 'done', room = 300, p: Pictures | undefined = pics): string => htmlOf(titleTree(text, check, room, p)).replace(/^<div class="fn-note fn-title">|<\/div>$/g, '');
/** The rows of a title, short: its words, or the class of what stands there. */
const rows = (text: string, check?: 'done'): string[] => (titleTree(text, check, 300, pics) as { kids: HNode[] }).kids.map((k) => {
  const h = htmlOf(k), file = /class="[^"]*fn-(img|media|card|missing)\b/.exec(h);
  return file ? `[${file[1]}]` : h.replace(/<[^>]+>/g, '');
});

// ---------------------------------------------------------------- which titles come here

for (const plain of ['Hello', '', 'a < b', '# not a heading', '- not a list', '1. one', 'two\nlines', '| a | ![[p.png]] |']) {
  assert.equal(isRich(plain, undefined, true), false, `${JSON.stringify(plain)} stays plain text`);
}
for (const rich of ['**b**', 'x\n*i*', '[a](https://x.y)', '[[Plan]]', '![[a.png]]', 'see ![[clip.mp4]] and', '![[paper.pdf]]', '![[data.xlsx]]']) {
  assert.equal(isRich(rich, undefined, true), true, `${rich} has something to draw`);
}
assert.equal(isRich('milk', 'open', true), true, 'a to-do has its box');
assert.deepEqual([hasFiles('a ![[p.pdf]]'), hasFiles('a ![[Plan.md]]'), hasFiles('**a**')], [true, false, false], 'a note is no file card');

// ---------------------------------------------------------------- words

assert.equal(html('**Buy** milk'), '<p class="fn-p"><strong>Buy</strong> milk</p>');
assert.equal(html('a\n\n*b*'), '<p class="fn-p">a</p><p class="fn-p"><br></p><p class="fn-p"><em>b</em></p>', 'an empty line keeps its place');
assert.equal(html('# x **y**'), '<p class="fn-p"># x <strong>y</strong></p>', 'a title has no headings: the sign is what was typed');
assert.equal(html('- x **y**'), '<p class="fn-p">- x <strong>y</strong></p>', '…and no lists');
assert.equal(html('[docs](https://x.y)'), '<p class="fn-p"><a class="fn-a" data-href="https://x.y">docs</a></p>', 'a link is the note\'s link');
assert.ok(!html('[bad](javascript:alert(1))').includes('data-href'), 'a script link is only words');
assert.equal(html('milk', 'done'), '<p class="fn-p">☑ milk</p>');
assert.equal(html('<img src=x> **y**'), '<p class="fn-p">&lt;img src=x&gt; <strong>y</strong></p>', 'text typed is never markup');
assert.deepEqual(titleWords('**Buy** milk\n[docs](https://x.y) ![[a.png]] after', 'open', true), ['☐ Buy milk', 'docs', 'after'], 'the words it shows, a line for each row');

// ---------------------------------------------------------------- pictures and files

assert.deepEqual(rows('one ![[a.png|50x20]] two ![[clip.mp4]]\n![[paper.pdf]]'), ['one', '[img]', 'two', '[media]', '[card]'], 'each on a row of its own, in order');
assert.deepEqual(rows('![[a.png|50x20]]', 'done'), ['☑', '[img]'], 'the box of a to-do that starts with a picture has a row of its own');
assert.deepEqual(rows('![[a.png|50x20]] milk', 'done'), ['☑', '[img]', 'milk']);
assert.deepEqual(rows('see ![[Plan.md]] and ![[gone.mp4]]'), [rows('see ![[Plan.md]] and')[0], '[missing]'], 'a note stays among the words; a file that is gone says so');
assert.ok(html('![[clip.mp4]]').includes('data-play="clip.mp4"'), 'a video\'s card can be played');
assert.ok(html('![[paper.pdf]]').includes('data-href="paper.pdf"'), 'a PDF\'s card opens it');
{
  const img = html('![[a.png|600x300]]');
  assert.ok(img.includes('width:300px;aspect-ratio:300/150') && !img.includes('fn-sized'), `a picture is no wider than the words may be (${img})`);
  assert.ok(html('![[a.png|600x300]]', undefined, 188).includes('width:188px;aspect-ratio:188/94'), 'or than the width set for the Node');
  assert.ok(html('![[wide.png]]').includes('width:300px;aspect-ratio:300/75'), 'no size in the line: the file\'s shape');
  assert.ok(html('![[a.png]]').includes('data-natural="1"'), '…asked for while it is not known');
}
// A note stays among the words however it is written; only what ends as a file does is a card.
for (const note of ['see ![[Plan]] now', 'see ![[Plan#Part]] now', 'see ![[#^id]] now', '![[v1.2 release]]']) {
  assert.equal(rows(note).length, 1, `${note} is words`);
  assert.equal(hasFiles(note), false);
}
// A mark may go across a file; an embed in code or after a backslash is what was typed.
assert.equal(html('**a ![[p.pdf]] b**', undefined, 300).replace(/<div.*<\/div>/, '|'), '<p class="fn-p"><strong>a</strong></p>|<p class="fn-p"><strong>b</strong></p>', 'bold goes on after the file');
assert.deepEqual(rows('use `![[p.pdf]]` here'), ['use ![[p.pdf]] here'], 'code is not drawn as a file');
assert.deepEqual(rows('\\![[p.pdf]] x').length, 1, 'nor one after a backslash');
assert.deepEqual(rows('`![[a.png]]` ![[b.png]]'), ['![[a.png]]', '[img]']);
assert.equal(titlePictureCount('`![[a.png]]` ![[b.png]]'), 1, 'and the resizing counts the same');
assert.ok(html('https://x.y![[p.pdf]] z').startsWith('<p class="fn-p"><a class="fn-a" data-href="https://x.y">https://x.y</a></p>'), 'an address ends at the file');
assert.deepEqual(rows('[t](![[p.pdf]]) z').filter((r) => r === '[card]').length, 1);

// The pictures are numbered as the resizing numbers them (titletext.ts): a video or a PDF between them counts for nothing.
for (const t of ['a ![[a.png]] b ![[n.md]] ![[c.mp4]] ![[b.jpg|40]]\n| ![[c.png]] |\n![[gone.png|9x9]]\n![[p.pdf]]']) {
  assert.equal(html(t).split('data-forma="title-picture"').length - 1, titlePictureCount(t));
  assert.equal(titlePictureCount(t), 3);
}

// ---------------------------------------------------------------- what else a title is drawn from

assert.equal(titleKey('**x**', pics), '');
assert.notEqual(titleKey('![[a.mp4]]', pics), titleKey('![[gone.mp4]]', pics), 'a file that is there, and one that is not');
assert.notEqual(titleKey('x ![[a.png]] y', pics), titleKey('x ![[wide.png]] y', pics), 'a picture whose size is learned, in the middle of a line too');

console.log('ok - titles drawn by the note renderer');

// A Node made from a note that holds a video too: its pictures can still be picked and resized.
{
  const framed: Pictures = { ...pics, frame: () => null };
  const out = htmlOf(noteTitleTree('- milk\n![[wide.png]]\n![[clip.mp4]]', framed));
  assert.ok(out.includes('fn-video'), 'the video is drawn');
  assert.equal(out.split(`data-forma="title-picture"`).length - 1, 1, 'the picture is marked, the video is not');
  console.log('ok - a picture beside a video in a Node made from a note can be picked');
}
