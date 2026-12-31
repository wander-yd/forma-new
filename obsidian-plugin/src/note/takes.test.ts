// Which Nodes can be given a note (Add note, F4): never one that the note would redraw as something else.

import assert from 'node:assert/strict';
import { drawnAsNote, isNoteBox, takesNodeNote } from '.';
import { findTopic, type RawTopic } from '../xmind';

const root: RawTopic = {
  id: 'root', title: 'Central',
  children: {
    attached: [
      { id: 'a', title: 'Plain' },
      { id: 'n', title: 'With a note', notes: { plain: { content: 'words' } } },
      { id: 'as', title: '# Heading\n- item', formaNote: false },
      { id: 'md', title: 'In a file', formaDoc: { file: 'Plan.md', view: 'branch' } },
    ],
    detached: [
      { id: 'box', title: 'A note box', formaNote: true },
      { id: 'lone', title: 'Floating, nothing under it' },
      { id: 'tree', title: 'Floating, with a child', children: { attached: [{ id: 'kid', title: 'Kid' }] } },
      { id: 'kept', title: 'Turned into one Node', formaNote: false },
    ],
  },
};

for (const id of ['root', 'a', 'n', 'tree', 'kid', 'kept']) assert.ok(takesNodeNote(root, id), `${id} takes a note`);
assert.ok(drawnAsNote(findTopic(root, 'as')!), 'the sample is drawn as a note');
for (const id of ['as', 'md', 'box', 'lone', 'not-in-this-file']) assert.ok(!takesNodeNote(root, id), `${id} does not`);
// Why the floating one is refused: with a note it would be a note box.
assert.ok(isNoteBox({ ...findTopic(root, 'lone')!, notes: { plain: { content: 'x' } } }, true));
console.log('ok - which Nodes take a note');
