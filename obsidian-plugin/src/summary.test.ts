// Summaries: a bracket about neighbouring Nodes with a Node of its own (docs/design/boundary-summary.md §4, B3): making,
// changing and undoing them, and that they are no task. Where they are drawn is tested below too; what a mouse does in
// src/space/boundaries.test.ts and smoke/boundaries.mjs.
import assert from 'node:assert/strict';
import { type RawSheet, type RawTopic, type XmindDoc, attached, findTopic, inSummary, indexTopics, summariesOf } from './xmind';
import { type Direction, addChild, addSibling, deleteTopics, floatTopics, moveTopic, moveTopics, navigate, parentOf } from './edit';
import { addBoundaries, addSummaries, boundTo, roundsOf, settleSpans, spansOf } from './spans';
import { canMarkReference, takesLink, takesPriority, takesStatus, takesTags } from './viewmenu';
import { takesWhen } from './whenmarks';
import { canPin } from './sprint/model';
import { canBeBoard, isReference, underReference } from './board/model';
import { canTurnIntoGantt } from './gantt/open';
import { canAddView } from './board/branchview';
import { canBeDoor } from './door';
import { canTurnIntoMap, canTurnIntoNote } from './note';
import { copyTopics, cut, duplicate, paste, pasteFloating } from './paste';
import { ViewHost } from './viewhost';

const node = (id: string, ...kids: RawTopic[]): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}) });
let n = 0;
const fresh = (): string => `n${++n}`;
/** p has a b c d e and a summary s (with s1 under it) about b c; q beside it. */
function map(): RawTopic {
  const p = node('p', node('a'), node('b', node('b1')), node('c'), node('d'), node('e'));
  p.summaries = [{ id: 'g', range: '(1,2)', topicId: 's' }];
  p.children!.summary = [node('s', node('s1'))];
  return node('r', p, node('q'));
}
const at = (root: RawTopic, id: string): RawTopic => findTopic(root, id)!;
const kids = (root: RawTopic, id: string): string => attached(at(root, id)).map((t) => t.id).join(' ');
/** What each summary under [root] is about: "s: b c". */
const about = (root: RawTopic): string[] => roundsOf(root).filter((b) => b.topic).map((b) => `${b.topic!.id}: ${b.ids.join(' ')}`);
/** [edit] on a map as the app does it: settled with the map from before it. */
function edited(edit: (root: RawTopic) => unknown, root = map()): RawTopic {
  const before = structuredClone(root);
  edit(root);
  settleSpans(root, before);
  return root;
}

// ---- found, and where it hangs
{
  const root = map(), index = indexTopics(root);
  assert.equal(findTopic(root, 's1')?.title, 's1');
  assert.deepEqual([parentOf(root, 's')?.parent.id, parentOf(root, 's')?.list, parentOf(root, 's1')?.list], ['p', 'summary', 'attached']);
  assert.deepEqual([index.parents.get('s')?.list, index.topics.get('s1')?.id], ['summary', 's1']);
  for (const id of ['s', 's1', 'b', 'b1']) assert.equal(inSummary(root, id), inSummary(root, id, index), id);
  assert.deepEqual(['s', 's1', 'b', 'p'].map((id) => inSummary(root, id)), [true, true, false, false]);
}

// ---- made: one per stretch of neighbours; the same stretch again gives the one that is there; beside a boundary
{
  const root = node('r', node('a'), node('b'), node('c'), node('d'), node('e'));
  const made = addSummaries(root, ['a', 'b', 'd'], 'Summary', fresh);
  assert.deepEqual(about(root), [`${made[0]}: a b`, `${made[1]}: d`]);
  assert.deepEqual([at(root, made[0]).title, (root.summaries as { range: string }[])[0].range], ['Summary', '(0,1)']);
  addBoundaries(root, ['a', 'b'], fresh);
  assert.deepEqual(addSummaries(root, ['b', 'a'], 'Summary', fresh), [made[0]]);
  assert.equal(summariesOf(root).length, 2);
  assert.deepEqual(addSummaries(root, ['r'], 'Summary', fresh), []);
  // Under a summary's Node are ordinary Nodes: they can have one too. The Node itself cannot.
  const x = addChild(root, made[0])!;
  assert.equal(addSummaries(root, [x], 'Summary', fresh).length, 1);
  assert.deepEqual(addSummaries(root, [made[1]], 'Summary', fresh), []);
}

// ---- its range
{
  const root = map();
  assert.equal(boundTo(root, 'g', 'to', 'd'), true);
  assert.equal(boundTo(root, 'g', 'from', 'c'), true);
  assert.deepEqual(about(root), ['s: c d']);
}

// ---- Tab and Enter: under it (nothing is beside a summary)
{
  const root = map();
  const a = addChild(root, 's')!, b = addSibling(root, 's')!;
  assert.equal(kids(root, 's'), `s1 ${a} ${b}`);
  assert.equal(summariesOf(at(root, 'p')).length, 1);
}

// ---- deleted, cut, dragged or floated away: the bracket goes, and nothing empty is left in the file
{
  const gone = (root: RawTopic): void => {
    assert.deepEqual([at(root, 'p').summaries, at(root, 'p').children!.summary], [undefined, undefined]);
  };
  let next: string | null = null;
  gone(edited((root) => { next = deleteTopics(root, ['s']); }));
  assert.equal(next, 'b', 'the first Node it was about');
  gone(edited((root) => cut({ id: 'x', rootTopic: root }, ['s'])));
  const moved = edited((root) => moveTopics(root, ['s'], 'q', 0));
  gone(moved);
  assert.deepEqual([kids(moved, 'q'), kids(moved, 's'), kids(moved, 'p')], ['s', 's1', 'a b c d e']);
  const beside = edited((root) => moveTopics(root, ['s'], 'p', 5));
  gone(beside);
  assert.equal(kids(beside, 'p'), 'a b c d e s');
  gone(edited((root) => moveTopic(root, 's', 'b', 0)));
  const free = edited((root) => floatTopics(root, ['s'], [{ x: 9, y: 9 }]));
  gone(free);
  assert.equal(parentOf(free, 's')?.list, 'detached');
  const mixed = edited((root) => moveTopics(root, ['a', 's'], 'p', 0));
  gone(mixed);
  assert.equal(kids(mixed, 'p'), 'a s b c d e');
}

// ---- all it is about goes: with them, or its words stay as a plain Node
{
  const along = edited((root) => moveTopics(root, ['b', 'c'], 'q', 0));
  assert.deepEqual([about(along), kids(along, 'q')], [['s: b c'], 'b c']);
  assert.equal(parentOf(along, 's')?.parent.id, 'q');
  // A box drawn round all of it selects its Node too: it stays a summary.
  const all = edited((root) => moveTopics(root, ['b', 'c', 's'], 'q', 0));
  assert.deepEqual([about(all), kids(all, 'q')], [['s: b c'], 'b c']);
  assert.equal(moveTopics(map(), ['b', 'c', 's'], 's1', 0), null, 'not into itself');
  const words = edited((root) => deleteTopics(root, ['b', 'c']));
  assert.deepEqual([about(words), kids(words, 'p')], [[], 'a s d e']);
  const none = edited((root) => deleteTopics(root, ['b', 'c', 's']));
  assert.deepEqual([about(none), kids(none, 'p')], [[], 'a d e']);
}

// ---- a copy of it is a plain Node after what it is about
{
  const sheet: RawSheet = { id: 'x', rootTopic: map() };
  const [copy] = duplicate(sheet, ['s']);
  assert.equal(kids(sheet.rootTopic, 'p'), `a b c ${copy} d e`);
  assert.deepEqual(about(sheet.rootTopic), ['s: b c']);
}

// ---- the arrow keys
{
  const go = (id: string, dir: Direction, side: 1 | -1 = 1): string => navigate(map(), id, dir, () => side);
  assert.deepEqual([go('c', 'right'), go('b1', 'right'), go('b', 'right'), go('d', 'right')], ['s', 's', 'b1', 'd']);
  assert.deepEqual([go('s', 'left'), go('s', 'right'), go('s', 'up'), go('s1', 'left')], ['b', 's1', 's', 's']);
  assert.deepEqual([go('c', 'left', -1), go('s', 'right', -1), go('s', 'left', -1)], ['s', 'b', 's1'], 'growing left');
}

// ---- no task, and nothing a task has; words, tags, links and Nodes under it are fine
{
  const root = map(), index = indexTopics(root);
  at(root, 's').notes = { plain: { content: 'more' } };
  for (const id of ['s', 's1']) {
    const t = at(root, id);
    for (const [name, can] of Object.entries({
      status: takesStatus(root, t), 'status by index': takesStatus(root, t, index), reference: canMarkReference(root, t), priority: takesPriority(root, t), 'priority by index': takesPriority(root, t, index),
      when: takesWhen(root, t), sprint: canPin(root, t), board: canBeBoard(root, t), gantt: canTurnIntoGantt(root, t), view: canAddView(root, id), door: canBeDoor(root, id),
      map: canTurnIntoMap(root, id), note: canTurnIntoNote(root, id),
    })) assert.equal(can, false, `${id}: ${name}`);
    assert.equal(underReference(root, id), true);
    assert.deepEqual([takesTags(root, t), takesLink(root, t)], [true, true], id);
  }
  const b = at(root, 'b');
  assert.ok(takesStatus(root, b) && takesPriority(root, b) && canBeBoard(root, b), 'what it is about still is');
}

// ---- in the app: one undo step each, the words typed straight away
{
  const doc: XmindDoc = { entries: {}, sheets: [{ id: 'x', rootTopic: map() }] };
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false, notice: () => {},
    plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }),
  });
  host.open(doc);
  const root = (): RawTopic => host.doc!.sheets[0].rootTopic;
  host.change(() => moveTopics(root(), ['s'], 'q', 0));
  assert.deepEqual(about(root()), []);
  host.undo();
  assert.deepEqual([about(root()), spansOf(at(root(), 'p')).length], [['s: b c'], 1]);
}
// ---- copied or cut with all it is about, it is their summary where they are pasted; without one of them a plain Node
for (const take of [cut, copyTopics]) {
  const root = map(), sheet: RawSheet = { id: 'x', rootTopic: root };
  const clip = take(sheet, ['b', 'c', 's']);
  settleSpans(root);
  const put = attached(at(root, 'q')), made = paste(sheet, ['q'], clip);
  settleSpans(root);
  assert.equal(put.length, 0);
  const q = at(root, 'q'), [s] = spansOf(q);
  assert.deepEqual([attached(q).map((t) => t.title), s.ids, s.topic?.title, attached(s.topic!).map((t) => t.title)], [['b', 'c'], attached(q).map((t) => t.id), 's', ['s1']]);
  assert.equal(made.length, 3);
  assert.equal(underReference(root, s.topic!.id), true, 'still no task');
  assert.deepEqual(about(root).length, take === cut ? 1 : 2, 'the one it was copied from stays, cut it goes');
  const free = pasteFloating(sheet, clip, { x: 0, y: 0 });
  assert.deepEqual(free.map((id) => isReference(at(root, id))), [false, false, true], 'on empty space: its words, as no task');
  const some = copyTopics({ id: 'x', rootTopic: map() }, ['b', 's']);
  assert.equal(some.sums, undefined);
}

console.log('ok - summaries: made, changed, taken away, no task');
