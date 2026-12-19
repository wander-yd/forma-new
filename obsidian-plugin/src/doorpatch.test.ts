// A change on the joined read cut into each file's part (src/doorpatch.ts, LV4c): fields go to the Node's file, what a
// door hangs is written under that file's central Node (on a page, under the central Node kept there), Nodes never
// leave a file, and a file's steps are made all or none. Run with `npm test`.

import assert from 'node:assert/strict';
import { type RawSheet, type RawTopic, attached, findTopic } from './xmind';
import { joinDoors } from './joined';
import { applySteps, diffNodes, splitChanges, thaw, undoSteps } from './doorpatch';

const master: RawSheet = { id: 's', rootTopic: { id: 'm', title: 'M', children: { attached: [{ id: 'd', title: 'RA', formaDoor: { file: 'RA.forma', id: 'r' } }, { id: 'x', title: 'X' }] } } } as RawSheet;
// RA is a page: what stands on it is a central Node kept there (its branches are the first level) and a floating Node.
const page: RawSheet = { id: 's2', rootTopic: { id: 'r', title: 'RA', formaPage: { created: '' }, children: { detached: [
  { id: 'c', title: 'Centre', formaCentre: true, position: { x: 0, y: 0 }, children: { attached: [{ id: 'p', title: 'P' }, { id: 'q', title: 'Q', children: { attached: [{ id: 'q1', title: 'Q1' }] } }] } },
] } } } as unknown as RawSheet;

const j = joinDoors({ path: 'M.forma', sheet: master }, () => ({ path: 'RA.forma', sheet: page }));
assert.deepEqual(attached(findTopic(j.sheet.rootTopic, 'd')!).map((t) => t.id), ['p', 'q'], 'the page\'s first level hangs under the door');
assert.deepEqual(j.hung.get('p'), { path: 'RA.forma', parent: 'c', list: 'attached' }, 'and where it sits on the page is known');

/** The steps of [edit] made on a copy of the joined read. */
const split = (edit: (root: RawTopic) => void) => {
  const before = thaw(j.sheet), after = thaw(j.sheet);
  edit(after.rootTopic);
  return splitChanges(diffNodes(before.rootTopic, after.rootTopic), j);
};
const t = (root: RawTopic, id: string): RawTopic => findTopic(root, id)!;

// Q1 taken out of Q to beside Q: under the page's central Node, right after Q; fields go to RA; the master map has nothing.
{
  const s = split((root) => {
    t(root, 'q').children = {};
    t(root, 'd').children!.attached!.push(t(thaw(j.sheet).rootTopic, 'q1'));
    t(root, 'p').title = 'P!';
  });
  assert.ok('files' in s);
  assert.deepEqual([...s.files.keys()], ['RA.forma']);
  const ra = thaw(page.rootTopic);
  assert.equal(applySteps(ra, s.files.get('RA.forma')!), true);
  assert.deepEqual(attached(t(ra, 'c')).map((k) => k.id), ['p', 'q', 'q1']);
  assert.equal(t(ra, 'p').title, 'P!');
  assert.deepEqual(attached(t(ra, 'q')), []);
}

// X (master) under P (RA): refused, as moving between files; P and Q swapped under the door: refused, as no place to write.
{
  const s = split((root) => {
    const x = t(root, 'x');
    t(root, 'm').children!.attached = [t(root, 'd')];
    t(root, 'p').children = { attached: [x] };
  });
  assert.ok('cross' in s && s.why === 'files' && s.cross.includes('x'), JSON.stringify(s));
  const o = split((root) => { t(root, 'd').children!.attached!.reverse(); });
  assert.ok('cross' in o && o.why === 'place', JSON.stringify(o));
}

// A file's steps are all made or none: a list that is not what it was stops them all.
{
  const ra = thaw(page.rootTopic);
  const before = JSON.stringify(ra);
  assert.equal(applySteps(ra, [
    { do: 'fields', id: 'p', from: { id: 'p', title: 'P' }, to: { id: 'p', title: 'P2' }, strict: false },
    { do: 'list', id: 'q', list: 'attached', from: [], to: [] },
  ]), false);
  assert.equal(JSON.stringify(ra), before, 'nothing changed');
  // A step that would leave a Node in two places is refused too.
  assert.equal(applySteps(ra, [{ do: 'list', id: 'p', list: 'attached', from: [], to: ['q1'] }]), false);
  assert.equal(JSON.stringify(ra), before);
}

// Undo of a file's own change: back only while what it changed is as the change left it.
{
  const ra = thaw(page.rootTopic), was = thaw(ra);
  t(ra, 'p').formaTask = { status: 'done' };
  t(ra, 'q').children = {};
  t(ra, 'c').children!.attached!.push({ id: 'q1', title: 'Q1' });
  const changes = diffNodes(was, ra);
  const now = thaw(ra);
  assert.equal(applySteps(now, undoSteps(changes)), true);
  assert.deepEqual(now, was, 'all back');
  t(ra, 'p').title = 'Changed since';
  assert.equal(applySteps(ra, undoSteps(changes)), false, 'P changed since: nothing undone');
}

// A Node made under a card that lives behind the door is made in that file.
{
  const s = split((root) => { t(root, 'p').children = { attached: [{ id: 'n', title: 'New' }] }; });
  assert.ok('files' in s);
  const ra = thaw(page.rootTopic);
  assert.equal(applySteps(ra, s.files.get('RA.forma')!), true);
  assert.deepEqual(attached(t(ra, 'p')).map((k) => k.title), ['New']);
}

console.log('doorpatch: ok');
