// Title wrapping (src/wrap.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { wrapLines } from './wrap';

const w = (s: string): number => s.length * 10; // every character 10 px

assert.deepEqual(wrapLines('short', 300, w), ['short']);
assert.deepEqual(wrapLines('aaa bbb ccc', 70, w), ['aaa bbb', 'ccc'], 'breaks at spaces');
assert.deepEqual(wrapLines('aaa bbb ccc', 60, w), ['aaa', 'bbb', 'ccc'], 'no trailing space counted');
assert.deepEqual(wrapLines('abcdefgh', 30, w), ['abc', 'def', 'gh'], 'long word is cut');
assert.deepEqual(wrapLines('中文主题很长', 30, w), ['中文主', '题很长'], 'CJK breaks anywhere');
assert.deepEqual(wrapLines('ab 中文', 30, w), ['ab', '中文'], 'mixed');
assert.deepEqual(wrapLines('a\nb c', 300, w), ['a', 'b c'], 'keeps line breaks');
assert.deepEqual(wrapLines('', 300, w), [''], 'empty title is one empty line');
assert.deepEqual(wrapLines('x', 1, w), ['x'], 'a line always holds at least one letter');
console.log('ok - wrap');
