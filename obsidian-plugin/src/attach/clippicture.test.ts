// Copying a picture out of Forma: the clipboard carries the picture itself (HTML with an <img>), not only its link.
import assert from 'node:assert/strict';
import { type Clip, clipHtml, clipPictureTargets, clipToText, copyTopics } from '../paste';
import { textToNote } from '../note';
import { type RawSheet } from '../xmind';
import { FILE_KEY } from './free';
import { type ClipPicture, dataUrl, imageMime, pictureFits } from './clippicture';

const LINE = '![[Pasted image 20261215233816.png|300x169]]';
const png: ClipPicture = { src: 'data:image/png;base64,AAAA', mime: 'image/png', bytes: new Uint8Array([1, 2, 3]) };
const pics = (t: string): ClipPicture | null => (t === 'Pasted image 20261215233816.png' ? png : null);

const sheetWith = (...floating: object[]): RawSheet => ({ id: 's', rootTopic: { id: 'root', title: 'Root', children: { attached: [], detached: floating } } } as RawSheet);

// A free picture (a floating Node marked formaFile): the copy used to be its link text alone.
{
  const free = { id: 'p', title: LINE, position: { x: 0, y: 0 }, [FILE_KEY]: {} };
  const clip = copyTopics(sheetWith(free), ['p']);
  assert.equal(clipToText(clip), LINE, 'the text is still the link, for Obsidian and for pasting into Forma');
  assert.equal(clipHtml(clip), null, 'without a way to read the file there is no HTML');
  const html = clipHtml(clip, pics)!;
  assert.ok(html, 'a picture Node gives HTML when the file can be read');
  assert.match(html, /<img src="data:image\/png;base64,AAAA"/);
  assert.match(html, /width="300"/);
  assert.match(html, /height="169"/);
  assert.ok(!html.includes('![['), 'the link text is not in the picture');
  assert.match(html, /^<div data-forma="1">/, 'marked as Forma\'s own, so a paste back into Forma takes the exact text');
  assert.deepEqual(clipPictureTargets(clip), ['Pasted image 20261215233816.png']);
}

// A picture that cannot be read keeps its name as text instead of vanishing.
{
  const clip = copyTopics(sheetWith({ id: 'p', title: '![[gone.png|20x20]]', position: { x: 0, y: 0 }, [FILE_KEY]: {} }), ['p']);
  const html = clipHtml(clip, pics)!;
  assert.ok(html.includes('gone.png') && !html.includes('<img'));
}

// A note holding a picture: the picture goes with the formatted text (it was "📎 name" before).
{
  const note = textToNote(`Trip\n\n${LINE}\n\nafter`);
  note.position = { x: 0, y: 0 };
  const clip = copyTopics(sheetWith(note), [note.id]);
  const html = clipHtml(clip, pics)!;
  assert.match(html, /<img src="data:image\/png;base64,AAAA"/);
  assert.ok(html.includes('Trip') && html.includes('after'));
  assert.ok(!html.includes('📎'));
  assert.equal(clipHtml(clip), clipHtml(clip, () => null), 'with no picture data an embed is a named line as before');
}

// A plain branch with a picture child: text lines and the picture in order, indent kept.
{
  const kid = { id: 'k', title: LINE, [FILE_KEY]: {} };
  const clip: Clip = { topics: [{ id: 'a', title: 'Parent', children: { attached: [kid] } }], relationships: [], notes: [] };
  const html = clipHtml(clip, pics)!;
  assert.ok(html.indexOf('Parent') < html.indexOf('<img'));
  assert.match(html, /margin-left:24px[^>]*><img/);
}

// A branch with no picture is still text only.
{
  const clip: Clip = { topics: [{ id: 'a', title: 'Parent' }], relationships: [], notes: [] };
  assert.equal(clipHtml(clip, pics), null);
}

// Helpers.
assert.equal(imageMime('a/b/Photo.JPG'), 'image/jpeg');
assert.equal(imageMime('x.png#frag'), 'image/png');
assert.equal(imageMime('x.pdf'), null);
assert.equal(dataUrl(new Uint8Array([72, 105]), 'image/png'), 'data:image/png;base64,SGk=');
assert.equal(pictureFits(1000), true);
assert.equal(pictureFits(50_000_000), false);
