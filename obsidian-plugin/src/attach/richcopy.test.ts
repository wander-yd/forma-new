// Copying a Node or a note box that holds pictures to other apps (attach/richcopy.ts, paste.ts): the HTML carries the
// pictures among the words, the plain text carries only the words, and Forma's own paste does not notice. Run with `npm test`.

import assert from 'node:assert/strict';
import { textToNote } from '../note';
import { TopicClipboard, clipToPlain, clipToText, type Clip } from '../paste';
import type { RawTopic } from '../xmind';
import { MAX_HTML, ownText } from '../note/pasted';
import { clipRichHtml, copyHtml, outSize, pictureUses, type OutPicture } from './richcopy';

const clipOf = (...topics: RawTopic[]): Clip => ({ topics, relationships: [] });
const node = (title: string, extra: Partial<RawTopic> = {}): RawTopic => ({ id: title, title, ...extra });
const pics: Record<string, OutPicture> = {
  'a.png': { src: 'data:image/png;base64,AAAA', w: 600, h: 300 },
  'b.jpg': { src: 'data:image/jpeg;base64,BBBB', w: 100, h: 50 },
};
/** The HTML without the text-as-written attribute (which holds the raw syntax on purpose). */
const shown = (html: string): string => html.replace(/ data-forma-text="[^"]*"/, '');
const lookup = (target: string): OutPicture | null => pics[target] ?? null;

// The plain text of a Node with words and a picture: the words only, no ![[...]].
{
  const t = node('Trip to Rome ![[a.png|300x150]] day one');
  assert.equal(clipToPlain(clipOf(t)), 'Trip to Rome day one');
  assert.equal(clipToText(clipOf(t)), 'Trip to Rome ![[a.png|300x150]] day one', 'the text for Forma itself keeps the picture');
  assert.equal(clipToPlain(clipOf(node('only words'))), 'only words');
  assert.equal(clipToPlain(clipOf(node('a  b ![[x.png]] c  d'))), 'a  b c  d', 'spaces away from a picture are left alone');
  assert.equal(clipToPlain(clipOf(node('foo![[x.png]]bar'))), 'foo bar');
  // A file that is no picture stays as written.
  assert.equal(clipToPlain(clipOf(node('read ![[doc.pdf]]'))), 'read ![[doc.pdf]]');
}

// Children keep their indents; a picture-only line leaves no empty line.
{
  const t = node('Plan', { children: { attached: [node('![[a.png]]', { children: { attached: [node('sub')] } }), node('next ![[b.jpg]]')] } });
  assert.equal(clipToPlain(clipOf(t)), 'Plan\n\t\tsub\n\tnext');
}

// A note box: its lines that are only a picture are left out; a picture inside a sentence stays as typed (a note shows it as text).
{
  const n = textToNote('Title\n![[a.png|300x150]]\nsee ![[b.jpg]] here\n- item');
  assert.equal(clipToPlain(clipOf(n)), 'Title\nsee ![[b.jpg]] here\n- item');
  // …and one inside a code block is code.
  assert.equal(clipToPlain(clipOf(textToNote('Title\n```\n![[a.png]]\n```\n![[a.png]]'))), 'Title\n```\n![[a.png]]\n```');
}

// Nothing but pictures: the text stays as it was, so the clipboard is never given an empty text.
assert.equal(clipToPlain(clipOf(node('![[a.png]]'), node('![[b.jpg]]'))), clipToText(clipOf(node('![[a.png]]'), node('![[b.jpg]]'))));

// Forma's own paste reads the text it put there: it is still its own copy, and a picture-only single copy keeps its line.
{
  const board = new TopicClipboard();
  const clip = clipOf(node('Trip ![[a.png|300x150]] end'));
  const text = board.put(clip);
  assert.equal(text, 'Trip end');
  assert.equal(board.isOwn(text), true);
  assert.equal(board.get(text), clip);
  assert.equal(board.isOwn(''), true, 'a clipboard holding only a picture is still ours');
  assert.equal(board.isOwn('other app text'), false);
  assert.equal(board.put(clipOf(node('![[a.png]]')), true), '![[a.png]]', 'one picture on its own keeps its line beside the PNG');
}

// Which pictures a copy needs, once each; a picture that is a Node by itself keeps its crop.
{
  const crop = { l: 0.1, t: 0, r: 0, b: 0 };
  const solo = node('![[b.jpg]]', { formaFile: { crop } });
  const uses = pictureUses(clipOf(node('x ![[a.png]] y ![[a.png]]'), solo, node('plain')));
  assert.deepEqual(uses.map((u) => u.target), ['a.png', 'b.jpg']);
  assert.deepEqual(uses[1].crop, crop);
  assert.deepEqual(uses[0].crop, { l: 0, t: 0, r: 0, b: 0 });
  assert.deepEqual(pictureUses(clipOf(node('no pictures'), textToNote('a note\n- list'))), []);
  assert.deepEqual(pictureUses(clipOf(textToNote('Title\n![[a.png]]'))).map((u) => u.target), ['a.png'], 'a note box counts');
  assert.deepEqual(pictureUses(clipOf(node('read ![[doc.pdf]]'))), [], 'a PDF is no picture');
  // A note box that shows an .md: its picture is the one seen from that file, beside one of the same name in the map.
  const shown = { ...textToNote('Day\n![[a.png]]'), formaDoc: { file: 'Notes/Day.md', view: 'note' } };
  assert.deepEqual(pictureUses(clipOf(shown, textToNote('T\n![[a.png]]'))).map((u) => [u.target, u.from]), [['a.png', 'Notes/Day.md'], ['a.png', undefined]]);
  const asked: (string | undefined)[] = [];
  clipRichHtml(clipOf(shown), (_t, _c, from) => { asked.push(from); return null; });
  assert.deepEqual(asked, ['Notes/Day.md']);
}

// The HTML of a Node: words in order with the pictures among them, data addresses, no raw syntax.
{
  const html = shown(clipRichHtml(clipOf(node('Trip to Rome ![[a.png|300x150]] day **one**')), lookup));
  assert.match(html, /^<div data-forma="1">/, 'Forma\'s own paste reads the text, not this HTML');
  assert.doesNotMatch(html, /!\[\[/);
  const words1 = html.indexOf('Trip to Rome');
  const img = html.indexOf('<img src="data:image/png;base64,AAAA"');
  const words2 = html.indexOf('day <strong>one</strong>');
  assert.ok(words1 >= 0 && img > words1 && words2 > img, `words, picture, words in order: ${html}`);
  assert.match(html, /width="300" height="150"/, 'the size the line stores');
}

// Children are indented paragraphs; a picture the vault does not have is its name.
{
  const html = shown(clipRichHtml(clipOf(node('Root', { children: { attached: [node('child ![[gone.png]]')] } })), lookup));
  assert.match(html, /<p>Root<\/p>/);
  assert.match(html, /<p style="margin-left:24px">child 📎 gone\.png<\/p>/);
}

// A note box with text and a picture: the picture is in the HTML (it was "📎 name").
{
  const html = shown(clipRichHtml(clipOf(textToNote('Title\n![[b.jpg|100x50]]\nafter')), lookup));
  assert.match(html, /<h\d>Title<\/h\d>|<p>Title<\/p>/);
  assert.match(html, /<img src="data:image\/jpeg;base64,BBBB"[^>]*width="100" height="50"/);
  assert.doesNotMatch(html, /📎|!\[\[/);
  assert.ok(html.indexOf('<img') < html.indexOf('after'));
}

// A mixed copy: a note and a Node together.
{
  const html = shown(clipRichHtml(clipOf(textToNote('Note\n![[a.png|60x30]]'), node('Node ![[b.jpg|20x10]]')), lookup));
  assert.equal(html.match(/<img /g)?.length, 2);
  assert.equal(html.match(/data-forma/g)?.length, 1, 'one wrapper');
}

// Another Forma window (or a reload) has no memory of the copy: the HTML hands back the text as written, pictures and all.
{
  const text = 'Trip "to" <Rome> & ![[a.png|300x150]] end';
  const html = clipRichHtml(clipOf(node(text)), lookup);
  assert.equal(ownText(html), text);
  assert.equal(ownText('<div data-forma="1"><p>a note</p></div>'), null, 'a copy without pictures carries none');
  assert.equal(ownText(null), null);
  const board = new TopicClipboard();
  const clip = clipOf(node(text));
  board.put(clip);
  assert.equal(board.isOwn(ownText(html)), true, 'in the same session the text as written is still its own copy');
  assert.equal(board.get(ownText(html)), clip);
}

// Pictures travel inside the HTML as data, so a copy with a few screenshots is far longer than a web page that is
// not read: the text as written is still taken from it (else the paste gets the words without the pictures).
{
  const text = 'Screens\n![[a.png|300x150]]';
  const html = clipRichHtml(clipOf(textToNote(text)), () => ({ src: 'data:image/png;base64,' + 'A'.repeat(MAX_HTML), w: 300, h: 150 }));
  assert.ok(html.length > MAX_HTML);
  assert.equal(ownText(html), text);
}

// Nodes whose words are in an .md: their pictures are named as seen from there; the title of one that shows it is not.
{
  const shows = node('![[a.png]]', { id: 'x', formaDoc: { file: 'B/Plan.md', view: 'branch' }, children: { attached: [node('![[b.png]]')] } });
  const clip = { ...clipOf(shows), files: { x: 'Out.md' } };
  assert.deepEqual(pictureUses(clip).map((u) => [u.target, u.from]), [['a.png', 'Out.md'], ['b.png', 'B/Plan.md']]);
  const asked: unknown[] = [];
  clipRichHtml(clip, (target, _crop, from) => { asked.push([target, from]); return null; });
  assert.deepEqual(asked, [['a.png', 'Out.md'], ['b.png', 'B/Plan.md']]);
}

// Quotes and tags in words and names are escaped.
assert.doesNotMatch(clipRichHtml(clipOf(node('<b>x</b> ![[a.png]]')), lookup), /<b>x/);
assert.doesNotMatch(clipRichHtml(clipOf(node('say "hi" ![[a.png]]')), lookup).split(' data-forma-text="')[1].split('"')[0], /"/);

// The size of a picture on the page: both numbers as written, a width alone keeps the shape, none: as stored (300 wide at most).
assert.deepEqual(outSize({ width: 300, height: 150 }, { w: 1, h: 1 }), { w: 300, h: 150 });
assert.deepEqual(outSize({ width: 200 }, { w: 600, h: 300 }), { w: 200, h: 100 });
assert.deepEqual(outSize({}, { w: 600, h: 300 }), { w: 300, h: 150 });
assert.deepEqual(outSize({}, { w: 100, h: 50 }), { w: 100, h: 50 });
assert.equal(outSize({}, undefined), null);
assert.deepEqual(outSize({ width: 200 }, undefined), { w: 200, h: undefined });

// Nodes with no pictures: HTML only when the words leave something out (formatting, links, escapes), so a paste back into
// Forma gets it; a plain branch is text alone, as before.
{
  assert.equal(copyHtml(clipOf(node('Plan', { children: { attached: [node('step')] } }))), null);
  for (const title of ['**Due** [[Plan]]', '2\\. not a list', 'first\n**second**']) {
    const clip = clipOf(node(title));
    assert.equal(ownText(copyHtml(clip)), clipToText(clip), `${title}: the HTML carries what was written`);
  }
  assert.match(copyHtml(clipOf(node('**a**\nb')))!, /<strong>a<\/strong><br>b/, 'a title of two lines stays two');
  assert.match(copyHtml(clipOf(node('| **A** | B |\n| --- | --- |\n| C | D |')))!, /<table/, 'a table Node is a table');
}
console.log('ok - a copied Node with formatting carries it for a paste in Forma');
