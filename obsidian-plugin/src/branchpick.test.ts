// Picking a branch by typing, and Move to… (src/branchpick.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from './xmind';
import { findTopic, attached } from './xmind';
import { branchList, moveToBranch, rankBranches, rememberRecent } from './branchpick';

function life(): RawTopic {
  return {
    id: 'root', title: 'Life',
    children: {
      attached: [
        { id: 'h', title: 'Health', children: { attached: [
          { id: 'mh', title: 'Mental health', children: { attached: [{ id: 'walk', title: 'Walk 10 min' }] } },
          { id: 'ph', title: 'Physical health', branch: 'folded', children: { attached: [{ id: 'diet', title: 'Diet' }] } },
        ] } },
        { id: 'w', title: 'Work' },
        { id: 'in', title: 'Inbox' },
      ],
      detached: [
        { id: 'note', title: 'Shopping', notes: { plain: { content: '- eggs' } }, position: { x: 0, y: 200 } } as RawTopic,
        { id: 'fm', title: 'Side map', position: { x: 300, y: 200 }, children: { attached: [{ id: 'fm1', title: 'Idea' }] } },
      ],
    },
  };
}

// ---- the list: every topic of the map and of floating maps, with its whole path; never a note box ----
{
  const items = branchList(life(), []);
  const path = (id: string) => items.find((i) => i.id === id)?.path;
  assert.equal(path('root'), 'Life');
  assert.equal(path('mh'), 'Life › Health › Mental health');
  assert.equal(path('diet'), 'Life › Health › Physical health › Diet');
  assert.equal(path('fm1'), 'Side map › Idea');
  assert.equal(path('note'), undefined, 'a floating note is not a branch');
  assert.equal(items.find((i) => i.id === 'mh')?.title, 'Mental health');
}
// What is being moved, and everything under it, is left out (a topic can't go inside itself).
{
  const ids = branchList(life(), ['h']).map((i) => i.id);
  assert.ok(!ids.includes('h') && !ids.includes('mh') && !ids.includes('walk') && !ids.includes('diet'));
  assert.ok(ids.includes('root') && ids.includes('w'));
}
// A title with several lines shows its first line; an empty one says so.
{
  const r: RawTopic = { id: 'r', title: 'Top\nmore', children: { attached: [{ id: 'e', title: '' }] } };
  const items = branchList(r, []);
  assert.equal(items[0].title, 'Top');
  assert.equal(items[1].path, 'Top › (untitled)');
}

// ---- ranking ----
{
  const items = branchList(life(), []);
  const ids = (q: string, recent: string[] = []) => rankBranches(items, q, recent).map((i) => i.id);
  // Typing matches any level, case ignored; title matches before path-only matches.
  assert.deepEqual(ids('mental'), ['mh', 'walk']);
  assert.equal(ids('health')[0], 'h', 'a title that starts with the words comes first');
  assert.ok(ids('health').includes('diet'), 'a match on the path alone still shows');
  // Every word must match somewhere in the path.
  assert.deepEqual(ids('health diet'), ['diet']);
  assert.deepEqual(ids('zzz'), []);
  // No typing: recent ones first (newest first), then the map in order.
  const empty = ids('', ['in', 'mh']);
  assert.deepEqual(empty.slice(0, 2), ['in', 'mh']);
  assert.equal(empty[2], 'root');
  // Typing: a recent one wins among equal matches.
  assert.deepEqual(ids('health').slice(0, 3), ['h', 'mh', 'ph']);
  assert.deepEqual(ids('health', ['ph']).slice(0, 3), ['h', 'ph', 'mh']);
  // A recent id that no longer exists is ignored.
  assert.deepEqual(ids('', ['gone']).slice(0, 1), ['root']);
}
// Recent: newest first, no repeats, at most 8.
{
  let r: string[] = [];
  for (const id of ['a', 'b', 'c', 'a']) r = rememberRecent(r, id);
  assert.deepEqual(r, ['a', 'c', 'b']);
  for (let i = 0; i < 20; i++) r = rememberRecent(r, `x${i}`);
  assert.equal(r.length, 8);
  assert.equal(r[0], 'x19');
}

// ---- Move to… ----
// One topic: it becomes the target's last child.
{
  const root = life();
  assert.equal(moveToBranch(root, ['w'], 'h'), 'w');
  assert.deepEqual(attached(findTopic(root, 'h')!).map((t) => t.id), ['mh', 'ph', 'w']);
}
// Several, in their order; children come along; a folded target unfolds so they are seen.
{
  const root = life();
  assert.equal(moveToBranch(root, ['walk', 'w'], 'ph'), 'w');
  const ph = findTopic(root, 'ph')!;
  assert.deepEqual(attached(ph).map((t) => t.id), ['diet', 'walk', 'w']);
  assert.equal(ph.branch, undefined);
}
// A target inside a folded branch: every branch above it unfolds too.
{
  const root = life();
  moveToBranch(root, ['w'], 'diet');
  assert.equal(findTopic(root, 'ph')!.branch, undefined);
  assert.deepEqual(attached(findTopic(root, 'diet')!).map((t) => t.id), ['w']);
}
// A selected topic and its own child: only the top one moves (its child comes with it).
{
  const root = life();
  moveToBranch(root, ['mh', 'walk'], 'in');
  assert.deepEqual(attached(findTopic(root, 'in')!).map((t) => t.id), ['mh']);
  assert.deepEqual(attached(findTopic(root, 'mh')!).map((t) => t.id), ['walk']);
}
// A floating note joins the branch and loses its position.
{
  const root = life();
  moveToBranch(root, ['note'], 'in');
  const n = findTopic(root, 'note')!;
  assert.deepEqual(attached(findTopic(root, 'in')!).map((t) => t.id), ['note']);
  assert.equal(n.position, undefined);
}
// Into itself, its own child, or with the central topic: nothing changes.
{
  const root = life();
  const before = JSON.stringify(root);
  assert.equal(moveToBranch(root, ['h'], 'mh'), null);
  assert.equal(moveToBranch(root, ['h'], 'h'), null);
  assert.equal(moveToBranch(root, ['root'], 'w'), null);
  assert.equal(moveToBranch(root, [], 'w'), null);
  assert.equal(JSON.stringify(root), before);
}
// A free picture is not moved under a branch (it would stop being a picture); the others go.
{
  const root = life();
  (root.children!.detached as RawTopic[]).push({ id: 'pic', title: '![[a.png|10x10]]', formaFile: {}, position: { x: 5, y: 5 } } as RawTopic);
  const before = JSON.stringify(root);
  assert.equal(moveToBranch(root, ['pic'], 'h'), null);
  assert.equal(JSON.stringify(root), before);
  assert.equal(moveToBranch(root, ['pic', 'w'], 'h'), 'w');
  assert.deepEqual(attached(findTopic(root, 'h')!).map((t) => t.id), ['mh', 'ph', 'w']);
  assert.ok((root.children!.detached as RawTopic[]).some((t) => t.id === 'pic'));
}
console.log('ok - branch picking and Move to');
