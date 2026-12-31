// What "#word" in quick capture finds in Forma already (src/capturefound.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from './xmind';
import { branchList } from './branchpick';
import { entriesIn } from './search/entries';
import { setStatus } from './board/model';
import { OPEN_MAX, UNDER_MAX, foundFor } from './capturefound';

const node = (id: string, title: string, ...kids: RawTopic[]): RawTopic => ({ id, title, ...(kids.length ? { children: { attached: kids } } : {}) });

const life = node('root', 'Life',
  node('h', 'Health', node('mh', 'Mental health', node('walk', 'Walk daily')), node('milk', 'Buy milk')),
  node('w', 'Work', node('hw', 'Homework', node('essay', 'Essay'))),
  node('e', 'Errands'),
);
const items = branchList(life, []);
const trip = node('t', 'Trip', node('pack', 'Pack', node('m2', 'Oat milk')));
const files = [{ path: 'Trip.forma', entries: entriesIn(trip) }, { path: 'Life.forma', entries: entriesIn(life) }];
const found = (q: string, f = files) => foundFor(q, items, f, [], 'Life.forma');
const said = (q: string, f = files): string[] => found(q, f).map((x) => (x.kind === 'under' ? `under ${x.item.id}` : `open ${x.path}#${x.id}`));

// Branches at any depth are offered to put the capture under, as "#project" does in Todoist.
assert.deepEqual(said('mental'), ['under mh']);
// A main branch is one even with nothing in it.
assert.deepEqual(said('errand'), ['under e']);
// What is in no branch list (a task with nothing under it) is offered to open instead: it is there already.
assert.deepEqual(said('walk'), ['open Life.forma#walk']);
// Across every file, the master map's first; a Node is listed once.
assert.deepEqual(said('milk'), ['open Life.forma#milk', 'open Trip.forma#m2']);
// Only its own words count: the branch's name above a Node does not list it.
assert.deepEqual(said('health'), ['under h', 'under mh']);
// Case does not matter; a letter that is nowhere finds nothing; nothing typed finds nothing.
assert.deepEqual(said('WALK'), ['open Life.forma#walk']);
assert.deepEqual(said('zzz'), []);
assert.deepEqual(said(''), []);

// The words of a Node's note are found too, with where it is and that it is done.
{
  const call: RawTopic = { id: 'x', title: 'Call', notes: { plain: { content: 'the plumber' } } };
  setStatus(call, 'done', '2026-12-31');
  const noted = node('root', 'Life', node('a', 'A', call));
  const hit = foundFor('plumber', branchList(noted, []), [{ path: 'folder/Life.forma', entries: entriesIn(noted) }], [], 'folder/Life.forma');
  assert.deepEqual(hit, [{ kind: 'open', path: 'folder/Life.forma', id: 'x', title: 'Call', detail: 'Life › A · Done' }]);
}

// A Node of another file says which file, once when its central Node has the file's name.
{
  const [hit] = foundFor('oat', items, files, [], 'Life.forma');
  assert.deepEqual(hit.kind === 'open' && hit.detail, 'Trip › Pack');
}

// Tags are not words: "#waiting" being typed as a tag must not list every Node tagged so.
{
  const tagged = node('root', 'Life', node('a', 'A', { id: 'x', title: 'Call', labels: ['waiting'] }));
  assert.deepEqual(foundFor('waiting', branchList(tagged, []), [{ path: 'Life.forma', entries: entriesIn(tagged) }], [], 'Life.forma'), []);
}

// A sync conflict copy of a file is not another file.
{
  const copy = 'Life.sync-conflict-20261230-070932-ABCDEFG.forma';
  assert.deepEqual(said('walk', [{ path: copy, entries: entriesIn(life) }]), []);
}

// A short list: a few branches, then a few of what is there.
{
  const many = node('root', 'Life', ...Array.from({ length: 9 }, (_, i) => node(`b${i}`, `Box ${i}`, node(`c${i}`, `box task ${i}`))));
  const hits = foundFor('box', branchList(many, []), [{ path: 'Life.forma', entries: entriesIn(many) }], [], 'Life.forma');
  assert.equal(hits.filter((h) => h.kind === 'under').length, UNDER_MAX);
  assert.equal(hits.filter((h) => h.kind === 'open').length, OPEN_MAX);
}

// (review of the pull request)
// On a page, a main branch is what stands on it, empty or not; a Node on the second level is a task.
{
  const page: RawTopic = { id: 'p', title: 'Home', formaPage: { created: '' }, children: { detached: [node('e', 'Errands'), node('c', 'Chores', node('m', 'Milk'))] } };
  const onPage = branchList(page, []);
  const at = [{ path: 'Home.forma', entries: entriesIn(page) }];
  const kinds = (q: string): string[] => foundFor(q, onPage, at, [], 'Home.forma').map((x) => x.kind);
  assert.deepEqual(kinds('errands'), ['under']);
  assert.deepEqual(kinds('milk'), ['open']);
}

// The first Node of a named Boundary is listed once, and keeps its "Done".
{
  const call: RawTopic = { id: 'x', title: 'Trip plan' };
  setStatus(call, 'done', '2026-12-31');
  const root: RawTopic = { ...node('root', 'Life', node('a', 'A', call)) };
  const entries = entriesIn(root);
  const twice = [...entries, { ...entries.find((e) => e.id === 'x')!, title: 'Trip', status: null }];
  const hits = foundFor('trip', branchList(root, []), [{ path: 'Life.forma', entries: twice }], [], 'Life.forma');
  assert.deepEqual(hits.map((h) => h.kind === 'open' && [h.id, h.detail]), [['x', 'Life › A · Done']]);
}

// A Node that is only its tags has no words: the tag being typed does not list it.
{
  const tagged = node('root', 'Life', node('a', 'A', { id: 'x', title: '', labels: ['waiting'] }));
  assert.deepEqual(foundFor('waiting', branchList(tagged, []), [{ path: 'Life.forma', entries: entriesIn(tagged) }], [], 'Life.forma'), []);
}

// A branch beyond the ones listed is still no task to open.
{
  const five = node('root', 'Life', ...Array.from({ length: 5 }, (_, i) => node(`b${i}`, `Box ${i}`)));
  const hits = foundFor('box', branchList(five, []), [{ path: 'Life.forma', entries: entriesIn(five) }], [], 'Life.forma');
  assert.deepEqual(hits.map((h) => h.kind), ['under', 'under', 'under']);
}
