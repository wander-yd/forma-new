// Which files the words of a Forma file name (filelinks.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import type { RawTopic } from '../xmind';
import { linkedNames, linkedNow, namesIn } from './filelinks';

const root: RawTopic = {
  id: 'r', title: 'see [[RA]] and [[RA|again]]',
  children: {
    attached: [{ id: 'a', title: 'x', notes: { plain: { content: '![[Notes/pic.png|30]]\n[[#^abc|here]] [[Trip.forma#^id|Day]]\n[one](Notes/one%20two.md#part) [web](https://example.com/a.md) [two](<a b.md>)' } } }],
    detached: [
      { id: 'd', title: 'Box [[Day 1]]', formaNote: true },
      { id: 'f', title: 'Shown [[Elsewhere]]', formaNote: true, formaDoc: { file: 'Shown.md', view: 'note' } },
    ],
  },
};
assert.deepEqual(linkedNames(root).sort(), ['Day 1', 'Notes/one two.md', 'Notes/pic.png', 'RA', 'Trip.forma', 'a b.md']);
// A Node that shows a file has its title in the map, and the notes that Markdown has no place for.
const shown: RawTopic = {
  id: 'n', title: 'See [[Other.md]]', formaDoc: { file: 'P.md', view: 'branch' },
  formaKeep: { v: 1, lines: [{ n: 0, h: 'x', id: 'g', nt: '- [[Lane note]]' }] },
};
assert.deepEqual(linkedNames({ id: 'r', title: '', children: { attached: [shown] } }).sort(), ['Lane note', 'Other.md']);
// The same map while it is open: which notes have no place is asked now, its own too.
const { formaKeep: _kept, ...node } = shown;
const live: RawTopic = { ...node, notes: { plain: { content: '- [[Own note]]' } }, formaDocOpen: { rev: 1 }, children: { attached: [
  { id: 'g', title: 'g [[In the file]]', notes: { plain: { content: '- [[Lane note]]' } } }, { id: 'h', title: 'h', notes: { plain: { content: '[[Also there]]' } } },
] } };
const before = JSON.stringify(live);
assert.deepEqual(linkedNow({ id: 'r', title: '', children: { attached: [live] } }).sort(), ['Lane note', 'Other.md', 'Own note']);
assert.equal(JSON.stringify(live), before);
assert.deepEqual(linkedNames({ id: 'e', title: '' }), []);
assert.deepEqual([...namesIn('a [plan](files/plan.pdf) b')], ['files/plan.pdf']);
console.log('filelinks.test.ts: ok');
