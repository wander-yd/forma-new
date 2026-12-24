// The phone's note page (src/note/page.ts, design docs/design/phone-notes.md, P1): how big the half sheet is, where a
// drag of its handle ends, which note comes before and after, the line a tick box flips, and the path in its header.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { PAGE, PICTURE_MAX, clampZoom, clipToTop, neighbours, pageLabel, readingOrder, sheetHeight, snapAfterDrag, swipeCloses, taskCount, toggleTask, pictureAt, setPicture, unsizedWhole } from './page';

// ---- the sheet's size: a bit more than half the view when it opens, all of it when pulled up
assert.equal(sheetHeight('half', 800), Math.round(800 * PAGE.half));
assert.equal(sheetHeight('full', 800), 800);
assert.ok(PAGE.half > 0.5 && PAGE.half < 0.7, 'a half sheet is "a bit more than half"');

// ---- a drag of the handle: up opens it fully, a little down goes back, a long way down closes it
assert.equal(snapAfterDrag('half', -80, 800), 'full');
assert.equal(snapAfterDrag('half', -10, 800), 'half', 'a small move is not a pull');
assert.equal(snapAfterDrag('half', -PAGE.pull + 1, 800), 'half', 'between a tap and a pull the sheet goes back');
assert.equal(snapAfterDrag('half', -PAGE.pull, 800), 'full');
assert.ok(PAGE.tap < PAGE.pull && PAGE.least > 0);
assert.equal(snapAfterDrag('half', 10, 800), 'half');
assert.equal(snapAfterDrag('half', 120, 800), 'closed');
assert.equal(snapAfterDrag('full', 120, 800), 'half', 'from full a pull down goes to half first');
assert.equal(snapAfterDrag('full', 600, 800), 'closed', 'a very long pull closes it');
assert.equal(snapAfterDrag('full', -50, 800), 'full');
assert.equal(snapAfterDrag('full', 10, 800), 'full');

// ---- the order of notes for ‹ prev and next ›: top to bottom, and left to right at the same height
const boxes = [
  { id: 'c', x: 400, y: 10 },
  { id: 'a', x: 0, y: 0 },
  { id: 'd', x: 0, y: 300 },
  { id: 'b', x: 200, y: 4 },
  { id: 'e', x: 100, y: 600 },
];
assert.deepEqual(readingOrder(boxes), ['a', 'b', 'c', 'd', 'e'], 'a few px apart is the same height');
assert.deepEqual(readingOrder([]), []);
assert.deepEqual(neighbours(['a', 'b', 'c'], 'b'), { prev: 'a', next: 'c' });
assert.deepEqual(neighbours(['a', 'b', 'c'], 'a'), { prev: null, next: 'b' });
assert.deepEqual(neighbours(['a', 'b', 'c'], 'c'), { prev: 'b', next: null });
assert.deepEqual(neighbours(['a'], 'a'), { prev: null, next: null });
assert.deepEqual(neighbours(['a', 'b'], 'zzz'), { prev: null, next: null }, 'a note that is not in the list has no neighbours');

// ---- a tick box: the nth one flips, only its line changes, and the rest of the note is as typed
const todo = '# Shopping\n- [ ] eggs\n- [x] milk\n  - [ ] oat\n\n**bold** line\n| a | b |\n| --- | --- |\n| 1 | 2 |';
assert.equal(taskCount(todo), 3);
assert.equal(taskCount('no boxes\n- plain item'), 0);
assert.equal(toggleTask(todo, 0), todo.replace('- [ ] eggs', '- [x] eggs'), 'ticks the first');
assert.equal(toggleTask(todo, 1), todo.replace('- [x] milk', '- [ ] milk'), 'unticks the second');
assert.equal(toggleTask(todo, 2), todo.replace('- [ ] oat', '- [x] oat'), 'the nested one is the third');
assert.equal(toggleTask(todo, 3), null, 'there is no fourth');
assert.equal(toggleTask(todo, -1), null);
assert.equal(toggleTask('plain', 0), null);
assert.equal(toggleTask('- [X] big X', 0), '- [ ] big X');
assert.equal(toggleTask(toggleTask(todo, 0)!, 0), todo, 'twice is back to what it was, byte for byte');

// ---- the path in the page's header
assert.equal(pageLabel('Inbox/Weekly review.forma'), 'Weekly review');
assert.equal(pageLabel('Plan.forma'), 'Plan');
assert.equal(pageLabel(null), 'Forma space');
assert.equal(pageLabel(''), 'Forma space');

// ---- a note taller than what shows above the sheet: only its top is brought into view, so its first line shows
assert.deepEqual(clipToTop({ x: 5, y: 10, w: 300, h: 2000 }, 400), { x: 5, y: 10, w: 300, h: 400 });
assert.deepEqual(clipToTop({ x: 5, y: 10, w: 300, h: 100 }, 400), { x: 5, y: 10, w: 300, h: 100 }, 'a small one is as it is');
assert.deepEqual(clipToTop({ x: 5, y: 10, w: 300, h: 100 }, 0), { x: 5, y: 10, w: 300, h: 1 }, 'never an empty rectangle');

// ---- a picture shown full screen: pinch to zoom, swipe down to close
assert.equal(clampZoom(0.4), 1);
assert.equal(clampZoom(2.5), 2.5);
assert.equal(clampZoom(99), PICTURE_MAX);
assert.equal(swipeCloses(120, 1), true);
assert.equal(swipeCloses(30, 1), false, 'a short swipe is not a close');
assert.equal(swipeCloses(300, 2.5), false, 'zoomed in, a drag moves the picture');
assert.equal(swipeCloses(-200, 1), false, 'up is not down');

// Picture tools P4: the page's buttons under a full-screen picture work on one block of the note.
const shot = 'Trip\n* one\n![[a.png|400x200]]\n![[a.png|400x200]]<!--crop:0.25,0,0.25,0--> ^k1ab\n![[song.mp3]]\n  ![[b.png]]';
assert.deepEqual(pictureAt(shot, 2), { target: 'a.png', width: 400, height: 200 });
assert.deepEqual(pictureAt(shot, 3), { target: 'a.png', width: 400, height: 200, crop: { l: 0.25, t: 0, r: 0.25, b: 0 } });
assert.equal(pictureAt(shot, 0), null, 'words are no picture');
assert.equal(pictureAt(shot, 4), null, 'a song is no picture');
assert.equal(pictureAt(shot, -1), null);
assert.equal(pictureAt(shot, 99), null);
assert.equal(setPicture(shot, 2, { width: 400, height: 200, crop: { l: 0, t: 0.5, r: 0, b: 0 } }),
  shot.replace('![[a.png|400x200]]\n', '![[a.png|400x200]]<!--crop:0,0.5,0,0-->\n'), 'only that line changes, not its twin');
assert.equal(setPicture(shot, 3, { width: 400, height: 200 }), shot.replace('<!--crop:0.25,0,0.25,0-->', ''), 'no crop takes the mark away, the line id stays');
assert.equal(setPicture(shot, 3, { width: 100, height: 50, crop: { l: 0.25, t: 0, r: 0.25, b: 0 } }),
  shot.replace('|400x200]]<!--', '|100x50]]<!--'), 'a new size keeps the crop');
assert.equal(setPicture(shot, 5, { width: 60, height: 40 }), shot.replace('![[b.png]]', '![[b.png|60x40]]'), 'a picture with no size gets one, its indent kept');
assert.equal(setPicture(shot, 1, { width: 1, height: 1 }), null);
assert.equal(setPicture('![[a.svg|600x600]]', 0, {}), '![[a.svg]]', 'no size takes the size off the line');
// A line with no size gets the size the map draws it at, not the file's (a photo would blow the note box up).
const uncut = { l: 0, t: 0, r: 0, b: 0 };
assert.deepEqual(unsizedWhole({ w: 4032, h: 3024 }, uncut, 300), { w: 300, h: 225 });
assert.deepEqual(unsizedWhole({ w: 200, h: 100 }, uncut, 300), { w: 200, h: 100 }, 'a small one stays its own size');
assert.deepEqual(unsizedWhole({ w: 800, h: 400 }, { l: 0.25, t: 0, r: 0.25, b: 0 }, 300), { w: 600, h: 300 }, 'the part left is what fits the room');
