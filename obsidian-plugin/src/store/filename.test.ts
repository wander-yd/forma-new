// The rules that turn a central Node title into a file name (docs/design/file-name-follows-root.md, FN5-FN10, choice A,
// FN11). Run with `npm test`.

import assert from 'node:assert/strict';
import { cleanName, fileNameFor, follows, joinNames, namesOf, setNames, withName } from './filename';
import { rootTitle } from './rootname';
import { newForma, readMap } from '../forma';
import type { XmindDoc } from '../xmind';

const doc = (title: string): XmindDoc => {
  const d = readMap(newForma());
  d.sheets[0].rootTopic.title = title;
  return d;
};

// FN5: plain words of the first line; pictures, marks and link brackets are not words; a table gives none.
assert.equal(rootTitle(doc('Trip plan')), 'Trip plan');
assert.equal(rootTitle(doc('Trip plan\nsecond line')), 'Trip plan', 'FN5: first line only');
assert.equal(rootTitle(doc('![[a.png]] Trip')), 'Trip', 'FN5: a picture is not a word');
assert.equal(rootTitle(doc('see [[#^k3x9ab|the plan]]')), 'see the plan', 'FN5: a link counts as its words');
assert.equal(rootTitle(doc('| a | b |\n| - | - |')), '', 'FN5: a table gives no name');
// The same plain words as cards and search (note/words.ts): no symbol of the file's own reaches a name.
for (const [title, words] of [
  ['_it_ ~~old~~ ==hot== `code` plan', 'it old hot code plan'], ['__bold__ <u>under</u> <b>b</b>', 'bold under b'],
  ['a\\_b', 'a_b'], ['1\\. Intro', '1. Intro'], ['[site](https://x.com)', 'site'], ['![](https://a.b/c.png) Trip', 'Trip'],
  ['Trip<br>second', 'Trip'],
]) assert.equal(rootTitle(doc(title)), words, title);
assert.equal(rootTitle(doc('![[a.png]]')), '', 'a line that is only a picture gives no name');
assert.equal(rootTitle(doc('![[a.png]]\nsecond')), '', 'and the next line is not used');

// FN6: characters a file name cannot take become a space; scripts and emoji stay; NFC.
assert.equal(cleanName('a/b\\c:d*e?f"g<h>i|j'), 'a b c d e f g h i j');
assert.equal(cleanName('Plan #1 [draft] ^x'), 'Plan 1 draft x');
assert.equal(cleanName('  ..Trip..  '), 'Trip', 'FN6: spaces and dots trimmed from both ends');
assert.equal(cleanName('旅行 计划 ✈️'), '旅行 计划 ✈️', 'FN6: Chinese and emoji stay');
assert.equal(cleanName('Café'), 'Café', 'FN6: NFC');
assert.equal(cleanName('a\u0000b\tc'), 'a b c', 'FN6: control characters');

// FN7: 60 characters, cut at the last space before 60 when there is one, no ellipsis.
assert.equal(cleanName('x'.repeat(70)), 'x'.repeat(60), 'FN7: hard cut when there is no space');
const long = `${'word '.repeat(14)}tail tail tail`; // 70 + 14 chars
assert.ok(cleanName(long).length <= 60 && !cleanName(long).endsWith(' ') && long.startsWith(cleanName(long)), 'FN7: cut at a space');
assert.equal(cleanName('字'.repeat(80)).length, 60, 'FN7: 60 Chinese characters');
assert.equal(Array.from(cleanName('😀'.repeat(70))).length, 60, 'FN7: never in the middle of a character');
assert.equal(cleanName(`${'a'.repeat(59)} b`), 'a'.repeat(59), 'FN7: a space right at the limit');

// FN8: no name for nothing, the untouched default, or a name Windows keeps for itself.
assert.equal(cleanName(''), '');
assert.equal(cleanName('???'), '');
assert.equal(cleanName('Central Node'), '', 'FN8: the default is not a name');
for (const w of ['CON', 'prn', 'Aux', 'NUL', 'COM1', 'lpt9']) assert.equal(cleanName(w), '', `FN8: ${w}`);
assert.equal(cleanName('CONTENT'), 'CONTENT');
assert.equal(cleanName('COM10'), 'COM10');

// FN9: taken names (the caller compares ignoring case) get " 1", " 2".
{
  const taken = new Set(['trip', 'trip 1']);
  assert.equal(fileNameFor('Trip', (n) => taken.has(n.toLowerCase())), 'Trip 2');
  assert.equal(fileNameFor('Other', (n) => taken.has(n.toLowerCase())), 'Other');
  assert.equal(fileNameFor('', () => false), '');
}

// Choice A: follows while the name is untitled or the name the earlier title gives.
assert.ok(follows('Untitled', 'Central Node'));
assert.ok(follows('Untitled 12', 'Central Node'));
assert.ok(follows('untitled 2', 'x'), 'case is not compared');
assert.ok(follows('Life', 'Life'));
assert.ok(follows('life', 'Life'));
assert.ok(follows('Life 1', 'Life'), 'a name made free with a number');
assert.ok(follows('Trip Rome', 'Trip: Rome'), 'the cleaned name of the earlier title');
assert.ok(!follows('Master', 'Life'), 'a name he chose stays');
assert.ok(!follows('Life notes', 'Life'));
assert.ok(!follows('Life 1x', 'Life'));
assert.ok(!follows('Master', 'Central Node'), 'untouched default gives no name, so a chosen name stays');

// FN11: the names a map remembers, newest first, at most 10.
{
  const d = doc('x');
  assert.deepEqual(namesOf(d), []);
  setNames(d, withName([], 'A.forma'));
  setNames(d, withName(namesOf(d), 'B.forma'));
  setNames(d, withName(namesOf(d), 'A.forma'));
  assert.deepEqual(namesOf(d), ['A.forma', 'B.forma'], 'a name seen before moves to the front');
  let list: string[] = [];
  for (let i = 0; i < 15; i++) list = withName(list, `N${i}.forma`);
  assert.equal(list.length, 10);
  assert.equal(list[0], 'N14.forma');
  assert.deepEqual(joinNames(['a', 'b'], ['c', 'a']), ['a', 'c', 'b']);
  const other = readMap(newForma());
  other.entries['forma.json'] = undefined as never;
  delete other.entries['forma.json'];
  setNames(other, ['A.forma']);
  assert.deepEqual(namesOf(other), [], 'an .xmind has no forma.json to keep names in');
  const same = d.entries['forma.json'];
  setNames(d, namesOf(d));
  assert.equal(d.entries['forma.json'], same, 'nothing changed: the bytes stay');
}
console.log('ok - file name rules (FN5-FN11)');
