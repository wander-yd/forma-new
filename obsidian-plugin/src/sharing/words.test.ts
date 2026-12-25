// What the Share window says. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeCopy } from '../share/copy';
import type { Why } from '../share/wire';
import type { RawSheet } from '../xmind';
import { changeWords, toldOf, troubleWords, whenWords } from './words';

const sheet = (): RawSheet => ({
  id: 's', title: '', rootTopic: {
    id: 'r', title: 'Japan trip', children: {
      attached: [
        { id: 'a', title: 'Tokyo', branch: 'folded', children: { attached: [{ id: 'a1', title: 'Ueno', children: { attached: [{ id: 'a2', title: 'park' }] } }] } },
        { id: 'b', title: 'see [[Diary|here]]' },
        { id: 'd', title: 'Budget', formaDoor: { file: 'private/Money.forma', id: 'x' } },
      ],
      detached: [{ id: 'p', title: '![[photos/temple.png]]', position: { x: 0, y: 0 }, formaFile: {} }, { id: 'v', title: '![[talk.mp4]]', position: { x: 0, y: 300 }, formaFile: {} }],
    },
  },
} as unknown as RawSheet);
const made = () => makeCopy({ sheet: sheet(), file: 'a.forma', look: (link) => ({ path: link, size: 5 * 1024 * 1024 }) });

void test('what goes and what stays', () => {
  const t = toldOf(made(), { hidden: new Set(), elsewhere: 0 });
  assert.deepEqual(t.goes, [{ name: 'Nodes and notes', detail: '8' }, { name: 'Pictures', detail: '1, without the place they were taken' }]);
  assert.deepEqual(t.stays, [
    { name: 'Budget', detail: 'another Forma file: only its name goes' },
    { name: 'talk.mp4', detail: '5 MB: only its name and size go' },
    { name: 'Links to your notes and files', detail: 'only their words go' },
  ]);
  assert.ok(!JSON.stringify(t).includes('Diary') && !JSON.stringify(t).includes('private'));
});

void test('what is not in sight is counted once, whatever hides it', () => {
  const say = (...ids: string[]) => toldOf(made(), { hidden: new Set(ids), elsewhere: 3 });
  assert.equal(say().hidden, 'Friends will also see 2 Nodes that you have folded or hidden.');
  assert.equal(say('a2', 'b', 'not in the copy').hidden, 'Friends will also see 3 Nodes that you have folded or hidden.');
  assert.ok(say().stays.some((l) => l.name === 'Sprint cards from other files' && l.detail === '3, not shown'));
  const plain = makeCopy({ sheet: { id: 's', title: '', rootTopic: { id: 'r', title: 'x' } } as RawSheet, file: 'a.forma', look: () => null });
  assert.equal(toldOf(plain, { hidden: new Set(), elsewhere: 0 }).hidden, '');
});

void test('changes in words', () => {
  const c = { added: 0, changed: 0, removed: 0, other: false };
  assert.equal(changeWords(c), '');
  assert.equal(changeWords({ ...c, added: 1, changed: 2 }), '1 new Node, 2 changed');
  assert.equal(changeWords({ ...c, changed: 2, removed: 1 }), '2 changed Nodes, 1 deleted');
  assert.equal(changeWords({ ...c, other: true }), 'the order or a line');
});

void test('when it was sent', () => {
  const now = new Date(2026, 11, 25, 9, 5), at = (...a: [number, number, number, number, number]) => whenWords(new Date(...a).toISOString(), now);
  assert.deepEqual([at(2026, 11, 25, 8, 4), at(2026, 11, 24, 21, 40), at(2026, 10, 3, 7, 0), whenWords('', now)], ['today, 08:04', 'yesterday, 21:40', '3 Nov 2026, 07:00', '']);
});

void test('every reason has its words, and a failed stop says that friends can still look', () => {
  const all: Why[] = ['offline', 'server', 'quota', 'full', 'too-big', 'denied', 'not-set-up', 'old-page', 'old-forma', 'changed', 'newer', 'gone', 'empty', 'broken'];
  for (const why of all) {
    assert.ok(troubleWords(why, 'look').endsWith('.'), why);
    assert.ok(troubleWords(why, 'stop').startsWith('Not stopped: friends can still look.'), why);
  }
  assert.match(troubleWords('too-big', 'send'), /100 MB for one picture, 500 MB/);
});
