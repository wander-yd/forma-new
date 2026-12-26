// The clean copy of a Forma space (src/share/copy.ts): one space with everything in it that must not leave the owner's
// devices, and the copy has none of it; what is on the screen is there, as it is laid out here. Run with `npm test`.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import type { RawSheet, RawTopic } from '../xmind';
import { attached, detachedOf, findTopic } from '../xmind';
import { layoutTree, positionOf } from '../layout';
import { NOTE_SAMPLES, RICH_SAMPLES } from '../note.samples';
import { isNoteBox, noteOf, noteText, setNoteText, turnIntoMap } from '../note';
import { numberLabels } from '../note/numbers';
import { SRC_KEY, srcOf } from '../note/source';
import { boxOf } from '../note/checkbox';
import { freeFile } from '../attach/free';
import { roundsOf } from '../spans';
import { readDisplay } from '../board/display';
import { progressOf, statusOf } from '../board/model';
import { docOf, openOf } from '../dockey';
import { doorOf } from '../doorkey';
import { viewProblem } from '../board/branchview';
import { sprintBoxes } from '../sprint/box';
import { linesOf, namedLines } from '../connectors';
import { newFormaPage, readMap } from '../forma';
import { FIELDS, type FoundFile, type ShareCopy, makeCopy } from './copy';
import { TextMemo } from './textmemo';

type Json = Record<string, unknown>;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const node = (id: string, title: string, more: Json = {}, ...kids: RawTopic[]): RawTopic => ({ id, title, ...more, ...(kids.length ? { children: { attached: kids } } : {}) });
const note = (text: string): Json => ({ notes: { plain: { content: text }, realHTML: { content: '<p>SECRET-html</p>' } } });
const at = (x: number, y: number): Json => ({ position: { x, y } });
const all = (t: RawTopic): RawTopic[] => [t, ...['attached', 'detached', 'summary'].flatMap((l) => ((t.children?.[l] as RawTopic[] | undefined) ?? []).flatMap(all))];
const get = (c: ShareCopy, id: string): RawTopic => { const t = findTopic(c.copy.sheet.rootTopic, id) ?? all(c.copy.sheet.rootTopic).find((x) => x.id === id); assert.ok(t, `${id} is in the copy`); return t; };
const there = (c: ShareCopy, id: string): boolean => all(c.copy.sheet.rootTopic).some((x) => x.id === id);

/** The vault: a file is found by its name; "gone" is in the name of those that are not. */
const look = (link: string): FoundFile | null => (/gone/i.test(link) ? null
  : { path: `SECRET-folder/${link.split('/').pop()!}${/\.\w+$/.test(link) ? '' : '.md'}`, size: 1234, ...(/\.(?:png|jpg|webp)$/i.test(link) ? { natural: { w: 400, h: 200 } } : {}) });
const copyOf = (sheet: RawSheet, file = 'SECRET-folder/Trip.forma', otherSheets = 0): ShareCopy => makeCopy({ sheet, file, look, otherSheets });

// ---------------------------------------------------------------- everything that could leak, in one space

const plan = node('plan', 'Plan [[SECRET-dir/Diary|shown link]]', {
  ...note('shown note [[SECRET-dir/Other]]'), labels: ['shown-tag'], markers: [{ markerId: 'priority-1' }, { markerId: 'SECRET-marker' }], href: 'https://SECRET-href.example.com', customWidth: 240, branch: 'folded',
  formaKeep: { v: 1, lines: [{ n: 1, h: 'x', id: 'k', title: 'SECRET-deleted line', more: { labels: ['SECRET-tag'] } }] },
  formaSrc: { n: 0, up: -1, k: 0, line: '1. SECRET-old line', title: 'SECRET-old title', note: 'SECRET-old note', notes: [{ line: 'SECRET-old', gap: 0 }], gap: 0, indent: '', head: '1. ', style: 'num', mark: '1', ord: 1, from: 'SECRET-from', lid: 'SECRET-lid' },
  formaTask: { status: 'wip', rank: 'a0', done: '2026-12-24-SECRET', carried: 3, week: '2026-12-21', SECRETkey: 1 }, formaDate: { start: '2026-12-24', end: '2026-12-26' },
  formaOut: { to: 'SECRET-dir/Moved.forma' }, formaTree: { under: 'SECRET-page' }, formaSomethingNew: 'SECRET-new', style: { id: 'SECRET-style' }, image: { src: 'xap:SECRET-image' },
}, node('plan1', 'in a folded branch, shown'), node('plan2', '![[SECRET-dir/photo.jpg|300]]<!--crop:0,0.5,0,0--> and ![[SECRET-dir/clip.mp4]] and ![[SECRET-dir/clip2.mp4|shown name]]'));
plan.boundaries = [{ id: 'bound', range: '(0,1)', title: 'shown frame [[SECRET-dir/x|name]]', style: { id: 'SECRET' } }, { id: 'lost', range: '(7,9)', title: 'SECRET-undrawn frame' }];
plan.summaries = [{ id: 'brace', range: '(0,0)', topicId: 'sum' }, { id: 'brace2', range: '(8,9)', topicId: 'sum2' }];
plan.children!.summary = [node('sum', 'shown summary'), node('sum2', 'SECRET-undrawn summary')];
plan.children!.detached = [node('deep', 'SECRET-floating under a Node')];
plan.children!.callout = [node('call', 'SECRET-callout')];

const leaky: RawSheet = {
  id: 'sheet', title: 'SECRET-sheet name', theme: { id: 'SECRET-theme' }, extensions: [{ provider: 'SECRET-ext' }],
  formaSprints: [
    { id: 'now', name: 'shown sprint', start: '2026-12-21', end: '2026-12-27', goal: 'shown goal', SECRETkey: 1 },
    { id: 'old', name: 'SECRET-ended', start: '2026-12-14', end: '2026-12-20', ended: '2026-12-20', note: 'SECRET-sprint note', done: ['SECRET-done'], kept: ['SECRET-kept'], moved: [{ title: 'SECRET-moved', to: 'next' }] },
    { id: 'boxless', name: 'SECRET-sprint with no box', start: '2026-12-28', end: '2027-01-03' },
  ],
  relationships: [
    { id: 'l1', end1Id: 'plan', end2Id: 'box', title: 'shown words', style: { id: 'SECRET', properties: { 'line-color': '#ff0000', 'SECRET-prop': 'x', 'arrow-end-class': 'org.xmind.arrowShape.triangle' } }, controlPoints: { SECRET: 1 }, formaLine: { arrow: 'both', color: 2, bend: { x: 5, y: 6, SECRET: 1 }, SECRET: 1 } },
    { id: 'l2', end1Id: 'plan', end2Id: 'oldbox', title: 'SECRET-words of a line to an ended Sprint' },
    { id: 'l3', end1Id: 'plan', end2Id: 'nowhere', title: 'SECRET-words of a line to nothing' },
    { id: 'l4', end1Id: 'inKeep', end2Id: 'plan2', title: 'shown words of a line to a note' },
  ],
  rootTopic: {
    id: 'root', title: 'Trip', structureClass: 'org.xmind.ui.map.unbalanced', formaKeep: { v: 1, orphans: [{ n: 0, h: 'x', id: 'o', title: 'SECRET-orphan' }] },
    extensions: [{ provider: 'org.xmind.ui.map.unbalanced', content: [{ name: 'right-number', content: '2' }, { name: 'SECRET', content: 'x' }] }],
    children: {
      attached: [
        plan,
        node('door', 'shown door', { formaDoor: { file: 'SECRET-dir/Behind.forma', id: 'SECRET-id', seen: 'SECRET-seen' }, formaEnds: ['SECRET-end'], formaKanban: { open: true, folded: ['SECRET-id'] } }),
        node('md', 'shown md Node', { formaDoc: { file: 'SECRET-dir/Notes.md', view: 'branch', seen: 'SECRET-print', title: 'SECRET-was', draft: { text: 'SECRET-draft' } }, formaDocOpen: { rev: 7, head: '---\nSECRET: property\n---\n', tail: '\n', raw: 'SECRET-raw <!-- x -->', plain: 'SECRET-plain' }, ...note('shown md note <!-- SECRET-comment --> end %%SECRET-percent%%') }),
        node('board', 'shown board', { formaKanban: { open: true, hideReference: true, folded: ['plan', 'SECRET-id'], hidden: ['tags', 'SECRET-field'], doneOpen: ['SECRET-id2'], SECRET: 1 } }, node('ref', 'hidden by the board', { formaTask: { kind: 'reference' } })),
        node('table', '| a | b |\n| --- | --- |\n| shown cell | <!-- SECRET-cell -->c |'),
      ],
      detached: [
        node('box', 'shown box title', { ...at(0, 400), ...note('second line\n- [ ] shown to-do [[SECRET-dir/Z|zed]]\n![[SECRET-dir/pic.png]]\n<!-- SECRET-in box -->\n[words](obsidian://open?vault=SECRET-vault)'), formaKeep: { v: 1, lines: [{ n: 9, h: 'x', id: 'inKeep', title: 'SECRET-gone from the box' }], links: [{ id: 'l9', title: 'SECRET-kept line' }] } }),
        node('mdbox', 'Shopping', { ...at(500, 400), ...note('shown item'), formaNote: true, formaDoc: { file: 'SECRET-dir/Shopping.md', view: 'note', seen: 'SECRET' }, formaDocOpen: { rev: 1, head: '---\nkey: SECRET-value\n---\n' } }),
        node('mdgone', 'Lost', { ...at(500, 600), formaNote: true, formaDoc: { file: 'SECRET-dir/Lost.md', view: 'note', draft: { text: 'SECRET-draft' } } }),
        node('nowbox', 'SECRET-stale name', { ...at(0, 800), formaSprintBox: { sprint: 'now', width: 500, open: ['SECRET-id'], foldedCards: ['plan', 'SECRET-id'], foldedRows: ['lane:plan', 'lane:SECRET-id', '~cards'], SECRET: 1 } }, node('inbox', 'SECRET-under a Sprint box')),
        node('oldbox', 'SECRET-ended', { ...at(0, 1200), formaSprintBox: { sprint: 'old' } }),
        node('wheel', 'SECRET-wheel name', { ...at(900, 0), formaDaywheel: { width: 400, height: 340, look: { days: 'SECRET' } }, ...note('SECRET-wheel note') }),
        node('view', 'SECRET-stale view', { ...at(900, 400), formaView: { of: 'plan', as: 'kanban', width: 300, height: 200, display: { folded: ['plan1', 'SECRET-id'], SECRET: 1 } } }),
        node('viewgone', 'SECRET-view of a deleted branch', { ...at(900, 700), formaView: { of: 'nowhere', as: 'kanban' } }),
        node('viewfar', 'SECRET-view of another file', { ...at(900, 900), formaView: { of: 'plan', as: 'kanban', file: 'SECRET-dir/X.forma' } }),
        node('viewdoor', 'SECRET-view of a door', { ...at(900, 1000), formaView: { of: 'door', as: 'kanban' } }),
        node('frame', 'shown free frame', { ...at(1500, 0), formaFrame: { width: 300, height: 200, color: 3, folded: ['box', 'SECRET-id'], SECRET: 1 }, ...note('SECRET-frame note'), labels: ['SECRET-frame tag'] }),
        node('free', '![[SECRET-dir/pic.png]]', { ...at(1500, 500), formaFile: { crop: { l: 0, t: 0, r: 0.5, b: 0 }, SECRET: 1 }, ...note('SECRET-note of a picture') }),
        node('pdf', '![[SECRET-dir/Report.pdf]]', { ...at(1500, 800), formaFile: {} }),
        node('gone', '![[SECRET-dir/gone.png]]', { ...at(1500, 900), formaFile: {} }),
      ],
      SECRETlist: [node('odd', 'SECRET-unknown list')],
    },
  },
};
const before = clone(leaky), out = copyOf(leaky, undefined, 2), sent = JSON.stringify(out.copy);
{
  assert.deepEqual(leaky, before, 'the space itself is only read');
  const at0 = sent.indexOf('SECRET');
  assert.equal(at0, -1, `not in the copy: ${sent.slice(Math.max(0, at0 - 120), at0 + 60)}`);
  for (const w of ['obsidian:', 'formaKeep', 'formaEnds', 'formaOut', 'formaTree', 'realHTML', 'Diary', 'theme']) assert.ok(!sent.includes(w), `no ${w} in the copy`);
  for (const w of ['shown link', 'shown note', 'shown-tag', 'in a folded branch, shown', 'shown name', 'shown frame', 'shown summary', 'shown sprint', 'shown goal', 'shown words', 'shown words of a line to a note', 'shown door', 'shown md Node',
    'shown md note', 'shown board', 'hidden by the board', 'shown cell', 'shown box title', 'second line', 'shown to-do', 'shown item', 'shown free frame', 'Report.pdf', 'clip.mp4', 'gone.png', 'Notes.md', 'Shopping.md']) assert.ok(sent.includes(w), `"${w}" is in the copy`);
  assert.equal(out.copy.title, 'Trip');
  assert.equal(JSON.stringify(copyOf(leaky, undefined, 2)), JSON.stringify(out), 'the same space gives the same copy');
}
console.log('share/copy: nothing that is not on the screen comes along ok');

// ---- each thing as it should be
{
  const p = get(out, 'plan'), kids = attached(p);
  assert.equal(p.title, 'Plan shown link');
  assert.equal(noteOf(p), 'shown note Other');
  assert.deepEqual([p.labels, p.markers, p.customWidth, p.branch], [['shown-tag'], [{ markerId: 'priority-1' }], 240, 'folded']);
  assert.deepEqual(p.formaTask, { status: 'wip', rank: 'a0', carried: 3 });
  assert.deepEqual(p.formaDate, { start: '2026-12-24', end: '2026-12-26' });
  assert.deepEqual(kids.map((k) => k.id), ['plan1', 'plan2'], 'the ids stay');
  assert.deepEqual(roundsOf(out.copy.sheet.rootTopic).map((b) => [b.entry.id, b.ids, b.topic?.id ?? null]), [['bound', ['plan1', 'plan2'], null], ['brace', ['plan1'], 'sum']]);

  // Pictures get a number, are drawn as large as here, and the crop is cut from the picture itself.
  assert.equal(kids[1].title, '![[1.jpg|300x75]] and ![[clip.mp4]] and ![[File.mp4|shown name]]');
  assert.deepEqual(out.pictures.map((x) => [x.name, x.path, x.crop]), [
    ['1.jpg', 'SECRET-folder/photo.jpg', { l: 0, t: 0.5, r: 0, b: 0 }], ['2.png', 'SECRET-folder/pic.png', null], ['3.png', 'SECRET-folder/pic.png', { l: 0, t: 0, r: 0.5, b: 0 }],
  ], 'what each picture is made from stays beside the copy');
  assert.deepEqual(out.copy.files, [{ name: 'clip.mp4', size: 1234 }, { name: 'File.mp4', size: 1234 }, { name: 'Report.pdf', size: 1234 }]);
  assert.ok(freeFile(get(out, 'free'), true), 'a picture on the space still is one');
  assert.deepEqual(get(out, 'free').formaFile, {});
  assert.ok(freeFile(get(out, 'pdf'), true));
  assert.equal(get(out, 'gone').title, 'gone.png', 'a picture that is not in the vault: its name');

  assert.equal(noteText(get(out, 'box')), 'shown box title\nsecond line\n- [ ] shown to-do zed\n![[2.png|400x200]]\n\nwords');
  assert.deepEqual(['box', 'mdbox', 'mdgone'].map((id) => isNoteBox(get(out, id), true)), [true, true, true]);
  assert.deepEqual(docOf(get(out, 'mdbox')), { file: 'Shopping.md', view: 'note' });
  assert.deepEqual([openOf(get(out, 'mdbox')) !== null, openOf(get(out, 'mdgone')) !== null], [true, false], 'an .md that is not here is not there either');
  assert.ok(doorOf(get(out, 'door')), 'a door still is one');
  assert.equal(get(out, 'door').formaKanban, undefined, 'and no board: its cards are not here');
  assert.deepEqual(readDisplay(get(out, 'board').formaKanban).folded, ['plan']);
  assert.deepEqual(readDisplay(get(out, 'board').formaKanban).hidden, ['tags']);

  const sheet = out.copy.sheet;
  assert.deepEqual(sprintBoxes(sheet).map((b) => [b.topic.id, b.topic.title, b.info.foldedRows]), [['nowbox', 'shown sprint', ['lane:plan', '~cards']]]);
  assert.equal(there(out, 'oldbox'), false);
  assert.equal(viewProblem(sheet.rootTopic, get(out, 'view')), null);
  assert.deepEqual([there(out, 'viewgone'), there(out, 'viewfar'), there(out, 'viewdoor')], [false, false, false]);
  assert.deepEqual([get(out, 'wheel').title, get(out, 'wheel').formaDaywheel], ['Daywheel', { width: 400, height: 340 }]);
  assert.deepEqual(get(out, 'frame').formaFrame, { width: 300, height: 200, color: 3, folded: ['box'] });

  const lines = linesOf(sheet);
  assert.deepEqual(lines.map((l) => [l.id, l.end1Id, l.end2Id]), [['l1', 'plan', 'box'], ['l4', 'box', 'plan2']], 'a line to words in a note box ends at the box');
  assert.deepEqual(lines[0].formaLine, { arrow: 'both', color: 2, bend: { x: 5, y: 6 } });
  assert.deepEqual(lines[0].style, { properties: { 'line-color': '#ff0000', 'arrow-end-class': 'org.xmind.arrowShape.triangle' } });

  assert.deepEqual({ ...out.report }, { doors: 1, daywheels: 1, links: 4, lines: 1, endedSprints: 1, views: 3, missing: 2, otherSheets: 2, folded: 2, notes: ['Notes', 'Shopping'], hiddenReference: 1 });
}
console.log('share/copy: each thing as the screen has it ok');

// ---- what was held back is known here, by Node (§10: a Node that comes back changed must not lose it)
{
  assert.deepEqual(out.withheld.plan.filter((k) => /^(?:formaKeep|formaSrc|title|notes|formaTask|image|href|formaSomethingNew)$/.test(k)).sort(), ['formaKeep', 'formaSomethingNew', 'formaSrc', 'formaTask', 'href', 'image', 'notes', 'title']);
  assert.equal(out.withheld.plan1, undefined, 'nothing of a plain Node');
  assert.ok(out.withheld[''].includes('theme') && out.withheld[''].includes('relationships'));
}

// ---------------------------------------------------------------- it looks as it does here

const measure = (t: string): { w: number; h: number } => ({ w: 20 + Math.max(...t.split('\n').map((l) => l.length)) * 8, h: 10 + 20 * t.split('\n').length });
const noteSize = (t: string, w?: number): { w: number; h: number; lines: string[] } => ({ ...measure(t), ...(w ? { w } : {}), lines: t.split('\n') });
/** Two maps laid out, without the words of links. */
const sameLook = (sheet: RawSheet, what: string): ShareCopy => {
  const c = copyOf(sheet, 'Trip.forma'), a = sheet.rootTopic, b = c.copy.sheet.rootTopic;
  assert.deepEqual(JSON.parse(JSON.stringify(layoutTree(b, measure, noteSize))), JSON.parse(JSON.stringify(layoutTree(a, measure, noteSize))), `${what}: laid out the same`);
  assert.deepEqual([...numberLabels(b)], [...numberLabels(a)], `${what}: the numbers`);
  for (const t of all(a)) {
    const u = findTopic(b, t.id)!;
    assert.deepEqual([statusOf(u), progressOf(u)], [statusOf(t), progressOf(t)], `${what}: status of ${t.id}`);
    assert.equal(srcOf(t) && boxOf(srcOf(t)!.head), srcOf(u) && boxOf(srcOf(u)!.head), `${what}: check box of ${t.id}`);
  }
  assert.deepEqual([...namedLines(c.copy.sheet).keys()], [...namedLines(sheet).keys()]);
  return c;
};
{
  const root = node('root', 'Root', { formaBalanced: 1 }, node('a', 'A\nwith a second line', { formaAway: 1, formaColour: 4 }, node('a1', 'A1', { formaTask: { status: 'done' } }), node('a2', 'A2')), node('b', 'B', { growSide: 'left' }, node('b1', '**B1** and [web](https://example.com/)')), node('c', 'C', { branch: 'folded' }, node('c1', 'C1')));
  root.children!.detached = [node('n', 'a note', at(0, 400)), node('m', 'a map', { ...at(600, 0), growSide: 'left', formaNote: false }, node('m1', 'M1')), node('nopos', 'nowhere'), node('d', 'no note', { ...at(-500, 90), formaNote: false })];
  attached(root)[0].boundaries = [{ range: 'master', title: 'All' }];
  sameLook({ id: 's', rootTopic: root, relationships: [{ id: 'x', end1Id: 'a1', end2Id: 'n' }] }, 'a map');
}
// Every note there is a sample of, as a box and turned into Nodes.
for (const { name, text } of [...NOTE_SAMPLES, ...RICH_SAMPLES] as { name: string; text: string }[]) {
  if (/\[\[|<!--|\]\(/.test(text)) continue; // (links and pictures become other words: share/text.test.ts)
  const make = (): RawSheet => { const n: RawTopic = { id: 'n', title: '', position: { x: 10, y: 20 } }; setNoteText(n, text); return { id: 's', rootTopic: { id: 'root', title: 'Root', children: { detached: [n] } } }; };
  const c = copyOf(make());
  if (text.trim() !== '') assert.equal(isNoteBox(get(c, 'n'), true), isNoteBox(detachedOf(make().rootTopic)[0], true), name);
  const map = make();
  turnIntoMap(map, 'n');
  for (const t of all(map.rootTopic)) if (t[SRC_KEY]) assert.ok(srcOf(t));
  const d = copyOf(map);
  assert.deepEqual([...numberLabels(d.copy.sheet.rootTopic)], [...numberLabels(map.rootTopic)], `${name}: numbers`);
  for (const t of all(map.rootTopic)) assert.equal(isNoteBox(get(d, t.id), detachedOf(map.rootTopic).includes(t)), isNoteBox(t, detachedOf(map.rootTopic).includes(t)), `${name}: ${t.id} is what it was`);
}
// A page: its title is the file's name when it has none, and it still is one.
{
  const page = readMap(newFormaPage(new Date('2026-12-25T10:00:00Z'))).sheets[0];
  page.rootTopic.title = '';
  page.rootTopic.formaPage = { ...(page.rootTopic.formaPage as Json), SECRET: 1 };
  const c = copyOf(page, 'SECRET-folder/My trip.forma');
  assert.equal(c.copy.title, 'My trip');
  assert.ok(c.copy.sheet.rootTopic.formaPage && !JSON.stringify(c.copy).includes('SECRET'));
}
// A floating thing with no place is where it is drawn, also when one before it stayed here.
{
  const root = node('root', 'R');
  root.children = { detached: [node('v', '', { formaView: { of: 'nowhere', as: 'kanban' } }), node('w', 'words')] };
  const c = copyOf({ id: 's', rootTopic: root });
  const here = layoutTree(root, measure, noteSize).find((b) => b.id === 'w')!, now = layoutTree(c.copy.sheet.rootTopic, measure, noteSize).find((b) => b.id === 'w')!;
  assert.deepEqual([now.x, now.y], [here.x, here.y]);
  assert.ok(positionOf(get(c, 'w')));
}
// A Boundary round one Node with nothing under it goes too, and a line can end at it (found by the review of S1).
{
  const a = node('a', 'A', { boundaries: [{ id: 'b1', range: 'master', title: 'Frame' }] });
  const c = copyOf({ id: 's', rootTopic: node('r', 'R', {}, a, node('b', 'B')), relationships: [{ id: 'l', end1Id: 'b1', end2Id: 'b' }] });
  assert.deepEqual(get(c, 'a').boundaries, [{ id: 'b1', range: 'master', title: 'Frame' }]);
  assert.equal(namedLines(c.copy.sheet).size, 1);
}
// A picture under a Node: its side, colour and width, and its status as a card (found by the review of S1).
{
  const pic = node('p', '![[a.png|100x50]]', { formaFile: {}, formaAway: 1, formaColour: 3, formaTask: { status: 'done', rank: 'a', done: '2026-12-24' }, labels: ['SECRET'], ...note('SECRET') });
  const root = node('r', 'R', { formaKanban: { open: true } }, node('k', 'K'), pic);
  const p = get(copyOf({ id: 's', rootTopic: root }), 'p');
  assert.deepEqual([p.formaAway, p.formaColour, p.formaTask, p.labels, p.notes], [1, 3, { status: 'done', rank: 'a' }, undefined, undefined]);
}
// (Found by the third review of S1.)
{
  const root = node('r', 'R', {}, node('a', 'A', { formaTask: { status: 'wip', rank: 'a'.repeat(400) } }));
  const wheel = node('w', 'W', { ...at(0, 300), formaDaywheel: {}, boundaries: [{ id: 'bb', range: '(0,0)', title: 'SECRET' }, { id: 'own', range: 'master', title: 'SECRET' }] }, node('k', 'SECRET'));
  const box = (id: string, sprint: string, title: string): RawTopic => node(id, title, { ...at(0, 600), formaSprintBox: { sprint } });
  root.children!.detached = [wheel, box('b1', 'now', 'SECRET-stale'), box('b2', 'now', 'Second words'), box('b3', 'gone', 'Its Sprint is gone'), node('f', 'Frame', { ...at(900, 0), formaFrame: { width: 200, height: 100, folded: ['nb'] } }), node('nb', 'in the folded frame', at(900, 0))];
  const c = copyOf({ id: 's', rootTopic: root, formaSprints: [{ id: 'now', name: 'Now', start: '2026-12-21', end: '2026-12-27' }], relationships: [{ id: 'l', end1Id: 'bb', end2Id: 'a', title: 'SECRET' }] });
  assert.ok(!JSON.stringify(c.copy).includes('SECRET'), 'what is round a Node that stays here stays here');
  assert.equal((get(c, 'a').formaTask as Json).rank, 'a'.repeat(400), 'a card keeps its place, however often cards were moved');
  assert.deepEqual([get(c, 'b2').title, get(c, 'b3').title, get(c, 'b2').formaSprintBox], ['Second words', 'Its Sprint is gone', undefined], 'a second box of a Sprint is drawn as a Node: it goes as one');
  assert.equal(isNoteBox(get(c, 'b2'), true), isNoteBox(detachedOf(root)[2], true));
  assert.deepEqual([c.report.endedSprints, c.report.folded], [0, 1], 'and what is folded away is counted');
}
// (Found by the fourth review of S1.)
{
  const task = node('t', 'Task', { formaTask: { status: 'done', carried: 3 } }, node('p', '![[gone.png|300x200]]', { formaFile: {} }));
  const board = node('b', 'Board', { formaKanban: { open: true }, labels: ['SECRET'] }, node('c', 'C', { labels: ['x'], formaDate: { start: '2026-12-24' }, markers: [{ markerId: 'priority-2' }] }));
  const root = node('r', 'R', { formaDate: { start: '1999-01-01' }, labels: ['y'] }, task, board, node('tab', '| a | b |\n| --- | --- |\n| c | d |', { labels: ['SECRET'] }));
  root.children!.detached = [node('n', 'a note', { ...at(0, 300), formaNote: true, labels: ['z'], formaDate: { start: '1999-01-01' }, markers: [{ markerId: 'priority-1' }] })];
  const c = copyOf({ id: 's', rootTopic: root });
  assert.deepEqual([progressOf(get(c, 't')), statusOf(get(c, 't')), get(c, 'p').title], [null, 'done', 'gone.png'], 'a picture that is not in the vault is no task');
  assert.equal((get(c, 't').formaTask as Json).carried, 3, 'a card in a Sprint box says how often it was carried');
  assert.ok(!/SECRET|1999|priority-1/.test(JSON.stringify(c.copy)), 'a tag, time or priority that is drawn nowhere stays here');
  assert.deepEqual(['r', 'n', 'c'].map((id) => get(c, id).labels), [['y'], ['z'], ['x']]);
  assert.ok(get(c, 'c').formaDate && get(c, 'c').markers);
}
// Files: one card for the same file, also when a page of it is named; a number when two are called the same.
{
  const look2 = (link: string): FoundFile => ({ path: link.includes('/') ? link : `x/${link}`, size: 1 });
  const c = makeCopy({ sheet: { id: 's', rootTopic: node('r', '![[x/Plan.pdf#page=3]] ![[Plan.pdf]] ![[y/Plan.pdf]] ![[y/Plan.pdf|ours]] ![[y/a.mp3|song]]') }, file: 'T.forma', look: look2 });
  assert.equal(c.copy.sheet.rootTopic.title, '![[Plan.pdf]] ![[Plan.pdf]] ![[Plan 2.pdf]] ![[File.pdf|ours]] ![[File.mp3|song]]');
  assert.deepEqual(c.files.map((f) => [f.name, f.path]), [['Plan.pdf', 'x/Plan.pdf'], ['Plan 2.pdf', 'y/Plan.pdf'], ['File.pdf', 'y/Plan.pdf'], ['File.mp3', 'y/a.mp3']]);
}
// Damaged fields: nothing but what is expected gets through, and nothing breaks.
{
  const bad: Json = { labels: 'SECRET', markers: { SECRET: 1 }, formaTask: 'SECRET', formaKanban: ['SECRET'], formaDate: { start: 'SECRET' }, formaColour: 'SECRET', formaNumbers: 'SECRET', customWidth: 'SECRET', structureClass: 'SECRET', formaGantt: { open: 'SECRET', scale: 'SECRET' },
    formaSrc: { n: 'SECRET', head: 'SECRET', style: 'SECRET', indent: 'SECRET' }, formaDoor: { file: 1, id: 'SECRET' }, formaDoc: { file: 'SECRET.md', view: 'SECRET' }, boundaries: 'SECRET', summaries: [{ range: 'SECRET' }], growSide: 'SECRET', branch: 'SECRET', formaPage: 'SECRET', formaFile: 'SECRET', formaIds: ['SECRET'], formaView: 'SECRET', formaFrame: 'SECRET' };
  const root = node('root', 'R', bad, node('a', 'A', bad, node('b', 'B')));
  root.children!.detached = [node('c', 'C', { ...bad, position: { x: 'SECRET' } })];
  for (const key of ['formaView', 'formaFrame', 'formaSprintBox', 'formaDaywheel', 'formaFile']) (root.children!.detached as RawTopic[]).push(node(key, 'D', { [key]: { of: 'SECRET', as: 'SECRET', sprint: 'SECRET', width: 'SECRET', folded: 'SECRET', crop: 'SECRET', look: 'SECRET' } }));
  const c = copyOf({ id: 's', rootTopic: root, relationships: [{ end1Id: 'a', end2Id: 'b', title: { SECRET: 1 }, formaLine: 'SECRET', style: 'SECRET' }, 'SECRET'], formaSprints: 'SECRET' }, 'Trip.forma');
  assert.ok(!JSON.stringify(c.copy).includes('SECRET'), JSON.stringify(c.copy));
}
// Random maps with every field on any Node: laid out the same, with the same ids. N=20000 for a long run.
{
  let seed = 7;
  const rnd = (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  const some: (() => Json)[] = [
    () => ({ formaNote: rnd(2) === 0 }), () => note(['one', '- a\n- b', '| a |\n| --- |\n| b |'][rnd(3)]), () => ({ formaSrc: { n: 1, up: -1, k: 0, line: '2. x', title: 'x', gap: 0, indent: '  ', head: ['2. ', '(b) ', '- [x] ', '1) [ ] ', '## ', ''][rnd(6)], style: ['num', 'alpha', 'bullet', 'plain'][rnd(4)], mark: '2', ord: 2 } }),
    () => ({ branch: 'folded' }), () => ({ customWidth: 80 + rnd(300) }), () => ({ growSide: rnd(2) ? 'left' : 'right' }), () => ({ formaAway: 1 }), () => ({ formaBalanced: 1 }), () => ({ formaCentre: 1 }), () => ({ formaNumbers: rnd(2) === 0 }),
    () => ({ labels: ['x', 'y'].slice(rnd(2)) }), () => ({ formaTask: { status: ['wip', 'done'][rnd(2)], ...(rnd(3) ? {} : { kind: 'reference' }), ...(rnd(3) ? {} : { manual: 'done' }) } }), () => ({ formaDate: { start: '2026-12-24' } }), () => ({ formaFile: {} }), () => ({ formaFile: { crop: { l: 0.1, t: 0, r: 0, b: 0.2 } } }),
    () => ({ title: ['![[a.png|100x50]]', '![[b.pdf]]', '| a | b |\n| --- | --- |\n| c | d |', '', '**bold** `code`', '- item\n- two', '1. x'][rnd(7)] }), () => ({ formaDoc: { file: 'Notes.md', view: 'note' }, ...(rnd(2) ? { formaDocOpen: { rev: 1 } } : {}) }), () => ({ formaDoor: { file: 'Other.forma', id: 'z' } }),
    () => ({ title: '![[a.png|100x50]]', formaFile: {}, formaAway: 1, formaColour: 3 }), () => ({ structureClass: 'org.xmind.ui.map.unbalanced' }), () => ({ boundaries: [{ id: `b${rnd(9)}`, range: ['(0,0)', '(0,1)', 'master', '(1,3)'][rnd(4)], title: 'B' }] }), () => ({ formaFrame: { width: 200, height: 100 } }), () => ({ formaDaywheel: {} }), () => ({ formaKanban: { open: rnd(2) === 0, grouping: 'auto' } }),
  ];
  for (let run = 0; run < Number(process.env.N ?? 400); run++) {
    let id = 0;
    const make = (depth: number): RawTopic => {
      const t = node(`t${id++}`, ['Node', 'Two\nlines', 'A longer title'][rnd(3)]);
      for (let k = rnd(4); k > 0; k--) Object.assign(t, some[rnd(some.length)]());
      if (t.formaDoor || t.formaDoc) delete t.formaFile; // (a picture is never one)
      if (t.formaFile) delete t.formaNote; // (nor a note box)
      const kids = depth < 3 ? Array.from({ length: rnd(4) }, () => make(depth + 1)) : [];
      if (kids.length > 0) t.children = { attached: kids };
      if (kids.length > 1 && rnd(4) === 0) { t.summaries = [{ id: `s${id}`, range: '(0,1)', topicId: `t${id}` }]; t.children!.summary = [make(3)]; }
      return t;
    };
    /** (A Daywheel or a frame shows nothing else that its Node holds: that stays, so there is none to compare.) */
    const box = (t: RawTopic): RawTopic => (t.formaDaywheel ? node(t.id, 'Daywheel', { formaDaywheel: {} }) : t.formaFrame ? node(t.id, 'Frame', { formaFrame: { width: 200, height: 100 } }) : t);
    const root = make(0);
    delete root.formaDoc; delete root.formaDocOpen; delete root.formaDoor;
    root.children = { ...root.children, detached: Array.from({ length: rnd(5) }, () => ({ ...box(make(1)), ...(rnd(4) ? at(rnd(900), rnd(900)) : {}) })) };
    const sheet: RawSheet = { id: 's', rootTopic: root }, was = clone(sheet), c = copyOf(sheet), now = c.copy.sheet.rootTopic;
    assert.deepEqual(sheet, was);
    const lay = (r: RawTopic): unknown => clone(layoutTree(r, (x) => measure(x.replace(/\[\[\d+\.png\|[\dx]+/, '[[a.png|100x50')), noteSize)).map((b) => ({ ...b, title: '', lines: [], folded: b.folded && b.hiddenChildren > 0, doc: undefined, docMark: undefined, doorMark: undefined }));
    if (process.env.ONLY && Number(process.env.ONLY) !== run) continue;
    const say = `run ${run}: ${JSON.stringify(sheet)}\n${JSON.stringify(c.copy.sheet)}`;
    try { assert.deepEqual(lay(now), lay(root)); assert.deepEqual([...numberLabels(now)], [...numberLabels(root)]);
      for (const t of all(root).slice(1)) { const u = all(now).find((x) => x.id === t.id); if (u && !/^(?:Daywheel|Frame)$/.test(t.title ?? '') && !t.formaDoor && !(freeFile(t, true) && detachedOf(root).includes(t))) assert.deepEqual([statusOf(u), u.formaColour], [statusOf(t), t.formaColour], t.id); }
    } catch (e) { console.log(say); throw e; }
  }
}
console.log('share/copy: it looks as it does here ok');

// ---------------------------------------------------------------- a new field is decided, or this fails

// Every formaXyz the sources write as a word, .formaXyz or formaXyz: is a field of the file ([FIELDS]: does it go along?) or one of these.
{
  const NOT_IN_FILE: Record<string, string> = {
    formaTabName: 'the tab\'s own state', formaWhen: 'a ProseMirror plugin', formaTokens: 'a ProseMirror plugin', formaFocus: 'the tab\'s own state', formaDisplay: 'the tab\'s own state',
    formaLines: 'a number in the link list', formaKeys: 'a setting', formaAt: 'when a file was saved, in memory',
  };
  const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(`${dir}/${f}`).isDirectory() ? files(`${dir}/${f}`) : /\.ts$/.test(f) && !/\.test\.ts$|\.samples\.ts$/.test(f) ? [`${dir}/${f}`] : []));
  const found = new Map<string, string>();
  for (const f of files('src')) {
    if (f.startsWith('src/share/')) continue;
    const text = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/.*$/gm, '');
    for (const m of text.matchAll(/(['"`])(forma[A-Z]\w*)\1|\.(forma[A-Z]\w*)\b(?!\()|\b(forma[A-Z]\w*)\??:/g)) { const field = m[2] ?? m[3] ?? m[4]; if (!found.has(field)) found.set(field, f); }
  }
  assert.ok(found.size >= 20, 'the fields were found');
  for (const [field, f] of found) if (!FIELDS[field]) assert.ok(NOT_IN_FILE[field], `${f} writes "${field}": decide in src/share/copy.ts FIELDS whether it goes into a copy that is shared (docs/design/share-link.md §3)`);
  for (const field of Object.keys(FIELDS)) assert.ok(found.has(field), `${field} is on the list and nowhere in the sources`);
  // What the list says stays is not in the copy, and nothing is there that it does not say.
  const used = new Set([...sent.matchAll(/"(forma[A-Z]\w*)":/g)].map((m) => m[1]));
  for (const field of used) assert.ok(FIELDS[field] !== 'stays' && FIELDS[field], `${field} is in the copy: the list says it stays`);
}
console.log('share/copy: every field is decided ok');

// ---------------------------------------------------------------- S6: files behind doors, and files that stay

const home: RawSheet = {
  id: 's', title: '', rootTopic: node('home', 'Trip', {}, ...[
    node('d1', 'Money', { formaDoor: { file: 'SECRET-dir/Money.forma', id: 'money', seen: 'SECRET-seen' } }),
    node('d2', 'Diary', { formaDoor: { file: 'SECRET-dir/Diary.forma', id: 'diary' } }),
    node('v', '![[SECRET-dir/talk.mp4]] ![[SECRET-dir/plan.pdf]]'),
  ]),
};
const money: RawSheet = {
  id: 'm', title: 'SECRET-sheet', rootTopic: node('money', 'Money', { formaKeep: { v: 1, orphans: [{ title: 'SECRET-orphan' }] } }, ...[
    node('yen', 'yen ![[SECRET-dir/coins.png]] [[SECRET-dir/Bank|the bank]]', note('<!-- SECRET-comment -->paid %%SECRET-percent%%')),
    node('back', 'Trip', { formaDoor: { file: 'SECRET-dir/Trip.forma', id: 'home' } }),
    node('d3', 'Diary', { formaDoor: { file: 'SECRET-dir/Diary.forma', id: 'diary' } }),
  ]),
};
const opened = (o: { behind?: boolean; sends?: (f: FoundFile) => boolean } = {}) => makeCopy({
  sheet: home, file: 'SECRET-folder/Trip.forma', look, ...(o.sends ? { sends: o.sends } : {}),
  ...(o.behind ? { behind: [{ file: 'SECRET-dir/Money.forma', sheet: money }], opens: (d: { id: string }) => ({ money: 'SECRET-dir/Money.forma', home: 'SECRET-folder/Trip.forma' })[d.id] ?? null } : {}),
});

{
  const c = opened({ behind: true }), behind = c.copy.behind!;
  assert.deepEqual(behind.map((b) => [b.name, b.title]), [['Money.forma', 'Money']]);
  const inside = (id: string): RawTopic => all(behind[0].sheet.rootTopic).find((t) => t.id === id)!;
  assert.deepEqual(doorOf(get(c, 'd1')), { file: 'Money.forma', id: 'money' });
  assert.deepEqual(doorOf(inside('back')), { file: 'Trip.forma', id: 'home' });
  assert.deepEqual([doorOf(get(c, 'd2')), doorOf(inside('d3'))], [{ file: 'Not shared', id: 'not-shared' }, { file: 'Not shared', id: 'not-shared' }]);
  // (Every door of the copy is said, as it is here: the window lists the files behind them.)
  assert.deepEqual(c.doors.map((d) => [d.title, d.door.id]), [['Money', 'money'], ['Diary', 'diary'], ['Trip', 'home'], ['Diary', 'diary']]);
  assert.equal(c.report.doors, 2);
  // The space behind the door is copied by the same list: nothing of its private parts, its pictures numbered with the rest.
  assert.ok(!JSON.stringify(c.copy).includes('SECRET'), JSON.stringify(c.copy));
  assert.deepEqual(c.pictures.map((p) => p.name), ['1.png']);
  assert.ok(inside('yen').title!.startsWith('yen ![[1.png'));
}
console.log('share/copy: a door whose file goes along leads into the copy, and back; the others are only doors ok');
{
  const c = opened();
  assert.equal(c.copy.behind, undefined);
  assert.deepEqual(doorOf(get(c, 'd1')), { file: 'Not shared', id: 'not-shared' });
  assert.equal(c.report.doors, 2);
}
console.log('share/copy: with nothing ticked a door brings nothing of its file ok');
{
  const c = opened({ sends: (f) => !f.path.endsWith('.mp4') });
  assert.deepEqual(c.copy.files, [{ name: 'talk.mp4', size: 1234, off: true }, { name: 'plan.pdf', size: 1234 }]);
  assert.deepEqual(c.files.map((f) => [f.name, f.off ?? false]), [['talk.mp4', true], ['plan.pdf', false]]);
}
console.log('share/copy: a file that stays here goes by its name and size only ok');
{ // With the texts of the copy before: the same copy, and only what changed is read again. A picture is asked for each time.
  const memo = new TextMemo(), sheet = clone(leaky), make = (m?: TextMemo, find = look): ShareCopy => makeCopy({ sheet, file: 'SECRET-folder/Trip.forma', look: find, ...(m ? { memo: m } : {}) });
  assert.deepEqual(make(memo), make());
  const first = memo.read;
  assert.deepEqual(make(memo), make());
  const withFiles = memo.read - first;
  assert.ok(withFiles > 0 && withFiles < first / 2, `only the texts with files are read again (${withFiles} of ${first})`);
  sheet.rootTopic.title = 'Trip to [[SECRET-dir/Rome|shown Rome]]';
  assert.deepEqual(make(memo), make());
  assert.equal(memo.read, first + 2 * withFiles + 1);
  const none = (): null => null;
  assert.deepEqual(make(memo, none), make(undefined, none), 'a picture that is gone from the vault');
}
console.log('share/copy: a copy made after another reads only the texts that changed ok');
