// Typed words that mean something while a Node's title is written: "#waiting" (a tag) and "!1" (a priority), design
// docs/design/typing-tags-priority.md. Where one starts, what it is, and how it is taken out of the words. Run with `npm test`.

import assert from 'node:assert/strict';
import { findTrigger, takeOut, type Takes } from './tokens';

const both = { tag: true, priority: true };
const at = (text: string, can: Takes = both) => findTrigger(text, text.length, can);

// A tag: "#" at a word's start, then the letters typed so far.
assert.deepEqual(at('#wait'), { kind: 'tag', start: 0, end: 5, query: 'wait' });
assert.deepEqual(at('buy milk #wa'), { kind: 'tag', start: 9, end: 12, query: 'wa' });
assert.deepEqual(at('buy\n#wa'), { kind: 'tag', start: 4, end: 7, query: 'wa' }, 'after a line break');
assert.deepEqual(at('买牛奶#等待'), { kind: 'tag', start: 3, end: 6, query: '等待' }, 'after a Chinese character, with no space');
assert.deepEqual(at('买牛奶 ＃等待'), { kind: 'tag', start: 4, end: 7, query: '等待' }, 'the full-width sign');
assert.deepEqual(at('，#x'), { kind: 'tag', start: 1, end: 3, query: 'x' }, 'after a full-width comma');
// What is no tag: an e-mail, a handle in an address, a sign after a letter or a digit.
for (const text of ['C#', 'x/#name', 'a1#b', 'a.#b', 'a_#b', 'a-#b', 'a:#b']) assert.equal(at(text), null, text);
assert.equal(at('#wait '), null, 'a space ends it: the words stay');
assert.deepEqual(at('#a #'), { kind: 'tag', start: 3, end: 4, query: '' });
// Not inside code or a link being typed.
assert.equal(at('`x #a'), null, 'inside `code`');
assert.deepEqual(at('`x` #a'), { kind: 'tag', start: 4, end: 6, query: 'a' }, 'after the code closed');
assert.equal(at('[[note #a'), null, 'inside a [[link]]');
assert.equal(at('【【note #a'), null, 'inside a link a Chinese keyboard typed');
assert.equal(at('［［note !1'), null);
assert.deepEqual(at('【【重要】】 #a'), { kind: 'tag', start: 7, end: 9, query: 'a' }, 'brackets that closed');
assert.deepEqual(at('[[note]] #a'), { kind: 'tag', start: 9, end: 11, query: 'a' });
// The caret is inside a word: nothing opens (the rest of the word would be left behind).
assert.equal(findTrigger('#wait', 3, both), null);
assert.deepEqual(findTrigger('#wa mid', 3, both), { kind: 'tag', start: 0, end: 3, query: 'wa' }, 'before a space is the end of the word');
// Where tags are not taken.
assert.equal(at('#a', { tag: false, priority: true }), null);

// A "#" that means itself: a number, a heading, a colour code, a link's part, an e-mail-like word.
for (const text of ['#1', 'issue #12', '#１２', '#12)', '#1.2', '#-', 'x #ff8800', '#1A2B3C4D', 'page.html#part', 'https://x.com/#top', 'see (#part', '[a](#b', 'a ## b', '##', '## Plan', '\\#no']) {
  assert.equal(at(text), null, text);
}
assert.deepEqual(at('#2026plan'), { kind: 'tag', start: 0, end: 9, query: '2026plan' }, 'digits with letters are a tag');
assert.deepEqual(at('#facade'), { kind: 'tag', start: 0, end: 7, query: 'facade' }, 'six hex letters are a word');
assert.deepEqual(at('#🔥'), { kind: 'tag', start: 0, end: 3, query: '🔥' });
// "#" alone first on a line may be a heading: the list waits for a letter, except where the box says otherwise.
assert.equal(at('#'), null);
assert.equal(at('one\n#'), null);
assert.equal(at('  #'), null);
assert.deepEqual(at('#', { ...both, bare: true }), { kind: 'tag', start: 0, end: 1, query: '' });
assert.deepEqual(at('milk #'), { kind: 'tag', start: 5, end: 6, query: '' });
// "@" is plain text now.
for (const text of ['@', '@wait', 'milk @wait', '买牛奶 ＠等待']) assert.equal(at(text), null, text);

// A priority: "!1" to "!3" at a word's start, nothing else after the digit.
assert.deepEqual(at('!1'), { kind: 'priority', start: 0, end: 2, priority: 1 });
assert.deepEqual(at('call mum !3'), { kind: 'priority', start: 9, end: 11, priority: 3 });
assert.deepEqual(at('call ！２'), { kind: 'priority', start: 5, end: 7, priority: 2 }, 'full width');
assert.equal(at('!'), null, 'a bare ! never opens a list');
assert.equal(at('!4'), null);
assert.equal(at('!0'), null);
assert.equal(at('!12'), null, 'a second digit: it is not a priority');
assert.equal(at('Wow!1'), null, 'after a letter');
assert.equal(at('好的！1'), null, 'after a Chinese character: it is the end of a sentence');
assert.equal(at('!1', { tag: true, priority: false }), null, 'where priority is not taken');
assert.equal(at('`x !1'), null, 'inside code');

// Taking it out of the words: the space beside it goes too, and the caret is where it was.
assert.deepEqual(takeOut('buy milk #wait', 9, 14), { text: 'buy milk', caret: 8 });
assert.deepEqual(takeOut('#wait buy milk', 0, 5), { text: 'buy milk', caret: 0 });
assert.deepEqual(takeOut('buy #wait milk', 4, 9), { text: 'buy milk', caret: 3 });
assert.deepEqual(takeOut('买牛奶#等待', 3, 6), { text: '买牛奶', caret: 3 });
assert.deepEqual(takeOut('#wait', 0, 5), { text: '', caret: 0 });
assert.deepEqual(takeOut('a #x\nb', 2, 4), { text: 'a\nb', caret: 1 }, 'a line break stays');
assert.deepEqual(takeOut('买牛奶#等待 明天', 3, 6), { text: '买牛奶 明天', caret: 3 }, 'the space after it keeps two words apart');
assert.equal(at('Ａ＃x'), null, 'a full-width letter is no Chinese character');
assert.equal(at('１＃x'), null);
