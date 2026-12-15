// Double-click on empty space makes a new floating note (Xmind's floating topic, OneNote's note box).
// The rules are plain functions here; the gesture itself runs in the real view (smoke/map.mjs). `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached, findTopic } from './xmind';
import { isNoteAt, noteText } from './note';
import { DOUBLE_TAP_MS, DOUBLE_TAP_SLOP, addNoteAt, isDoubleBlankTap, removeNote } from './newnote';

function sheet(): RawSheet {
  const root: RawTopic = { id: 'root', title: 'Central', children: { attached: [{ id: 'a', title: 'A' }] } };
  return { id: 's', title: 'Sheet', rootTopic: root } as unknown as RawSheet;
}

// ---- two taps on empty space make a double tap only when they are close in time and place
{
  const t0 = { x: 100, y: 100, t: 1000 };
  assert.equal(isDoubleBlankTap(null, t0), false, 'the first tap is never a double tap');
  assert.equal(isDoubleBlankTap(t0, { x: 100, y: 100, t: 1000 + DOUBLE_TAP_MS - 1 }), true, 'a quick second tap on the same spot');
  assert.equal(isDoubleBlankTap(t0, { x: 100 + DOUBLE_TAP_SLOP - 1, y: 100, t: 1100 }), true, 'a few pixels off still counts (a finger moves)');
  assert.equal(isDoubleBlankTap(t0, { x: 100, y: 100, t: 1000 + DOUBLE_TAP_MS }), false, 'a slow second tap is two single taps');
  assert.equal(isDoubleBlankTap(t0, { x: 100 + DOUBLE_TAP_SLOP + 1, y: 100, t: 1100 }), false, 'two taps far apart are not a double tap');
  assert.equal(isDoubleBlankTap(t0, { x: 100, y: 100, t: 900 }), false, 'a tap that is not after the first one is not a double tap');
}

// ---- the new note: empty, floating, its top-left corner where the double-click was
{
  const s = sheet();
  const id = addNoteAt(s, { x: 40, y: -20 }, { w: 80, h: 30 });
  const t = findTopic(s.rootTopic, id)!;
  assert.ok(t, 'the note is in the sheet');
  assert.equal(noteText(t), '', 'it starts empty');
  assert.ok(isNoteAt(s.rootTopic, id), 'it is a note box, not a topic');
  assert.deepEqual(t.position, { x: 80, y: -5 }, 'positions are centres: the corner plus half its size');
  assert.equal(attached(s.rootTopic).length, 1, 'the map itself is untouched');
  assert.equal(((s.rootTopic.children!.detached as RawTopic[]) ?? []).length, 1, 'one floating topic was added');
  const id2 = addNoteAt(s, { x: 0, y: 0 }, { w: 80, h: 30 });
  assert.notEqual(id2, id, 'each note has its own id');
}

// ---- an empty note that was never typed in goes away without a trace
{
  const s = sheet();
  const id = addNoteAt(s, { x: 0, y: 0 }, { w: 80, h: 30 });
  removeNote(s, id);
  assert.equal(findTopic(s.rootTopic, id), null, 'the note is gone');
  assert.equal(((s.rootTopic.children!.detached as RawTopic[]) ?? []).length, 0, 'no floating topic is left');
  assert.deepEqual(attached(s.rootTopic).map((t) => t.id), ['a'], 'the map is as before');
  assert.equal(s.rootTopic.children!.detached, undefined, 'the floating list it created is gone too');
  removeNote(s, 'nope'); // nothing happens for an unknown id
}

console.log('ok - new note on double-click');
