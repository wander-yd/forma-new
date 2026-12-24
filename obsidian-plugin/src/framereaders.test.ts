// A free frame (src/frame.ts, docs/design/boundary-summary.md, B4 and section 9) through everything that reads the floating Nodes
// of a file. It is saved as one of them so that an older Forma keeps it, and to everything here it must be no Node: no task,
// no card, no branch, no area, no colour, nothing is put in it. Mostly the same map is read with and without its frames, and
// the answers must be the same. The first floating Nodes are frames: what counts by place would show it. Run with `npm test`.

import assert from 'node:assert/strict';
import { FRAME_KEY, saveArea, savedArea } from './frame';
import type { Area } from './treeframes';
import { type RawSheet, type RawTopic, type XmindDoc, attached, detachedOf, findTopic } from './xmind';
import { priorityMap } from './board/priority';
import { badgeMap, settleTasks } from './board/model';
import { branchList, moveToBranch } from './branchpick';
import { capture, uncapture } from './capture';
import { turnBack, turnIntoPage, centreOf } from './centre';
import { canBeDoor, doorsIn, peekOf } from './door';
import { bringIn, canMoveOut } from './doormove';
import { addChild } from './edit';
import { floatKind } from './floating';
import { rowColours } from './gantt/rows';
import { canShowGantt } from './gantt/open';
import { firstLevel } from './joined';
import { type Box, layoutTree } from './layout';
import { backlinksFor, refsIn } from './note/backlinks';
import { placesIn } from './note/linkindex';
import { numberLabels } from './note/numbers';
import { canTurnIntoBoard } from './note/convert';
import { labelOf, outlineRows } from './outline/rows';
import { newPageMark, PAGE_KEY } from './page';
import { belowPage, placeClear } from './placement';
import { dayTasks, leftOver, levelPage, untimedCards } from './planner/levels';
import { entriesIn } from './search/entries';
import { canFocus } from './space/focus';
import { hideView } from './space/hide';
import { dropItems, insideCount, levelRow, pathSteps } from './space/pathbar';
import { NO_FILTER, areaChoices, candidates, pinnedCards, sprintBoxRows } from './sprint/cards';
import { canDropOnSprint } from './sprint/drop';
import { SPRINTS_KEY, canPin } from './sprint/model';
import { sprintReads } from './sprint/reads';
import { boundariesOf } from './spans';
import { mergeMaps } from './store/merge';
import { allTags } from './tags';
import { isViewBox } from './viewbox';
import { takesPriority, takesStatus, takesTags } from './viewmenu';
import { takesWhen, timeMarks } from './whenmarks';

const DAY = '2026-12-24';
const frame = (id: string, title: string, x: number, y: number, width: number, height: number): RawTopic => ({ id, title, position: { x, y }, [FRAME_KEY]: { width, height } });
const node = (id: string, more: Partial<RawTopic> = {}, ...kids: RawTopic[]): RawTopic => ({ id, title: id, ...more, ...(kids.length ? { children: { attached: kids } } : {}) });

/** A map (or a page) with trees, a note box, a board, a link and tasks; [frames]: with a named frame round some of it and an unnamed one, before the rest. */
function sheet(frames: boolean, page = false): RawSheet {
  const floating = [
    node('t', { position: { x: 100, y: 500 }, labels: ['trip'], markers: [{ markerId: 'priority-1' }] }, node('t1', { formaTask: { sprint: 's' } }), node('t2', { formaTask: { status: 'done' } })),
    { id: 'n', title: 'words [[#^a1|to a1]]\n\n1. one', formaNote: true, position: { x: 100, y: 300 }, width: 100 } as RawTopic,
    node('u', { position: { x: 700, y: 300 }, formaDate: { d: DAY } }),
  ];
  const root: RawTopic = {
    id: 'root', title: page ? '' : 'root', structureClass: 'org.xmind.ui.logic.right', ...(page ? { [PAGE_KEY]: newPageMark(new Date(2026, 11, 1)) } : {}),
    children: {
      ...(page ? {} : { attached: [node('a', {}, node('a1', { formaTask: { sprint: 's' } }), node('a2')), node('b')] }),
      detached: frames ? [frame('f', 'Trip', 40, 240, 300, 400), ...floating, frame('g', '', 640, 240, 200, 120)] : floating,
    },
  };
  return { id: 'sheet', title: 'S', rootTopic: root, [SPRINTS_KEY]: [{ id: 's', name: 'S1', start: '2026-12-21', end: '2026-12-27' }] };
}
const size = (): { w: number; h: number; lines: string[] } => ({ w: 60, h: 20, lines: ['x'] });
const lay = (r: RawTopic): Box[] => layoutTree(r, size, () => ({ w: 100, h: 60, lines: ['x'] }));
const label = (s: string): string => s;

for (const page of [false, true]) {
  const say = page ? 'page' : 'map';
  const readers: Record<string, (s: RawSheet) => unknown> = {
    layout: (s) => lay(s.rootTopic),
    'first level (panels and tabs)': (s) => firstLevel(s.rootTopic).map((t) => t.id),
    'branches to pick': (s) => branchList(s.rootTopic, []),
    status: (s) => [...badgeMap(s.rootTopic)],
    priority: (s) => [...priorityMap(s.rootTopic)],
    tags: (s) => allTags(s.rootTopic),
    times: (s) => [...timeMarks(s.rootTopic, DAY)],
    numbers: (s) => [...numberLabels(s.rootTopic)],
    links: (s) => refsIn(s.rootTopic).map((r) => ({ ...r })),
    backlinks: (s) => [...backlinksFor(s.rootTopic, 'x.forma', refsIn(s.rootTopic), { forma: [], notes: [], resolve: () => null })].map(([id]) => id),
    doors: (s) => doorsIn(s.rootTopic),
    'what a door shows of the file': (s) => peekOf(s.rootTopic),
    'sprint cards': (s) => [pinnedCards(s, 's'), sprintBoxRows(s, 's', [], true), candidates(s, 's', NO_FILTER), areaChoices(s)],
    'what a sprint box reads': (s) => [...sprintReads(s, ['s'])],
    planner: (s) => [levelPage(s, '2026-W52', DAY), dayTasks(s, DAY, DAY), leftOver(s, '2026-W52', DAY), untimedCards(s, NO_FILTER, new Set())],
    'the level row': (s) => { const p = pathSteps(s.rootTopic, null, label); return [p, levelRow(s.rootTopic, p, label), p.map((x) => [dropItems(s.rootTopic, x, label), insideCount(s.rootTopic, x)])]; },
    'gantt colours': (s) => ['t', 'u', 't1'].map((id) => rowColours(s.rootTopic, id)),
    outline: (s) => outlineRows(s.rootTopic, new Map() as never, '').filter((r) => !['f', 'g'].includes(r.id)),
    search: (s) => entriesIn(s.rootTopic).filter((e) => e.id !== 'f'),
  };
  for (const [name, read] of Object.entries(readers)) assert.deepEqual(read(sheet(true, page)), read(sheet(false, page)), `${say}: ${name} is the same with frames in the file`);

  // Folded and coloured (B5) change nothing for any of them: what is folded away is still in the file and still counts.
  const shut = sheet(true, page);
  Object.assign(findTopic(shut.rootTopic, 'f')![FRAME_KEY] as object, { color: 3, folded: ['n', 't'] });
  for (const [name, read] of Object.entries(readers)) if (name !== 'outline') assert.deepEqual(read(shut), read(sheet(false, page)), `${say}: ${name} is the same with a folded frame in the file`);

  // What does show one: the search finds its name, the outline has a row for it.
  const s = sheet(true, page), root = s.rootTopic, f = findTopic(root, 'f')!, g = findTopic(root, 'g')!;
  assert.deepEqual(entriesIn(root).filter((e) => ['f', 'g'].includes(e.id)).map((e) => [e.id, e.status ?? null]), [['f', null]], `${say}: found by its name, and an unnamed one is nothing to find`);
  assert.deepEqual([labelOf(f, true), labelOf(g, true), floatKind(f)], ['Trip', 'Boundary', 'frame']);
  assert.ok(outlineRows(root, new Map() as never, '').some((r) => r.id === 'f'), `${say}: a row in the outline`);
  // It is no task and nothing is made of it.
  assert.ok(isViewBox(f));
  const refused = { status: takesStatus(root, f), priority: takesPriority(root, f), tags: takesTags(root, f), time: takesWhen(root, f), sprint: canPin(root, f), door: canBeDoor(root, 'f'), file: canMoveOut(root, 'f'), board: canTurnIntoBoard(root, 'f'), gantt: canShowGantt(root, f), alone: canFocus(root, 'f'), 'a sprint box': canDropOnSprint(s, ['f'], 's') };
  assert.deepEqual(Object.entries(refused).filter(([, yes]) => yes).map(([k]) => k), [], `${say}: a frame takes none of these`);
  // Hide Done and a filter leave it as it is.
  for (const look of [{ hideDone: true, filter: {} }, { hideDone: false, filter: { tags: ['nowhere'] } }]) {
    const kept = detachedOf(hideView(root, root, look as never).tree);
    assert.ok(kept.some((t) => t.id === 'f') && kept.some((t) => t.id === 'g'), `${say}: always in sight (${JSON.stringify(look)})`);
  }
  // Edits near it do not touch it.
  const saved = (r: RawTopic): string => JSON.stringify([findTopic(r, 'f'), findTopic(r, 'g')]), was = saved(root);
  const before = structuredClone(root);
  addChild(root, 't');
  settleTasks(before, root, DAY);
  const made = capture(root, 'a new one', null, page ? belowPage(root) : undefined)!;
  assert.ok(made && !attached(f).length && !attached(g).length, `${say}: a captured line does not go into a frame`);
  uncapture(root, made);
  assert.equal(saved(root), was, `${say}: unchanged by edits beside it`);
}

// Turned into a page and back: the frame keeps its place round what is in it.
{
  const s = sheet(true), root = s.rootTopic;
  const off = (): number[] => { const f = findTopic(root, 'f')!.position as { x: number; y: number }, n = findTopic(root, 'n')!.position as { x: number; y: number }; return [Math.round(n.x - f.x), Math.round(n.y - f.y)]; };
  const was = off();
  turnIntoPage(root, lay(root), new Date(2026, 11, 1));
  assert.deepEqual([off(), centreOf(root) !== null], [was, true]);
  turnBack(root);
  assert.deepEqual(off(), was);
}

// A new Node on a page goes under the frame, not into it.
{
  const root = sheet(true, true).rootTopic;
  (findTopic(root, 'f')![FRAME_KEY] as { height: number }).height = 5000;
  for (const at of [belowPage(root), belowPage(root, lay(root))]) assert.ok(at.y > 5240, `below the frame (${at.y})`);
}

// Moved clear of what is there, a frame and what is in it stay together; a frame on the map is in nobody's way.
{
  const s = sheet(true), root = s.rootTopic;
  (root.children!.detached as RawTopic[]).push(frame('h', 'New', 40, 450, 300, 200), { id: 'm', title: 'x', formaNote: true, position: { x: 100, y: 600 }, width: 100 });
  placeClear(s, [['h', 'm']], () => lay(root));
  const h = findTopic(root, 'h')!.position as { y: number }, m = findTopic(root, 'm')!.position as { y: number };
  assert.ok(h.y > 520, `the edge of the frame counts (${h.y})`);
  assert.equal(m.y - h.y, 150);
  const lone: RawTopic = { id: 'z', title: 'x', formaNote: true, position: { x: 250, y: 400 }, width: 40 };
  (root.children!.detached as RawTopic[]).push(lone);
  placeClear(s, [['z']], () => lay(root));
  assert.deepEqual(lone.position, { x: 250, y: 400 }, 'on blank space in a frame a new note stays');
}

// Move to…: a frame is no branch and does not go under one. (The command leaves it out: screen/filing.ts.)
{
  const root = sheet(true).rootTopic;
  assert.ok(!branchList(root, []).some((b) => b.id === 'f' || b.id === 'g'));
  assert.ok(moveToBranch(root, ['u'], 'b'));
}

// Brought back from a file of its own: a frame with a note box in it floats here, one round trees only is a boundary round those branches.
{
  const here: RawSheet = { id: 'h', title: 'H', rootTopic: node('hr', {}, node('door', { formaDoor: { file: 'x.forma', id: 'root' } })) };
  assert.ok(bringIn(here, 'door', sheet(true, true)));
  assert.deepEqual(detachedOf(here.rootTopic).filter((t) => FRAME_KEY in t).map((t) => t.id), ['f']);
  assert.ok(boundariesOf(here.rootTopic).length > 0 && boundariesOf(here.rootTopic).every((b) => b.ids.every((id) => findTopic(findTopic(here.rootTopic, 'door')!, id))));
}

// Two devices: one pulls the frame larger, the other names it and moves a note into it; both stay. Deleted on one, untouched on the other: gone, its notes not.
{
  const doc = (s: RawSheet): XmindDoc => ({ entries: {}, sheets: [s] });
  const base = doc(sheet(true)), mine = structuredClone(base), theirs = structuredClone(base);
  (findTopic(mine.sheets[0].rootTopic, 'f')![FRAME_KEY] as { width: number }).width = 900;
  findTopic(theirs.sheets[0].rootTopic, 'f')!.title = 'Trip to town';
  findTopic(theirs.sheets[0].rootTopic, 'u')!.position = { x: 150, y: 400 };
  const got = mergeMaps(base, mine, theirs, 'mine'), f = findTopic(got.doc.sheets[0].rootTopic, 'f')!;
  assert.deepEqual([f.title, f[FRAME_KEY], findTopic(got.doc.sheets[0].rootTopic, 'u')!.position], ['Trip to town', { width: 900, height: 400 }, { x: 150, y: 400 }]);
  // Two corners of it pulled, or it was carried here and pulled there: both, never the corner of one with the size of the other.
  const rect = (edit: (a: Area) => Area, edit2: (a: Area) => Area, later: 'mine' | 'theirs' = 'theirs'): [Area, number, unknown] => {
    const [m, t] = [structuredClone(base), structuredClone(base)], at = (d: XmindDoc): RawTopic => findTopic(d.sheets[0].rootTopic, 'f')!;
    saveArea(at(m), edit(was));
    saveArea(at(t), edit2(was));
    (at(m)[FRAME_KEY] as { later?: number }).later = 1;
    const r = mergeMaps(base, m, t, later);
    return [savedArea(at(r.doc)), r.clashes.length, (at(r.doc)[FRAME_KEY] as { later?: number }).later];
  };
  const was = savedArea(findTopic(base.sheets[0].rootTopic, 'f')!);
  const left = (by: number) => (a: Area): Area => ({ ...a, x: a.x - by, w: a.w + by }), down = (a: Area): Area => ({ ...a, h: a.h + 90 }), gone200 = (a: Area): Area => ({ ...a, x: a.x + 200, y: a.y + 30 });
  assert.deepEqual(rect(left(200), down), [{ ...was, x: was.x - 200, w: was.w + 200, h: was.h + 90 }, 0, 1]);
  assert.deepEqual(rect(gone200, down), [{ ...was, x: was.x + 200, y: was.y + 30, h: was.h + 90 }, 0, 1]);
  assert.deepEqual(rect(left(200), gone200, 'mine'), [{ x: was.x, y: was.y + 30, w: was.w + 200, h: was.h }, 0, 1]);
  assert.deepEqual(rect(left(200), left(50)), [{ ...was, x: was.x - 50, w: was.w + 50 }, 1, 1], 'the same edge: the later one, and it is said');
  assert.deepEqual(rect(left(50), left(50)), [{ ...was, x: was.x - 50, w: was.w + 50 }, 0, 1]);
  assert.deepEqual(rect(gone200, left(0)), [{ ...was, x: was.x + 200, y: was.y + 30 }, 0, 1]);
  const gone = structuredClone(base);
  gone.sheets[0].rootTopic.children!.detached = detachedOf(gone.sheets[0].rootTopic).filter((t) => t.id !== 'f');
  const kept = detachedOf(mergeMaps(base, gone, structuredClone(base), 'mine').doc.sheets[0].rootTopic).map((t) => t.id);
  assert.deepEqual([kept.includes('f'), kept.includes('n')], [false, true]);
}

// A place to jump to: a link to a frame is found in the file.
assert.doesNotThrow(() => placesIn(sheet(true).rootTopic));

console.log('free frames and what reads floating Nodes ok');
