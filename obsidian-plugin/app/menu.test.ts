// The right-click menu of the browser in the app (app/menu.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { keepsBrowserMenu } from './menu';

/** An element; [inside]: the start of the selector of what it is in. */
const el = (inside = ''): Element => ({ closest: (s: string) => (inside !== '' && s.split(', ').some((x) => x.startsWith(inside)) ? {} : null) }) as unknown as Element;
const words = el(), list = el();
const selected = { isCollapsed: false, containsNode: (n: Node) => n === (words as Node) };
const none = { isCollapsed: true, containsNode: () => true };
assert.equal(keepsBrowserMenu(list, none), false, 'a line of the file list, the bar: none (Refresh would lose the word being typed)');
assert.equal(keepsBrowserMenu(list, null), false, 'the same without a selection at all');
assert.equal(keepsBrowserMenu(null, selected), false, 'nothing under it: none');
assert.equal(keepsBrowserMenu(el('input'), none), true, 'a text field: Cut, Copy, Paste');
assert.equal(keepsBrowserMenu(el('[contenteditable]'), none), true, 'a note being typed likewise');
assert.equal(keepsBrowserMenu(words, selected), true, 'on selected text (the Timing panel): Copy');
assert.equal(keepsBrowserMenu(list, selected), false, 'text selected somewhere else on the page: none');

console.log('app right-click menu ok');
