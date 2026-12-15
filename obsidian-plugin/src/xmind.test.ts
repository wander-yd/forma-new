// Run with `npm test`: checks that a save keeps the file readable and loses
// nothing, using a sample map built in TypeScript (xmind.sample.ts).

import assert from 'node:assert/strict';
import { readXmind, writeXmind, findTopic } from './xmind';
import { layoutTree } from './layout';
import { sampleXmind } from './xmind.sample';


// 1. Round trip: change one title, save, read again.
const doc = readXmind(sampleXmind());
const root = doc.sheets[0].rootTopic;
const before = JSON.stringify(doc.sheets);
const otherEntries = Object.keys(doc.entries).sort();
root.title = 'Changed in Obsidian';
const again = readXmind(writeXmind(doc));
assert.equal(again.sheets[0].rootTopic.title, 'Changed in Obsidian');
assert.deepEqual(Object.keys(again.entries).sort(), otherEntries);
// Everything except that title is unchanged.
again.sheets[0].rootTopic.title = JSON.parse(before)[0].rootTopic.title;
assert.equal(JSON.stringify(again.sheets), before);
console.log('ok - save keeps everything but the edited title');

// 2. Layout: no two boxes overlap.
const boxes = layoutTree(root, (t) => ({ w: 20 + t.length * 8, h: 30 }));
for (const a of boxes) {
  for (const b of boxes) {
    if (a === b) continue;
    const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    assert.ok(!overlap, `${a.title} overlaps ${b.title}`);
  }
}
assert.ok(findTopic(root, boxes[boxes.length - 1].id));
console.log(`ok - layout of ${boxes.length} topics has no overlaps`);

// 3. Not a map.
assert.throws(() => readXmind(new Uint8Array([1, 2, 3])));
console.log('ok - rejects a non-zip file');
