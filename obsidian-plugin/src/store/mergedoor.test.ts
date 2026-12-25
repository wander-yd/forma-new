// Merging two versions of a map when one side moved a branch to its own file (X3, review 2026-12-19 F2; LV3 "Move to
// its own file"). The moved Nodes live only in the door's file now: the merged map never has them back under the door
// (nor anywhere else), so no Node is in two files. What the other side changed in them is left out of the merged map
// and that side's whole map is kept in a copy, so nothing typed is lost. Run with `npm test`.

import assert from 'node:assert/strict';
import { attached, findTopic, type RawTopic, type XmindDoc } from '../xmind';
import { mergeMaps } from './merge';
import { takeBranches } from '../doormove';

/** Life with RA (Dr J (Thesis), Dr Y) and B; relationship r1 from Dr J to Dr Y. */
function life(): XmindDoc {
  return {
    entries: {},
    sheets: [{
      id: 's', title: 'Sheet 1',
      relationships: [{ id: 'r1', end1Id: 'j', end2Id: 'y', title: 'asks' }],
      rootTopic: {
        id: 'root', title: 'Life',
        children: {
          attached: [
            { id: 'ra', title: 'RA', children: { attached: [
              { id: 'j', title: 'Dr J', children: { attached: [{ id: 'th', title: 'Thesis' }] } },
              { id: 'y', title: 'Dr Y' },
            ] } },
            { id: 'b', title: 'B' },
          ],
        },
      },
    }],
  };
}

const copy = (d: XmindDoc): XmindDoc => ({ entries: { ...d.entries }, sheets: JSON.parse(JSON.stringify(d.sheets)) });
const root = (d: XmindDoc): RawTopic => d.sheets[0].rootTopic;
const t = (d: XmindDoc, id: string): RawTopic => findTopic(root(d), id)!;
function edit(f: (d: XmindDoc) => void): XmindDoc { const d = copy(life()); f(d); return d; }

/** What "Move to its own file" leaves in this map: RA is a door to RA.forma, its branches and r1 are gone. */
const moved = (): XmindDoc => edit((d) => {
  const ra = t(d, 'ra');
  ra.children!.attached = [];
  ra.formaDoor = { file: 'Work/RA.forma', id: 'raroot' };
  d.sheets[0].relationships = [];
});

/** Every Node id in the map, in order (an id twice shows up twice). */
function ids(d: XmindDoc): string[] {
  const out: string[] = [];
  const walk = (x: RawTopic): void => {
    out.push(x.id);
    for (const v of Object.values(x.children ?? {})) if (Array.isArray(v)) (v as RawTopic[]).forEach(walk);
  };
  walk(root(d));
  return out;
}
const noneOf = (d: XmindDoc, gone: string[], why: string): void => {
  const have = ids(d);
  for (const id of gone) assert.ok(!have.includes(id), `${why}: ${id} is in the door's file, not back in this map`);
  assert.equal(new Set(have).size, have.length, `${why}: no id twice`);
};
const base = life();

// F2: one side moves RA's branches out, the other changes Dr J before the sync. Whichever side is later, and whichever
// side is "mine": RA stays a door, nothing comes back under it, the change is named, and its side's map is kept in a copy.
for (const later of ['mine', 'theirs'] as const) {
  for (const doorSide of ['mine', 'theirs'] as const) {
    const door = moved();
    const other = edit((d) => { t(d, 'j').title = 'Dr J (email sent)'; });
    const [mine, theirs] = doorSide === 'mine' ? [door, other] : [other, door];
    const r = mergeMaps(base, mine, theirs, later);
    const why = `door ${doorSide}, later ${later}`;
    noneOf(r.doc, ['j', 'th', 'y'], why);
    assert.deepEqual(t(r.doc, 'ra').formaDoor, { file: 'Work/RA.forma', id: 'raroot' }, `${why}: RA is still a door`);
    assert.deepEqual(attached(t(r.doc, 'ra')), [], `${why}: nothing under the door`);
    assert.deepEqual(r.doc.sheets[0].relationships ?? [], [], `${why}: r1 went with the branches`);
    const otherSide = doorSide === 'mine' ? 'theirs' : 'mine';
    assert.deepEqual(r.clashes, [{ id: 'j', title: 'Dr J (email sent)', what: 'moved', file: 'Work/RA.forma', side: otherSide }], `${why}: the change is named`);
    assert.deepEqual(r.keep, [otherSide], `${why}: the side whose change was left out is kept in a copy`);
  }
}

// Only the moved Nodes whose change is left out are named: an unchanged one is not.
{
  const other = edit((d) => { t(d, 'th').title = 'Thesis v2'; });
  const r = mergeMaps(base, moved(), other, 'theirs');
  noneOf(r.doc, ['j', 'th', 'y'], 'a change deep down');
  assert.deepEqual(r.clashes.map((c) => [c.id, c.what]), [['th', 'moved']]);
}

// Nothing changed in the moved Nodes on the other side: a plain merge, no copy.
{
  const other = edit((d) => { t(d, 'b').title = 'B on the phone'; });
  const r = mergeMaps(base, moved(), other, 'theirs');
  noneOf(r.doc, ['j', 'th', 'y'], 'no change inside');
  assert.equal(t(r.doc, 'b').title, 'B on the phone');
  assert.deepEqual(r.clashes, []);
  assert.deepEqual(r.keep, []);
}

// A Node added under a moved Node on the other side: left out too (its parent is in the door's file), kept in the copy.
{
  const other = edit((d) => { t(d, 'j').children!.attached!.push({ id: 'new', title: 'Call him' }); });
  const r = mergeMaps(base, moved(), other, 'mine');
  noneOf(r.doc, ['j', 'th', 'y', 'new'], 'added under a moved Node');
  assert.deepEqual(r.clashes.map((c) => [c.id, c.what]), [['new', 'moved']]);
  assert.deepEqual(r.keep, ['theirs']);
}

// A Node added straight under the door on the other side is no duplicate: it stays there (a door keeps its own children).
{
  const other = edit((d) => { t(d, 'ra').children!.attached!.push({ id: 'new', title: 'Dr K' }); });
  const r = mergeMaps(base, moved(), other, 'mine');
  noneOf(r.doc, ['j', 'th', 'y'], 'added under the door');
  assert.deepEqual(attached(t(r.doc, 'ra')).map((x) => x.id), ['new']);
  assert.deepEqual(r.clashes, []);
}

// A Node the other side dragged under a moved Node: it stays where the door side has it (it is not in the door's file,
// and the moved Node is), and that drag is kept in the copy.
{
  const other = edit((d) => {
    root(d).children!.attached = attached(root(d)).filter((x) => x.id !== 'b');
    t(d, 'j').children!.attached!.push({ id: 'b', title: 'B' });
  });
  const r = mergeMaps(base, moved(), other, 'theirs');
  noneOf(r.doc, ['j', 'th', 'y'], 'dragged under a moved Node');
  assert.deepEqual(attached(root(r.doc)).map((x) => x.id), ['ra', 'b'], 'B stays on Life');
  assert.deepEqual(r.clashes.map((c) => [c.id, c.what]), [['b', 'moved']]);
  assert.deepEqual(r.keep, ['theirs'], 'the drag is left out: its side is in the copy');
}

// A Node the other side dragged out of RA while this side moved RA's branches: this side took it to the door's file,
// so it is not put back; the drag is kept in the copy.
{
  const door = edit((d) => {
    const ra = t(d, 'ra');
    ra.children!.attached = [];
    ra.formaDoor = { file: 'Work/RA.forma', id: 'raroot' };
    d.sheets[0].relationships = [];
  });
  const other = edit((d) => {
    t(d, 'ra').children!.attached = attached(t(d, 'ra')).filter((x) => x.id !== 'y');
    root(d).children!.attached!.push({ id: 'y', title: 'Dr Y' });
    d.sheets[0].relationships = [];
  });
  const r = mergeMaps(base, door, other, 'theirs');
  noneOf(r.doc, ['j', 'th', 'y'], 'dragged out on the other side');
  assert.deepEqual(r.keep, ['theirs']);
}

// The relationship inside the moved branches changed on the other side: left out with them, kept in the copy.
{
  const other = edit((d) => { (d.sheets[0].relationships as { title: string }[])[0].title = 'emails'; });
  const r = mergeMaps(base, moved(), other, 'mine');
  noneOf(r.doc, ['j', 'th', 'y'], 'relationship changed');
  assert.deepEqual(r.doc.sheets[0].relationships ?? [], [], 'r1 is in the door\'s file only');
  assert.deepEqual(r.keep, ['theirs']);
}

// Both sides changed the same Node elsewhere too: the usual clash (the earlier side in a copy) and the moved change
// (its side in a copy) both count; each side is named once.
{
  const door = edit((d) => {
    const ra = t(d, 'ra');
    ra.children!.attached = [];
    ra.formaDoor = { file: 'Work/RA.forma', id: 'raroot' };
    d.sheets[0].relationships = [];
    t(d, 'b').title = 'B here';
  });
  const other = edit((d) => { t(d, 'j').title = 'Dr J (email sent)'; t(d, 'b').title = 'B there'; });
  const r = mergeMaps(base, door, other, 'theirs');
  noneOf(r.doc, ['j', 'th', 'y'], 'with a clash');
  assert.equal(t(r.doc, 'b').title, 'B there', 'the later side wins B');
  assert.deepEqual([...r.keep].sort(), ['mine', 'theirs'], 'both sides lost something: both are kept');
}

// A door the two versions already shared: nothing is taken as moved (its children are its own, LV2).
{
  const b2 = edit((d) => { t(d, 'ra').formaDoor = { file: 'Work/RA.forma', id: 'raroot' }; });
  const mine = copy(b2);
  attached(t(mine, 'ra')).splice(0, 1); // Dr J deleted here
  const theirs = copy(b2);
  t(theirs, 'j').title = 'Dr J (email sent)'; // and changed there: the usual rule keeps it
  const r = mergeMaps(b2, mine, theirs, 'mine');
  assert.equal(t(r.doc, 'j').title, 'Dr J (email sent)');
  assert.deepEqual(r.clashes.map((c) => [c.id, c.what]), [['j', 'deleted']]);
}

// No shared version known, the later map has the door: the other map's Nodes under it are not added back.
{
  const r = mergeMaps(null, moved(), copy(life()), 'mine');
  noneOf(r.doc, ['j', 'th', 'y'], 'no base');
  assert.deepEqual(r.keep, ['theirs'], 'the other map is kept in a copy');
}

// Moves on both sides that make a loop, with the later side's place under a moved Node: the loop is still broken and
// no Node goes missing (review of X3). Mine moves RA's branches out and drags B under X; theirs drags X under B and B
// under Dr J.
{
  const start = edit((d) => { root(d).children!.attached!.push({ id: 'x', title: 'X' }); });
  const mine = copy(start);
  const ra = t(mine, 'ra');
  ra.children!.attached = [];
  ra.formaDoor = { file: 'Work/RA.forma', id: 'raroot' };
  mine.sheets[0].relationships = [];
  root(mine).children!.attached = attached(root(mine)).filter((n) => n.id !== 'b');
  t(mine, 'x').children = { attached: [{ id: 'b', title: 'B' }] };
  const theirs = copy(start);
  root(theirs).children!.attached = attached(root(theirs)).filter((n) => n.id !== 'b' && n.id !== 'x');
  t(theirs, 'j').children!.attached!.push({ id: 'b', title: 'B', children: { attached: [{ id: 'x', title: 'X' }] } });
  const r = mergeMaps(start, mine, theirs, 'theirs');
  noneOf(r.doc, ['j', 'th', 'y'], 'loop');
  const have = ids(r.doc);
  assert.ok(have.includes('b') && have.includes('x'), `B and X are both still in the map: ${have.join(',')}`);
}

// A Node dragged under the branch first, and moved out with it: the door lists it (formaEnds), so it is not back in the map
// when the other device changed it.
{
  const mine = edit((d) => {
    root(d).children!.attached = attached(root(d)).filter((n) => n.id !== 'b');
    const ra = t(d, 'ra');
    takeBranches(d.sheets[0], 'ra');
    ra.formaDoor = { file: 'Work/RA.forma', id: 'raroot' };
  });
  t(mine, 'ra').formaEnds = [...(t(mine, 'ra').formaEnds as string[]), 'b'];
  const theirs = edit((d) => { t(d, 'b').title = 'B changed'; });
  for (const later of ['mine', 'theirs'] as const) {
    const r = mergeMaps(base, copy(mine), copy(theirs), later);
    noneOf(r.doc, ['b', 'j', 'th', 'y'], 'dragged under it');
    assert.deepEqual([r.clashes.map((c) => [c.id, c.what]), r.keep], [[['b', 'moved']], ['theirs']]);
  }
}

console.log('mergedoor tests passed');
