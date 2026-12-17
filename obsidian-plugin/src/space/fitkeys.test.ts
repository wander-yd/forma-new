// The fit keys (src/space/fitkeys.ts): Shift+1 shows the whole map, Shift+2 the selected Nodes. Run with `npm test`.

import assert from 'node:assert/strict';
import { fitKeyOf, selectionRect } from './fitkeys';

const key = (code: string, over: Partial<Parameters<typeof fitKeyOf>[0]> = {}) =>
  ({ code, shiftKey: true, ctrlKey: false, altKey: false, metaKey: false, ...over });

assert.equal(fitKeyOf(key('Digit1')), 'all', 'Shift+1 fits the whole map');
assert.equal(fitKeyOf(key('Digit2')), 'selection', 'Shift+2 fits the selection');
assert.equal(fitKeyOf(key('Digit3')), null, 'Shift+3 is not a fit key');
assert.equal(fitKeyOf(key('Digit1', { shiftKey: false })), null, 'a plain 1 is the hover key for priority, not ours');
assert.equal(fitKeyOf(key('Digit1', { ctrlKey: true })), null, 'with Ctrl it is Obsidian\'s');
assert.equal(fitKeyOf(key('Digit1', { metaKey: true })), null, 'with Cmd it is Obsidian\'s');
assert.equal(fitKeyOf(key('Digit1', { altKey: true })), null, 'with Alt it is another key');
assert.equal(fitKeyOf(key('Digit1', { isComposing: true })), null, 'an input method is composing: the key is for it');
assert.equal(fitKeyOf(key('Digit1', { keyCode: 229 })), null, 'the first key of a composition (keyCode 229, not yet composing) is the input method\'s');
assert.equal(fitKeyOf(key('Digit1', { repeat: true })), null, 'a held key does not fit again and again');
// A Chinese or other layout: Shift+1 types "！" or "!", but the key is still the one in the digit row.
assert.equal(fitKeyOf({ ...key('Digit1'), key: '！' } as never), 'all', 'read by the key\'s place, not by the character');
assert.equal(fitKeyOf(key('Numpad1')), null, 'the number pad with Shift is arrows, not a fit key');

const box = (id: string, x: number, y: number, w = 100, h = 40) => ({ id, x, y, w, h });
const boxes = [box('a', 0, 0), box('b', 300, 200), box('c', -500, 900)];
assert.deepEqual(selectionRect(boxes, ['a', 'b']), { x: 0, y: 0, w: 400, h: 240 }, 'the rectangle round the selected boxes');
assert.deepEqual(selectionRect(boxes, ['c']), { x: -500, y: 900, w: 100, h: 40 }, 'one box');
assert.equal(selectionRect(boxes, []), null, 'nothing selected');
assert.equal(selectionRect(boxes, ['gone']), null, 'a selected id that is not drawn (folded away, another branch shown)');
assert.deepEqual(selectionRect(boxes, ['gone', 'a']), { x: 0, y: 0, w: 100, h: 40 }, 'the ones that are drawn');
console.log('fitkeys ok');
