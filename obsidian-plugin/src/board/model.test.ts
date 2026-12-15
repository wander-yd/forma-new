// Kanban task fields on topics (src/board/model.ts): the status, rank and done date a topic keeps in
// formaTask, the roll-up of a parent's status, the order of cards, and that all of it survives a save.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { RawTopic } from '../xmind';
import { FORMA_VERSION, formaInfo, newForma, readMap, writeMap } from '../forma';
import {
  TASK_KEY, badgeMap, badgeOf, isLeafTask, rankBetween, rolledStatus, setStatus, statusOf, taskOf,
} from './model';

const leaf = (id: string, status?: string): RawTopic => ({ id, title: id, ...(status ? { [TASK_KEY]: { status } } : {}) });
const parent = (id: string, ...kids: RawTopic[]): RawTopic => ({ id, title: id, children: { attached: kids } });

// ------------------------------------------------ no status is Backlog

assert.equal(statusOf(leaf('a')), 'backlog', 'a topic with no formaTask is in Backlog');
assert.equal(statusOf({ id: 'x', [TASK_KEY]: {} }), 'backlog', 'an empty formaTask is Backlog');
assert.equal(statusOf(leaf('a', 'wip')), 'wip');
assert.equal(statusOf(leaf('a', 'done')), 'done');
assert.equal(statusOf(leaf('a', 'waiting')), 'backlog', 'an unknown status (a newer Forma) reads as Backlog');
assert.equal(statusOf({ id: 'x', [TASK_KEY]: 'junk' }), 'backlog', 'damaged data reads as Backlog, never throws');
assert.deepEqual(taskOf({ id: 'x', [TASK_KEY]: null }), {}, 'null formaTask reads as no fields');

// ------------------------------------------------ setting a status

{
  const t = leaf('a');
  assert.equal(setStatus(t, 'backlog', '2026-12-10'), false, 'Backlog on a topic with no status changes nothing');
  assert.equal(TASK_KEY in t, false, 'and writes no field');
  assert.equal(setStatus(t, 'wip', '2026-12-10'), true);
  assert.deepEqual(t[TASK_KEY], { status: 'wip' }, 'WIP: status only, no done date');
  assert.equal(setStatus(t, 'wip', '2026-12-11'), false, 'the same status again changes nothing');
  assert.equal(setStatus(t, 'done', '2026-12-10'), true);
  assert.deepEqual(t[TASK_KEY], { status: 'done', done: '2026-12-10' }, 'entering Done sets the date');
  assert.equal(setStatus(t, 'done', '2026-12-20'), false);
  assert.equal(taskOf(t).done, '2026-12-10', 'the date is not moved by pressing Done again');
  setStatus(t, 'wip', '2026-12-21');
  assert.deepEqual(t[TASK_KEY], { status: 'wip' }, 'leaving Done clears the date');
  setStatus(t, 'backlog', '2026-12-21');
  assert.equal(TASK_KEY in t, false, 'back to Backlog removes the field, so the file is as it was');
}
{
  // Other fields are kept: a rank, and what a newer Forma may add.
  const t: RawTopic = { id: 'a', [TASK_KEY]: { status: 'done', done: '2026-12-01', rank: 'V', week: '2026-W50', future: [1] } };
  setStatus(t, 'backlog', '2026-12-10');
  assert.deepEqual(t[TASK_KEY], { rank: 'V', week: '2026-W50', future: [1] }, 'Backlog drops status and done only');
}

// ------------------------------------------------ roll-up

{
  assert.equal(rolledStatus(leaf('a', 'wip')), 'wip', 'a leaf is its own status');
  assert.equal(rolledStatus(parent('p', leaf('a', 'done'), leaf('b', 'done'))), 'done', 'all children Done: Done');
  assert.equal(rolledStatus(parent('p', leaf('a', 'done'), leaf('b', 'wip'))), 'wip', 'a child in WIP: WIP');
  assert.equal(rolledStatus(parent('p', leaf('a'), leaf('b', 'wip'))), 'wip');
  assert.equal(rolledStatus(parent('p', leaf('a'), leaf('b'))), 'backlog', 'nothing started: Backlog');
  assert.equal(rolledStatus(parent('p', leaf('a', 'done'), leaf('b'))), 'wip', 'some done, some not started: under way');
  // Deep: grandchildren count, a parent's own formaTask does not.
  const deep = parent('p', parent('q', leaf('a', 'done'), leaf('b', 'done')), leaf('c', 'done'));
  deep[TASK_KEY] = { status: 'backlog' };
  assert.equal(rolledStatus(deep), 'done', 'rolls up through levels; a parent ignores its own field');
  assert.equal(rolledStatus(parent('p', parent('q', leaf('a', 'done')), leaf('c'))), 'wip');
  // Folded branches count as well, as do floating topics (they are not children).
  const folded = parent('p', leaf('a', 'done'));
  folded.branch = 'folded';
  assert.equal(rolledStatus(folded), 'done', 'a folded parent still rolls up its hidden children');
  const withFloat: RawTopic = { id: 'p', children: { attached: [leaf('a', 'done')], detached: [leaf('f', 'wip')] } };
  assert.equal(rolledStatus(withFloat), 'done', 'floating topics are not children');
}

// ------------------------------------------------ leaf, badge

assert.equal(isLeafTask(leaf('a')), true);
assert.equal(isLeafTask(parent('p', leaf('a'))), false, 'a topic with children is not a card');
assert.equal(badgeOf(leaf('a')), null, 'no status: no badge');
assert.equal(badgeOf(leaf('a', 'wip')), 'wip');
assert.equal(badgeOf(leaf('a', 'done')), 'done');
assert.equal(badgeOf(parent('p', leaf('a'), leaf('b'))), null, 'a parent of untouched topics shows nothing');
assert.equal(badgeOf(parent('p', leaf('a', 'done'), leaf('b', 'done'))), 'done', 'a parent shows its rolled-up status');
assert.equal(badgeOf(parent('p', leaf('a', 'done'), leaf('b'))), 'wip');

// One walk for the whole map gives the same badges as asking topic by topic.
{
  const root: RawTopic = {
    id: 'root', children: {
      attached: [parent('p', parent('q', leaf('a', 'done'), leaf('b', 'wip')), leaf('c')), parent('r', leaf('d', 'done'), leaf('e', 'done')), leaf('f')],
      detached: [leaf('g', 'done'), { id: 'h', children: { attached: [leaf('i', 'wip')] } }],
    },
  };
  const all: RawTopic[] = [];
  const collect = (t: RawTopic): void => { all.push(t); for (const c of [...(t.children?.attached ?? []), ...((t.children?.detached as RawTopic[] | undefined) ?? [])]) collect(c); };
  collect(root);
  const m = badgeMap(root);
  for (const t of all) if (t !== root) assert.equal(m.get(t.id) ?? null, badgeOf(t), `badge of ${t.id}`);
  assert.equal(m.get('r'), 'done'); assert.equal(m.get('p'), 'wip'); assert.equal(m.has('f'), false);
  assert.equal(m.has('root'), false, 'the central topic is the whole board: no badge');
  assert.equal(badgeOf(root), 'wip', 'though it still rolls up when asked');
}

// ------------------------------------------------ rank: order of cards

{
  const lt = (a: string, b: string) => assert.ok(a < b, `${a} < ${b}`);
  const first = rankBetween(null, null);
  assert.ok(first.length > 0);
  const after = rankBetween(first, null);
  const before = rankBetween(null, first);
  lt(before, first); lt(first, after);
  const mid = rankBetween(first, after);
  lt(first, mid); lt(mid, after);
  assert.throws(() => rankBetween(after, first), 'a must sort below b');
  assert.throws(() => rankBetween(first, first), 'equal ranks have no rank between them');

  // Many inserts at the same spot, the front, the back and at random: always strictly between, in order.
  let hi = after;
  for (let i = 0; i < 200; i++) { // always insert right after the first: the gap keeps halving
    const r = rankBetween(first, hi);
    assert.ok(r > first && r < hi, `${first} < ${r} < ${hi}`);
    hi = r;
  }
  let seed = 12345;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
  const list: string[] = [];
  for (let i = 0; i < 500; i++) {
    const at = Math.floor(rnd() * (list.length + 1));
    const r = rankBetween(list[at - 1] ?? null, list[at] ?? null);
    list.splice(at, 0, r);
  }
  const sorted = [...list].sort();
  assert.deepEqual(list, sorted, '500 random inserts stay in order');
  assert.equal(new Set(list).size, list.length, 'and are all different');
  assert.ok(list.every((r) => !r.endsWith('0')), 'no rank ends in the lowest digit, so there is always room before it');
}

// ------------------------------------------------ the .forma file keeps it

{
  const doc = readMap(newForma());
  const root = doc.sheets[0].rootTopic;
  const a = leaf('a'), b = leaf('b'), c = leaf('c');
  root.children = { attached: [parent('p', a, b), c] };
  setStatus(a, 'wip', '2026-12-10');
  setStatus(b, 'done', '2026-12-10');
  (b[TASK_KEY] as Record<string, unknown>).rank = 'Vz';
  (c[TASK_KEY] as unknown) = { status: 'done', done: '2026-12-09', rank: 'a1', hidden: true, week: '2026-W50' };
  const before = JSON.stringify(doc.sheets);
  const back = readMap(writeMap(doc, 'forma'));
  assert.equal(JSON.stringify(back.sheets), before, 'status, rank and done date read back exactly as written');
  const kids = back.sheets[0].rootTopic.children!.attached!;
  assert.equal(statusOf(kids[0].children!.attached![0]), 'wip');
  assert.deepEqual(taskOf(kids[0].children!.attached![1]), { status: 'done', done: '2026-12-10', rank: 'Vz' });
  assert.deepEqual(taskOf(kids[1]), { status: 'done', done: '2026-12-09', rank: 'a1', hidden: true, week: '2026-W50' }, 'fields Forma does not use yet are kept');
  assert.equal(formaInfo(back)!.version, 1, 'forma.json stays at version 1');
  assert.equal(FORMA_VERSION, 1);
}
{
  // A file written before these fields existed opens as before: everything Backlog, nothing added by reading or saving.
  const doc = readMap(newForma());
  const before = JSON.stringify(doc.sheets);
  const back = readMap(writeMap(doc, 'forma'));
  assert.equal(JSON.stringify(back.sheets), before, 'a map with no formaTask saves with none');
  assert.equal(statusOf(back.sheets[0].rootTopic), 'backlog');
  assert.equal(badgeOf(back.sheets[0].rootTopic), null);
}

console.log('ok - board task fields');
