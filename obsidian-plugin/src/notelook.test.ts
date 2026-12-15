// A note's selection look (src/notelook.ts): a highlight, never an outline.
import assert from 'node:assert/strict';
import { noteLook, EDITOR_WRAP_SLACK, caretFromRects } from './notelook';

for (const [s, h] of [[true, false], [true, true], [false, true], [false, false]] as const)
  assert.equal(noteLook(s, h).stroke, 'transparent');
assert.notEqual(noteLook(true, false).fill, 'transparent');
assert.notEqual(noteLook(false, true).fill, 'transparent');
assert.equal(noteLook(false, false).fill, 'transparent');
assert.notEqual(noteLook(true, false).fill, noteLook(false, true).fill);
console.log('ok - a selected note is highlighted, with no outline');
assert.ok(EDITOR_WRAP_SLACK > 0 && EDITOR_WRAP_SLACK <= 1);
console.log('ok - the note editor wraps within a pixel of the drawn note');

// Caret from a click: "ab\n\ncd" in 10 px letters, rows 0-20, 20-40, 40-60.
{
  const text = 'ab\n\ncd';
  const rects = [
    { i: 0, left: 0, width: 10, top: 0, bottom: 20 }, { i: 1, left: 10, width: 10, top: 0, bottom: 20 },
    { i: 2, left: 20, width: 0, top: 0, bottom: 20 }, { i: 3, left: 0, width: 0, top: 20, bottom: 40 },
    { i: 4, left: 0, width: 10, top: 40, bottom: 60 }, { i: 5, left: 10, width: 10, top: 40, bottom: 60 },
  ];
  assert.equal(caretFromRects(text, rects, 3, 10), 0);
  assert.equal(caretFromRects(text, rects, 7, 10), 1); // between a and b
  assert.equal(caretFromRects(text, rects, 18, 10), 2); // past b: end of the row, before the break
  assert.equal(caretFromRects(text, rects, 50, 30), 3); // the blank row
  assert.equal(caretFromRects(text, rects, 12, 50), 5);
  assert.equal(caretFromRects(text, rects, 99, 50), 6); // past the end of the last row
  assert.equal(caretFromRects(text, rects, 3, -40), 0); // above the first row
  assert.equal(caretFromRects(text, rects, 99, 500), 6); // below the last
  assert.equal(caretFromRects('', [], 1, 1), null);
}
console.log('ok - the caret starts where a note was clicked');
