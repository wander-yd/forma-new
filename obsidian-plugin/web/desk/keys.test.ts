// The keys of the app's window (web/desk/keys.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { deskKey, type Pressed } from './keys';

const ctrl = (key: string, code: string, shiftKey = false): Pressed => ({ key, code, ctrlKey: true, metaKey: false, shiftKey, altKey: false });

assert.deepEqual(deskKey(ctrl('w', 'KeyW')), { do: 'close-tab' });
assert.deepEqual(deskKey(ctrl('o', 'KeyO', true)), { do: 'switch' });
assert.deepEqual(deskKey(ctrl('Tab', 'Tab', true)), { do: 'prev-tab' });
assert.deepEqual(deskKey(ctrl('2', 'Digit2')), { do: 'tab', n: 2 });
assert.equal(deskKey(ctrl('s', 'KeyS')), null);
assert.equal(deskKey({ ...ctrl('w', 'KeyW'), altKey: true }), null);

// The letter the person's layout types counts: on a French keyboard Ctrl+Z (undo) is where W is elsewhere.
assert.equal(deskKey(ctrl('z', 'KeyW')), null);
assert.deepEqual(deskKey(ctrl('w', 'KeyZ')), { do: 'close-tab' });
// With an input method or letters that are not Latin, the key on the board counts.
assert.deepEqual(deskKey(ctrl('Process', 'KeyW')), { do: 'close-tab' });
assert.deepEqual(deskKey(ctrl('ц', 'KeyW')), { do: 'close-tab' });
assert.deepEqual(deskKey(ctrl('&', 'Digit1')), { do: 'tab', n: 1 });

// While words are typed, Ctrl+1 is the note's own (a to-do line: src/note/pm/commands.ts).
assert.equal(deskKey(ctrl('1', 'Digit1'), true), null);
assert.deepEqual(deskKey(ctrl('w', 'KeyW'), true), { do: 'close-tab' });

console.log('ok - the keys of the app\u2019s window');
