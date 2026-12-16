// Title wrapping (src/wrap.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { wrapLines, wrapLooks } from './wrap';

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

// ---- V4b: each word measured once. The fast way (a memo of word widths, wrap.ts) must break every text where the exact
// way (the whole line so far measured at each word) does, over many texts, widths and two kinds of text metric.

/** A metric with kerning: pairs of letters shift by up to 0.45 px, so the width of a line is not the sum of its words. */
const kern = (s: string): number => {
  let total = 0;
  let prev = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    total += /\s/.test(ch) ? (ch === '\t' ? 14 : 3.5)
      : c >= 0x2e80 ? 14 + (c % 3) * 0.2 // CJK and full-width forms, near but not exactly one em
      : c > 0xffff ? 16 // emoji
      : /[A-Z]/.test(ch) ? 8.1 : /[0-9]/.test(ch) ? 7 : /[a-z]/.test(ch) ? 5 + (c % 5) * 0.7 : 4.3;
    if (prev) total += (((prev * 31 + c) % 7) - 3) * 0.15;
    prev = c;
  }
  return total;
};
const whole = (s: string): number => [...s].reduce((w, ch) => w + (ch.codePointAt(0)! >= 0x2e80 ? 13 : /\s/.test(ch) ? 4 : 7), 0); // another metric: no kerning, each letter a whole number of px

// Samples: English, Chinese, mixed, emoji, long words, spaces, tabs and line breaks.
const WORDS = ['plan', 'review', 'a', 'I', 'budget', 'extraordinarily', 'internationalization', 'draft', 'meeting', 'to', 'WWW', 'i', 'mm', 'fi', 'AV', 'T.', '(a)', 'e-mail', '12:30', '计划', '复习', '预算', '会议', '，', '。', '「引用」', '🙂', '👨‍👩‍👧', 'x'.repeat(60), '一二三四五六七八九十一二三四五六七八九十'];
const SEPARATORS = [' ', ' ', ' ', '  ', '\t', '', '', '\n', ' \n'];
let seed = 7;
const rnd = (n: number): number => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed % n; };
const samples: string[] = [''];
for (let i = 0; i < 1200; i++) {
  let s = rnd(5) === 0 ? ' ' : '';
  for (let k = 1 + rnd(24); k > 0; k--) s += WORDS[rnd(WORDS.length)] + SEPARATORS[rnd(SEPARATORS.length)];
  samples.push(s);
}
samples.push('中文'.repeat(60), 'ab'.repeat(80), 'word '.repeat(50), '   leading and trailing   ', '\t\ttabs\t\t', 'a\n\n\nb');

for (const [name, metric] of [['kerning', kern], ['whole px', whole]] as const) {
  let differing = 0;
  let checked = 0;
  for (const maxW of [1, 20, 60, 100, 150, 220, 300, 301, 480]) {
    const memo = new Map<string, number>();
    for (const text of samples) {
      const old = wrapLines(text, maxW, metric);
      const fast = wrapLines(text, maxW, metric, memo);
      checked++;
      if (JSON.stringify(old) !== JSON.stringify(fast)) {
        if (differing++ < 3) assert.deepEqual(fast, old, `fast wrap differs (${name}, width ${maxW}): ${JSON.stringify(text)}`);
      }
    }
  }
  assert.equal(differing, 0, `${name}: every one of ${checked} wraps breaks where the exact way does`);
}

// Looks (bold, code): the line is as wide as its widest look; per-look memos give the same lines.
{
  const looks = [kern, (s: string) => kern(s) * 1.12 + 0.3, (s: string) => kern(s) * 1.05];
  let differing = 0;
  for (const maxW of [60, 150, 300]) {
    const memos = looks.map(() => new Map<string, number>());
    for (const text of samples) {
      const exact = wrapLines(text, maxW, (s) => Math.max(...looks.map((f) => f(s))));
      if (JSON.stringify(wrapLooks(text, maxW, looks, memos)) !== JSON.stringify(exact)) differing++;
    }
  }
  assert.equal(differing, 0, 'with several looks every wrap breaks where the exact way does');
}

// What it saves: a Chinese title of 26 characters reads each character once (and a line near the edge whole). The exact way reads the
// line so far at every character (26 reads of a growing text).
{
  const title = '的一是不了人我在有他这中大来上国个到说们为子和你地出';
  let exactReads = 0;
  wrapLines(title, 300, (s) => { exactReads++; return kern(s); });
  let reads = 0;
  const memo = new Map<string, number>();
  wrapLines(title, 300, (s) => { reads++; return kern(s); }, memo);
  assert.ok(exactReads >= [...title].length, `the exact way reads the line at every character (${exactReads})`);
  assert.ok(reads <= memo.size + 3 && memo.size <= [...title].length, `the fast way reads each character once (${reads} reads, ${memo.size} kept)`);
  let again = 0;
  wrapLines(title, 300, (s) => { again++; return kern(s); }, memo);
  assert.ok(again <= 2, `a second title with the same characters reads (almost) nothing (${again})`);
}
console.log('ok - wrap, measured once');
