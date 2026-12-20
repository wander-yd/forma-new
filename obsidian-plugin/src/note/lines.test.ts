// Links to a line of a note (note/lines.ts, the places in linkindex.ts, copy and cut in paste.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { randomId } from '../core/ids';
import { copyTopics, cut, materialize } from '../paste';
import type { RawSheet, RawTopic } from '../xmind';
import { allLineIds, ensureLineId, findLine, lineLinkText, locateLine } from './lines';
import { hitsFor, placesIn } from './linkindex';
import { setNoteText } from './model';
import { SRC_KEY } from './source';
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
  assert.deepEqual(line, { id: 'k3x9ab', title: 'Book the flight', trail: 'Root › Trip', line: true, note: 'n1', index: 1 });
  assert.ok(places.some((p) => p.id === 'n1' && !p.line));
  // The search list: a line whose words fit comes after the notes and nodes; nothing typed lists no lines.
  const hits = hitsFor('flight', { here: places, files: [], notes: [] }, 'Own.forma');
  assert.deepEqual(hits.map((h) => [h.label, h.target, h.detail]), [['Book the flight', '#^k3x9ab', 'Root › Trip']]);
  assert.equal(hits[0].claim, undefined, 'it has its id already');
  const hits2 = hitsFor('trip', { here: places, files: [], notes: [] }, 'Own.forma');
  assert.deepEqual(hits2.map((h) => h.label), ['Trip'], 'the words of the lines are what is searched, not the note above them');
  assert.ok(hitsFor('', { here: places, files: [], notes: [] }, 'Own.forma').every((h) => !h.claim && h.target !== '#^k3x9ab'));
  // A line with no id yet is listed with a new id and the claim that writes it when the link is made.
  const all = placesIn(root, true);
  const plain = hitsFor('plain', { here: all, files: [], notes: [] }, 'Own.forma', () => 'new123');
  assert.equal(plain.length, 1);
  assert.equal(plain[0].target, '#^new123');
  assert.deepEqual(plain[0].claim, { note: 'n1', index: 3, lid: 'new123', words: 'plain' });
  assert.deepEqual(hitsFor('plain', { here: all, files: [], notes: [] }, 'Own.forma'), [], 'no way to make an id: not listed');
  // The lines of other files are listed when they have an id (the other file is not changed by a search).
  const other = [{ path: 'B.forma', places: [{ id: 'abc123', title: 'Hotel booked', trail: 'B › Notes', line: true as const, note: 'x', index: 1 }, { id: '', title: 'Hotel plan', trail: 'B', line: true as const, note: 'x', index: 2 }] }];
  const far = hitsFor('hotel', { here: [], files: other, notes: [] }, 'Own.forma', () => 'zzzzzz');
  assert.deepEqual(far.map((h) => h.target), ['B.forma#^abc123']);
  // A node that a line became (the note was turned into a map) is found by the line's id but is not listed twice.
  const mapNode: RawTopic = { id: 'nodeid', title: 'Book the flight', [SRC_KEY]: { n: 1, up: -1, k: 0, line: 'x', title: 'Book the flight', indent: '', head: '', lid: 'k3x9ab' } };
  const aliased = placesIn({ id: 'r', title: 'Root', children: { attached: [mapNode] } });
  assert.ok(aliased.some((p) => p.id === 'k3x9ab' && p.alias));
  assert.deepEqual(hitsFor('flight', { here: aliased, files: [], notes: [] }, 'Own.forma').map((h) => h.target), ['#^nodeid']);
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

// Finding the line again by its words when the note changed after the search.
{
  const text = 'Trip\nBook the flight\nPack the bag';
  assert.equal(locateLine(text, 1, 'Book the flight'), 1, 'still there');
  assert.equal(locateLine(`New line\n${text}`, 1, 'Book the flight'), 2, 'a line went in above');
  assert.equal(locateLine('Trip\nBook the flight ^aaaa11', 1, 'Book the flight'), -1, 'it has an id by now');
  assert.equal(locateLine('Trip\nOther words', 1, 'Book the flight'), -1, 'gone');
}

console.log('note lines ok');
