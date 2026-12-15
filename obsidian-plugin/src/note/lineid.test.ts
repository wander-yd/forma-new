// The id of a line of a note (" ^k3x9ab", syntax/lineid.ts) in the note's Markdown. Run with `npm test`.

import assert from 'node:assert/strict';
import { randomId } from '../core/ids';
import { Block, plainText, readMarkdown, writeMarkdown } from './markdown';
import { LINE_ID_LENGTH, isLineId, lineIdsOf, newLineId, splitLineId, stripLineIds, stripLineIdsIn, withLineId } from './syntax/lineid';

// The id is a space, ^ and 4 to 32 letters, digits or - at the very end of the line.
assert.deepEqual(splitLineId('Book the flight ^k3x9ab'), { text: 'Book the flight', lid: 'k3x9ab' });
assert.deepEqual(splitLineId('Book the flight'), { text: 'Book the flight', lid: null });
assert.deepEqual(splitLineId('x ^2'), { text: 'x ^2', lid: null }, 'too short: an exponent');
assert.deepEqual(splitLineId('^k3x9ab'), { text: '^k3x9ab', lid: null }, 'needs a space before it');
assert.deepEqual(splitLineId('a ^k3x9ab more'), { text: 'a ^k3x9ab more', lid: null }, 'only at the end');
assert.deepEqual(splitLineId('see [[#^abcdef0123456789abcdef0123|x]]'), { text: 'see [[#^abcdef0123456789abcdef0123|x]]', lid: null }, 'a link is not an id');
assert.equal(withLineId('a', 'k3x9ab'), 'a ^k3x9ab');
assert.equal(withLineId('a', null), 'a');
assert.equal(stripLineIds('a ^k3x9ab\nb\n- c ^zz-9aa'), 'a\nb\n- c');
assert.deepEqual(lineIdsOf('a ^k3x9ab\nb\n- c ^zz-9aa'), ['k3x9ab', 'zz-9aa']);
assert.equal(isLineId('k3x9ab'), true);
assert.equal(isLineId('k3x9ab0123456789abcdef0123'.slice(0, 26)), false, 'a node id (26) is not a line id');

// A new id is none of the taken ones.
{
  const taken = new Set(['aaaaaa']);
  const seq = ['aaaaaa', 'bbbbbb'];
  assert.equal(newLineId(taken, () => seq.shift()!), 'bbbbbb');
  assert.ok(taken.has('bbbbbb'));
  assert.equal(newLineId(new Set(), randomId).length, LINE_ID_LENGTH);
}

// Read: the id is not in the words, on every kind of line that can have one.
{
  const text = 'Trip ^aaaa11\n# Plan ^bbbb22\n- item ^cccc33\n- [ ] todo ^dddd44\n1. one ^eeee55\n\tdeep ^ffff66\n![[pic.png|200x100]] ^gggg77\nplain';
  const doc = readMarkdown(text);
  assert.deepEqual(doc.blocks.map((b) => b.lid ?? null), ['aaaa11', 'bbbb22', 'cccc33', 'dddd44', 'eeee55', 'ffff66', 'gggg77', null]);
  assert.equal(plainText(doc), 'Trip\nPlan\n- item\n- [ ] todo\n1. one\n\tdeep\npic.png\nplain');
  assert.deepEqual((doc.blocks[6] as Extract<Block, { type: 'embed' }>).width, 200);
  // Unedited: byte for byte.
  assert.equal(writeMarkdown(doc), text);
  // Editing another line keeps the ids of the lines it did not touch, and rewritten lines keep their own.
  const b = doc.blocks[2] as Extract<Block, { type: 'item' }>;
  b.content = [{ text: 'changed' }];
  const out = writeMarkdown(doc).split('\n');
  assert.equal(out[2], '- changed ^cccc33');
  assert.equal(out[0], 'Trip ^aaaa11');
  // Every kind rebuilt from scratch (the lines as the writer makes them) has its id.
  assert.equal(writeMarkdown(readMarkdown(text), { fresh: true }), text.replace('\tdeep', '\tdeep'));
}

// A table or a code block takes no id: its last cell keeps the words as they are.
{
  const t = '| a | b ^abcd |\n| - | - |';
  const doc = readMarkdown(t);
  assert.equal(doc.blocks[0].type, 'table');
  assert.equal(doc.blocks[0].lid, undefined);
  assert.equal(writeMarkdown(doc), t);
}

// A line with no id is written as it was: a note nobody linked to is not changed.
{
  const t = 'a\n- b\n## c';
  assert.ok(readMarkdown(t).blocks.every((b) => b.lid === undefined));
  assert.equal(writeMarkdown(readMarkdown(t), { fresh: true }), t);
}

// Only the ids asked for are taken off.
assert.equal(stripLineIdsIn('a ^aaaa11\nb ^bbbb22\nc', new Set(['bbbb22'])), 'a ^aaaa11\nb\nc');
assert.equal(stripLineIdsIn('a ^aaaa11', new Set()), 'a ^aaaa11');

console.log('note line id ok');
