// Copying a picture out of Forma (attach/copyout.ts): which copies carry the picture itself as well as its line. Run with `npm test`.

import assert from 'node:assert/strict';
import { textToNote } from '../note';
import type { RawTopic } from '../xmind';
import { copiedPictures, firstPicture, pictureMime, pictureToCopy, titlePictureAt } from './copyout';

const pic = (title: string, extra: Partial<RawTopic> = {}): RawTopic => ({ id: 'p', title, position: { x: 1, y: 2 }, formaFile: {}, ...extra });

// A free picture is a picture to copy; its crop goes with it.
assert.deepEqual(copiedPictures([pic('![[Pasted image 20261215233816.png|300x169]]')]), [{ target: 'Pasted image 20261215233816.png', crop: { l: 0, t: 0, r: 0, b: 0 } }]);
assert.deepEqual(
  pictureToCopy([pic('![[a.png|100x100]]', { formaFile: { crop: { l: 0.1, t: 0, r: 0.2, b: 0 } } })]),
  { target: 'a.png', crop: { l: 0.1, t: 0, r: 0.2, b: 0 } },
);

// A note box that holds only a picture, and a plain Node whose title is only a picture, are pictures as well.
assert.equal(pictureToCopy([textToNote('![[a.png|300x169]]')])?.target, 'a.png');
assert.equal(pictureToCopy([{ id: 'n', title: '![[b.jpg]]' }])?.target, 'b.jpg');

// Anything with more than the picture is text only.
assert.equal(copiedPictures([pic('![[a.png|300x169]] and words')]), null, 'words beside the picture');
assert.equal(copiedPictures([textToNote('![[a.png]]\nsome text')]), null, 'a note with text');
assert.equal(copiedPictures([pic('![[a.png]]', { children: { attached: [{ id: 'c', title: 'c' }] } })]), null, 'a picture with Nodes under it is a branch');
assert.equal(copiedPictures([pic('![[a.png]]', { children: { detached: [{ id: 'd', title: 'd' }] } })]), null, 'a floating Node under it counts too')
assert.equal(copiedPictures([pic('![[a.pdf]]')]), null, 'a PDF is no picture');
assert.equal(copiedPictures([pic('![[a.png]]'), { id: 'x', title: 'plain' }]), null, 'a mixed copy stays text');
assert.equal(copiedPictures([]), null);

// Several pictures: all are pictures, but the clipboard takes one picture, so none is copied as one.
assert.equal(copiedPictures([pic('![[a.png]]'), pic('![[b.png]]')])?.length, 2);
assert.equal(pictureToCopy([pic('![[a.png]]'), pic('![[b.png]]')]), null);

// The type by extension, any case.
assert.equal(pictureMime('a.PNG'), 'image/png');
assert.equal(pictureMime('folder/a.jpeg'), 'image/jpeg');
assert.equal(pictureMime('a.pdf'), null);
assert.equal(pictureMime('noextension'), null);

// Copy picture (right-click on one picture inside a Node or a note box): the picture under a point of a title drawn
// with pictures among its words. A Node at (100, 50) of depth 2 pads its words by 6 and 4.
{
  const pad = { padX: 6, padY: 4 };
  const box = {
    x: 100, y: 50,
    pictures: [
      { target: 'a.png', x: 0, y: 20, w: 40, h: 30 },
      { target: 'b.jpg', x: 0, y: 60, w: 80, h: 30 },
    ],
  };
  // a.png sits at 106..146 across and 74..104 down; b.jpg at 106..186 and 114..144.
  assert.equal(titlePictureAt(box, pad, { x: 120, y: 80 })?.target, 'a.png', 'on the first picture');
  assert.equal(titlePictureAt(box, pad, { x: 150, y: 120 })?.target, 'b.jpg', 'the one under the pointer, not the first');
  assert.equal(titlePictureAt(box, pad, { x: 106, y: 74 })?.target, 'a.png', 'its corner counts');
  assert.equal(titlePictureAt(box, pad, { x: 150, y: 80 }), null, 'beside a picture: none');
  assert.equal(titlePictureAt(box, pad, { x: 120, y: 108 }), null, 'between two pictures: none');
  assert.equal(titlePictureAt({ x: 0, y: 0 }, pad, { x: 1, y: 1 }), null, 'a Node with no pictures');
  // A numbered Node (note/numbers.ts) draws its title, and so its pictures, after the number.
  const numbered = { ...box, num: { text: '1.', w: 20 } };
  assert.equal(titlePictureAt(numbered, pad, { x: 160, y: 80 })?.target, 'a.png', 'moved right with the words');
  assert.equal(titlePictureAt(numbered, pad, { x: 110, y: 80 }), null, 'where the number is: none');
}

// The first picture of a note's text (the phone's menu has no pointer): a picture line, not a PDF, not words.
assert.deepEqual(firstPicture('words\n![[a.pdf]]\n![[b.png|10x10]]\n![[c.png]]'), { target: 'b.png' });
assert.equal(firstPicture('![[a.pdf]]\nonly words'), null);
assert.equal(firstPicture(''), null);
