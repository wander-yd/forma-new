// A summary among the other Nodes (docs/design/boundary-summary.md §6, B3): found by search, listed in the outline, linked to,
// its pictures and tags counted; in sight with what it is about (one branch shown, Hide Done); dropped on, selected.
// The names of boundaries are found too. What it is in the file: src/summary.test.ts.
import assert from 'node:assert/strict';
import { type RawTopic, findTopic, summariesOf } from './xmind';
import { entriesAt, entriesIn } from './search/entries';
import { ancestorsOf, outlineRows, pruneFolds, showRow } from './outline/rows';
import { placesIn } from './note/linkindex';
import { refsIn } from './note/backlinks';
import { attachmentsIn } from './attach/inuse';
import { allTags, setTags } from './tags';
import { addSummaries, inReading } from './spans';
import { inFocus, focusView } from './space/focus';
import { hideView } from './space/hide';
import { SpaceDisplay } from './space/display';
import { setStatus } from './board/model';
import { layoutTree } from './layout';
import { frameSpecs } from './treeframes';
import { dropTarget, subtreeIds } from './drop';
import { selectSameLevel, selectSubtopics } from './selection';
import { branchInView } from './space/tabname';

const node = (id: string, ...kids: RawTopic[]): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}) });
/** a (a1 a2 a3), b, c; s is about a and b with s1 under it, u about a1 and a2 inside a. */
function map(): RawTopic {
  const a = node('a', node('a1'), node('a2'), node('a3'));
  a.summaries = [{ id: 'gu', range: '(0,1)', topicId: 'u' }];
  a.children!.summary = [node('u')];
  const root = { ...node('r', a, node('b'), node('c')), structureClass: 'org.xmind.ui.logic.right' } as RawTopic;
  root.summaries = [{ id: 'gs', range: '(0,1)', topicId: 's' }];
  root.children!.summary = [node('s', node('s1'))];
  root.boundaries = [{ id: 'f', range: '(1,2)', title: 'Next  steps' }, { id: 'g', range: '(0,0)' }];
  return root;
}
const measure = (): { w: number; h: number } => ({ w: 50, h: 20 });
const lay = (root: RawTopic, shown = root, skip: string | null = null) => layoutTree(shown, measure, undefined, undefined, undefined, frameSpecs(root, () => 10, null, skip));
const drawn = (root: RawTopic, shown = root, skip: string | null = null): string => lay(root, shown, skip).map((b) => b.id).sort().join(' ');

// ---- read right after the last Node each is about, the nearer one first; one about nothing is not read
{
  const root = map();
  assert.deepEqual(inReading(root).map((t) => t.id), ['a', 'b', 's', 'c']);
  addSummaries(root, ['b'], 'inner', () => 'i' + Math.random());
  summariesOf(root).push(node('stray'));
  assert.deepEqual(inReading(root).map((t) => t.title), ['a', 'b', 'inner', 's', 'c']);
  assert.deepEqual(entriesIn(map()).map((e) => [e.title, e.id, e.trail, e.status]), [
    ['r', 'r', '', null], ['a', 'a', 'r', 'backlog'], ['a1', 'a1', 'r › a', 'backlog'], ['a2', 'a2', 'r › a', 'backlog'], ['u', 'u', 'r › a', null], ['a3', 'a3', 'r › a', 'backlog'],
    ['b', 'b', 'r', 'backlog'], ['Next  steps', 'b', 'r', null], ['s', 's', 'r', null], ['s1', 's1', 'r › s', null], ['c', 'c', 'r', 'backlog'],
  ], 'a boundary by its name, at its first Node; a summary is no task');
  assert.equal(entriesAt(map()).find((e) => e.id === 's1')!.depth, 2);
}

// ---- the outline
{
  const root = map(), rows = outlineRows(root, { a: true, s: true }, '');
  assert.deepEqual(rows.map((r) => `${r.depth}${r.id}`), ['0r', '1a', '2a1', '2a2', '2u', '2a3', '1b', '1s', '2s1', '1c']);
  const colour = (id: string): number => rows.find((r) => r.id === id)!.branch;
  assert.deepEqual([colour('s'), colour('s1'), colour('u')], [colour('b'), colour('b'), colour('a')]);
  assert.deepEqual(outlineRows(root, {}, 's1').map((r) => r.id), ['r', 's', 's1']);
  assert.deepEqual([ancestorsOf(root, 's1'), showRow(root, { s: false }, 's1'), pruneFolds(root, { s: true, gone: true })], [['r', 's'], {}, { s: true }]);
}

// ---- links to it and in it, its pictures, its tags
{
  const root = map(), s1 = findTopic(root, 's1')!;
  s1.title = 'see [[#^u|u]] ![[pic.png]]';
  setTags(s1, ['deep']);
  assert.ok(placesIn(root).some((p) => p.id === 's' && p.trail === 'r'));
  assert.deepEqual(refsIn(root).map((r) => [r.from, r.id, r.trail]), [['s1', 'u', 'r › s']]);
  assert.deepEqual([attachmentsIn([root]), allTags(root).map((t) => t.name)], [['pic.png'], ['deep']], 'a picture in a summary is in use');
}

// ---- one branch shown: in sight with what it is about, not when that is the branch
{
  const root = map(), sees = (focus: string, id: string): boolean => inFocus(root, focus, id);
  for (const focus of ['a', 'b', 'c', 'a1', 'a3']) {
    const shown = drawn(root, focusView(root, focus)!, focus).split(' ');
    for (const id of ['s', 's1', 'u']) assert.equal(sees(focus, id), shown.includes(id), `${id} with ${focus} shown: ${shown}`);
  }
  assert.deepEqual([sees('a', 'u'), sees('a', 's'), sees('a1', 's1'), sees('a1', 'u')], [true, false, true, false]);
}

// ---- Hide Done: gone with the last Node it is about; chosen, the first of them shows
{
  const root = map(), HIDE = { hideDone: true, filter: {} };
  const done = (...ids: string[]): void => ids.forEach((id) => setStatus(findTopic(root, id)!, 'done', '2026-12-24'));
  done('a1');
  const see = (keep: string[] = []): { ids: string; hidden: number; away: string; forced: string } => {
    const h = hideView(root, root, HIDE, { keep: new Set(keep) });
    return { ids: drawn(root, h.tree), hidden: h.hidden.size, away: [...h.away].join(' '), forced: [...h.forced].join(' ') };
  };
  assert.deepEqual(see(), { ids: 'a a2 a3 b c r s s1 u', hidden: 1, away: '', forced: '' });
  done('a2', 'a3', 'b');
  assert.deepEqual(see(), { ids: 'c r', hidden: 5, away: 's s1 u', forced: '' }, 'the summaries are not counted');
  assert.deepEqual(see(['s1']), { ids: 'a c r s s1', hidden: 4, away: 'u', forced: 'a s s1' });
  assert.deepEqual(see(['u']).ids, 'a a1 c r s s1 u');
  // Chosen while another Node it is about is in sight: nothing comes back.
  setStatus(findTopic(root, 'b')!, 'backlog', '2026-12-24');
  assert.deepEqual([see(['s']).ids, see().ids], ['b c r s s1', 'b c r s s1']);
  setStatus(findTopic(root, 'b')!, 'done', '2026-12-24');
  // The tab: a jump to one out of sight shows it, and choosing it asks for a layout.
  const d = new SpaceDisplay();
  d.set(HIDE);
  d.hide(root, root, []);
  assert.notEqual(d.key(['s']), d.key([]));
  assert.ok(d.reveal('s'));
  assert.ok(drawn(root, d.hide(root, root, [])!.tree).includes('s1'));
}

// ---- drops: on it is under it, last; past it with none under it; never on one that goes along
{
  const root = map(), boxes = lay(root), at = (id: string) => boxes.find((b) => b.id === id)!;
  const drop = (dragged: string, id: string, dx: number): string => { const b = at(id), d = dropTarget(root, boxes, dragged, b.x + dx, b.y + b.h / 2); return d?.kind === 'into' ? `${d.parentId} ${d.slot}` : String(d?.kind); };
  assert.deepEqual([drop('c', 's', 5), drop('c', 's', 45), drop('c', 'u', 5), drop('c', 'u', 60)], ['s 1', 's 1', 'u 0', 'u 0']);
  assert.deepEqual([...subtreeIds(boxes, 'a')].sort(), ['a', 'a1', 'a2', 'a3', 'u']);
  assert.notEqual(drop('a', 'u', 5), 'u 0', 'it goes along with a');
  const s = at('s'), into = (ids: string[]): string => { const d = dropTarget(root, boxes, ids, s.x + 5, s.y + s.h / 2); return d?.kind === 'into' ? d.parentId : String(d?.kind); };
  assert.deepEqual([into(['a']), into(['a', 'b'])], ['s', 'float'], 'with all it is about it goes along; one of them can go under it');
  assert.deepEqual([selectSubtopics(boxes, ['a']).sort(), selectSameLevel(boxes, ['a']), selectSameLevel(boxes, ['s']).sort()], [['a1', 'a2', 'a3', 'u'], ['a', 'b', 'c'], ['s', 'u']]);
  const s1 = at('s1');
  assert.equal(branchInView(boxes, { x: s1.x, y: s1.y, w: s1.w, h: s1.h })?.id, 'a', 'the tab is named by the first branch it is about');
}
console.log('ok - summaries: found, listed, in sight with their Nodes, dropped on');
