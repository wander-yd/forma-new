// The map view's modules (src/mapview/): the event bus, the menus as data, and the rule that the modules
// don't import each other. The menus running in the real view are checked by smoke/map.mjs. Run with `npm test`.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Menu } from 'obsidian';
import { RawSheet, RawTopic, findTopic } from '../xmind';
import type { Box } from '../layout';
import { setDisplay } from '../board/display';
import { layoutTree } from '../layout';
import { textToNote, turnIntoBoard } from '../note';
import { Bus } from '../core/bus';
import type { Command, MenuEntry } from '../viewhost';
import { type MapHost, viewBottom } from './host';
import { drawMenu, laneMenu } from '../viewmenu';
import { REMOVE_VIEW, copyPictureItem } from '../menuitems';
import { hintText } from '../hinttext';
import { barMore, blankMenu, boundaryMenu, cardMenu, contextItems, frameMenu, ganttRowMenu, moreMenu, topicMenu, withPitch } from './menus';
import { GANTT_KEY } from '../ganttkey';

// ---------------------------------------------------------------- bus

{
  const bus = new Bus<{ ping: [number]; pong: [] }>();
  const got: string[] = [];
  const stop = bus.on('ping', (n) => got.push(`a${n}`));
  bus.on('ping', (n) => got.push(`b${n}`));
  bus.emit('ping', 1);
  stop();
  bus.emit('ping', 2);
  bus.emit('pong'); // nobody listens: nothing happens
  assert.deepEqual(got, ['a1', 'b1', 'b2'], 'listeners run in order; a stopped one no longer hears');
  // A listener that stops itself while running does not upset the others.
  const once: string[] = [];
  const off = bus.on('pong', () => { once.push('x'); off(); });
  bus.on('pong', () => once.push('y'));
  bus.emit('pong');
  bus.emit('pong');
  assert.deepEqual(once, ['x', 'y', 'y']);
  bus.clear();
  bus.emit('ping', 3);
  assert.deepEqual(got, ['a1', 'b1', 'b2'], 'clear stops every listener');
}

// --------------------------------------------------------------- menus

function map(): RawTopic {
  const note = textToNote('Shopping\n- eggs\n- milk');
  note.id = 'note';
  note.position = { x: 0, y: 260 };
  return {
    id: 'root', title: 'Central',
    children: {
      attached: [
        { id: 'a', title: 'A', children: { attached: [{ id: 'a1', title: 'A1', formaTask: { status: 'wip' } }, { id: 'a2', title: 'A2', customWidth: 120 }] } },
        { id: 'b', title: 'B', branch: 'folded', children: { attached: [{ id: 'b1', title: 'B1' }] } },
      ],
      detached: [note],
    },
  };
}
const measure = (t: string) => ({ w: 20 + t.length * 8, h: 30, lines: [t] });
const root = map();
const boxes = layoutTree(root, measure, (t) => ({ w: 100, h: 60, lines: t.split('\n') }));
const box = (id: string) => boxes.find((b) => b.id === id)!;

/** Titles, '-' for separators, [title, [...]] for a submenu. */
type Shape = string | [string, Shape[]];
const shape = (m: MenuEntry[]): Shape[] => m.map((e) => (e === '-' ? '-' : 'sub' in e ? [e.title, shape(e.sub)] : e.title));
/** The command of the item titled [title], looked for in submenus too (at any depth). */
const item = (m: MenuEntry[], title: string): Command => {
  const find = (list: MenuEntry[]): Command | null => {
    for (const e of list) {
      if (e === '-') continue;
      if ('sub' in e) { const c = find(e.sub); if (c) return c; } else if (e.title === title) return e.cmd;
    }
    return null;
  };
  const c = find(m);
  if (!c) throw new Error(`no item ${title} in ${JSON.stringify(shape(m))}`);
  return c;
};

/** The submenu titled [title], wherever it sits. */
const find = (m: MenuEntry[], title: string): { sub: MenuEntry[] } | undefined => {
  for (const e of m) {
    if (e === '-' || !('sub' in e)) continue;
    const hit = e.title === title ? e : find(e.sub, title);
    if (hit) return hit;
  }
  return undefined;
};
// Desktop right-click, by kind of topic (same lists as smoke/map.mjs checks in the real view). The owner's order
// (2026-12-23): links; move or change form; marks; then Select (or Branch) and More, which holds what has a key.
const LEVELS: Shape = ['Fold to level', ['Level 1', 'Level 2', 'Level 3']];
const STATUS: Shape = ['Status', ['Backlog', 'WIP', 'Done']];
const PRIORITY: Shape = ['Priority', ['Priority 1', 'Priority 2', 'Priority 3', 'No priority']];
const WHEN: Shape = ['When', ['Today', 'Tomorrow', 'This week', 'Next week', 'This month', 'This quarter', '-', 'Pick…', 'No time']];
const KEYS: Shape[] = ['Edit', 'Add child', 'Add sibling', '-', 'Cut', 'Copy', 'Paste', 'Duplicate', 'Delete', '-'];
assert.deepEqual(shape(topicMenu(root, boxes, ['root'], box('root'))),
  ['Add link…', 'Copy link', 'Add note', '-', 'Copy as outline', ['Turn into', ['Turn into Kanban', 'Turn into Gantt']], ['Add view', ['Kanban', 'Gantt']], '-',
    ['Branch', [LEVELS, 'Unfold all', '-', ['Select', ['All Descendants', '-', 'Select All']]]],
    ['More', ['Edit', 'Add child', 'Add sibling', '-', 'Copy', 'Paste', '-', 'Tags…']]], 'central topic');
const onA = topicMenu(root, boxes, ['a'], box('a'));
// A picture inside a Node or a note box: Copy picture, right after Copy, for the picture under the pointer only.
{
  const withPic = topicMenu(root, boxes, ['a'], box('a'), null, false, null, null, copyPictureItem({ target: 'x.png' }));
  assert.deepEqual(shape(withPic).slice(0, 4), ['Copy picture', '-', 'Add link…', 'Copy link'], 'it is about what is under the pointer: first');
  assert.deepEqual(item(withPic, 'Copy picture'), { do: 'copy-picture', target: 'x.png' });
  assert.ok(!shape(topicMenu(root, boxes, ['a'], box('a'))).includes('Copy picture'), 'no picture under the pointer: no item');
  assert.ok(shape(moreMenu(root, findTopic(root, 'a')!, false, box('a'), null, copyPictureItem({ target: 'x.png' }))).includes('Copy picture'), 'the phone\'s menu has it too');
}
// A topic with children takes a status by hand (Auto sets it back) and can be Reference (Kanban PR 4).
assert.deepEqual(shape(onA), ['Add link…', 'Copy link', 'Add note', '-', 'Copy as outline', 'Move to…', ['Turn into', ['Turn into Kanban', 'Turn into Gantt', 'Back to note', 'Turn into Markdown file']], ['Add view', ['Kanban', 'Gantt']], 'Boundary', 'Summary', '-', WHEN, 'Reference', '-',
  ['Branch', ['Fold', 'Show this branch only', LEVELS, 'Unfold all', '-', ['Select', ['All Descendants', 'All Siblings', 'All Same Level Nodes', '-', 'Select All']]]],
  ['More', [...KEYS, ['Status', ['Backlog', 'WIP', 'Done', '-', 'Auto']], PRIORITY, 'Tags…', '-', 'Move to its own file', 'Make it a door to a file…']]], 'main topic');
// Key hints: the rows that have a key say it ('Mod' is Ctrl, or Cmd on a Mac); a submenu has none.
{
  const rows = (m: MenuEntry[]): MenuEntry[] => m.flatMap((e) => (e !== '-' && 'sub' in e ? rows(e.sub) : [e]));
  const hints = (m: MenuEntry[]): Record<string, string> => Object.fromEntries(rows(m).flatMap((e) => (e !== '-' && 'cmd' in e && e.hint && !(e.cmd && e.cmd.do === 'when') ? [[e.title, e.hint]] : []))); // (a time's row says its days there instead)
  assert.deepEqual(hints(onA), { 'Add note': 'F4', Edit: 'Space', 'Add child': 'Tab', 'Add sibling': 'Enter', Cut: 'Mod+X', Copy: 'Mod+C', Paste: 'Mod+V', Duplicate: 'Mod+D', Delete: 'Del', Fold: '/' });
  assert.equal(hintText('Mod+X', false), 'Ctrl+X');
  assert.equal(hintText('Mod+X', true), 'Cmd+X');
  assert.equal(hintText('Tab', true), 'Tab', 'a key without Mod stays as it is');
}
assert.deepEqual(item(onA, 'All Descendants'), { do: 'select', ids: ['a1', 'a2'] });
assert.deepEqual(item(onA, 'All Siblings'), { do: 'select', ids: ['a', 'b'] });
assert.deepEqual(item(onA, 'Select All'), { do: 'select', ids: boxes.map((b) => b.id) });
assert.deepEqual(item(onA, 'Back to note'), { do: 'note', key: 'note', id: 'a' });
assert.deepEqual(item(onA, 'Cut'), { do: 'cut' });
// A card of a board inside the map: only what acts on the selection, whatever the map draws around it.
const names = (m: MenuEntry[]): Shape[] => shape(m).map((x) => (Array.isArray(x) ? x[0] : x));
const CARD_KEYS: Shape[] = ['Edit', 'Add subtask', '-', 'Cut', 'Copy', 'Duplicate', 'Delete', '-'];
assert.deepEqual(shape(cardMenu(root, ['a1'])), ['Copy link', 'Add note', 'Move to…', '-', WHEN, 'Reference', '-',
  ['More', [...CARD_KEYS, STATUS, PRIORITY, 'Tags…']]]);
assert.deepEqual(item(cardMenu(root, ['a1']), 'Edit'), { do: 'edit' });
assert.deepEqual(item(cardMenu(root, ['a1']), 'Add subtask'), { do: 'add-child' }, 'Add subtask adds a child Node, as Tab does');
assert.ok(!names(cardMenu(root, ['a1', 'a2'])).includes('Add subtask'), 'Add subtask needs one card');
assert.deepEqual(shape(cardMenu(root, ['a'])), ['Copy link', 'Add note', 'Move to…', '-', WHEN, 'Reference', '-',
  ['More', [...CARD_KEYS, ['Status', ['Backlog', 'WIP', 'Done', '-', 'Auto']], PRIORITY, 'Tags…']]], 'a parent card takes a status by hand');
assert.deepEqual(shape(cardMenu(root, ['a1', 'a2'])), ['Move to…', '-', WHEN, 'Reference', '-',
  ['More', ['Cut', 'Copy', 'Duplicate', 'Delete', '-', STATUS, PRIORITY, 'Tags…']]], 'Edit needs one card');
const onB = topicMenu(root, boxes, ['b'], box('b'));
const inBranch = shape(find(onB, 'Branch')!.sub);
assert.ok(inBranch.includes('Unfold') && !inBranch.includes('Fold'), 'a folded topic offers Unfold');
assert.deepEqual(item(onB, 'Unfold'), { do: 'fold' });
const onA1 = topicMenu(root, boxes, ['a1'], box('a1'));
assert.deepEqual(shape(onA1), ['Add link…', 'Copy link', 'Add note', '-', 'Copy as outline', 'Move to…', ['Turn into', ['Turn into Kanban', 'Turn into Markdown file']], ['Add view', ['Kanban']], 'Boundary', 'Summary', '-', WHEN, 'Reference', '-',
  ['Select', ['All Siblings', 'All Same Level Nodes', '-', 'Select All']],
  ['More', [...KEYS, STATUS, PRIORITY, 'Tags…', '-', 'Move to its own file', 'Make it a door to a file…']]], 'subtopic (a leaf: it can have a status)');
// The current status is ticked, and each item sends its status.
const statusSub = (m: MenuEntry[]) => find(m, 'Status')!.sub;
assert.deepEqual(statusSub(onA1).map((e) => e !== '-' && 'cmd' in e && e.checked), [false, true, false], 'a1 is WIP: only WIP is ticked');
assert.deepEqual(statusSub(topicMenu(root, boxes, ['a2'], box('a2'))).map((e) => e !== '-' && 'cmd' in e && e.checked), [true, false, false], 'no status: Backlog is ticked');
assert.deepEqual(item(onA1, 'Done'), { do: 'status', status: 'done' });
assert.deepEqual(item(onA1, 'Backlog'), { do: 'status', status: 'backlog' });
assert.ok(find(onA, 'Status'), 'a topic with children takes a status by hand (its manual status)');
// Several selected: Status is there if any of them can take one, and ticked only when all of those share it.
const onAMany = topicMenu(root, boxes, ['a', 'a1', 'a2'], box('a'));
assert.ok(find(onAMany, 'Status'), 'right-click a parent with its subtopics selected: Status is offered');
assert.deepEqual(statusSub(onAMany).map((e) => e !== '-' && 'cmd' in e && e.checked), [false, false, false, false, true], 'a1 is WIP and a2 is Backlog: none ticked; Auto is');
// Priority ▸ is offered for any topic but the central one and note boxes (parents too), ticked when all share it.
const prioSub = (m: MenuEntry[]) => find(m, 'Priority')?.sub;
assert.deepEqual(prioSub(onA1)?.map((e) => e !== '-' && 'title' in e && e.title), ['Priority 1', 'Priority 2', 'Priority 3', 'No priority'], 'a subtopic offers Priority');
assert.deepEqual(prioSub(onA1)?.map((e) => e !== '-' && 'cmd' in e && e.checked), [false, false, false, true], 'no priority: None ticked');
assert.deepEqual(item(onA1, 'Priority 2'), { do: 'priority', priority: 2 });
assert.deepEqual(item(onA1, 'No priority'), { do: 'priority', priority: 0 });
assert.ok(prioSub(onA), 'a parent can have a priority too (unlike a status)');
assert.equal(prioSub(topicMenu(root, boxes, ['root'], box('root'))), undefined, 'not the central topic');
assert.ok(prioSub(moreMenu(root, findTopic(root, 'a1')!, false)), 'the phone ⋮ menu offers it too');

assert.ok(!find(topicMenu(root, boxes, ['root'], box('root')), 'Status'), 'not on the central topic');
assert.ok(!find(topicMenu(root, boxes, ['note'], box('note')), 'Status'), 'not on a note box');
const onNote = topicMenu(root, boxes, ['note'], box('note'));
assert.deepEqual(shape(onNote), ['Copy link', '-', 'Copy as outline', 'Move to…', ['Turn into', ['Turn into Kanban', 'Split into Nodes', 'Turn into mind map', 'Turn each paragraph into a node', 'Turn into one node', 'Turn into Markdown file']], 'Boundary', '-',
  ['Branch', ['Show this only', '-', ['Select', ['All Floating Nodes', '-', 'Select All']]]],
  ['More', ['Edit', '-', 'Cut', 'Copy', 'Paste', 'Duplicate', 'Delete', '-', 'Tags…']]], 'note (Edit only: Tab and Enter would turn it into a Node; a floating note can be shown alone)');
assert.deepEqual(item(onNote, 'Show this only'), { do: 'focus-branch', id: 'note' }, 'a floating note can be looked at alone (F1)');
assert.deepEqual(item(onNote, 'Turn into mind map'), { do: 'note', key: 'map', id: 'note' });
assert.deepEqual(item(onNote, 'Turn into Kanban'), { do: 'toggle-kanban', id: 'note' }, 'a Note Box becomes one board (Kanban 6b)');
assert.deepEqual(item(onNote, 'Turn into Markdown file'), { do: 'doc', act: 'make', id: 'note' }, 'its words can go into a file of their own (EM3)');
// A note box that shows an .md (EM3): its file first, and the way back. While it has the words it can be shown as Nodes or as a board (EM4), not made into something else. Moving it under a Node would let go of the file.
{
  const r = map(), t = findTopic(r, 'note')!;
  Object.assign(t, { formaDoc: { file: 'Shop.md', view: 'note' }, formaDocOpen: { rev: 1 } });
  const bx = (state: 'open' | 'gone') => boxes.map((b) => (b.id === 'note' ? { ...b, doc: { file: 'Shop.md', state } } : b));
  const desk = (state: 'open' | 'gone') => topicMenu(r, bx(state), ['note'], bx(state).find((b) => b.id === 'note')!);
  const phone = (state: 'open' | 'gone') => moreMenu(r, t, false, bx(state).find((b) => b.id === 'note'));
  assert.deepEqual(shape(desk('open')), ['Open in Obsidian', 'Add property…', '-', 'Copy link', '-', 'Copy as outline', 'Bring back into this map', ['Turn into', ['Turn into Kanban', 'Turn into mind map']], 'Boundary', '-',
    ['Branch', ['Show this only', '-', ['Select', ['All Floating Nodes', '-', 'Select All']]]],
    ['More', ['Edit', '-', 'Cut', 'Copy', 'Paste', 'Duplicate', 'Delete', '-', 'Tags…']]], 'a note box that shows an .md');
  assert.deepEqual(item(desk('open'), 'Bring back into this map'), { do: 'doc', act: 'back', id: 'note' });
  assert.deepEqual(shape(phone('open')), ['Open in Obsidian', 'Add property…', '-', 'Tags…', '-', 'Show this only', '-', 'Bring back into this map', ['Turn into', ['Turn into Kanban', 'Turn into mind map']], '-', 'Multi-select', ['More', ['Duplicate', '-', 'Boundary', '-', 'Copy as outline', 'Copy link']]], 'the same on a phone');
  delete t.formaDocOpen;
  assert.equal(shape(desk('gone'))[0], 'Choose file…', 'its file is not there: another can be chosen');
  assert.equal(shape(phone('gone'))[0], 'Choose file…');
  assert.ok(!JSON.stringify([shape(desk('gone')), shape(phone('gone'))]).match(/Edit|Bring back|Turn into/), 'and nothing to type in or to bring back');
}
// A Node or board that shows an .md (EM4): the same first and last items; it takes Nodes and turns into the other forms as any does.
{
  const r = map();
  const f: RawTopic = { id: 'f', title: 'Plan', position: { x: 0, y: 0 }, children: { attached: [{ id: 'f1', title: 'One' }] }, formaDoc: { file: 'Plan.md', view: 'branch' }, formaDocOpen: { rev: 1 } };
  (r.children!.detached as RawTopic[]).push(f);
  const at = (over: Partial<Box>): Box => ({ ...box('a'), id: 'f', title: 'Plan', floating: true, docMark: { file: 'Plan.md', state: 'open' }, ...over });
  const desk = (b: Box) => topicMenu(r, [...boxes, b], ['f'], b), into = (m: MenuEntry[]) => shape(find(m, 'Turn into')?.sub ?? []);
  assert.deepEqual(shape(desk(at({}))).slice(0, 9), ['Open in Obsidian', 'Add property…', '-', 'Add link…', 'Copy link', '-', 'Copy as outline', 'Move to…', 'Bring back into this map']);
  assert.deepEqual(into(desk(at({}))), ['Turn into Kanban', 'Turn into Gantt', 'Back to note']);
  assert.ok(shape(find(desk(at({})), 'More')!.sub).includes('Add child'));
  f.formaKanban = { open: true };
  assert.deepEqual(into(desk(at({ panel: true }))), ['Turn into Mind Map', 'Turn into Gantt', 'Back to note']);
  delete f.formaKanban;
  const phone = shape(moreMenu(r, f, false, at({})));
  assert.deepEqual([phone[0], ...phone.filter((x) => /^(Turn|Back|Bring|Move)/.test(String(Array.isArray(x) ? x[0] : x)))], ['Open in Obsidian', 'Move to…', 'Bring back into this map', ['Turn into', ['Turn into Gantt', 'Back to note']]]);
  // Only a floating one can be a note box; a card has the file's items on its own menu.
  r.children!.detached = (r.children!.detached as RawTopic[]).filter((x) => x !== f);
  r.children!.attached!.push(f);
  assert.deepEqual(into(desk(at({ floating: undefined }))), ['Turn into Kanban', 'Turn into Gantt']);
  const two = at({ floating: undefined });
  assert.ok(!JSON.stringify(shape(topicMenu(r, [...boxes, two], ['f', 'a'], two))).includes('Back to note'), 'nor with another Node selected too');
  assert.deepEqual(shape(cardMenu(r, ['f'])).slice(0, 5), ['Open in Obsidian', 'Add property…', 'Bring back into this map', '-', 'Copy link']);
  assert.deepEqual(shape(cardMenu(r, ['f'], null, false)).slice(0, 4), ['Open in Obsidian', 'Add property…', 'Bring back into this map', '-']);
  assert.deepEqual(shape(ganttRowMenu(r, ['f'])).slice(0, 4), ['Open in Obsidian', 'Add property…', 'Bring back into this map', '-']);
  // The file is not there.
  delete f.formaDocOpen; delete f.children;
  const gone = desk(at({ docMark: { file: 'Plan.md', state: 'gone' } }));
  assert.equal(shape(gone)[0], 'Choose file…');
  assert.ok(!JSON.stringify(shape(gone)).match(/Bring back|Back to note|Markdown file|Add child/));
}
assert.deepEqual(item(onNote, 'All Floating Nodes'), { do: 'select', ids: ['note'] });
// With the root among several selected, the menu is the root's (no Cut, Duplicate, Delete or Fold).
{
  const both = shape(topicMenu(root, boxes, ['a', 'root'], box('a')));
  assert.deepEqual(both, ['Copy link', '-', 'Copy as outline', ['Turn into', ['Back to note']], '-', ['Select', ['All Descendants', '-', 'Select All']], ['More', ['Copy', 'Paste', '-', ['Status', ['Backlog', 'WIP', 'Done', '-', 'Auto']], 'Tags…']]],
    'root in the selection (no Edit, Cut, Duplicate, Delete, Fold or Priority; Status, for the parent a)');
}
assert.deepEqual(blankMenu().map((e) => e !== '-' && 'cmd' in e && e.cmd), [{ do: 'new-note' }, { do: 'new-node' }, false, { do: 'paste' }, { do: 'paste-separate' }, { do: 'add-note' }, false, { do: 'search' }, { do: 'fit-all' }, { do: 'recentre' }, false, { do: 'keys' }], 'empty space');

// Add link… (A3, design node-title-editing.md): on one Node, right before Copy link, in both menus. Not on a note box
// (it has Ctrl+K while typed in), a board, a picture Node, a table title, or several Nodes at once.
{
  // Every title, submenus opened in place (the desktop menu keeps it under More).
  const flat = (m: MenuEntry[]): string[] => m.flatMap((e) => (e === '-' ? [] : 'sub' in e ? flat(e.sub) : [e.title]));
  const has = (m: MenuEntry[]): boolean => flat(m).includes('Add link…');
  const before = (m: MenuEntry[]): boolean => { const s = flat(m); return s.indexOf('Add link…') === s.indexOf('Copy link') - 1; };
  const r = map();
  const bx = layoutTree(r, measure, (x) => ({ w: 100, h: 60, lines: x.split('\n') }));
  const at = (id: string) => bx.find((b) => b.id === id)!;
  const tp = (id: string) => findTopic(r, id)!;
  assert.ok(has(topicMenu(r, bx, ['a1'], at('a1'))) && before(topicMenu(r, bx, ['a1'], at('a1'))), 'right-click on a Node: Add link…, right before Copy link');
  assert.deepEqual(item(topicMenu(r, bx, ['a1'], at('a1')), 'Add link…'), { do: 'add-link' });
  assert.ok(has(topicMenu(r, bx, ['root'], at('root'))), 'the central Node too');
  assert.ok(!has(topicMenu(r, bx, ['a1', 'a2'], at('a1'))), 'not with several Nodes selected');
  assert.ok(!has(topicMenu(r, bx, ['note'], at('note'))), 'not on a note box');
  assert.ok(!has(topicMenu(r, bx, ['a'], { ...at('a'), panel: true })), 'not on a board');
  assert.ok(has(moreMenu(r, tp('a1'), false, at('a1'))) && before(moreMenu(r, tp('a1'), false, at('a1'))), 'the phone ⋮ menu has it too');
  assert.ok(!has(moreMenu(r, tp('a1'), true, at('a1'))), 'not while multi-selecting');
  assert.ok(!has(moreMenu(r, tp('note'), false, at('note'))), 'not on a note box (⋮)');
  tp('b1').title = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  assert.ok(!has(moreMenu(r, tp('b1'), false)), 'not on a Node whose title is a table');
  tp('b1').title = '![[p.png]]';
  (tp('b1') as RawTopic & { formaFile?: unknown }).formaFile = { key: 'p.png' };
  assert.ok(!has(moreMenu(r, tp('b1'), false)), 'not on a picture Node');
}

// Boundary: on Nodes under a Node, never on the central Node, a note box or a floating Node; a boundary has its own two.
assert.deepEqual(item(onA1, 'Boundary'), { do: 'boundary', act: 'make' });
assert.ok(!names(topicMenu(root, boxes, ['a', 'root'], box('a'))).includes('Boundary'), 'not with the central Node among them');
assert.ok(!names(topicMenu(root, boxes, ['root'], box('root'))).includes('Boundary'), 'not on the central Node');
assert.ok(names(blankMenu(null, false, null, true)).includes('Boundary here') && !names(blankMenu()).includes('Boundary here'), 'an empty frame from empty space');
assert.deepEqual(item(blankMenu(null, false, null, true, true), 'Share…'), { do: 'share' });
assert.ok(!names(blankMenu()).includes('Share…'), 'only where the space can be shared');
assert.deepEqual(item(blankMenu(null, false, null, true, true, true), 'New flowchart'), { do: 'new-flowchart' });
assert.ok(!names(blankMenu()).includes('New flowchart'), 'only where one can be made by clicking');
// Pitch: the whole space from empty space, a part from a Node or a boundary (which ones have it: screen/pitch.ts).
assert.deepEqual(item(blankMenu(null, false, null, true, true, true, true), 'Pitch'), { do: 'pitch' });
assert.ok(!names(blankMenu(null, false, null, true, true, true)).includes('Pitch'), 'only where it can be shown full screen');
{
  const node = withPitch(topicMenu(root, boxes, ['a'], box('a')), 'a'), n = names(node), b = names(withPitch(boundaryMenu(), 'k'));
  assert.deepEqual(item(node, 'Pitch'), { do: 'pitch', id: 'a' });
  assert.equal(n.length, names(topicMenu(root, boxes, ['a'], box('a'))).length + 1, 'nothing else changes');
  assert.deepEqual(b, ['Rename', 'Pitch', 'Remove boundary']);
  assert.ok(names(withPitch(frameMenu({ id: 'f', folded: false, colour: null, canFit: true }), 'f')).includes('Pitch'), 'a boundary with a size of its own too');
}
assert.ok(names(topicMenu(root, boxes, ['note'], box('note'))).includes('Boundary') && !names(topicMenu(root, boxes, ['note'], box('note'))).includes('Summary'), 'a note box takes a free frame (B4), and no summary');
// A free frame (B4): its own menu; the bar and the menus are for what is selected with it.
const COLOURS = ['Colour', ['Grey', 'Red', 'Orange', 'Green', 'Blue', 'Purple', 'Pink']];
const one = { id: 'fr', folded: false, colour: null, canFit: true };
assert.deepEqual(shape(frameMenu(one)), ['Rename', 'Fold', COLOURS, 'Fit to contents', '-', 'Cut', 'Copy', 'Duplicate', '-', 'Remove boundary']);
assert.deepEqual(shape(frameMenu({ ...one, folded: true, canFit: false })), ['Rename', 'Unfold', COLOURS, '-', 'Cut', 'Copy', 'Duplicate', '-', 'Remove boundary']);
assert.deepEqual(item(frameMenu(one), 'Fold'), { do: 'boundary-fold', id: 'fr', on: true });
assert.deepEqual(shape(frameMenu(null)), ['Boundary', COLOURS, '-', 'Cut', 'Copy', 'Duplicate', 'Delete'], 'with others: what the selection takes');
{
  const r = map();
  (r.children!.detached as RawTopic[]).push({ id: 'fr', title: 'Trip', position: { x: 0, y: 900 }, formaFrame: { width: 300, height: 200 } });
  assert.deepEqual(contextItems(r, boxes, ['fr'], null, () => false).map((i) => i.label), ['Fit', 'Remove boundary', 'More'], 'a frame alone has its own buttons');
  assert.deepEqual(contextItems(r, boxes, ['fr', 'a1'], null, () => false).map((i) => i.id), contextItems(r, boxes, ['a1'], null, () => false).map((i) => i.id), 'with a Node: the Node\'s');
  const all = (focused: string | null): string[] => { const c = item(topicMenu(r, boxes, ['a1'], box('a1'), null, false, null, null, null, focused), 'Select All')!; return c.do === 'select' ? c.ids : []; };
  assert.ok(all(null).includes('fr') && !all('a').includes('fr'), 'Select All takes the frames of the whole map');
}
{
  // A free frame picked with a view box: the button takes both, so it says Delete and there are no switches of one box.
  const r = map();
  (r.children!.detached as RawTopic[]).push({ id: 'fr', title: 'Trip', position: { x: 0, y: 900 }, formaFrame: { width: 300, height: 200 } });
  const items = contextItems(r, boxes, ['fr', 'a1'], null, (id) => id === 'a1', () => false, () => false, () => [{ id: 'sw-display', group: 'box', label: 'Display', icon: 'x' }]);
  assert.deepEqual(items.map((i) => i.label), ['Fit', 'Delete', 'More']);
}
assert.deepEqual(boundaryMenu().map((e) => e !== '-' && 'cmd' in e && [e.title, e.cmd]), [['Rename', { do: 'boundary', act: 'name' }], ['Remove boundary', { do: 'boundary', act: 'remove' }]]);

// The phone's ⋮ menu.
const t = (id: string) => findTopic(root, id)!;
assert.deepEqual(shape(moreMenu(root, t('root'), false)), ['Add note', '-', 'Tags…', '-', 'Fold', ['Fold to level', ['Level 1', 'Level 2', 'Level 3']], 'Unfold all', '-', ['Turn into', ['Turn into Gantt']], '-', 'Multi-select', ['More', ['Copy as outline', 'Add link…', 'Copy link']]], '⋮ on the central topic');
assert.deepEqual(shape(moreMenu(root, t('a'), false)), ['Add note', '-', ['Status', ['Backlog', 'WIP', 'Done', '-', 'Auto']], ['Priority', ['Priority 1', 'Priority 2', 'Priority 3', 'No priority']], 'When…', 'Tags…', '-', 'Fold', 'Show this branch only', ['Fold to level', ['Level 1', 'Level 2', 'Level 3']], 'Unfold all', '-', 'Move to…', ['Turn into', ['Turn into Gantt', 'Back to note', 'Turn into Markdown file']], '-', 'Multi-select', ['More', ['Duplicate', '-', 'Boundary', 'Summary', '-', 'Reference', '-', 'Copy as outline', 'Add link…', 'Copy link', '-', 'Move to its own file', 'Make it a door to a file…']]], '⋮ on a main topic');
assert.deepEqual(shape(moreMenu(root, t('b'), true)), [['Status', ['Backlog', 'WIP', 'Done', '-', 'Auto']], ['Priority', ['Priority 1', 'Priority 2', 'Priority 3', 'No priority']], 'When…', 'Tags…', '-', 'Unfold', '-', 'Move to…', ['Turn into', ['Back to note']], '-', 'Done selecting', ['More', ['Duplicate', '-', 'Boundary', 'Summary', '-', 'Reference', '-', 'Copy as outline', 'Copy link']]], '⋮ while multi-selecting');
assert.deepEqual(shape(moreMenu(root, t('a2'), false)), ['Add note', '-', ['Status', ['Backlog', 'WIP', 'Done']], ['Priority', ['Priority 1', 'Priority 2', 'Priority 3', 'No priority']], 'When…', 'Tags…', '-', 'Move to…', ['Turn into', ['Turn into Markdown file']], '-', 'Multi-select', ['More', ['Duplicate', '-', 'Boundary', 'Summary', '-', 'Reference', '-', 'Copy as outline', 'Add link…', 'Copy link', '-', 'Reset width', '-', 'Move to its own file', 'Make it a door to a file…']]], '⋮ on a topic with its own width');
assert.deepEqual(shape(moreMenu(root, t('note'), false)),
  ['Tags…', '-', 'Show this only', '-', 'Move to…', ['Turn into', ['Split into Nodes', 'Turn into mind map', 'Turn each paragraph into a node', 'Turn into one node', 'Turn into Markdown file']], '-', 'Multi-select', ['More', ['Duplicate', '-', 'Boundary', '-', 'Copy as outline', 'Copy link']]], '⋮ on a note');
// A phone draws a board as a list (Kanban on a phone, P6): a note box can be turned into one, and a board back into branches.
assert.deepEqual(shape(moreMenu(root, t('note'), false, box('note'))),
  ['Tags…', '-', 'Show this only', '-', 'Move to…', ['Turn into', ['Turn into Kanban', 'Split into Nodes', 'Turn into mind map', 'Turn each paragraph into a node', 'Turn into one node', 'Turn into Markdown file']], '-', 'Multi-select', ['More', ['Duplicate', '-', 'Boundary', '-', 'Copy as outline', 'Copy link']]], '⋮ on a note box offers Turn into Kanban');
assert.deepEqual(item(moreMenu(root, t('note'), false, box('note')), 'Turn into Kanban'), { do: 'toggle-kanban', id: 'note' });
assert.ok(!find(moreMenu(root, t('a'), false, box('a')), 'Turn into Kanban'), 'an ordinary Node is turned into a board on a desktop');
// Add view (V3): a Node drawn on the map, a board in place and the central Node have one; not a note box, or several Nodes.
for (const id of ['root', 'a']) {
  assert.deepEqual(item(topicMenu(root, boxes, [id], box(id)), 'Gantt'), { do: 'add-view', id, as: 'gantt' }, `right-click on ${id}: a Gantt`);
  assert.deepEqual(item(moreMenu(root, t(id), false, box(id)), 'Gantt'), { do: 'add-view', id, as: 'gantt' }, `⋮ on ${id}: a Gantt`);
}
assert.ok(!JSON.stringify(topicMenu(root, boxes, ['a2'], box('a2'))).includes('"gantt"'), 'a leaf has nothing to list');
for (const id of ['root', 'a', 'a1']) {
  assert.deepEqual(item(topicMenu(root, boxes, [id], box(id)), 'Kanban'), { do: 'add-view', id, as: 'kanban' }, `right-click on ${id}`);
  assert.deepEqual(item(moreMenu(root, t(id), false, box(id)), 'Kanban'), { do: 'add-view', id, as: 'kanban' }, `⋮ on ${id}`);
}
const offersView = (m: MenuEntry[]): boolean => m.some((e) => e !== '-' && e.title === 'Add view');
assert.ok(offersView(topicMenu(root, boxes, ['a'], { ...box('a'), panel: true })), 'a board in place');
assert.ok(!offersView(topicMenu(root, boxes, ['note'], box('note'))) && !offersView(moreMenu(root, t('note'), false, box('note'))), 'not a note box');
assert.ok(!offersView(topicMenu(root, boxes, ['a', 'b'], box('a'))) && !offersView(moreMenu(root, t('a'), true, box('a'))), 'one Node at a time');
{ // A card of a box beside its branch: the box's own lanes, and Open in map.
  const r = map(), as = (grouping: string): RawTopic => ({ id: 'vb', title: 'View', formaView: { of: 'a', as: 'kanban', display: { grouping } } }) as RawTopic;
  const floats = r.children!.detached as RawTopic[];
  floats.push(as('all'));
  const none = (m: MenuEntry[], title: string): void => assert.ok(!JSON.stringify(m).includes(title), title);
  const card = cardMenu(r, ['a1'], null, true, null, 'vb');
  assert.deepEqual(item(card, 'Open in map'), { do: 'board-open', id: 'a1' });
  assert.deepEqual(item(card, 'Show as card'), { do: 'lane', on: false, view: 'vb' });
  none(cardMenu(r, ['a1']), 'Show as card'); // the branch itself is no board
  assert.deepEqual(laneMenu(r, ['a1'], 'vb').map((e) => (e === '-' ? e : e.title)).slice(-2), ['Show as card', 'Open in map']);
  assert.deepEqual(item(cardMenu(r, ['a1'], null, false, null, 'vb'), 'Open in map'), { do: 'board-open', id: 'a1' }, 'on a phone too');
  none(cardMenu(r, ['a1', 'a2'], null, true, null, 'vb'), 'Open in map'); // for one
  floats.pop();
  floats.push(as('none'));
  none(cardMenu(r, ['a1'], null, true, null, 'vb'), 'Show as card');
  none(cardMenu(r, ['a1'], null, true, null, 'vb'), 'Make lane'); // a box with lanes off has none
}
{ // A row of a Gantt beside its branch: no lanes, and the central Node (a row there) is not cut, moved or deleted.
  const r = map(), floats = r.children!.detached as RawTopic[];
  floats.push({ id: 'vg', title: 'View', formaView: { of: 'a', as: 'gantt' } } as RawTopic);
  const none = (m: MenuEntry[], title: string): void => assert.ok(!JSON.stringify(m).includes(`"${title}"`), title);
  none(cardMenu(r, ['a1'], null, false, null, 'vg'), 'Make lane');
  none(cardMenu(r, ['a1'], null, false, null, 'vg'), 'Show as card');
  assert.deepEqual(item(cardMenu(r, ['a1'], null, false, null, 'vg'), 'Open in map'), { do: 'board-open', id: 'a1' });
  for (const m of [ganttRowMenu(r, ['root'], null, null, true), cardMenu(r, ['root'], null, false, null, 'vg')]) {
    for (const title of ['Cut', 'Duplicate', 'Delete', 'Move to…']) none(m, title);
    assert.ok(item(m, 'Copy'));
  }
}
const asBoard = { ...box('a'), panel: true };
const onBoard = moreMenu(root, t('a'), false, asBoard);
assert.ok(find(onBoard, 'Turn into')!.sub.some((e) => e !== '-' && e.title === 'Turn into Mind Map'), '⋮ on a board offers Turn into Mind Map');
assert.deepEqual(item(onBoard, 'Turn into Mind Map'), { do: 'toggle-kanban', id: 'a' });
assert.ok(!shape(onBoard).includes('Fold'), 'a board has no branches to fold');

// A Gantt (planner-levels.md section 7, G1): a Node, a board and a Gantt can each become the two other forms, on a desktop and a
// phone; a Node with nothing under it has nothing to list. A row's menu gives its Node a time and has no typing in it.
{
  const r = map(), a = findTopic(r, 'a')!, panel = { ...box('a'), panel: true };
  const into = (m: MenuEntry[]): MenuEntry[] => { const s = m.find((e) => e !== '-' && 'sub' in e && e.title === 'Turn into'); return s && s !== '-' && 'sub' in s ? s.sub : []; };
  assert.deepEqual(item(into(topicMenu(r, boxes, ['a'], box('a'))), 'Turn into Gantt'), { do: 'toggle-gantt', id: 'a' });
  assert.ok(!names(into(topicMenu(r, boxes, ['a2'], box('a2')))).includes('Turn into Gantt'), 'a leaf has nothing to list');
  assert.deepEqual(names(into(topicMenu(r, boxes, ['a'], panel))).slice(0, 2), ['Turn into Mind Map', 'Turn into Gantt'], 'a board');
  a[GANTT_KEY] = { open: true };
  for (const m of [into(topicMenu(r, boxes, ['a'], panel)), into(moreMenu(r, a, false, panel))]) {
    assert.deepEqual(item(m, 'Turn into Mind Map'), { do: 'toggle-gantt', id: 'a' }, 'a Gantt goes back by its own command');
    assert.deepEqual(item(m, 'Turn into Kanban'), { do: 'toggle-kanban', id: 'a' });
    assert.ok(!names(m).includes('Turn into Gantt'));
  }
  const row = ganttRowMenu(r, ['a1']);
  assert.equal(names(row)[0], 'When');
  for (const no of ['Edit', 'Add subtask', 'Turn into']) assert.ok(!JSON.stringify(row).includes(`"${no}"`), no);
  assert.deepEqual(contextItems(r, boxes, ['a1'], null, () => false, () => false, (id) => id === 'a1').filter((i) => i.group === 'add'), [], 'the bar offers no typing for a row');
}

// Show note (NP3): a phone's ⋮ menu and a card's menu offer the note of a Node that holds one, first; not for a Node with no
// note, not for a note box (its text is in view), and not on a desktop's right-click.
{
  const withNote = map();
  findTopic(withNote, 'a1')!.notes = { plain: { content: 'The note of A1' } };
  const more = moreMenu(withNote, findTopic(withNote, 'a1')!, false);
  assert.equal(names(more)[0], 'Show note', 'the ⋮ menu of a Node with a note starts with Show note');
  assert.deepEqual(item(more, 'Show note'), { do: 'show-note', id: 'a1' });
  assert.ok(!names(moreMenu(withNote, findTopic(withNote, 'a2')!, false)).includes('Show note'), 'a Node with no note has none');
  assert.ok(!names(moreMenu(withNote, findTopic(withNote, 'note')!, false)).includes('Show note'), 'a note box has none');
  assert.deepEqual(item(cardMenu(withNote, ['a1'], null, false), 'Show note'), { do: 'show-note', id: 'a1' }, 'a card on a phone\'s list offers it');
  assert.ok(!names(cardMenu(withNote, ['a1'])).includes('Show note'), 'a desktop card has the hover window instead');
  assert.ok(!names(cardMenu(withNote, ['a1', 'a2'], null, false)).includes('Show note'), 'one card at a time');
}

// drawMenu fills an Obsidian menu: items, separators, ticks, a submenu, and the older Obsidian with no submenus.
class FakeItem {
  title = ''; icon = ''; checked: boolean | null = null; disabled = false; click: (() => void) | null = null; sub: FakeMenu | null = null;
  setTitle(x: string) { this.title = x; return this; }
  setIcon(x: string) { this.icon = x; return this; }
  setChecked(x: boolean) { this.checked = x; return this; }
  setDisabled(x: boolean) { this.disabled = x; return this; }
  onClick(f: () => void) { this.click = f; return this; }
}
class FakeMenu {
  items: (FakeItem | '-')[] = [];
  constructor(private submenus: boolean) {}
  addItem(f: (i: FakeItem) => void) {
    const i = new FakeItem();
    if (this.submenus) (i as unknown as { setSubmenu(): FakeMenu }).setSubmenu = () => (i.sub = new FakeMenu(true));
    f(i);
    this.items.push(i);
    return this;
  }
  addSeparator() { this.items.push('-'); return this; }
}
const flat = (m: FakeMenu): unknown[] => m.items.map((i) => (i === '-' ? '-' : i.sub ? [i.title, flat(i.sub)] : `${i.title}${i.checked ? ' ✓' : ''}${i.disabled ? ' (off)' : ''}`));
const ran: Command[] = [];
const m1 = new FakeMenu(true);
drawMenu(m1 as unknown as Menu, onA, (c) => ran.push(c));
assert.deepEqual(JSON.parse(JSON.stringify(flat(m1)).replace(/ ✓/g, '')), shape(onA), 'drawn as described (ticks aside)');
assert.ok(JSON.stringify(flat(m1)).includes('No priority ✓'), 'a ticked item is drawn checked');
const moreSub = (m1.items.find((i) => i !== '-' && i.title === 'More') as FakeItem).sub!;
assert.equal((moreSub.items.find((i) => i !== '-' && i.title === 'Cut') as FakeItem).icon, 'scissors');
const branchSub = (m1.items.find((i) => i !== '-' && i.title === 'Branch') as FakeItem).sub!;
((branchSub.items.find((i) => i !== '-' && i.title === 'Select') as FakeItem).sub!.items[1] as FakeItem).click!();
assert.deepEqual(ran, [{ do: 'select', ids: ['a', 'b'] }], 'a submenu item sends its command');
const m2 = new FakeMenu(false);
drawMenu(m2 as unknown as Menu, onA, () => {});
assert.ok(flat(m2).includes('Branch (off)') && flat(m2).includes('  Select (off)'), 'no submenus: Branch and the Select inside it are greyed titles');
assert.ok(['    All Descendants', '    All Siblings', '    All Same Level Nodes', '    Select All'].every((x) => flat(m2).includes(x)), 'no submenus: the items of a submenu inside one follow, indented further');

// Split by line (Kanban 6c): only on a floating board that came from a note, ticked while it is on.
{
  const r = map();
  const sheet = { id: 's', title: 'S', rootTopic: r } as unknown as RawSheet;
  const noteBox = () => findTopic(r, 'note')!;
  turnIntoBoard(sheet, 'note');
  const asBoard = { ...box('note'), noteLines: undefined, panel: true, floating: true } as Box;
  // The item, wherever it sits (under Turn into).
  const splitItem = (m: MenuEntry[]): { checked?: boolean } | undefined => {
    for (const e of m) {
      if (e === '-') continue;
      if ('sub' in e) { const f = splitItem(e.sub); if (f) return f; } else if (e.title === 'Split by line') return e;
    }
    return undefined;
  };
  const menu = topicMenu(r, boxes, ['note'], asBoard);
  assert.deepEqual(item(menu, 'Split by line'), { do: 'split-lines', id: 'note', on: true });
  assert.equal(splitItem(menu)?.checked, false, 'off: not ticked');
  setDisplay(noteBox(), { split: true });
  assert.equal(splitItem(topicMenu(r, boxes, ['note'], asBoard))?.checked, true, 'on: ticked');
  assert.deepEqual(item(topicMenu(r, boxes, ['note'], asBoard), 'Split by line'), { do: 'split-lines', id: 'note', on: false }, 'and it turns it off');
  assert.equal(splitItem(topicMenu(r, boxes, ['a'], box('a'))), undefined, 'not on a branch');
  const plain = { ...box('a'), panel: true, floating: false } as Box;
  assert.equal(splitItem(topicMenu(r, boxes, ['a'], plain)), undefined, 'nor on a board that came from no note');
}

// ------------------------------------------ the top bar's buttons while no text is typed (owner choice 5, 2026-12-16)

{
  const ids = (selected: string[], focused: string | null = null, sprint: (id: string) => boolean = () => false) =>
    contextItems(root, boxes, selected, focused, sprint).map((i) => i.id);
  assert.deepEqual(ids([]), ['new-note', 'new-node', 'paste'], 'nothing selected: New note, New Node and Paste');
  assert.deepEqual(ids(['a1']), ['sibling', 'child', 'edit', 'status', 'priority', 'tags', 'more'], 'a leaf Node: add, mark, More (nothing to fold)');
  assert.deepEqual(ids(['a']), ['sibling', 'child', 'edit', 'status', 'priority', 'tags', 'branch', 'more'], 'a Node with children also has Branch');
  assert.ok(!ids(['root']).includes('priority'), 'the central Node takes no priority');
  assert.ok(ids(['root']).includes('branch'), 'but it has Branch (show one branch, fold to a level)');
  assert.ok(!ids(['note']).includes('priority'), 'a note box: no priority');
  assert.ok(ids(['note']).includes('branch'), 'but a floating note has Branch (show it alone)');
  assert.deepEqual(shape(contextItems(root, boxes, ['note'], null, () => false).find((i) => i.id === 'branch')!.entries!), ['Show this only'], 'with just that: no children to fold');
  assert.deepEqual(ids(['a1', 'a2']), ['status', 'priority', 'tags', 'more'], 'several selected: only what acts on all of them');
  assert.deepEqual(ids(['a1'], null, (id) => id === 'a1'), ['fit', 'remove', 'more'], 'a box (Sprint, Daywheel, a view) has its own buttons, not a grey bar');
  assert.deepEqual(ids(['a1', 'a2'], null, () => true), ['fit', 'remove', 'more'], 'several boxes too');
  assert.deepEqual(ids(['a1', 'a2'], null, (id) => id === 'a1'), ['fit', 'more'], 'a box with a Node: no Delete button, it would take the Node too');
  assert.deepEqual(ids(['a1', 'zz'], null, (id) => id === 'a1'), ['fit'], 'a box with a card the map does not draw: no More, it would open nothing');
  assert.ok(!contextItems(root, boxes, ['a1'], null, () => false, (id) => id === 'a1').some((i) => i.id === 'sibling' || i.id === 'child'), 'a free picture or file takes no sibling and no child (Enter and Tab do not)');
  assert.ok(contextItems(root, boxes, ['a1'], null, () => false, (id) => id === 'a1').some((i) => i.id === 'edit'), 'but it can be opened');
  // The buttons are commands or the same lists as the right-click menu.
  const items = contextItems(root, boxes, ['a'], null, () => false);
  const by = (id: string) => items.find((i) => i.id === id)!;
  assert.deepEqual(by('edit').cmd, { do: 'edit' });
  assert.deepEqual(by('sibling').cmd, { do: 'add-sibling' });
  assert.deepEqual(by('child').cmd, { do: 'add-child' });
  assert.deepEqual(by('tags').cmd, { do: 'tags' });
  const listOf = (title: string): MenuEntry[] => find(topicMenu(root, boxes, ['a'], box('a')), title)!.sub;
  assert.deepEqual(by('status').entries, listOf('Status'), 'Status is the right-click list');
  assert.deepEqual(by('priority').entries, listOf('Priority'), 'and so is Priority');
  assert.deepEqual(shape(by('branch').entries!), ['Fold', 'Show this branch only', ['Fold to level', ['Level 1', 'Level 2', 'Level 3']], 'Unfold all']);
  // Looking at one branch: the way back is offered on that Node.
  assert.ok(shape(contextItems(root, boxes, ['a'], 'a', () => false).find((i) => i.id === 'branch')!.entries!).includes('Show all branches'));
  assert.ok(ids(['b']).includes('more'), 'a Node drawn on the map has More');
  assert.ok(!contextItems(root, boxes, ['zz'], null, () => false).some((i) => i.id === 'more'), 'what the map does not draw has no More (its own menu opens on it)');
}

// The top bar's More (docs/design/ui-ux-review-2.md, item 2): only what the bar has no button for, one level.
{
  const items = contextItems(root, boxes, ['a'], null, () => false);
  const more = barMore(topicMenu(root, boxes, ['a'], box('a')), items);
  const titles = more.flatMap((e) => (e === '-' ? [] : [e.title]));
  for (const no of ['More', 'Branch', 'Edit', 'Add child', 'Add sibling', 'Status', 'Priority', 'Tags…', 'Fold', 'Fold to level', 'Unfold all', 'Show this branch only']) assert.ok(!titles.includes(no), `More leaves out ${no}`);
  for (const yes of ['Copy link', 'Copy as outline', 'Move to…', 'Select', 'Cut', 'Copy', 'Paste', 'Duplicate', 'Delete']) assert.ok(titles.includes(yes), `More has ${yes}`);
  assert.ok(more[0] !== '-' && more[more.length - 1] !== '-' && !more.some((e, i) => e === '-' && more[i + 1] === '-'), 'no stray separators');
  assert.deepEqual(barMore([REMOVE_VIEW], [{ id: 'remove', group: 'box', label: 'Remove view', icon: 'x', cmd: REMOVE_VIEW.cmd }]), [], 'what the bar has is all of it');
}

// --------------------------------------------------- module boundaries

// Map modules may use their local host and UI helpers, but cannot import each other.
// The extracted code must also work without the Map presentation or Obsidian at run time.
{
  const dir = 'src/mapview';
  const SHARED = new Set(['./host', './ui']);
  const common = new Set(['../core/bus.ts', '../viewhost.ts', '../viewclipboard.ts', '../viewmenu.ts']);
  const NO_OBSIDIAN = new Set(['menus.ts', 'notebox.ts', 'host.ts', ...common]);
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
  assert.ok(files.includes('toolbar.ts') && files.includes('clipboard.ts'), 'src/mapview missing (run from obsidian-plugin/)');
  for (const f of [...files, ...common]) {
    const src = readFileSync(join(dir, f), 'utf8');
    // import / export … from '…', a bare import '…', import('…') and require('…').
    const re = /^(?:import|export)(\s+type)?[^'"]*?from\s*['"]([^'"]+)['"]|^import\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]/gm;
    for (const m of src.matchAll(re)) {
      const typeOnly = m[1];
      const spec = m[2] ?? m[3] ?? m[4] ?? m[5];
      if (common.has(f)) assert.ok(!spec.includes('mapview/'), `${f} depends on Map module ${spec}`);
      else if (spec.startsWith('./')) assert.ok(SHARED.has(spec), `src/mapview/${f} imports "${spec}": modules talk through the bus, not each other`);
      if (NO_OBSIDIAN.has(f) && !typeOnly) assert.notEqual(spec, 'obsidian', `src/mapview/${f} imports Obsidian: keep it plain (import type only)`);
    }
  }
}

console.log('ok - map view modules');

// A page (docs/design/page-space.md): its title is no Node. Right-click on it: Rename and Copy link only; the phone's ⋮ and
// the top bar the same; empty space offers Back to top instead of Recentre.
{
  const page: RawTopic = { id: 'page', title: 'Design', formaPage: { created: '2026-12-18T21:15:00.000Z' }, children: { detached: [{ id: 'n', title: 'N', position: { x: 100, y: 200 } }] } };
  const pb = layoutTree(page, measure);
  const title = pb.find((b) => b.id === 'page')!;
  assert.deepEqual(shape(topicMenu(page, pb, ['page'], title)), ['Rename', 'Copy link'], 'the title: Rename and Copy link');
  assert.deepEqual(item(topicMenu(page, pb, ['page'], title), 'Rename'), { do: 'edit' });
  assert.deepEqual(shape(moreMenu(page, page, false, title)), ['Rename', 'Copy link'], 'the phone\'s ⋮ on the title');
  assert.deepEqual(contextItems(page, pb, ['page'], null, () => false).map((c) => c.label), ['Rename'], 'the top bar: Rename only (no Sibling, no Child)');
  assert.ok(JSON.stringify(shape(topicMenu(page, pb, ['n'], pb.find((b) => b.id === 'n')!))).includes('"Delete"'), 'a Node on the page has its usual menu');
  assert.deepEqual(blankMenu(null, true).map((e) => e !== '-' && 'title' in e && e.title), ['New note', 'New Node', false, 'Paste', 'Paste as separate notes', 'Add Markdown file…', false, 'Search', 'Fit whole map', 'Back to top', false, 'All keys'], 'empty space on a page');
  assert.deepEqual(blankMenu(null, false, 'page').map((e) => e !== '-' && 'title' in e && e.title), ['New note', 'New Node', false, 'Paste', 'Paste as separate notes', 'Add Markdown file…', false, 'Search', 'Fit whole map', 'Recentre', 'Turn into page', false, 'All keys'], 'empty space of a mind map: it can be turned into a page');
  assert.deepEqual(blankMenu(null, true, 'map').map((e) => e !== '-' && 'title' in e && e.title), ['New note', 'New Node', false, 'Paste', 'Paste as separate notes', 'Add Markdown file…', false, 'Search', 'Fit whole map', 'Back to top', 'Turn back into mind map', false, 'All keys'], 'empty space of a page made from a map');
  assert.deepEqual(blankMenu({ canNew: true, without: [], daywheel: true }).slice(0, 5).map((e) => e !== '-' && 'title' in e && e.title), ['New note', 'New Node', 'New Sprint here…', 'Daywheel here', false], 'the master map on a desktop: a Daywheel box there');
  assert.deepEqual(item(blankMenu(), 'New note'), { do: 'new-note' });
  assert.deepEqual(item(blankMenu(), 'New Node'), { do: 'new-node' }, 'a Node is made from empty space as a note is');
  assert.deepEqual(item(blankMenu(), 'Search'), { do: 'search' });
  assert.deepEqual(item(blankMenu(), 'Fit whole map'), { do: 'fit-all' });
  assert.deepEqual(item(blankMenu({ canNew: false, without: [], daywheel: true }), 'Daywheel here'), { do: 'daywheel-new' });
  assert.deepEqual(blankMenu(null, true, 'page').slice(-3, -2).map((e) => e !== '-' && 'cmd' in e && e.cmd), [{ do: 'turn', to: 'page' }]);
  assert.deepEqual(item(blankMenu(null, true), 'Back to top'), { do: 'recentre' });
  assert.ok(shape(blankMenu()).includes('Recentre'), 'a mind map keeps Recentre');
  console.log('ok - menus on a page');
}

// Branches on both sides (PG4a): a floating Node with children can balance them; a Node on a branch and the central Node cannot.
{
  const r: RawTopic = { id: 'root', title: 'Root', children: { attached: [{ id: 'm', title: 'M', children: { attached: [{ id: 'm1', title: 'M1' }] } }], detached: [
    { id: 'f', title: 'Trip', position: { x: 400, y: 300 }, children: { attached: [{ id: 'f1', title: 'F1' }] } },
  ] } };
  const laid = layoutTree(r, (t) => ({ w: 20 + t.length * 8, h: 30 }));
  const menu = (id: string): MenuEntry[] => topicMenu(r, laid, [id], laid.find((b) => b.id === id)!);
  assert.deepEqual(item(menu('f'), 'Balance both sides'), { do: 'balance', id: 'f', on: true });
  assert.ok(!JSON.stringify(shape(menu('m'))).includes('Balance'), 'not on a main branch');
  assert.ok(!JSON.stringify(shape(menu('root'))).includes('Balance'), 'not on the central Node (it always balances)');
  (r.children!.detached as RawTopic[])[0].formaBalanced = 1;
  assert.deepEqual(item(menu('f'), 'Balance both sides'), { do: 'balance', id: 'f', on: false }, 'on: the item turns it off');
  const bar = contextItems(r, laid, ['f'], null, () => false).find((x) => x.id === 'branch');
  assert.ok(JSON.stringify(bar).includes('Balance both sides'), 'the top bar and the phone have it too');
  console.log('ok - the Balance both sides item');
}

// A paste or drop is not pushed below the view; a spot that is already below it has no such limit (a card beside a Node
// scrolled out of view is still moved clear of the others).
{
  const h = { contentEl: { clientHeight: 800 }, ty: -100, scale: 2 } as unknown as MapHost;
  assert.equal(viewBottom(h, { x: 0, y: 300 }), 450);
  assert.equal(viewBottom(h, { x: 0, y: 900 }), undefined);
  assert.equal(viewBottom({ ...h, contentEl: { clientHeight: 0 } } as unknown as MapHost, { x: 0, y: 0 }), undefined);
}


// The phone's ⋮ menu is grouped as the desktop's is (UI review 2, M2): marks, folding, moving and other forms outside, the rest under More.
{
  const r = map(), tp = (id: string) => findTopic(r, id)!, at = (id: string) => boxes.find((b) => b.id === id)!;
  assert.deepEqual(shape(moreMenu(r, tp('a'), false, at('a'))), ['Add note', '-',
    ['Status', ['Backlog', 'WIP', 'Done', '-', 'Auto']], PRIORITY, 'When…', 'Tags…', '-',
    'Fold', 'Show this branch only', LEVELS, 'Unfold all', '-',
    'Move to…', ['Turn into', ['Turn into Gantt', 'Back to note', 'Turn into Markdown file']], ['Add view', ['Kanban', 'Gantt']], '-',
    'Multi-select', ['More', ['Duplicate', '-', 'Boundary', 'Summary', '-', 'Reference', '-', 'Copy as outline', 'Add link…', 'Copy link', '-', 'Move to its own file', 'Make it a door to a file…']],
  ], 'phone ⋮ on a main topic');
}

// Several selected on a phone: the marks are the selection's, not the last picked item's, and the central Node is never duplicated.
{
  const r = map(), tp = (id: string) => findTopic(r, id)!, at = (id: string) => boxes.find((b) => b.id === id)!;
  const onNote = moreMenu(r, tp('note'), true, at('note'), null, null, null, ['a1', 'note']);
  assert.ok(find(onNote, 'Status') && find(onNote, 'Priority'), 'a note box picked last: the Node\'s marks are still there');
  assert.ok(!JSON.stringify(shape(moreMenu(r, tp('a1'), true, at('a1'), null, null, null, ['root', 'a1']))).includes('Duplicate'), 'the central Node is in the selection');
}
