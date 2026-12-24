// What a drag from Obsidian's own lists carries (obsidian/dragged.ts, EM5). Run with `npm test`.
import assert from 'node:assert/strict';
import { draggedNotes } from './dragged';

const md = (path: string) => ({ path, extension: 'md' });
const of = (draggable: unknown) => draggedNotes({ draggable });
assert.deepEqual(of({ type: 'file', file: md('a/Plan.md') }), ['a/Plan.md']);
assert.deepEqual(of({ type: 'files', files: [md('A.md'), { path: 'p.png', extension: 'png' }, md('B.md'), { path: 'folder' }] }), ['A.md', 'B.md']);
assert.deepEqual(of({ type: 'link', file: md('A.md'), linktext: 'A' }), ['A.md']);
// A link to a note that is not there, a folder, a Forma file, a tab, nothing, or an Obsidian that keeps no such thing.
for (const d of [{ type: 'link', linktext: 'Nope' }, { type: 'folder', file: { path: 'f' } }, { type: 'file', file: { path: 'M.forma', extension: 'forma' } }, { type: 'bookmarks', items: [] }, null, undefined]) assert.deepEqual(of(d), []);
assert.deepEqual([draggedNotes(undefined), draggedNotes(null), draggedNotes({})], [[], [], []]);
console.log('dragged.test.ts: ok');
