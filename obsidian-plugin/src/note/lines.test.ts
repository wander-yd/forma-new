// Links to a line of a note (note/lines.ts, the places in linkindex.ts, copy and cut in paste.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { randomId } from '../core/ids';
import { copyTopics, cut, materialize } from '../paste';
import type { RawSheet, RawTopic } from '../xmind';
import { allLineIds, ensureLineId, findLine, lineLinkText } from './lines';
import { hitsFor, placesIn } from './linkindex';
import { setNoteText } from './model';
import { copyLinkText } from './wikilink';

const note = (id: string, text: string): RawTopic => {
  const t: RawTopic = { id, title: '' };
  setNoteText(t, text);
  return t;
};
const sheetOf = (...notes: RawTopic[]): RawSheet => ({ id: 's', title: 's', rootTopic: { id: 'root', title: 'Root', children: { detached: notes } } } as unknown as RawSheet);

const a = note('n1', 'Trip\nBook the flight ^k3x9ab\n- pack **bag** ^pp-22q\nplain');
const b = note('n2', 'Other\nline ^zzzz99');
const sheet = sheetOf(a, b);
const root = sheet.rootTopic;

// Which note and which block an id is.
assert.deepEqual(findLine(root, 'k3x9ab'), { id: 'n1', index: 1 });
assert.deepEqual(findLine(root, 'pp-22q'), { id: 'n1', index: 2 });
assert.deepEqual(findLine(root, 'zzzz99'), { id: 'n2', index: 1 });
assert.equal(findLine(root, 'nope11'), null);
assert.deepEqual([...allLineIds(root)].sort(), ['k3x9ab', 'pp-22q', 'zzzz99']);
assert.deepEqual([...allLineIds(root, 'n1')], ['zzzz99'], 'the ids of the other notes');

// The words of a link to a line: no symbols, no id.
assert.equal(lineLinkText('Trip\nBook the flight ^k3x9ab', 1), 'Book the flight');
assert.equal(lineLinkText('Trip\n- pack **bag** ^pp-22q', 1), 'pack bag');
assert.equal(lineLinkText('Trip\n', 5), 'Note');
assert.equal(copyLinkText('Dir/Trip.forma', 'k3x9ab', 'Book the flight'), '[[Dir/Trip.forma#^k3x9ab|Book the flight]]');

// A line gets an id the first time: written at its end, the other lines are as they were.
{
  const taken = allLineIds(root);
  const made = ensureLineId(a, 3, taken, randomId);
  assert.ok(made && made.text);
  assert.match(made.text!, /^Trip\nBook the flight \^k3x9ab\n- pack \*\*bag\*\* \^pp-22q\nplain \^[a-z0-9]{6}$/);
  assert.ok(taken.has(made.lid), 'the new id is taken from now on');
  assert.equal(findLine(sheetOf(note('n1', made.text!)).rootTopic, made.lid)?.index, 3);
  // The same line again: its own id, nothing to write.
  assert.deepEqual(ensureLineId(note('n1', made.text!), 3, taken, randomId), { lid: made.lid, text: null });
  // The topic itself is not changed by asking (the view writes the text, as one undo step).
  assert.equal(a.title, 'Trip');
}
// A blank line, a table, a code block and a line that is not there cannot have one.
assert.equal(ensureLineId(note('n3', 'T\n\n| a | b |\n| - | - |\n| 1 | 2 |\n```\ncode\n```'), 1, new Set(), randomId), null);
assert.equal(ensureLineId(note('n3', 'T\n\n| a | b |\n| - | - |\n| 1 | 2 |\n```\ncode\n```'), 2, new Set(), randomId), null);
assert.equal(ensureLineId(note('n3', 'T\n\n| a | b |\n| - | - |\n| 1 | 2 |\n```\ncode\n```'), 3, new Set(), randomId), null);
assert.equal(ensureLineId(a, 40, new Set(), randomId), null);
// The new id never repeats one that is taken.
{
  const seq = ['k3x9ab', 'fresh1'];
  const made = ensureLineId(note('n4', 'x\ny'), 1, new Set(['k3x9ab']), () => seq.shift()!);
  assert.equal(made?.lid, 'fresh1');
}

// The places of a file (hover text, the other files' lookup): a line with an id is one, flagged, under its note.
{
  const places = placesIn(root);
  const line = places.find((p) => p.id === 'k3x9ab');
  assert.deepEqual(line, { id: 'k3x9ab', title: 'Book the flight', trail: 'Root › Trip', line: true });
  assert.ok(places.some((p) => p.id === 'n1' && !p.line));
  // The search list does not offer them yet: only whole notes and nodes.
  const hits = hitsFor('flight', { here: places, files: [], notes: [] }, 'Own.forma');
  assert.deepEqual(hits, []);
  const hits2 = hitsFor('trip', { here: places, files: [], notes: [] }, 'Own.forma');
  assert.ok(hits2.length > 0 && hits2.every((h) => !h.target.includes('k3x9ab')));
}

// A copy has no line ids (the original keeps them); a cut keeps them for its first paste.
{
  const s = sheetOf(note('n1', 'Trip ^aaaa11\nBook ^k3x9ab'));
  const copy = materialize(copyTopics(s, ['n1']), s);
  const text = JSON.stringify(copy.topics[0]);
  assert.ok(!text.includes('^aaaa11') && !text.includes('^k3x9ab'), 'a copy carries no line ids');
  assert.equal(copy.topics[0].title, 'Trip');
  assert.equal(findLine(s.rootTopic, 'k3x9ab')?.id, 'n1', 'the original still has them');
  const c = cut(s, ['n1']);
  const moved = materialize(c, s);
  assert.equal(findLine(sheetOf(moved.topics[0]).rootTopic, 'k3x9ab')?.index, 1, 'a cut keeps the ids of its lines');
}

console.log('note lines ok');
