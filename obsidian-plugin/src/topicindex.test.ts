// The id map for multi-select operations (xmind.ts indexTopics, and the *Topics in edit.ts that use it). Run with `npm test`.
// Every operation on a selection must give what the one-by-one search gave, only without searching again for each id.

import assert from 'node:assert/strict';
import { RawTopic, findTopic, indexTopics } from './xmind';
import { parentOf, siblingsOf, pinBranchColours, deleteTopic, deleteTopics, floatTopic, floatTopics, moveTopics, contains } from './edit';
import { isNoteAt } from './note/model';
import { underReference } from './board/model';
import { takesPriority, takesStatus } from './viewmenu';
import { topLevel } from './selection';

/** root > 4 branches > 4 children > 4 grandchildren, a few floating Nodes (one a note box) and one reference branch. */
function tree(width = 4): RawTopic {
  let n = 0;
  const kids = (depth: number): RawTopic[] => (depth === 0 ? [] : Array.from({ length: width }, () => ({ id: `t${n++}`, title: 'x', children: { attached: kids(depth - 1) } })));
  const root: RawTopic = { id: 'root', title: 'Root', children: { attached: kids(3), detached: [
    { id: 'f1', title: 'free', position: { x: 300, y: 0 }, children: { attached: [{ id: 'f1a', title: 'under free' }] } },
    { id: 'note1', title: 'a note', position: { x: 0, y: 300 }, formaNote: true } as RawTopic,
  ] } };
  return root;
}
const all = (t: RawTopic, out: string[] = []): string[] => {
  out.push(t.id);
  for (const k of [...((t.children?.attached ?? []) as RawTopic[]), ...((t.children?.detached ?? []) as RawTopic[])]) all(k, out);
  return out;
};
const same = (a: RawTopic, b: RawTopic, why: string): void => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), why);

// ---- the map itself: first match wins, like findTopic and parentOf
{
  const root = tree();
  const idx = indexTopics(root);
  for (const id of all(root)) {
    assert.equal(idx.topics.get(id), findTopic(root, id), `topic ${id}`);
    const at = parentOf(root, id);
    const got = idx.parents.get(id);
    assert.equal(got?.parent, at?.parent, `parent of ${id}`);
    assert.equal(got?.list, at?.list, `list of ${id}`);
  }
  assert.equal(idx.topics.get('nope'), undefined);
  // The same id twice (a damaged file): the first, in map order, as findTopic gives it.
  const dup = tree();
  (dup.children!.attached as RawTopic[])[1].id = 't0';
  assert.equal(indexTopics(dup).topics.get('t0'), findTopic(dup, 't0'));
  assert.equal(indexTopics(dup).parents.get('t0')?.parent, parentOf(dup, 't0')?.parent);
}

// ---- reading with the map gives the same answers
{
  const root = tree();
  (root.children!.attached as RawTopic[])[2].task = { kind: 'reference' } as never;
  const idx = indexTopics(root);
  for (const id of all(root)) {
    assert.equal(isNoteAt(root, id, idx), isNoteAt(root, id), `note ${id}`);
    assert.equal(underReference(root, id, idx), underReference(root, id), `under reference ${id}`);
    const t = findTopic(root, id);
    assert.equal(takesPriority(root, t, idx), takesPriority(root, t), `priority ${id}`);
    assert.equal(takesStatus(root, t, idx), takesStatus(root, t), `status ${id}`);
  }
}

// ---- delete: the same tree and the same "select next" as deleting one by one, nested and repeated ids included
{
  const base = tree();
  const ids = all(base);
  const picks = [
    ['t1', 't2', 't3'],
    ['t0', 't1', 't5', 't21', 't22'], // t1 inside t0: gone with it, deleted again is nothing
    ['t5', 'f1', 'note1', 'f1a'],
    ids.filter((_, i) => i % 3 === 0),
    ids, // select all, the central Node included
    ['t9', 't9', 'zzz'],
  ];
  for (const pick of picks) {
    const a = structuredClone(base), b = structuredClone(base);
    let want: string | null = null;
    for (const id of pick) want = deleteTopic(a, id) ?? want;
    const next = want && findTopic(a, want) ? want : want === null ? null : a.id;
    assert.equal(deleteTopics(b, pick), next, `next after ${pick.join()}`);
    same(b, a, `tree after delete ${pick.join()}`);
  }
}

// ---- float: the same as floating one by one
{
  const base = tree();
  for (const pick of [['t1', 't2'], ['t0', 't1', 't5'], ['f1', 't3', 'note1'], ['t7', 'f1a', 't8']]) {
    const at = pick.map((_, i) => ({ x: 10 * i, y: -10 * i }));
    const a = structuredClone(base), b = structuredClone(base);
    pick.forEach((id, i) => floatTopic(a, id, at[i]));
    assert.equal(floatTopics(b, pick, at), pick[pick.length - 1]);
    same(b, a, `tree after float ${pick.join()}`);
  }
  assert.equal(floatTopics(structuredClone(base), ['root', 't1'], [{ x: 0, y: 0 }, { x: 0, y: 0 }]), null);
}

// ---- move: the same as the one-by-one search version (kept here as the reference), also when it is refused
function oldMoveTopics(root: RawTopic, ids: string[], parentId: string, slot: number): string | null {
  if (ids.length === 0) return null;
  for (const id of ids) {
    const t = findTopic(root, id);
    if (!t || id === root.id || contains(t, parentId)) return null;
  }
  const dest = findTopic(root, parentId);
  if (dest) pinBranchColours(root, dest);
  const moving = ids.map((id) => {
    const at = parentOf(root, id)!;
    pinBranchColours(root, at.parent, at.list);
    const t = siblingsOf(at).splice(at.index, 1)[0];
    delete t.position;
    delete t.growSide;
    return t;
  });
  const parent = findTopic(root, parentId)!;
  const kids = (parent.children?.attached ?? []) as RawTopic[];
  const start = Math.max(0, Math.min(slot, kids.length));
  parent.children ??= {};
  parent.children.attached ??= [];
  parent.children.attached.splice(start, 0, ...moving);
  if (parent.branch === 'folded') delete parent.branch;
  return ids[ids.length - 1];
}
{
  const base = tree();
  const cases: [string[], string, number][] = [
    [['t1', 't6'], 't21', 0],
    [['t1', 't6'], 'f1', 3],
    [['t5', 't6', 'note1'], 't0', 1],
    [['t0', 't5'], 't1', 0], // into its own branch: refused
    [['t0'], 't0', 0], // into itself: refused
    [['t3', 'root'], 't9', 0], // the central Node cannot move
    [['t3', 'f1'], 't9', 2],
    [['zzz'], 't9', 0],
    [[], 't9', 0],
  ];
  for (const [pick, parent, slot] of cases) {
    const a = structuredClone(base), b = structuredClone(base);
    const want = oldMoveTopics(a, pick, parent, slot);
    // (the old one crashes on an unknown parent after taking the Nodes out; that never happens for a drop on a drawn Node)
    assert.equal(moveTopics(b, pick, parent, slot), want, `moved ${pick.join()} -> ${parent}`);
    same(b, a, `tree after moving ${pick.join()} -> ${parent}`);
  }
}

// ---- 20,000 Nodes: a selection of all of them is not a search per id (one-by-one searching takes minutes)
{
  const big = tree(27); // 27 + 27^2 + 27^3 = 20,439 Nodes
  const ids = all(big).filter((id) => id !== 'root');
  assert.ok(ids.length > 20000);
  const t0 = Date.now();
  const idx = indexTopics(big);
  let n = 0;
  for (const id of ids) if (takesPriority(big, idx.topics.get(id) ?? null, idx)) n++;
  assert.ok(n > 20000 - 5);
  const tops = topLevel(big, ids);
  assert.ok(tops.length > 0);
  floatTopics(big, ids.slice(0, 3000), ids.slice(0, 3000).map(() => ({ x: 0, y: 0 })));
  deleteTopics(big, ids);
  assert.ok(Date.now() - t0 < 5000, `took ${Date.now() - t0} ms`);
}

console.log('ok - an id map gives multi-select operations the same answers as searching one by one');
