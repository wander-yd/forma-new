// The mark of a Node or board that shows an .md: the room layout.ts gives it, and where it is drawn and pressed
// (space/docmark.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import { DOC_PILL, NOTE_MARK, type Box, layoutTree } from '../layout';
import type { RawTopic } from '../xmind';
import { docLabel, docReach, docRect } from './docmark';
import { markRect } from './notemark';

const file = (open = true): Partial<RawTopic> => ({ formaDoc: { file: 'Same.md', view: 'branch' }, ...(open ? { formaDocOpen: { rev: 1 } } : {}) });
const root: RawTopic = {
  id: 'r', title: 'Root',
  children: {
    attached: [
      { id: 'a', title: 'Same', ...file() },
      { id: 'b', title: 'Same' },
      { id: 'c', title: 'Same', notes: { plain: { content: 'more' } }, ...file(false) },
      { id: 'd', title: 'Fixed', customWidth: 200, ...file() },
      { id: 'e', title: 'Board', ...file() },
    ],
    detached: [{ id: 'n', title: 'Box', formaNote: true, formaDoc: { file: 'Box.md', view: 'note' } }],
  },
};
const panels = { right: null, measure: (t: RawTopic) => (t.id === 'e' ? { w: 300, h: 200 } : undefined) };
const boxes = layoutTree(root, (text, _d, cw) => ({ w: cw ?? text.length * 10, h: 36 }), () => ({ w: 100, h: 40, lines: [''] }), panels);
const get = (id: string): Box => boxes.find((b) => b.id === id)!;
assert.deepEqual(['a', 'b', 'c', 'n'].map((id) => get(id).docMark), [{ file: 'Same.md', state: 'open' }, undefined, { file: 'Same.md', state: 'wait' }, undefined], 'a note box has its own mark');
assert.equal(get('a').w, get('b').w + DOC_PILL.reserve);
assert.equal(get('c').w, get('b').w + DOC_PILL.reserve + NOTE_MARK.reserve, 'a note of its own as well: room for both');
assert.equal(get('d').w, 200, 'a set width holds');
const c = get('c'), pill = docRect(c)!, page = markRect(c)!;
assert.ok(page.x + page.w <= pill.x - DOC_PILL.gap + 0.01 && pill.x + pill.w <= c.x + c.w, 'the page icon, then the pill, both inside');
// A board: beside its corner, off the board and off what is on it.
const e = get('e'), beside = docRect(e)!;
assert.deepEqual([e.w, beside.x, beside.y], [300, e.x + 300 + DOC_PILL.gap, e.y]);
assert.equal(docRect(get('b')), null);
// A finger: 44 px on the screen at any zoom, but never back over the words or the board.
for (const scale of [0.5, 1, 2]) {
  for (const b of [c, e]) {
    const r = docReach(b, scale, true)!, at = docRect(b)!;
    assert.ok(r.h * scale >= 44 - 0.01, `${b.id} ${scale}: ${r.h * scale} high`);
    assert.ok(at.x - r.x <= DOC_PILL.gap / 2 && r.x + r.w > at.x + at.w);
    assert.ok(!b.panel || (r.x > b.x + b.w && r.w * scale >= Math.min(44, DOC_PILL.w * scale)));
  }
}
assert.deepEqual([docLabel(c.docMark!), docLabel({ file: 'x.md', state: 'gone' })], ['md', 'md?']);
console.log('docmark.test.ts: ok');
