import assert from 'node:assert/strict';
import { NOTE_MARK } from '../layout';
import { font } from './font';
import { markRect, onMark } from './notemark';

const box = { x: 100, y: 50, w: 140, depth: 2, noteMark: true as const };
assert.equal(markRect({ ...box, noteMark: undefined }), null, 'no note, no icon');
const r = markRect(box)!;
const f = font(2);
assert.equal(r.w, NOTE_MARK.size);
assert.equal(r.x + r.w, box.x + box.w - f.padX, 'the icon ends where the words\' padding begins');
assert.ok(r.y >= box.y + f.padY && r.y + r.h <= box.y + f.padY + f.size * 1.3 + 1, 'it sits on the first line');
assert.equal(NOTE_MARK.reserve, NOTE_MARK.size + NOTE_MARK.gap);
assert.ok(onMark(box, r.x + 1, r.y + 1));
assert.ok(onMark(box, r.x - 3, r.y + 5), 'a little outside still counts');
assert.ok(!onMark(box, r.x - 12, r.y + 5), 'the words are not the icon');
assert.ok(!onMark({ ...box, noteMark: undefined }, r.x, r.y));
for (const depth of [0, 1, 2, 3]) {
  const b = { x: 0, y: 0, w: 200, depth, noteMark: true as const };
  const m = markRect(b)!;
  assert.ok(m.x >= 0 && m.x + m.w <= b.w, `inside the box at depth ${depth}`);
}
console.log('notemark ok');
