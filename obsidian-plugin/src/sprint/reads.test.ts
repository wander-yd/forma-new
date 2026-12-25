// What a Sprint box reads from the file (sprint/reads.ts, docs/design/incremental-redraw.md I5): the same text while the
// file changes anywhere the box does not look, another text as soon as it changes where it does. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached, detachedOf, findTopic } from '../xmind';
import { SPRINTS_KEY } from './model';
import { sprintReads } from './reads';

const sheet = (): RawSheet => ({
  id: 's',
  [SPRINTS_KEY]: [
    { id: 's1', name: 'Sprint 1', start: '2026-12-14', end: '2026-12-20' },
    { id: 's2', name: 'Sprint 2', start: '2026-12-21', end: '2026-12-27' },
  ],
  rootTopic: {
    id: 'root', title: 'Central',
    children: {
      attached: [
        { id: 'a', title: 'Area A', children: { attached: [
          { id: 'a1', title: 'A1', formaTask: { sprint: 's1' }, children: { attached: [{ id: 'a1x', title: 'A1 sub', formaTask: { status: 'wip' } }] } },
          { id: 'a2', title: 'A2', formaTask: { sprint: 's2' } },
          { id: 'a3', title: 'A3' },
        ] } },
        { id: 'b', title: 'Area B', children: { attached: [
          { id: 'b1', title: 'B1', notes: { plain: { content: 'a note' } } },
          { id: 'b2', title: 'B2', formaTask: { sprint: 's1' }, children: { attached: [{ id: 'b2x', title: 'B2 sub' }] } },
        ] } },
      ],
      detached: [
        { id: 'float', title: 'Floating', formaTask: { sprint: 's1' } },
        { id: 'box1', title: 'Sprint 1', formaSprintBox: { sprint: 's1' } },
        { id: 'free', title: 'Elsewhere' },
      ],
    },
  },
} as RawSheet);

const at = (s: RawSheet, id: string): RawTopic => findTopic(s.rootTopic, id)!;
const reads = (s: RawSheet): Map<string, string> => sprintReads(s, ['s1', 's2']);
const edit = (change: (s: RawSheet) => void): Map<string, string> => { const s = sheet(); change(s); return reads(s); };
const before = reads(sheet());

const same = (name: string, change: (s: RawSheet) => void, ids = ['s1', 's2']): void => {
  const now = edit(change);
  for (const id of ids) assert.equal(now.get(id), before.get(id), `${name}: Sprint ${id} reads the same`);
};
const differs = (name: string, change: (s: RawSheet) => void, ids: string[]): void => {
  const now = edit(change);
  for (const id of ids) assert.notEqual(now.get(id), before.get(id), `${name}: Sprint ${id} reads something else`);
};

// ---- a change where the box does not look
same('a Node that is no card is retitled', (s) => { at(s, 'a3').title = 'A3 more'; });
same('a note of a Node that is no card is typed in', (s) => { (at(s, 'b1') as any).notes.plain.content = 'a longer note'; });
same('a Node is added under a Node that is no card', (s) => { (at(s, 'b1').children ??= {}).attached = [{ id: 'n', title: 'new' }]; });
same('a Node is deleted from a branch that has no card', (s) => { at(s, 'a').children!.attached!.splice(2, 1); });
same('a branch is added after the last one', (s) => { s.rootTopic.children!.attached!.push({ id: 'c', title: 'Area C' }); });
same('a branch with no card is retitled', (s) => { at(s, 'free').title = 'Elsewhere 2'; });
same('a Node of the other Sprint is retitled', (s) => { at(s, 'a2').title = 'A2 more'; }, ['s1']);
same('a Node of this Sprint is retitled', (s) => { at(s, 'a1').title = 'A1 more'; }, ['s2']);
same('a Node that is no card gets a priority', (s) => { (at(s, 'a3') as any).formaTask = { priority: 1 }; });

// ---- a change where it looks
// ---- the line's Nodes (PP2: P1 not in the Sprint that runs, s1; P2 not in the next, s2) are read too
{
  const p1 = (t: RawTopic): void => { (t as any).markers = [{ markerId: 'priority-1' }]; };
  const marked = (): RawSheet => { const s = sheet(); p1(at(s, 'a3')); return s; };
  const was = reads(marked());
  const after = (name: string, change: (s: RawSheet) => void): void => {
    const s = marked();
    change(s);
    assert.notEqual(reads(s).get('s1'), was.get('s1'), name + ': the box is drawn again');
    assert.equal(reads(s).get('s2'), was.get('s2'), name + ': the next one is not');
  };
  assert.notEqual(was.get('s1'), before.get('s1'), 'a Node gets P1: it is on the line');
  assert.equal(was.get('s2'), before.get('s2'), 'P1 is not on the next one\'s line');
  after('it loses its priority', (s) => { delete (at(s, 'a3') as any).markers; });
  after('it is renamed', (s) => { at(s, 'a3').title = 'A3 more'; });
  after('it is Done', (s) => { (at(s, 'a3') as any).formaTask = { status: 'done' }; });
  after('its time moves outside the Sprint', (s) => { (at(s, 'a3') as any).formaDate = { start: '2027-03-01' }; });
  const next = sheet();
  (at(next, 'a3') as any).markers = [{ markerId: 'priority-2' }];
  assert.notEqual(reads(next).get('s2'), before.get('s2'), 'a P2 Node is on the next one\'s line');
}

differs('a card is retitled', (s) => { at(s, 'a1').title = 'A1 more'; }, ['s1']);
differs('a card of the other Sprint is retitled', (s) => { at(s, 'a2').title = 'A2 more'; }, ['s2']);
differs('a card gets a status', (s) => { at(s, 'a1').formaTask = { sprint: 's1', status: 'done' } as any; }, ['s1']);
differs('a task under a card changes status', (s) => { (at(s, 'a1x') as any).formaTask = { status: 'done' }; }, ['s1']);
differs('a task under a card is retitled', (s) => { at(s, 'b2x').title = 'B2 sub more'; }, ['s1']);
differs('a task is added under a card', (s) => { at(s, 'b2').children!.attached!.push({ id: 'n', title: 'new' }); }, ['s1']);
differs('a card gets a note', (s) => { (at(s, 'a1') as any).notes = { plain: { content: 'x' } }; }, ['s1']);
differs('a floating Node is pinned', (s) => { at(s, 'free').formaTask = { sprint: 's2' } as any; }, ['s2']);
differs('a Node is pinned to the Sprint', (s) => { at(s, 'a3').formaTask = { sprint: 's1' } as any; }, ['s1']);
differs('a card is unpinned', (s) => { delete (at(s, 'a2') as any).formaTask; }, ['s2']);
differs('the branch of a card is retitled (its path)', (s) => { at(s, 'a').title = 'Area A more'; }, ['s1', 's2']);
differs('the branch of a card is marked Reference (the card is gone)', (s) => { at(s, 'b').formaTask = { kind: 'reference' } as any; }, ['s1']);
differs('a branch before the cards is added (their colour moves)', (s) => { s.rootTopic.children!.attached!.unshift({ id: 'c', title: 'Area C' }); }, ['s1', 's2']);
differs('the Sprint is renamed', (s) => { (s as any)[SPRINTS_KEY][0].name = 'Launch'; }, ['s1']);
differs('the Sprint ends', (s) => { (s as any)[SPRINTS_KEY][0].ended = '2026-12-20'; }, ['s1']);
differs('the other Sprint starts earlier (which one is next)', (s) => { (s as any)[SPRINTS_KEY][1].start = '2026-12-01'; }, ['s1', 's2']);

// ---- a note that was folded keeps its cards
{
  const withNote = (): RawSheet => {
    const s = sheet();
    at(s, 'b1').formaKeep = { v: 1, lines: [{ n: 1, h: 'x', id: 'k1', title: 'Kept', task: { sprint: 's1' } }] } as any;
    return s;
  };
  const base = reads(withNote());
  const s = withNote();
  (at(s, 'b1').formaKeep as any).lines[0].title = 'Kept more';
  assert.notEqual(reads(s).get('s1'), base.get('s1'), 'the title of a card folded into a note is read');
  assert.equal(reads(s).get('s2'), base.get('s2'), 'and only by the Sprint it is pinned to');
  const t = withNote();
  at(t, 'b1').title = 'B1 more';
  assert.notEqual(reads(t).get('s1'), base.get('s1'), 'the note is on its path');
}

// ---- a Sprint nobody has a box for, and an empty file
assert.equal(sprintReads(sheet(), []).size, 0, 'no box, nothing read');
{
  const s = sheet();
  s.rootTopic = { id: 'root', title: 'Central' };
  assert.equal(typeof sprintReads(s, ['s1']).get('s1'), 'string', 'a file with no Nodes still reads as text');
}

// ---- the text is the same for the same file (it is a key)
assert.equal(reads(sheet()).get('s1'), reads(sheet()).get('s1'));

// ---- a page: the areas are the Nodes standing on it, so what changes them changes what a box reads
{
  const pageSheet = (): RawSheet => {
    const s = sheet();
    const r = s.rootTopic;
    r.formaPage = { created: '' };
    const all = [...attached(r), ...detachedOf(r)];
    all.forEach((t, i) => { t.position = { x: 0, y: 100 * (i + 1) }; });
    r.children = { detached: all };
    return s;
  };
  const base = sprintReads(pageSheet(), ['s1', 's2']);
  const edited = (change: (s: RawSheet) => void): Map<string, string> => { const s = pageSheet(); change(s); return sprintReads(s, ['s1', 's2']); };
  assert.equal(edited(() => {}).get('s1'), base.get('s1'), 'nothing changed: the same read');
  assert.notEqual(edited((s) => { at(s, 'a').position = { x: 0, y: 900 }; }).get('s1'), base.get('s1'), 'a top-level Node moves past the others: the order of the rows changed');
  assert.notEqual(edited((s) => { at(s, 'b').title = 'Area B more'; }).get('s1'), base.get('s1'), 'the area is retitled: its row says so');
  assert.equal(edited((s) => { at(s, 'free').title = 'Elsewhere 2'; }).get('s1'), base.get('s1'), 'a Node that is no card is retitled');
  console.log('ok - Sprint reads on a page');
}
