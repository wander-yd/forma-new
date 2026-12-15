// Copying a picture out of Forma (attach/copyout.ts): which copies carry the picture itself as well as its line. Run with `npm test`.

import assert from 'node:assert/strict';
import { textToNote } from '../note';
import type { RawTopic } from '../xmind';
import { copiedPictures, pictureMime, pictureToCopy } from './copyout';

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
