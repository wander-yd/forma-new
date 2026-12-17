// The keys the map screen takes (web/keys.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { pressed } from './keys';

const e = (key: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey', boolean>> = {}) => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });

assert.ok(pressed(e('c', { ctrlKey: true }), { mods: ['Mod'], key: 'C' }), 'Mod is Ctrl');
assert.ok(pressed(e('C', { metaKey: true }), { mods: ['Mod'], key: 'C' }), 'Mod is Cmd on a Mac');
assert.ok(!pressed(e('c'), { mods: ['Mod'], key: 'C' }), 'Mod needs Ctrl or Cmd');
assert.ok(!pressed(e('c', { ctrlKey: true, shiftKey: true }), { mods: ['Mod'], key: 'C' }), 'an extra Shift is another key');
assert.ok(pressed(e('z', { ctrlKey: true, shiftKey: true }), { mods: ['Mod', 'Shift'], key: 'Z' }));
assert.ok(pressed(e('1', { ctrlKey: true, altKey: true }), { mods: ['Mod', 'Alt'], key: '1' }));
assert.ok(pressed(e('Tab'), { mods: [], key: 'Tab' }));
assert.ok(!pressed(e('Tab', { ctrlKey: true }), { mods: [], key: 'Tab' }), 'Ctrl+Tab is not Tab');
assert.ok(pressed(e('Tab', { shiftKey: true }), { mods: ['Shift'], key: 'Tab' }));
assert.ok(pressed(e('Enter', { ctrlKey: true }), { mods: ['Ctrl'], key: 'Enter' }));
assert.ok(!pressed(e('Enter', { metaKey: true }), { mods: ['Ctrl'], key: 'Enter' }), 'Ctrl is not Cmd');
assert.ok(pressed(e('=', { ctrlKey: true }), { mods: ['Mod'], key: '=' }));

console.log('web keys ok');
