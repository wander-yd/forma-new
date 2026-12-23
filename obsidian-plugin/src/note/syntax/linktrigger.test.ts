import assert from 'assert';
import { closeAfter, findLinkTrigger } from './linktrigger';

const at = (marked: string) => findLinkTrigger(marked.replace('|', ''), marked.indexOf('|'));

// "[[" and the words after it, up to the caret.
assert.deepStrictEqual(at('[[|'), { start: 0, end: 2, query: '' });
assert.deepStrictEqual(at('see [[Day 1|'), { start: 4, end: 11, query: 'Day 1' });
assert.deepStrictEqual(at('[[ab|cd'), { start: 0, end: 4, query: 'ab' });
assert.deepStrictEqual(at('[[[ab|'), { start: 1, end: 5, query: 'ab' });
// A Chinese keyboard.
assert.deepStrictEqual(at('看【【计划|'), { start: 1, end: 5, query: '计划' });
assert.deepStrictEqual(at('［［a|'), { start: 0, end: 3, query: 'a' });
// Not a link being typed.
for (const no of ['[a|', '[[a]]|', '[[a]] b|', '[[a\nb|', '![[pic|', '\\[[a|', '`[[a|']) assert.strictEqual(at(no), null, no);
assert.strictEqual(findLinkTrigger('[[a|b', 5), null, 'after the bar the words are typed, not searched');
assert.deepStrictEqual(at('`x` [[a|')?.query, 'a');
assert.strictEqual(at('[【a|'), null);

assert.strictEqual(closeAfter('[[a]] x', 3), 2);
assert.strictEqual(closeAfter('【【a】】', 3), 2);
assert.strictEqual(closeAfter('[[a x', 3), 0);
