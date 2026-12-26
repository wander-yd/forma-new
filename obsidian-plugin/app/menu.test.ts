// The right-click menu of the browser in the app (app/menu.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { keepsBrowserMenu } from './menu';

/** An element that is in what [inside] names. */
const el = (inside: string): Pick<Element, 'closest'> => ({ closest: ((s: string) => (inside !== '' && s.split(', ').some((x) => x.startsWith(inside)) ? {} : null)) as Element['closest'] });
assert.equal(keepsBrowserMenu(el(''), ''), false, 'a line of the file list, the bar: none (Refresh would lose the word being typed)');
assert.equal(keepsBrowserMenu(null, ''), false, 'nothing under it: none');
assert.equal(keepsBrowserMenu(el('input'), ''), true, 'a text field: Cut, Copy, Paste');
assert.equal(keepsBrowserMenu(el('[contenteditable]'), ''), true, 'a note being typed likewise');
assert.equal(keepsBrowserMenu(el(''), 'load 1228 ms'), true, 'selected text (the Timing panel): Copy');

console.log('app right-click menu ok');
