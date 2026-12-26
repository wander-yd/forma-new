// The Display options of one tab (src/space/display.ts, docs/design/top-bar-display.md, HD1). Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from '../xmind';
import { setStatus } from '../board/model';
import { LOOK_KEY, SpaceDisplay, lookState, readLook } from './display';
import { NO_LOOK } from './hide';

const t = (id: string, kids: RawTopic[] = []): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}) });
const done = (x: RawTopic): RawTopic => { setStatus(x, 'done', '2026-12-20'); return x; };

// Kept with the tab: nothing on is no key at all; a damaged or missing value reads as nothing on.
assert.equal(lookState(NO_LOOK), null);
assert.deepEqual(lookState({ hideDone: true, filter: {} }), { hideDone: true, filter: {} });
assert.deepEqual(readLook({ [LOOK_KEY]: { hideDone: true, filter: { statuses: ['wip', 'nope'], priorities: [1, 7], tags: ['home', 3, ''] } } }),
  { hideDone: true, filter: { statuses: ['wip'], priorities: [1], tags: ['home'] } });
assert.deepEqual(readLook(null), NO_LOOK);
assert.deepEqual(readLook({ [LOOK_KEY]: 'yes' }), NO_LOOK);
assert.deepEqual(readLook({ [LOOK_KEY]: { hideDone: 'yes', filter: { statuses: [] } } }), { hideDone: false, filter: {} });
// What is saved reads back the same.
const saved = { hideDone: false, filter: { tags: ['urgent'], priorities: [2 as const] } };
assert.deepEqual(readLook({ [LOOK_KEY]: lookState(saved) }), saved);

// The options, what a jump showed and the key a click's draw compares.
{
  const root = t('root', [done(t('d')), t('open', [done(t('d2')), t('x')])]);
  const d = new SpaceDisplay();
  assert.equal(d.on, false);
  assert.equal(d.hide(root, root, []), null, 'nothing on: nothing to prune');
  assert.equal(d.key(['x']), '');
  assert.equal(d.set(NO_LOOK), false, 'the same options: no redraw');
  assert.equal(d.set({ hideDone: true, filter: {} }), true);
  assert.equal(d.set({ hideDone: true, filter: {} }), false);
  assert.deepEqual([...d.hide(root, root, [])!.hidden].sort(), ['d', 'd2']);
  // A click among shown Nodes keeps the key; a selected Node shown only because it is selected changes it.
  assert.equal(d.key(['x']), d.key([]));
  d.hide(root, root, ['d2']);
  assert.notEqual(d.key(['d2']), d.key(['x']), 'the selection moved off a Node that would hide: lay out again');
  // A jump to a hidden Node shows it until the options change.
  d.hide(root, root, []);
  assert.equal(d.reveal('d'), true, 'it was hidden: draw again');
  assert.equal(d.reveal('d'), false, 'already shown');
  assert.deepEqual([...d.hide(root, root, [])!.hidden], ['d2']);
  assert.equal(d.reveal('x'), false, 'a Node already shown: nothing to draw');
  // A spot opened by its "✓ N".
  assert.equal(d.open('open'), true);
  assert.equal(d.hide(root, root, [])!.hidden.size, 0);
  assert.ok(d.result!.grey.has('d2'));
  // A second screen over the same space shows the same, the selection too.
  const other = new SpaceDisplay();
  other.reveal('d');
  other.take(d.options, d.byHand([]));
  assert.equal(other.hide(root, root, [])!.hidden.size, 0);
  other.take(d.options, { opened: [], kept: [] });
  assert.deepEqual([...other.hide(root, root, [])!.hidden].sort(), ['d', 'd2'], 'nothing left of before');
  assert.deepEqual(d.byHand(['d', 'x']).kept, ['d', 'x'], 'jumped to or selected, once each');
  // New options hide again what was shown by hand.
  d.set({ hideDone: true, filter: { priorities: [0] } });
  assert.deepEqual([...d.hide(root, root, [])!.hidden].sort(), ['d', 'd2']);
  // Another file: what was shown by hand is forgotten, the options stay until the tab says otherwise.
  d.reveal('d');
  d.forget();
  assert.equal(d.result, null);
  assert.deepEqual([...d.hide(root, root, [])!.hidden].sort(), ['d', 'd2']);
  // Off: nothing hidden, the key is empty again.
  d.set(NO_LOOK);
  assert.equal(d.hide(root, root, []), null);
  assert.equal(d.key(['d']), '');
}

console.log('space display ok');
