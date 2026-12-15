// The rows of the tag box (src/tagpick.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from './xmind';
import { tagRows } from './tagpick';

const a: RawTopic = { id: 'a', title: 'A', labels: ['Waiting', 'urgent'] };
const b: RawTopic = { id: 'b', title: 'B', labels: ['waiting'] };
const c: RawTopic = { id: 'c', title: 'C' };
const root: RawTopic = { id: 'r', title: 'R', children: { attached: [a, b, c] } };
const names = (rows: ReturnType<typeof tagRows>): string[] => rows.map((r) => r.name);

// The tags used, the most used first; ticked by how many of the picked Nodes have them.
{
  const rows = tagRows(root, [a, b], [], '');
  assert.deepEqual(names(rows), ['Waiting', 'urgent']);
  assert.deepEqual(rows.map((r) => r.have), ['all', 'some']);
  assert.deepEqual(tagRows(root, [c], [], '').map((r) => r.have), ['none', 'none']);
}

// Other files' tags come after this file's, without repeats (any case).
assert.deepEqual(names(tagRows(root, [c], ['WAITING', 'later', 'Later'], '')), ['Waiting', 'urgent', 'later']);

// Typing narrows (any case, a # is ignored); a word that is no tag yet is offered first; an exact match comes first.
{
  assert.deepEqual(names(tagRows(root, [a], [], 'URG')), ['URG', 'urgent']);
  assert.equal(tagRows(root, [a], [], 'URG')[0].isNew, true);
  const exact = tagRows(root, [a], [], '#urgent');
  assert.deepEqual(names(exact), ['urgent']);
  assert.equal(exact[0].isNew, undefined);
  assert.equal(exact[0].have, 'all');
  const two = tagRows({ ...root, children: { attached: [{ id: 'x', labels: ['urgent-later', 'urgent'] }] } }, [], [], 'urgent');
  assert.equal(two[0].name, 'urgent', 'an exact match first');
}

// A typed phrase becomes one tag with dashes; digits alone are no tag; nothing typed offers no new row.
{
  const rows = tagRows(root, [a], [], 'waiting for reply');
  assert.deepEqual(rows.map((r) => [r.name, r.isNew]), [['waiting-for-reply', true]]);
  assert.deepEqual(tagRows(root, [a], [], '2024'), []);
  assert.ok(tagRows(root, [a], [], '').every((r) => !r.isNew));
}
console.log('ok - the tag box lists the tags, ticked for the picked Nodes');
