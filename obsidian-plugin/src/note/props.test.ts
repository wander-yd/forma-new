// The properties of a shown .md (docs/design/embedded-markdown.md, EM6). These are the person's own notes: changing one
// property must leave every other line, its place, quotes and comments as they were. Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawSheet, RawTopic } from '../xmind';
import { expandDoc, foldSheets, splitDoc } from '../store/fold';
import { OPEN_KEY, openOf } from '../dockey';
import { type PropChange, canAddProp, changeProps, propsOf } from './props';

/** A block with about everything a person or Obsidian writes. */
const BLOCK = [
  '---',
  '# about this note',
  'topic: "[[Sleep]]"   # the main one',
  "title: 'It''s here'",
  'related_to:',
  '  - "[[Memory]]"',
  '  # why the next one',
  "  - '[[REM sleep|REM]]'",
  'tags:',
  '- study',
  '- "2026"',
  'aliases: [ZZZ, "a, b", \'c\'] # inline',
  'done: false',
  'count: 007',
  'due: 2026-12-24',
  'at: 2026-12-24T08:30',
  '"odd key": value # c',
  'empty:',
  '',
  '# a map and a block of text: read only',
  'nested:',
  '  a: 1',
  '  b:',
  '    - 2',
  'long: |',
  '  first',
  '  second',
  'anchor: &x 1',
  'link: [[Bare]]',
  'url: https://example.com/a#b',
  '---',
  '',
].join('\n');

/** The lines that differ: taken out and put in. */
function diff(was: string, now: string): [string[], string[]] {
  const a = was.split('\n'), b = now.split('\n');
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  return [a.slice(s, a.length - e), b.slice(s, b.length - e)];
}

const change = (c: PropChange, head = BLOCK): [string[], string[]] => diff(head, changeProps(head, c));

function testPropsRead(): void {
  const by = new Map(propsOf(BLOCK).map((p) => [p.key, p]));
  assert.deepEqual([...by.keys()], ['topic', 'title', 'related_to', 'tags', 'aliases', 'done', 'count', 'due', 'at', 'odd key', 'empty', 'nested', 'long', 'anchor', 'link', 'url']);
  const is = (key: string, kind: string, value: string, items: string[] = []): void => {
    const p = by.get(key)!;
    assert.deepEqual([p.kind, p.value, p.items], [kind, value, items], key);
  };
  is('topic', 'text', '[[Sleep]]');
  is('title', 'text', "It's here");
  is('related_to', 'list', '', ['[[Memory]]', '[[REM sleep|REM]]']);
  is('tags', 'list', '', ['study', '2026']);
  is('aliases', 'list', '', ['ZZZ', 'a, b', 'c']);
  is('done', 'checkbox', 'false');
  is('count', 'number', '007');
  is('due', 'date', '2026-12-24');
  is('at', 'datetime', '2026-12-24T08:30');
  is('odd key', 'text', 'value');
  is('empty', 'text', '');
  is('nested', 'other', 'a: 1 b: - 2');
  is('long', 'other', '| first second');
  is('anchor', 'other', '&x 1');
  is('link', 'text', '[[Bare]]');
  is('url', 'text', 'https://example.com/a#b');
}

/** One change, only that property's line. */
function testPropsChangeOneLine(): void {
  assert.deepEqual(change({ key: 'topic', set: '[[Dreams]]' }), [['topic: "[[Sleep]]"   # the main one'], ['topic: "[[Dreams]]"   # the main one']]);
  assert.deepEqual(change({ key: 'title', set: "Ann's" }), [["title: 'It''s here'"], ["title: 'Ann''s'"]]);
  assert.deepEqual(change({ key: 'done', set: 'true' }), [['done: false'], ['done: true']]);
  assert.deepEqual(change({ key: 'count', set: '8' }), [['count: 007'], ['count: 8']]);
  assert.deepEqual(change({ key: 'due', set: '2027-01-02' }), [['due: 2026-12-24'], ['due: 2027-01-02']]);
  assert.deepEqual(change({ key: 'odd key', set: 'other' }), [['"odd key": value # c'], ['"odd key": other # c']]);
  assert.deepEqual(change({ key: 'empty', set: '5' }), [['empty:'], ['empty: 5']]);
  assert.deepEqual(change({ key: 'empty', set: '[[A]]' }), [['empty:'], ['empty: "[[A]]"']]);
  assert.deepEqual(change({ key: 'link', set: '[[Other]]' }), [['link: [[Bare]]'], ['link: "[[Other]]"']]);
  assert.deepEqual(change({ key: 'url', set: '' }), [['url: https://example.com/a#b'], ['url:']]);
  // Words that YAML would read as something else get quotes, so the property stays text.
  for (const v of ['true', '12', '2026-01-01', 'null', 'a: b', 'a #b', '- x', '[x]', '{x}', '#x', '*x', ' x', 'x ', 'x:', '0x1f', '.inf', "'q", '"q', 'a\tb']) {
    const head = changeProps(BLOCK, { key: 'url', set: v });
    const p = propsOf(head).find((x) => x.key === 'url')!;
    assert.deepEqual([p.kind, p.value], ['text', v], JSON.stringify(v));
    assert.equal(diff(BLOCK, head)[1].length, 1);
  }
  // Nothing new, a key that is not there, or one that cannot be read: nothing is written.
  for (const c of [{ key: 'topic', set: '[[Sleep]]' }, { key: 'nope', set: 'x' }, { key: 'nested', set: 'x' }, { key: 'long', set: 'x' }, { key: 'anchor', set: 'x' }, { key: 'tags', set: 'x' }] as PropChange[]) {
    assert.equal(changeProps(BLOCK, c), BLOCK, JSON.stringify(c));
  }
}

function testPropsLists(): void {
  assert.deepEqual(change({ key: 'related_to', addItem: '[[Naps]]' }), [[], ['  - \'[[Naps]]\'']]);
  assert.deepEqual(change({ key: 'tags', addItem: '#sleep' }), [[], ['- "sleep"']]);
  assert.deepEqual(change({ key: 'tags', dropItem: 'study', at: 0 }), [['- study'], []]);
  assert.deepEqual(change({ key: 'related_to', dropItem: '[[Memory]]', at: 0 }), [['  - "[[Memory]]"'], []]);
  assert.deepEqual(change({ key: 'aliases', addItem: 'd, e' }), [['aliases: [ZZZ, "a, b", \'c\'] # inline'], ['aliases: [ZZZ, "a, b", \'c\', \'d, e\'] # inline']]);
  assert.deepEqual(change({ key: 'aliases', dropItem: 'a, b', at: 1 }), [['aliases: [ZZZ, "a, b", \'c\'] # inline'], ['aliases: [ZZZ, \'c\'] # inline']]);
  // The item moved meanwhile: it is found by its words; gone: nothing happens.
  assert.deepEqual(change({ key: 'tags', dropItem: '2026', at: 0 }), [['- "2026"'], []]);
  assert.equal(changeProps(BLOCK, { key: 'tags', dropItem: 'gone', at: 0 }), BLOCK);
  // The last item: the key stays, with an empty list.
  const one = '---\nk:\n  - a\nz: 1\n---\n';
  assert.equal(changeProps(one, { key: 'k', dropItem: 'a', at: 0 }), '---\nk: []\nz: 1\n---\n');
  assert.equal(changeProps('---\nk: [] # c\nz: 1\n---\n', { key: 'k', addItem: '[[A]]' }), '---\nk: # c\n  - "[[A]]"\nz: 1\n---\n');
  assert.equal(changeProps('---\ntags:\n---\n', { key: 'tags', addItem: 'a' }), '---\ntags:\n  - a\n---\n');
}

function testPropsAddRemove(): void {
  assert.deepEqual(change({ key: 'new', add: 'some words' }), [[], ['new: some words']]);
  assert.deepEqual(change({ key: 'priority', add: '2' }), [[], ['priority: 2']]);
  assert.deepEqual(change({ key: 'see: this', add: '[[A]]' }), [[], ['"see: this": "[[A]]"']]);
  assert.equal(changeProps(BLOCK, { key: 'Topic', add: 'x' }), BLOCK, 'a key is there once');
  assert.deepEqual(change({ key: 'title', remove: true }), [["title: 'It''s here'"], []]);
  const without = changeProps(BLOCK, { key: 'related_to', remove: true });
  assert.deepEqual(diff(BLOCK, without), [['related_to:', '  - "[[Memory]]"', '  # why the next one', "  - '[[REM sleep|REM]]'"], []]);
  // A comment after a property's last line belongs to what follows.
  assert.deepEqual(change({ key: 'empty', remove: true }), [['empty:'], []]);

  assert.equal(changeProps('', { key: 'topic', add: '[[A]]' }), '---\ntopic: "[[A]]"\n---\n');
  assert.equal(changeProps('\uFEFF\n\n', { key: 'tags', add: '#a, b' }), '\uFEFF---\ntags:\n  - a\n  - b\n---\n\n\n');
  assert.equal(changeProps('---\n---\n', { key: 'a', add: '1' }), '---\na: 1\n---\n');
  assert.equal(changeProps('---\na: 1\n---\n\n', { key: 'a', remove: true }), '', 'the last one takes the block with it');
  assert.equal(changeProps('\uFEFF---\na: 1\n---\n', { key: 'a', remove: true }), '\uFEFF');
  assert.equal(changeProps('---\n# c\na: 1\n---\n\n', { key: 'a', remove: true }), '---\n# c\n---\n\n', 'a comment keeps the block');
  assert.equal(changeProps('---\na: 1\n---', { key: 'a', set: '2' }), '---\na: 2\n---');
}

/** What cannot be told for sure is left alone, as a whole. */
function testPropsBlockText(): void {
  // In a block of text ("|", ">") a line that starts with "#" is words, not a comment: it goes with its property.
  const head = '---\na: |\n  x\nb: >-\n  y\n\n  # Heading\nc: 1\n---\n';
  assert.deepEqual(propsOf(head).map((p) => [p.key, p.kind]), [['a', 'other'], ['b', 'other'], ['c', 'number']]);
  assert.equal(changeProps(head, { key: 'b', remove: true }), '---\na: |\n  x\nc: 1\n---\n');
  const last = '---\na: |\n  x\nb: |\n  # only\n---\n';
  assert.equal(changeProps(last, { key: 'b', remove: true }), '---\na: |\n  x\n---\n');
  // A comment at the margin below a block is nobody's: it stays.
  assert.equal(changeProps('---\nb: |\n  y\n# mine\nc: 1\n---\n', { key: 'b', remove: true }), '---\n# mine\nc: 1\n---\n');
}

function testPropsUnreadable(): void {
  for (const head of ['---\n- a\n- b\n---\n', '---\n{a: 1}\n---\n', '---\na: 1\na: 2\n---\n', '---\njust words\n---\n', '---\n  a: 1\n---\n', '---\na: 1\n- x\n---\n', '---\r\na: 1\r\nb: 2\n---\n']) {
    assert.deepEqual(propsOf(head), [], JSON.stringify(head));
    assert.equal(changeProps(head, { key: 'z', add: '1' }), head, JSON.stringify(head));
    assert.equal(changeProps(head, { key: 'a', remove: true }), head, JSON.stringify(head));
  }
  assert.equal(canAddProp('---\n- a\n---\n'), false);
  assert.equal(canAddProp(''), true);
  assert.equal(canAddProp('\n'), true);
  assert.deepEqual(propsOf('---\na: "open\nb: [1,\nc: \'x\' y\n---\n').map((p) => p.kind), ['other', 'other', 'other']);
  assert.deepEqual(propsOf('---\na: [1, [2]]\nb:\n  - k: v\nc: a plain\n  one over two lines\n---\n').map((p) => p.kind), ['other', 'other', 'other']);
}

/** Through a map: a file with Windows line breaks gets the change, and nothing else of it differs by a byte. */
function testPropsThroughTheMap(): void {
  for (const text of [`${BLOCK}\nThe words\n\n- [ ] a task\n`, `${BLOCK}\nThe words\n`.replace(/\n/g, '\r\n'), `\uFEFF${BLOCK}- one\n\t- two\n`, BLOCK]) {
    for (const view of ['note', 'branch'] as const) {
      const t: RawTopic = { id: 'a', title: 'A', formaDoc: { file: 'A.md', view } };
      const sheet = { id: 's', rootTopic: { id: 'r', title: 'R', children: { [view === 'note' ? 'detached' : 'attached']: [t] } } } as unknown as RawSheet;
      expandDoc(sheet, t, text, 1);
      const open = openOf(t)!;
      t[OPEN_KEY] = { ...open, head: changeProps(open.head ?? '', { key: 'done', set: 'true' }) };
      const [folded] = foldSheets([sheet]);
      assert.equal(folded.text, text.replace('done: false', 'done: true'), view);
    }
  }
  // A file without properties gets a block, and its words stay as they were.
  for (const text of ['Words\n', '- a\n- b\n', '', '---\n\nnot a block', '\nWords']) {
    const t: RawTopic = { id: 'a', title: 'A', formaDoc: { file: 'A.md', view: 'note' } };
    const sheet = { id: 's', rootTopic: { id: 'r', title: 'R', children: { detached: [t] } } } as unknown as RawSheet;
    expandDoc(sheet, t, text, 1);
    const open = openOf(t)!;
    t[OPEN_KEY] = { ...open, head: changeProps(open.head ?? '', { key: 'topic', add: '[[A]]' }) };
    const [folded] = foldSheets([sheet]);
    assert.equal(folded.text, `---\ntopic: "[[A]]"\n---\n${text}`, JSON.stringify(text));
    assert.deepEqual(propsOf(splitDoc(folded.text).head).map((p) => p.value), ['[[A]]']);
  }
}

testPropsRead();
testPropsChangeOneLine();
testPropsLists();
testPropsAddRemove();
testPropsBlockText();
testPropsUnreadable();
testPropsThroughTheMap();
console.log('properties ok');
