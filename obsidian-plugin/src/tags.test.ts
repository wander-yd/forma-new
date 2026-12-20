// Tags on Nodes (design 2026-12-15, docs/design/tags.md, T1): the name rules, reading and writing XMind's `labels` field,
// the colour from the name and the set merge. Run with `npm test`.

import assert from 'node:assert/strict';
import { isFill } from './note/fill';
import type { RawTopic } from './xmind';
import { addTag, allTags, withVaultTags, vaultNames, isTagList, mergeTagLists, parseTags, removeTag, setTags, tagColour, tagKey, tagName, tagsOf } from './tags';

const PINNED = ['yellow', 'yellow', 'green', 'orange', 'gray'];
const topic = (labels?: unknown, id = 't'): RawTopic => (labels === undefined ? { id, title: 'T' } : { id, title: 'T', labels });

// A name follows Obsidian's spelling: no spaces (they become "-"), a leading # is dropped, not only digits, any language.
{
  assert.equal(tagName('Waiting'), 'Waiting');
  assert.equal(tagName('  waiting  for  reply '), 'waiting-for-reply');
  assert.equal(tagName('#urgent'), 'urgent');
  assert.equal(tagName('＃urgent'), 'urgent', 'the full-width # of a Chinese keyboard');
  assert.equal(tagName('##x'), 'x');
  assert.equal(tagName('等回复'), '等回复');
  assert.equal(tagName('等 回复'), '等-回复');
  assert.equal(tagName('work/home'), 'work/home', 'a / is kept');
  assert.equal(tagName('a\tb\nc'), 'a-b-c');
  assert.equal(tagName(''), null);
  assert.equal(tagName('   '), null);
  assert.equal(tagName('#'), null);
  assert.equal(tagName('2024'), null, 'Obsidian: at least one character that is not a digit');
  assert.equal(tagName('2024a'), '2024a');
  assert.equal(tagName('2024-01'), '2024-01', 'digits and a hyphen: the hyphen is not a digit');
  assert.equal(tagName('1 2'), '1-2');
  assert.equal(tagName('-'), null);
  assert.equal(tagName('１２３'), null, 'full-width digits are digits too');
  assert.equal(tagName(42 as unknown as string), null, 'not a string');
}

// Case does not matter when comparing.
{
  assert.equal(tagKey('Urgent'), tagKey('urgent'));
  assert.equal(tagKey('URGENT'), tagKey('#urgent'));
  assert.equal(tagKey('wait ing'), tagKey('WAIT-ING'));
  assert.equal(tagKey('2024'), null);
  assert.notEqual(tagKey('a'), tagKey('b'));
}

// Words typed in one box: split at a comma (of either width), each one named; bad ones and repeats are dropped.
{
  assert.deepEqual(parseTags('a, b ,c'), ['a', 'b', 'c']);
  assert.deepEqual(parseTags('等回复，家里、work'), ['等回复', '家里', 'work']);
  assert.deepEqual(parseTags('#a, A, 12, ,b'), ['a', 'b'], 'the first spelling stays, digits and empties go');
  assert.deepEqual(parseTags(''), []);
}

// Reading: a list of strings, in the order added; damaged values are no tags and never throw.
{
  assert.deepEqual(tagsOf(topic()), []);
  assert.deepEqual(tagsOf(topic(['Urgent', 'home'])), ['Urgent', 'home']);
  assert.deepEqual(tagsOf(topic(['Urgent', 'urgent', 'URGENT'])), ['Urgent'], 'one tag, the first spelling');
  assert.deepEqual(tagsOf(topic('urgent')), [], 'not a list');
  assert.deepEqual(tagsOf(topic(null)), []);
  assert.deepEqual(tagsOf(topic({ a: 1 })), []);
  assert.deepEqual(tagsOf(topic(['ok', 7, null, '', '  ', { x: 1 }, ['n']])), ['ok']);
  assert.deepEqual(tagsOf(topic(['my label', '#x'])), ['my-label', 'x'], 'a label from XMind is read the way a tag is named');
  assert.deepEqual(tagsOf(topic(['2024', 'a'])), ['a'], 'a label that is only digits is not a tag (and is kept in the file, see below)');
}

// Writing: stored in `labels`, only when not empty; case-insensitive; nothing else of the Node is touched.
{
  const t = topic();
  assert.equal(addTag(t, 'Waiting'), true);
  assert.deepEqual(t.labels, ['Waiting']);
  assert.equal(addTag(t, 'waiting'), false, 'the same tag in other case is already there');
  assert.equal(addTag(t, '#home office'), true);
  assert.deepEqual(t.labels, ['Waiting', 'home-office']);
  assert.equal(addTag(t, '99'), false, 'not a tag name');
  assert.equal(addTag(t, ''), false);
  assert.equal(removeTag(t, 'WAITING'), true);
  assert.deepEqual(t.labels, ['home-office']);
  assert.equal(removeTag(t, 'nothing'), false);
  assert.equal(removeTag(t, 'home-office'), true);
  assert.ok(!('labels' in t), 'an empty list is not written');
  assert.deepEqual(Object.keys(t).sort(), ['id', 'title']);
}

// setTags: the whole list at once; reports whether anything changed; the order of what stays is kept.
{
  const t = topic(['a', 'b', 'c']);
  assert.equal(setTags(t, ['a', 'b', 'c']), false);
  assert.equal(setTags(t, ['A', 'B', 'C']), false, 'only the case differs: not a change');
  assert.deepEqual(t.labels, ['a', 'b', 'c']);
  assert.equal(setTags(t, ['c', 'a', 'd']), true);
  assert.deepEqual(t.labels, ['a', 'c', 'd'], 'what stays keeps its place, new ones go last');
  assert.equal(setTags(t, []), true);
  assert.ok(!('labels' in t));
  assert.equal(setTags(t, []), false);
}

// What is in the file but is not a tag (XMind labels like "2024", other values) is kept when the tags change.
{
  const t = topic(['2024', 'a', 7, 'b']);
  assert.equal(removeTag(t, 'a'), true);
  assert.deepEqual(t.labels, ['2024', 7, 'b']);
  assert.equal(addTag(t, 'c'), true);
  assert.deepEqual(t.labels, ['2024', 7, 'b', 'c']);
  assert.equal(setTags(t, []), true);
  assert.deepEqual(t.labels, ['2024', 7], 'only the tags went');
  const bad = topic('oops');
  assert.equal(addTag(bad, 'x'), true, 'a damaged field is replaced by the list');
  assert.deepEqual(bad.labels, ['x']);
}

// A tag's colour is one of the eight cell fills, from the lower-case name, the same on every device and in every file.
{
  assert.ok(isFill(tagColour('waiting')));
  assert.equal(tagColour('Waiting'), tagColour('waiting'));
  assert.equal(tagColour('#waiting'), tagColour('WAITING'));
  assert.equal(tagColour('a b'), tagColour('a-b'));
  // Pinned: changing the rule would recolour every tag on every device.
  assert.deepEqual(['urgent', 'waiting', 'home', '等回复', 'x'].map(tagColour), PINNED);
  const seen = new Set(Array.from({ length: 200 }, (_, i) => tagColour(`tag${i}`)));
  assert.equal(seen.size, 8, 'all eight colours get used');
}

// The tags of a file: one row per lower-case name, this file's first spelling, counted, in the order first found.
{
  const root: RawTopic = {
    id: 'r', title: 'R', labels: ['Home'],
    children: {
      attached: [
        { id: 'a', title: 'A', labels: ['urgent', 'home'], children: { attached: [{ id: 'a1', title: 'A1', labels: ['URGENT'] }] } },
        { id: 'b', title: 'B' },
      ],
      detached: [{ id: 'n', title: 'N', labels: ['waiting'] }],
    },
  };
  assert.deepEqual(allTags(root), [
    { key: 'home', name: 'Home', count: 2 },
    { key: 'urgent', name: 'urgent', count: 2 },
    { key: 'waiting', name: 'waiting', count: 1 },
  ]);
  assert.deepEqual(allTags({ id: 'x', title: 'X' }), []);
}

// Merging two lists changed on two devices: a set, without regard to case. Both devices' new tags stay.
{
  const m = (b: string[] | undefined, a: string[] | undefined, c: string[] | undefined, later: 'mine' | 'theirs' = 'theirs'): string[] | undefined => mergeTagLists(b, a, c, later);
  assert.deepEqual(m(['my label'], ['my-label', 'b'], ['my label', 'c']), ['my label', 'c', 'b'], '"my label" and "my-label" are one tag, as everywhere else');
  assert.deepEqual(m(['a'], ['a', 'b'], ['a', 'c']), ['a', 'c', 'b'], 'both additions stay, the later side first');
  assert.deepEqual(m(['a'], ['a', 'b'], ['a', 'c'], 'mine'), ['a', 'b', 'c']);
  assert.deepEqual(m(undefined, ['x'], ['y']), ['y', 'x'], 'no list before');
  assert.deepEqual(m(['a', 'b'], ['a'], ['a', 'b', 'c']), ['a', 'c'], 'removed on one side, added on the other');
  assert.deepEqual(m(['a', 'b'], ['b'], ['a']), undefined, 'each side removed a different tag: nothing is left');
  assert.deepEqual(m(['a'], ['A', 'b'], ['a', 'B']), ['a', 'b'], 'the same new tag on both sides, spelled two ways, is one');
  // One tag with two spellings is one tag; the spelling is the base's, else the side that did not change last.
  assert.deepEqual(m([], ['Waiting'], ['waiting'], 'theirs'), ['Waiting'], 'earlier side spelling');
  assert.deepEqual(m([], ['Waiting'], ['waiting'], 'mine'), ['waiting']);
  assert.deepEqual(m(['Waiting'], ['waiting', 'x'], ['WAITING', 'y']), ['Waiting', 'y', 'x'], 'the base spelling');
  assert.deepEqual(m(['a'], ['a'], ['a', 'b']), ['a', 'b'], 'only one side changed');
  assert.deepEqual(m(['a', 'b'], ['a', 'b'], ['b']), ['b'], 'only one side removed');
  assert.deepEqual(m(['a'], ['a', 'a', 'A'], ['a']), ['a'], 'a repeat in one list is one tag');
  // Only a list of strings (or no field) gets the set rule; anything else is picked the usual way by the merge.
  assert.ok(isTagList(undefined) && isTagList([]) && isTagList(['a', 'B']));
  assert.ok(!isTagList('oops') && !isTagList(['a', 1]) && !isTagList(null) && !isTagList({ a: 1 }));
}

// The tags of the Obsidian vault join Forma's list (C2): spelled like a tag, no repeat whatever the case, Forma's own
// first (its spelling stays), the vault's after with no count; what is no tag is left out.
{
  assert.deepEqual(vaultNames(['#Waiting', '#work/plan', '#2024', '', '#a b']), ['Waiting', 'work/plan', 'a-b']);
  const uses = [{ key: 'waiting', name: 'waiting', count: 3 }];
  assert.deepEqual(withVaultTags(uses, ['#Waiting', '#idea', '#IDEA']), [
    { key: 'waiting', name: 'waiting', count: 3 },
    { key: 'idea', name: 'idea', count: 0 },
  ], 'a tag Forma has is not offered twice; the vault\'s own repeats are one');
  assert.deepEqual(withVaultTags([], []), []);
}

console.log('ok - tags');
