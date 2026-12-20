// Search chips: what typed symbols offer and what a picked chip filters (src/search/chips.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { Chip, addChip, chipId, chipText, dropToken, filterOf, removeChip, suggestFor, tagCounts, tokenOf, valuesOf } from './chips';
import type { SearchEntry } from './entries';

const tag = (name: string, not = false): Chip => ({ kind: 'tag', name, not });
const pri = (value: 0 | 1 | 2 | 3, not = false): Chip => ({ kind: 'priority', value, not });
const st = (value: 'backlog' | 'wip' | 'done', not = false): Chip => ({ kind: 'status', value, not });
const uses = [{ key: 'waiting', name: 'Waiting', count: 3 }, { key: 'work', name: 'work', count: 2 }, { key: 'home', name: 'home', count: 1 }];

// What is being typed: the last word, and only while it is being typed (a space after it ends it). Full-width symbols count.
{
  assert.deepEqual(tokenOf('#wa'), { kind: 'tag', not: false, text: 'wa', start: 0 });
  assert.deepEqual(tokenOf('report #wa'), { kind: 'tag', not: false, text: 'wa', start: 7 });
  assert.deepEqual(tokenOf('#'), { kind: 'tag', not: false, text: '', start: 0 });
  assert.deepEqual(tokenOf('-#wa'), { kind: 'tag', not: true, text: 'wa', start: 0 });
  assert.deepEqual(tokenOf('!1'), { kind: 'priority', not: false, text: '1', start: 0 });
  assert.deepEqual(tokenOf('x -!2'), { kind: 'priority', not: true, text: '2', start: 2 });
  assert.deepEqual(tokenOf('wip'), { kind: 'status', not: false, text: 'wip', start: 0 });
  assert.deepEqual(tokenOf('a Done'), { kind: 'status', not: false, text: 'done', start: 2 });
  assert.deepEqual(tokenOf('-backlog'), { kind: 'status', not: true, text: 'backlog', start: 0 });
  // full width
  assert.deepEqual(tokenOf('＃等回复'), { kind: 'tag', not: false, text: '等回复', start: 0 });
  assert.deepEqual(tokenOf('！１'), { kind: 'priority', not: false, text: '1', start: 0 });
  assert.deepEqual(tokenOf('－＃a'), { kind: 'tag', not: true, text: 'a', start: 0 });
  // text, not a token
  // "@" picks a tag too (I3): one habit everywhere a tag is typed.
  assert.deepEqual(tokenOf('@wa'), { kind: 'tag', not: false, text: 'wa', start: 0 });
  assert.deepEqual(tokenOf('report @wa'), { kind: 'tag', not: false, text: 'wa', start: 7 });
  assert.deepEqual(tokenOf('@'), { kind: 'tag', not: false, text: '', start: 0 });
  assert.deepEqual(tokenOf('-@wa'), { kind: 'tag', not: true, text: 'wa', start: 0 });
  assert.deepEqual(tokenOf('＠等回复'), { kind: 'tag', not: false, text: '等回复', start: 0 }, 'the full-width sign');
  assert.equal(tokenOf('me@mail.com'), null, 'an address is text');
  assert.equal(tokenOf('@wa '), null, 'a space ends it');
  assert.equal(tokenOf('#wa '), null, 'a space ends it');
  assert.equal(tokenOf('C#'), null, 'a # inside a word is text');
  assert.equal(tokenOf('wi'), null);
  assert.equal(tokenOf('doneness'), null, 'only the whole word offers a status');
  assert.equal(tokenOf('-'), null);
  assert.equal(tokenOf(''), null);
  assert.equal(tokenOf('a-b'), null);
}

// The offers for a token: tags that begin with it (not the ones already chosen), the priorities, the status.
{
  const names = (c: Chip[]): string[] => c.map(chipText);
  assert.deepEqual(names(suggestFor(tokenOf('#w')!, uses, [])), ['#Waiting', '#work']);
  assert.deepEqual(names(suggestFor(tokenOf('#W')!, uses, [])), ['#Waiting', '#work'], 'case does not matter');
  assert.deepEqual(names(suggestFor(tokenOf('#')!, uses, [])), ['#Waiting', '#work', '#home']);
  assert.deepEqual(names(suggestFor(tokenOf('#w')!, uses, [tag('work')])), ['#Waiting'], 'a chosen tag is not offered again');
  assert.deepEqual(names(suggestFor(tokenOf('#zz')!, uses, [])), []);
  assert.deepEqual(names(suggestFor(tokenOf('-#h')!, uses, [])), ['-#home'], 'a - makes it a not');
  assert.deepEqual(names(suggestFor(tokenOf('!')!, uses, [])), ['!1', '!2', '!3', '!none']);
  assert.deepEqual(names(suggestFor(tokenOf('!2')!, uses, [])), ['!2']);
  assert.deepEqual(names(suggestFor(tokenOf('!0')!, uses, [])), ['!none']);
  assert.deepEqual(names(suggestFor(tokenOf('!no')!, uses, [])), ['!none']);
  assert.deepEqual(names(suggestFor(tokenOf('!9')!, uses, [])), []);
  assert.deepEqual(names(suggestFor(tokenOf('!')!, uses, [pri(1)])), ['!2', '!3', '!none']);
  assert.deepEqual(names(suggestFor(tokenOf('wip')!, uses, [])), ['WIP']);
  assert.deepEqual(names(suggestFor(tokenOf('-done')!, uses, [])), ['-Done']);
  assert.deepEqual(names(suggestFor(tokenOf('done')!, uses, [st('done')])), []);
  // every value of a field (the phone's Tag / Priority / Status buttons)
  assert.deepEqual(names(valuesOf('tag', uses, [], false)), ['#Waiting', '#work', '#home']);
  assert.deepEqual(names(valuesOf('priority', uses, [], true)), ['-!1', '-!2', '-!3', '-!none']);
  assert.deepEqual(names(valuesOf('status', uses, [st('wip')], false)), ['Backlog', 'Done']);
}

// Taking the typed token out of the box when it is picked: the words before it stay.
{
  assert.equal(dropToken('report #wa', tokenOf('report #wa')!), 'report ');
  assert.equal(dropToken('#wa', tokenOf('#wa')!), '');
}

// Chips: one per thing (a second pick of the same thing replaces it, so the sign can flip), and they make the filter.
{
  const a = addChip([tag('Waiting'), pri(1)], tag('waiting', true));
  assert.deepEqual(a, [pri(1), tag('waiting', true)], 'the same tag in another case and sign replaces the first');
  assert.deepEqual(removeChip(a, chipId(pri(1))), [tag('waiting', true)]);
  assert.equal(chipId(tag('Waiting')), chipId(tag('waiting', true)));
  assert.notEqual(chipId(pri(1)), chipId(st('done')));
  assert.deepEqual(filterOf([]), {});
  assert.deepEqual(filterOf([tag('a'), tag('b'), tag('c', true), pri(1), pri(2), pri(3, true), st('wip'), st('done', true)]), {
    tags: ['a', 'b'], notTags: ['c'], priorities: [1, 2], notPriorities: [3], statuses: ['wip'], notStatuses: ['done'],
  });
  assert.equal(chipText(pri(0)), '!none');
  assert.equal(chipText(st('wip', true)), '-WIP');
}

// The tag list of entries: one row per lower-case name, how many entries have it, first spelling, in the order found.
{
  const e = (tags: string[]): SearchEntry => ({ id: 'x', kind: 'node', title: 'x', trail: '', text: '', tags, priority: 0, status: null });
  assert.deepEqual(tagCounts([e(['Waiting', 'home']), e([]), e(['waiting'])]), [{ key: 'waiting', name: 'Waiting', count: 2 }, { key: 'home', name: 'home', count: 1 }]);
}
