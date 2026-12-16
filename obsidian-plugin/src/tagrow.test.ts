// The row of tag chips (src/tagrow.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { TAG, layoutTagRow } from './tagrow';

const widthOf = (s: string): number => s.length * 6; // every letter 6 px
const chipOf = (n: string): number => n.length * 6 + 2 * TAG.padX;

// No tag, no row.
assert.equal(layoutTagRow([], widthOf, 300), null);

// Everything fits: chips side by side, a gap between them.
{
  const r = layoutTagRow(['waiting', 'urgent'], widthOf, 300)!;
  assert.deepEqual(r.chips.map((c) => [c.name, c.text, c.x]), [['waiting', 'waiting', 0], ['urgent', 'urgent', chipOf('waiting') + TAG.gap]]);
  assert.equal(r.w, chipOf('waiting') + TAG.gap + chipOf('urgent'));
}

// Too many: the ones that fit, then one "+N" chip, all inside the width.
{
  const names = ['aaaaaa', 'bbbbbb', 'cccccc', 'dddddd'];
  const r = layoutTagRow(names, widthOf, 130)!;
  assert.deepEqual(r.chips.map((c) => c.text), ['aaaaaa', 'bbbbbb', '+2']);
  assert.equal(r.chips[2].name, null);
  assert.ok(r.w <= 130, `row ${r.w} within 130`);
}

// One chip wider than the row is cut with an ellipsis, and the rest is "+N".
{
  const r = layoutTagRow(['averyveryverylongtagname', 'b'], widthOf, 90)!;
  assert.equal(r.chips[0].name, 'averyveryverylongtagname');
  assert.ok(r.chips[0].text.endsWith('…'));
  assert.ok(r.w <= 90, `row ${r.w} within 90`);
  assert.equal(r.chips[r.chips.length - 1].text, '+1');
}

// Chinese tags measure the same way (any language).
{
  const r = layoutTagRow(['等待', '紧急'], widthOf, 300)!;
  assert.deepEqual(r.chips.map((c) => c.text), ['等待', '紧急']);
}
console.log('ok - tag chip row');
