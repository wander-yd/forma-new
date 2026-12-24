// Merging two changed versions of a map (docs/design/file-sync.md §7, N5b): one test per row of the rule table.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { attached, findTopic, type RawTopic, type XmindDoc } from '../xmind';
import { mergeMaps } from './merge';

/** A map: Life with A (A1, A2) and B, and a floating note N. */
function life(): XmindDoc {
  return {
    entries: {},
    sheets: [{
      id: 's', title: 'Sheet 1', formaSprints: [{ id: 'sp1', name: 'Sprint 1' }],
      rootTopic: {
        id: 'root', title: 'Life',
        children: {
          attached: [
            { id: 'a', title: 'A', children: { attached: [{ id: 'a1', title: 'A1' }, { id: 'a2', title: 'A2' }] } },
            { id: 'b', title: 'B' },
          ],
          detached: [{ id: 'n', title: 'N', position: { x: 0, y: 200 } }],
        },
      },
    }],
  };
}

const copy = (d: XmindDoc): XmindDoc => ({ entries: { ...d.entries }, sheets: JSON.parse(JSON.stringify(d.sheets)) });
const root = (d: XmindDoc): RawTopic => d.sheets[0].rootTopic;
const t = (d: XmindDoc, id: string): RawTopic => findTopic(root(d), id)!;
/** The map as one line: Life(A(A1,A2),B) [N]. */
function tree(d: XmindDoc): string {
  const name = (x: RawTopic): string => {
    const kids = attached(x);
    return kids.length ? `${x.title}(${kids.map(name).join(',')})` : String(x.title);
  };
  return name(root(d)) + ((root(d).children?.detached ?? []) as RawTopic[]).map((x) => ` [${name(x)}]`).join('');
}
function edit(f: (d: XmindDoc) => void): XmindDoc { const d = copy(life()); f(d); return d; }
const drop = (parent: RawTopic, id: string): void => { parent.children!.attached = attached(parent).filter((x) => x.id !== id); };

const base = life();

// Only one side changed a field: that side's value.
{
  const mine = edit((d) => { t(d, 'a').title = 'A mine'; });
  const theirs = edit((d) => { t(d, 'b').title = 'B theirs'; });
  const r = mergeMaps(base, mine, theirs, 'theirs');
  assert.equal(tree(r.doc), 'Life(A mine(A1,A2),B theirs) [N]');
  assert.deepEqual(r.clashes, [], 'one side each: no clash');
}

// Both changed the same field the same way: that value, no clash.
{
  const mine = edit((d) => { t(d, 'a').title = 'Same'; });
  const theirs = edit((d) => { t(d, 'a').title = 'Same'; });
  const r = mergeMaps(base, mine, theirs, 'mine');
  assert.equal(t(r.doc, 'a').title, 'Same');
  assert.deepEqual(r.clashes, []);
}

// Both changed the same field differently: the later side's value, and a clash naming the Node.
{
  const mine = edit((d) => { t(d, 'a').title = 'A mine'; t(d, 'b').title = 'B mine'; });
  const theirs = edit((d) => { t(d, 'a').title = 'A theirs'; });
  let r = mergeMaps(base, mine, theirs, 'theirs');
  assert.equal(t(r.doc, 'a').title, 'A theirs', 'the later side wins');
  assert.equal(t(r.doc, 'b').title, 'B mine', 'the other side\'s change elsewhere stays');
  assert.deepEqual(r.clashes, [{ id: 'a', title: 'A theirs', what: 'title' }]);
  r = mergeMaps(base, mine, theirs, 'mine');
  assert.equal(t(r.doc, 'a').title, 'A mine');
}

// Every field of a Node counts on its own (status on one side, title on the other: both kept).
{
  const mine = edit((d) => { t(d, 'a1').formaTask = { status: 'done' }; });
  const theirs = edit((d) => { t(d, 'a1').title = 'A1 renamed'; });
  const r = mergeMaps(base, mine, theirs, 'theirs');
  assert.deepEqual([t(r.doc, 'a1').title, t(r.doc, 'a1').formaTask], ['A1 renamed', { status: 'done' }]);
  assert.deepEqual(r.clashes, []);
}

// New Nodes on either side are added, where they were put.
{
  const mine = edit((d) => { t(d, 'a').children!.attached!.push({ id: 'a3', title: 'A3 mine' }); });
  const theirs = edit((d) => { (root(d).children!.attached as RawTopic[]).push({ id: 'c', title: 'C theirs' }); });
  const r = mergeMaps(base, mine, theirs, 'theirs');
  assert.equal(tree(r.doc), 'Life(A(A1,A2,A3 mine),B,C theirs) [N]');
}

// Two Nodes added after the same Node on both sides: both stay, in the order each side had them.
{
  const mine = edit((d) => { t(d, 'a').children!.attached!.splice(1, 0, { id: 'm', title: 'M' }); });
  const theirs = edit((d) => { t(d, 'a').children!.attached!.splice(1, 0, { id: 'x', title: 'X' }); });
  const r = mergeMaps(base, mine, theirs, 'theirs');
  assert.equal(tree(r.doc), 'Life(A(A1,X,M,A2),B) [N]');
}

// Deleted on one side and not touched on the other: deleted.
{
  const mine = edit((d) => { drop(t(d, 'a'), 'a2'); });
  const theirs = edit((d) => { t(d, 'b').title = 'B theirs'; });
  const r = mergeMaps(base, mine, theirs, 'theirs');
  assert.equal(tree(r.doc), 'Life(A(A1),B theirs) [N]');
  assert.deepEqual(r.clashes, []);
}

// Deleted on one side, changed on the other: not deleted (nothing is lost), a clash.
{
  const mine = edit((d) => { drop(root(d), 'b'); });
  const theirs = edit((d) => { t(d, 'b').title = 'B kept'; });
  const r = mergeMaps(base, mine, theirs, 'mine');
  assert.equal(tree(r.doc), 'Life(A(A1,A2),B kept) [N]');
  assert.deepEqual(r.clashes, [{ id: 'b', title: 'B kept', what: 'deleted' }]);
}

// Deleted on one side, something added under it on the other: kept with what was added.
{
  const mine = edit((d) => { drop(root(d), 'a'); });
  const theirs = edit((d) => { t(d, 'a1').children = { attached: [{ id: 'new', title: 'New under A1' }] }; });
  const r = mergeMaps(base, mine, theirs, 'mine');
  assert.equal(tree(r.doc), 'Life(A(A1(New under A1),A2),B) [N]');
  assert.ok(r.clashes.some((c) => c.id === 'a' && c.what === 'deleted'));
}

// Moved on one side, edited on the other: both.
{
  const mine = edit((d) => { const a2 = t(d, 'a2'); drop(t(d, 'a'), 'a2'); t(d, 'b').children = { attached: [a2] }; });
  const theirs = edit((d) => { t(d, 'a2').title = 'A2 edited'; });
  const r = mergeMaps(base, mine, theirs, 'theirs');
  assert.equal(tree(r.doc), 'Life(A(A1),B(A2 edited)) [N]');
  assert.deepEqual(r.clashes, []);
}

// Moved to different places on both sides: the later side's place, a clash.
{
  const mine = edit((d) => { const a2 = t(d, 'a2'); drop(t(d, 'a'), 'a2'); t(d, 'b').children = { attached: [a2] }; });
  const theirs = edit((d) => { const a2 = t(d, 'a2'); drop(t(d, 'a'), 'a2'); root(d).children!.attached!.push(a2); });
  const r = mergeMaps(base, mine, theirs, 'theirs');
  assert.equal(tree(r.doc), 'Life(A(A1),B,A2) [N]');
  assert.deepEqual(r.clashes, [{ id: 'a2', title: 'A2', what: 'place' }]);
}

// Moves that would make a loop (A under B on one side, B under A on the other): the later side's places, a clash.
{
  const mine = edit((d) => { const a = t(d, 'a'); drop(root(d), 'a'); t(d, 'b').children = { attached: [a] }; });
  const theirs = edit((d) => { const b = t(d, 'b'); drop(root(d), 'b'); t(d, 'a').children!.attached!.push(b); });
  const r = mergeMaps(base, mine, theirs, 'theirs');
  assert.equal(tree(r.doc), 'Life(A(A1,A2,B)) [N]');
  assert.ok(r.clashes.length > 0);
}

// Reordered on one side only: that order, with a Node added on the other side kept.
{
  const mine = edit((d) => { t(d, 'a').children!.attached!.reverse(); });
  const theirs = edit((d) => { t(d, 'a').children!.attached!.push({ id: 'a3', title: 'A3' }); });
  const r = mergeMaps(base, mine, theirs, 'theirs');
  assert.equal(tree(r.doc), 'Life(A(A2,A1,A3),B) [N]');
}

// A floating Node moved on one side (position), retitled on the other.
{
  const mine = edit((d) => { t(d, 'n').position = { x: 50, y: 50 }; });
  const theirs = edit((d) => { t(d, 'n').title = 'N2'; });
  const r = mergeMaps(base, mine, theirs, 'theirs');
  assert.deepEqual([t(r.doc, 'n').title, t(r.doc, 'n').position], ['N2', { x: 50, y: 50 }]);
}

// Not Nodes: Sprints by id (one added on each side), other sheet fields three ways.
{
  const mine = edit((d) => { (d.sheets[0].formaSprints as unknown[]).push({ id: 'sp2', name: 'Mine' }); });
  const theirs = edit((d) => { (d.sheets[0].formaSprints as unknown[]).push({ id: 'sp3', name: 'Theirs' }); d.sheets[0].title = 'Renamed'; });
  const r = mergeMaps(base, mine, theirs, 'theirs');
  assert.deepEqual((r.doc.sheets[0].formaSprints as { id: string }[]).map((s) => s.id), ['sp1', 'sp3', 'sp2']);
  assert.equal(r.doc.sheets[0].title, 'Renamed');
}

// An unchanged map on one side: the result is the other side as it was (nothing reordered or rewritten).
{
  const theirs = edit((d) => { t(d, 'b').title = 'B theirs'; });
  const r = mergeMaps(base, copy(base), theirs, 'mine');
  assert.equal(JSON.stringify(r.doc.sheets), JSON.stringify(theirs.sheets));
}

// No shared version known: the later map, plus the Nodes only the other one has (at the end of their list); a clash, so the other is kept.
{
  const mine = edit((d) => { t(d, 'a').children!.attached!.push({ id: 'a3', title: 'A3 mine' }); t(d, 'b').title = 'B mine'; });
  const theirs = edit((d) => { drop(t(d, 'a'), 'a1'); t(d, 'b').title = 'B theirs'; });
  const r = mergeMaps(null, mine, theirs, 'theirs');
  assert.equal(tree(r.doc), 'Life(A(A2,A1,A3 mine),B theirs) [N]', 'nothing is taken as deleted');
  assert.equal(r.clashes.length, 1);
}

// No shared version known, and only a field was edited on the side changed first: still a clash (so that side is kept
// in a copy), never lost without a word.
{
  const mine = edit((d) => { t(d, 'a').title = 'A renamed here'; });
  const theirs = edit((d) => { t(d, 'b').title = 'B theirs'; });
  const r = mergeMaps(null, mine, theirs, 'theirs');
  assert.equal(r.clashes.length, 1, 'the maps differ: the other one goes into a copy');
  assert.deepEqual(mergeMaps(null, copy(life()), copy(life()), 'theirs').clashes, [], 'the same map twice: nothing to keep');
}

// A different central Node on each side (a whole new tree): the later one, plus every Node only the other has; a clash.
{
  const mine = edit((d) => { root(d).id = 'root2'; });
  const theirs = edit((d) => { t(d, 'b').children = { attached: [{ id: 'b1', title: 'B1 theirs' }] }; });
  const r = mergeMaps(base, mine, theirs, 'mine');
  assert.equal(root(r.doc).id, 'root2');
  assert.ok(findTopic(root(r.doc), 'b1'), 'the other tree\'s Nodes are not lost');
  assert.ok(r.clashes.length > 0);
}

// A list emptied on one side (every Sprint removed) and added to on the other: item by item, not the whole list.
{
  const mine = edit((d) => { d.sheets[0].formaSprints = []; });
  const theirs = edit((d) => { (d.sheets[0].formaSprints as { id: string; name: string }[]).push({ id: 'sp2', name: 'Sprint 2' }); });
  const r = mergeMaps(base, mine, theirs, 'mine');
  assert.deepEqual(r.doc.sheets[0].formaSprints, [{ id: 'sp2', name: 'Sprint 2' }], 'Sprint 1 removed, Sprint 2 added');
  assert.deepEqual(r.clashes, []);
}

// The .md a Node shows (EM2): what each device last saw in the file is no clash; the file or what was kept for it is.
{
  const doc = (d: XmindDoc, v: Record<string, unknown>): void => { t(d, 'a').formaDoc = { file: 'A.md', view: 'note', ...v }; };
  const of = (d: XmindDoc): unknown => t(d, 'a').formaDoc;
  const base = edit((d) => doc(d, { seen: '1' }));
  const mine = edit((d) => doc(d, { seen: '2' })), theirs = edit((d) => doc(d, { seen: '3' }));
  for (const later of ['mine', 'theirs'] as const) {
    let r = mergeMaps(base, mine, theirs, later);
    assert.deepEqual([r.clashes, r.keep, of(r.doc)], [[], [], { file: 'A.md', view: 'note', seen: later === 'mine' ? '2' : '3' }]);
    assert.equal((of(mergeMaps(base, base, theirs, later).doc) as { seen: string }).seen, '3');
    const kept = edit((d) => doc(d, { seen: '1', draft: { text: 'x' } }));
    r = mergeMaps(base, kept, theirs, later);
    assert.deepEqual([r.clashes, (of(r.doc) as { draft?: unknown }).draft], [[], { text: 'x' }], 'words kept for the file stay');
    r = mergeMaps(base, kept, edit((d) => doc(d, { file: 'B.md' })), later);
    assert.deepEqual([r.clashes.map((c) => c.what), r.keep.length], [['formaDoc'], 1]);
    // The Node deleted, or its text brought back into the map, on one side: the other side only looked at the file.
    r = mergeMaps(base, edit((d) => { doc(d, {}); drop(root(d), 'a'); }), theirs, later);
    assert.deepEqual([r.clashes, tree(r.doc)], [[], 'Life(B) [N]']);
    r = mergeMaps(base, edit(() => {}), theirs, later);
    assert.deepEqual([r.clashes, of(r.doc)], [[], undefined]);
  }
}

// One device turned a note box into a file (EM3), the other typed in it: the words are never in the map as well as in the
// file. What was typed is left out, and that side's whole map is kept. Bringing a file back is the same the other way.
{
  const words = (d: XmindDoc, text: string): void => { t(d, 'n').formaNote = true; t(d, 'n').title = ''; t(d, 'n').notes = { plain: { content: text } }; };
  const box = edit((d) => words(d, 'one\ntwo'));
  const from = (b: XmindDoc, f: (n: RawTopic) => void): XmindDoc => { const d = copy(b); f(t(d, 'n')); return d; };
  const intoFile = (n: RawTopic): void => { n.title = 'one'; delete n.notes; n.formaDoc = { file: 'one.md', view: 'note', seen: '1' }; };
  const shown = (d: XmindDoc): unknown[] => { const n = t(d, 'n'); return [n.title, n.notes, (n.formaDoc as { file?: string } | undefined)?.file]; };
  const file = from(box, intoFile);
  const typed = from(box, (n) => { n.notes = { plain: { content: 'one\ntwo\nthree' } }; n.position = { x: 5, y: 5 }; });
  for (const later of ['mine', 'theirs'] as const) {
    let r = mergeMaps(box, file, typed, later);
    assert.deepEqual([shown(r.doc), t(r.doc, 'n').position], [['one', undefined, 'one.md'], { x: 5, y: 5 }], 'the file has the words');
    assert.deepEqual([r.clashes, r.keep], [[{ id: 'n', title: 'one', what: 'moved', file: 'one.md', side: 'theirs' }], ['theirs']]);
    r = mergeMaps(box, typed, file, later);
    assert.deepEqual([shown(r.doc), r.keep], [['one', undefined, 'one.md'], ['mine']]);
    r = mergeMaps(box, file, from(box, (n) => { n.position = { x: 5, y: 5 }; }), later);
    assert.deepEqual([shown(r.doc), r.clashes, r.keep], [['one', undefined, 'one.md'], [], []], 'only its place changed: no clash');
    // Turned into a mind map there: the Nodes stay, all of them, and the box lets go of the file (it is still in the vault).
    const asMap = from(box, (n) => { n.title = 'one'; delete n.notes; delete n.formaNote; n.children = { attached: [{ id: 'k', title: 'two' }] }; });
    (root(asMap).children!.detached as RawTopic[]).push({ id: 'k2', title: 'three' });
    r = mergeMaps(box, file, asMap, later);
    assert.deepEqual([shown(r.doc), tree(r.doc), t(r.doc, 'n').formaNote], [['one', undefined, undefined], 'Life(A(A1,A2),B) [one(two)] [three]', undefined]);
    assert.deepEqual([r.clashes, r.keep], [[{ id: 'n', title: 'one', what: 'unfiled', file: 'one.md', side: 'mine' }], []]);
    // The same for a file brought back and made into Nodes, with words kept for the file on the other side: those are in a copy.
    const draft = from(file, (n) => { n.formaDoc = { file: 'one.md', view: 'note', seen: '1', draft: { text: 'x' } }; });
    r = mergeMaps(file, draft, asMap, later);
    assert.deepEqual([shown(r.doc), r.clashes.map((c) => c.what), r.keep], [['one', undefined, undefined], ['unfiled'], ['mine']]);
    r = mergeMaps(file, file, asMap, later);
    assert.deepEqual([shown(r.doc), r.clashes, r.keep], [['one', undefined, undefined], [], []]);
    // Turned into one Node there, or put under a Node: no note box any more either.
    const asOne = from(box, (n) => { n.formaNote = false; });
    r = mergeMaps(box, file, asOne, later);
    assert.deepEqual([shown(r.doc), t(r.doc, 'n').formaNote, r.clashes.map((c) => c.what)], [['', { plain: { content: 'one\ntwo' } }, undefined], false, ['unfiled']]);
    const under = copy(box);
    attached(root(under)).push((root(under).children!.detached as RawTopic[]).pop()!);
    r = mergeMaps(box, under, file, later);
    assert.deepEqual([shown(r.doc), r.clashes.map((c) => [c.what, c.side])], [['', { plain: { content: 'one\ntwo' } }, undefined], [['unfiled', 'theirs']]]);
    // What hangs under the box on both sides (a callout of XMind's) is not touched.
    const callout = (n: RawTopic): void => { n.children = { callout: [{ id: 'c', title: 'C' }] } as RawTopic['children']; };
    r = mergeMaps(from(box, callout), from(from(box, callout), intoFile), from(box, callout), later);
    assert.deepEqual([shown(r.doc), findTopic(root(r.doc), 'n')!.children, r.clashes], [['one', undefined, 'one.md'], { callout: [{ id: 'c', title: 'C' }] }, []]);
    // Brought back here, words kept for the file there (or another file chosen): one side whole, the other in a copy.
    const kept = from(file, (n) => { n.formaDoc = { file: 'one.md', view: 'note', seen: '1', draft: { text: 'x' } }; });
    r = mergeMaps(file, typed, kept, later);
    assert.deepEqual([shown(r.doc), r.keep], later === 'mine'
      ? [['', { plain: { content: 'one\ntwo\nthree' } }, undefined], ['theirs']] : [['one', undefined, 'one.md'], ['mine']]);
  }
}

// Tags (T1) are the `labels` list: two devices that each added a tag keep both, and "Waiting" / "waiting" is one tag.
{
  const withLabels = (d: XmindDoc, id: string, labels: string[] | undefined): void => { if (labels) t(d, id).labels = labels; else delete t(d, id).labels; };
  const labelsOf = (d: XmindDoc, id: string): unknown => t(d, id).labels;
  const b0 = edit((d) => withLabels(d, 'a', ['urgent']));
  const mine = copy(b0), theirs = copy(b0);
  withLabels(mine, 'a', ['urgent', 'home']);
  withLabels(theirs, 'a', ['urgent', 'waiting']);
  let r = mergeMaps(b0, mine, theirs, 'theirs');
  assert.deepEqual(labelsOf(r.doc, 'a'), ['urgent', 'waiting', 'home'], 'both new tags stay');
  assert.deepEqual(r.clashes, [], 'adding tags on two devices is not a clash');
  r = mergeMaps(b0, mine, theirs, 'mine');
  assert.deepEqual(labelsOf(r.doc, 'a'), ['urgent', 'home', 'waiting']);

  // A list only one side changed is taken as it is: not reordered, not cleaned.
  const b6 = edit((d) => withLabels(d, 'a', ['b', 'X', 'x', 'a']));
  const m6 = copy(b6), t6 = copy(b6);
  withLabels(t6, 'a', ['b', 'X', 'x', 'a', 'c']);
  r = mergeMaps(b6, m6, t6, 'mine');
  assert.deepEqual(labelsOf(r.doc, 'a'), ['b', 'X', 'x', 'a', 'c']);
  r = mergeMaps(b6, t6, m6, 'theirs');
  assert.deepEqual(labelsOf(r.doc, 'a'), ['b', 'X', 'x', 'a', 'c']);

  // One removed, the other added.
  const m2 = copy(b0), t2 = copy(b0);
  withLabels(m2, 'a', undefined);
  withLabels(t2, 'a', ['urgent', 'waiting']);
  r = mergeMaps(b0, m2, t2, 'theirs');
  assert.deepEqual(labelsOf(r.doc, 'a'), ['waiting']);
  assert.deepEqual(r.clashes, []);

  // The first tag on a Node on both devices, spelled two ways: one tag; both removed everything: no field.
  const m3 = copy(life()), t3 = copy(life());
  withLabels(m3, 'b', ['Waiting']);
  withLabels(t3, 'b', ['waiting']);
  r = mergeMaps(life(), m3, t3, 'theirs');
  assert.deepEqual(labelsOf(r.doc, 'b'), ['Waiting'], 'the spelling of the side that changed first');
  const m4 = copy(b0), t4 = copy(b0);
  withLabels(m4, 'a', undefined);
  withLabels(t4, 'a', undefined);
  r = mergeMaps(b0, m4, t4, 'mine');
  assert.ok(!('labels' in t(r.doc, 'a')));

  // No shared version known: the later map as it is (the usual rule); and a damaged field is still a plain clash.
  const m5 = copy(b0), t5 = copy(b0);
  (t(m5, 'a') as Record<string, unknown>).labels = 'oops';
  withLabels(t5, 'a', ['urgent', 'x']);
  r = mergeMaps(b0, m5, t5, 'theirs');
  assert.deepEqual(labelsOf(r.doc, 'a'), ['urgent', 'x']);
  assert.deepEqual(r.clashes, [{ id: 'a', title: 'A', what: 'labels' }]);
}

console.log('ok - merging two versions of a map');
