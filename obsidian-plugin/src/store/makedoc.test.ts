// A Node or a board becomes an .md that it shows, and comes back; the same file shown another way (EM4). Run with `npm test`.
import assert from 'node:assert/strict';
import { clone } from '../core/ids';
import { type RawSheet, type RawTopic, attached, detachedOf, findTopic } from '../xmind';
import { docOf, openOf } from '../dockey';
import { noteOf, noteText, setNote, setNoteText } from '../note/model';
import { setStatus, statusOf, taskOf } from '../board/model';
import { displayOf, openBoard } from '../board/display';
import { turnIntoMap } from '../note/convert';
import { type LinkRules } from '../note/movelinks';
import { addSummaries } from '../spans';
import { docText, expandDoc, foldSheets } from './fold';
import { canMakeDoc, makeDoc, showAs, takeDoc } from './makedoc';

let rev = 0;
const rules: LinkRules = { resolve: (name) => name || null, textFor: (path) => path };
const node = (id: string, kids: RawTopic[] = [], more: Partial<RawTopic> = {}): RawTopic =>
  ({ id, title: id, ...more, ...(kids.length ? { children: { ...more.children, attached: kids } } : {}) });
const done = { formaTask: { status: 'done', done: '2026-12-01' } }, wip = { formaTask: { status: 'wip' } }, ref = { formaTask: { kind: 'reference' } };
const sheetOf = (t: RawTopic, ...more: RawTopic[]): RawSheet => ({ id: 's', rootTopic: { id: 'root', title: 'Root', children: { attached: [t], detached: more } } });
const at = (s: RawSheet, id: string): RawTopic => findTopic(s.rootTopic, id)!;
const make = (s: RawSheet, id: string): { text: string; silent: string[] } => {
  const was = JSON.stringify(s);
  const made = makeDoc(s, id, `${id}.md`, 'Map.forma', 'Map.forma', rules, () => ++rev)!;
  assert.equal(JSON.stringify(s), was, 'the map itself is not touched');
  takeDoc(s, made.sheet, id);
  assert.equal(docText(at(s, id)), made.text, 'it goes on with the very text of the file');
  return made;
};
/** Saved and opened again. */
function again(s: RawSheet): RawSheet {
  const disk = clone(s);
  const docs = foldSheets([disk]);
  for (const d of docs.reverse()) expandDoc(disk, at(disk, d.id), d.text, ++rev);
  return disk;
}
/** All that the Nodes under [t] have, but the lines they stand on. */
const all = (t: RawTopic): unknown => {
  const { formaSrc: _s, formaDocOpen: _o, formaDoc: _d, children, ...rest } = t;
  const { attached: _a, ...lists } = children ?? {};
  return [rest, lists, attached(t).map(all)];
};

// A summary of Nodes that are in the file stays in the map, with what is under it; neither becomes a file itself.
{
  const s = sheetOf(node('P', [node('x'), node('y'), node('z')]));
  const [sum] = addSummaries(s.rootTopic, ['x', 'y'], 'Sum', () => `n${++rev}`);
  at(s, sum).children = { attached: [node('k')] };
  assert.deepEqual(['x', sum, 'k'].map((id) => canMakeDoc(s.rootTopic, id)), [true, false, false]);
  const before = all(at(s, 'P'));
  const made = make(s, 'P');
  assert.deepEqual([made.text, made.silent], ['- x\n- y\n- z\n', []]);
  assert.deepEqual(all(at(again(s), 'P')), before);
}

// A board: lanes are headings, cards and subtasks have boxes, Reference material has none; its own note is on top.
{
  const s = sheetOf(node('B', [
    node('Writing', [node('Papers', [node('One', [], done), node('Two')]), node('Read this', [node('deep')], ref), node('Outline', [], wip)]),
    node('Lab', [node('Book', [], { ...done, markers: [{ markerId: 'priority-1' }], formaDate: { from: '2026-12-01' } })], { branch: 'folded' }),
    node('Empty'),
  ], { formaKanban: { open: true, grouping: 'all', style: 'top', split: true }, notes: { plain: { content: 'About it' } }, formaRest: 1 }));
  s.relationships = [{ id: 'r', end1Id: 'One', end2Id: 'Book' }, { id: 'q', end1Id: 'Two', end2Id: 'root' }];
  const was = all({ ...at(s, 'B'), formaKanban: { open: true, grouping: 'all', style: 'top' } });
  const { text, silent } = make(s, 'B');
  assert.equal(text, 'About it\n\n## Writing\n- [/] Papers\n\t- [x] One\n\t- [ ] Two\n- Read this\n\t- deep\n- [/] Outline\n\n## Lab\n- [x] Book\n\n## Empty\n');
  assert.deepEqual(silent, []);
  assert.deepEqual(docOf(at(s, 'B')), { file: 'B.md', view: 'board' });
  assert.deepEqual(all(at(s, 'B')), was);
  assert.deepEqual(all(at(again(s), 'B')), was, 'and after it was saved and opened');
  assert.deepEqual((s.relationships as { id: string }[]).map((r) => r.id).sort(), ['q', 'r']);
  // Shown as Nodes, and as a board again: not one letter of the file changes.
  assert.ok(showAs(s, at(s, 'B'), 'branch'));
  assert.equal(docText(at(s, 'B')), text);
}
// Lanes Auto: a Node with tasks is a lane, a leaf a card. None: all are cards.
{
  const kids = (): RawTopic[] => [node('card'), node('lane', [node('a')])];
  const s = sheetOf(node('A', kids(), { formaKanban: { open: true } }), node('N', kids().map((x) => ({ ...x, id: `${x.id}2`, children: undefined })), { formaKanban: { open: true, grouping: 'none' } }));
  assert.equal(make(s, 'A').text, '- [ ] card\n\n## lane\n- [ ] a\n');
  assert.equal(make(s, 'N').text, '- [ ] card\n- [ ] lane\n');
}
// A branch: a plain list, boxes where there are statuses; Nodes that came from a text keep its headings and numbers.
{
  const s = sheetOf(node('T', [node('a', [node('b', [], done), node('c')]), node('d')]), { id: 'n', title: '', formaNote: true, position: { x: 0, y: 0 } });
  assert.equal(make(s, 'T').text, '- a\n\t- [x] b\n\t- [ ] c\n- d\n');
  setNoteText(at(s, 'n'), 'Plan:\n## Goals\n1. one\n2. two\n\nwords\n\n## Later\n- x ^abc123');
  turnIntoMap(s, 'n');
  const t = at(s, 'n');
  assert.equal(make(s, 'n').text, attached(t).length === 2 ? '## Goals\n1. one\n2. two\n\nwords\n\n## Later\n- x ^abc123\n' : '');
}
// Inside a list the lines move out.
{
  const s = sheetOf({ id: 'n', title: '', formaNote: true }, { id: 'n2', title: '', formaNote: true });
  setNoteText(at(s, 'n2'), '- top\n\t- mid\n\t\t1. a\n\t\t   more\n\t\t2. b\n\t\t\t- c\n\t- z');
  turnIntoMap(s, 'n2');
  const mid = attached(at(s, 'n2')).find((x) => x.title === 'mid')!;
  assert.equal(make(s, mid.id).text, '1. a\n   more\n2. b\n\t- c\n');
}
// A lane's note has no place in the file: it stays, and is said. So does one of the Node itself with a list in it.
{
  const s = sheetOf(node('B', [node('L', [node('c', [], { notes: { plain: { content: 'fits' } } })], { notes: { plain: { content: 'where' } } })], { formaKanban: { open: true }, notes: { plain: { content: '- x' } } }));
  const { text, silent } = make(s, 'B');
  assert.equal(text, '## L\n- [ ] c\n\tfits\n');
  assert.deepEqual(silent.sort(), ['B', 'L']);
  assert.deepEqual([noteOf(at(again(s), 'B')), noteOf(at(again(s), 'L'))], ['- x', 'where']);
}
// A leaf (a card with its own properties one day): its note is the file. A file in a file stays one.
{
  const s = sheetOf(node('P', [node('card', [], { ...wip, notes: { plain: { content: 'See [[#^P]] and [[#^x1234]] ^x1234' } } }), node('e')]));
  assert.equal(make(s, 'card').text, 'See [[Map.forma#^P]] and [[#^x1234]] ^x1234\n');
  assert.equal(statusOf(at(s, 'card')), 'wip');
  const inner = openOf(at(s, 'card'))!.rev;
  assert.equal(make(s, 'P').text, '- [/] card\n- [ ] e\n');
  assert.deepEqual([docOf(at(s, 'card'))?.file, openOf(at(s, 'card'))?.rev, noteOf(at(s, 'card'))], ['card.md', inner, 'See [[Map.forma#^P]] and [[#^x1234]] ^x1234']);
  assert.equal(makeDoc(s, 'card', 'x.md', 'P.md', 'Map.forma', rules, () => 1), null, 'it shows one already');
}

// The same file as a note box, a board, Nodes: the words stay, and what was kept for the lines comes back.
{
  const s = sheetOf(node('x'), { id: 'n', title: '', formaDoc: { file: 'Plan.md', view: 'note' }, formaNote: true, position: { x: 3, y: 4 } });
  const text = '---\na: 1\n---\nIntro\n\n## Lane\n- [ ] a\n- [x] b\n';
  const n = (): RawTopic => at(s, 'n');
  expandDoc(s, n(), text, 5);
  assert.ok(showAs(s, n(), 'board'));
  assert.deepEqual([n().title, noteOf(n()), displayOf(n()).open, docOf(n())!.view, openOf(n())!.rev], ['Plan', 'Intro', true, 'board', 5]);
  assert.equal(docText(n()), text);
  const [a, b] = attached(attached(n())[0]);
  assert.equal(statusOf(b), 'done');
  setStatus(a, 'wip', '2026-12-02');
  a.markers = [{ markerId: 'flag' }];
  setNote(attached(n())[0], 'about the lane');
  assert.ok(showAs(s, n(), 'note'));
  assert.equal(docText(n()), text.replace('[ ] a', '[/] a').replace('## Lane\n', '## Lane\nabout the lane\n'), 'a note box can hold it all');
  assert.deepEqual([noteText(n()).split('\n')[0], displayOf(n()).open, taskOf(n()), attached(n()).length], ['Intro', false, {}, 0]);
  assert.ok(showAs(s, n(), 'branch'));
  const back = at(s, a.id); // (under the words now above it: a line right before a list names it, as in any note box)
  assert.deepEqual([back.id, back.markers, statusOf(back)], [a.id, [{ markerId: 'flag' }], 'wip']);
  assert.equal(showAs(s, n(), 'branch'), false);
  // A name of its own has no place in a note box: it is kept, also in the saved map, and there again after it.
  n().title = 'My plan';
  assert.ok(showAs(s, n(), 'note'));
  assert.equal(noteText(n()).includes('My plan'), false);
  const words = docText(n());
  foldSheets([s]);
  expandDoc(s, n(), words, 6);
  assert.ok(showAs(s, n(), 'board'));
  assert.deepEqual([n().title, docOf(n())], ['My plan', { file: 'Plan.md', view: 'board', seen: docOf(n())!.seen }]);
}

// A title of several lines is one Node again after the note box; the file has its first line only, as before.
{
  const s = sheetOf(node('x'), { id: 'n', title: 'Plan', formaDoc: { file: 'Plan.md', view: 'branch' }, position: { x: 3, y: 4 } });
  const n = (): RawTopic => at(s, 'n');
  expandDoc(s, n(), '- a\n- b\n', 1);
  attached(n())[0].title = 'one\n- two\nthree';
  assert.equal(docText(n()), '- one\n- b\n');
  assert.ok(showAs(s, n(), 'note'));
  assert.equal(noteText(n()), '- one\n\t- two\n\tthree\n- b');
  for (const typed of [false, true]) {
    if (typed) { assert.ok(showAs(s, n(), 'note')); setNoteText(n(), noteText(n()).replace('- b', '- c')); }
    assert.ok(showAs(s, n(), 'branch'));
    assert.deepEqual(attached(n()).map((x) => [x.title, noteOf(x), attached(x).length]), [['one\n- two\nthree', '', 0], [typed ? 'c' : 'b', '', 0]]);
    assert.equal(docText(n()), typed ? '- one\n- c\n' : '- one\n- b\n');
  }
}

// A note that Markdown would read as Nodes stays in the map, also when the Node could hold it in the file later on.
{
  const box: RawTopic = { id: 'n', title: 'Plan' };
  setNoteText(box, 'Plan\n- a\n- g\nwords below g');
  let s: RawSheet = { id: 's', rootTopic: { id: 'root', title: 'Root', children: { detached: [box] } } };
  turnIntoMap(s, 'n');
  const top = (): RawTopic => detachedOf(s.rootTopic)[0], g = (): RawTopic => attached(top()).find((t) => t.title === 'g')!;
  const words = noteOf(g());
  assert.notEqual(words, '');
  g().children = { attached: [node('Child')] };
  const { text, silent } = make(s, top().id);
  for (let i = 0; i < 3; i++) {
    const disk = clone(s), [d] = foldSheets([disk]);
    assert.equal(d.text, text);
    assert.deepEqual(d.silent, silent, 'told as long as it is not in the file');
    s = again(s);
    assert.equal(noteOf(g()), words);
  }
  // Words for it typed in the file as well: both, once each, in the file from the next save on.
  const disk = clone(s), [d] = foldSheets([disk]);
  if (silent.length > 0) {
    expandDoc(disk, at(disk, d.id), d.text.replace('- g\n', '- g\n  typed there\n'), ++rev);
    s = again(again(disk));
    for (const w of ['typed there', words]) assert.equal(noteOf(g()).split(w).length, 2, noteOf(g()));
  }
}

// Numbers that a parent shows are kept when the lines of the file cannot say them: a board writes boxes; the numbered one went.
{
  const box: RawTopic = { id: 'n', title: 'Plan' };
  setNoteText(box, '# Plan\n## Steps\n1. one\n2. two\n## Other\n- x');
  let s: RawSheet = { id: 's', rootTopic: { id: 'root', title: 'Root', children: { detached: [box] } } };
  turnIntoMap(s, 'n');
  const top = (): RawTopic => detachedOf(s.rootTopic)[0], steps = (): RawTopic => attached(top()).find((t) => t.title === 'Steps')!;
  assert.equal(steps().formaNumbers, true);
  const branch = clone(s);
  openBoard(top());
  assert.match(make(s, top().id).text, /## Steps\n- \[ \] one\n- \[ \] two/);
  s = again(s);
  assert.equal(steps().formaNumbers, true, 'shown again as Nodes it still has them');
  s = branch;
  const [one, two] = attached(steps());
  attached(attached(top())[1]).push(one, two);
  steps().children!.attached = [node('three')];
  make(s, top().id);
  s = again(s);
  assert.equal(steps().formaNumbers, true);
}

// Random trees, as branches and as boards: everything comes back, now and after a save.
{
  let seed = 11;
  const rnd = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const TITLES = ['a', 'b c', '', '- x', '[ ] y', '# z', 'two\nlines', '1. n', '`code`', '![[p.png]]', '```js\nx\n```', '| t |', '> q', 'C#', 'end ^abcd12', '  spaced ', 'T:\n- in\n- it', '\\[x]', '---'];
  const NOTES = ['', '', '', 'n', 'p\n\nq', '- list', '# h', '```\na\n\n- b\n```', '  in\nout', '| a |\n|---|\n| b |'];
  let made = 0, refused = 0;
  for (let round = 0; round < 1500; round++) {
    let id = 0;
    const tree = (depth: number): RawTopic => {
      const t: RawTopic = { id: `t${round}-${id++}`, title: TITLES[rnd(TITLES.length)] };
      const note = NOTES[rnd(NOTES.length)];
      if (note) setNote(t, note);
      const task = rnd(6);
      if (task < 3) t.formaTask = [{ status: 'done', done: '2026-01-01' }, { status: 'wip', rank: 'V' }, { kind: 'reference' }][task];
      if (rnd(8) === 0) t.branch = 'folded';
      if (rnd(8) === 0) t.markers = [{ markerId: 'priority-2' }];
      const kids = depth < 3 ? Array.from({ length: rnd(4) }, () => tree(depth + 1)) : [];
      if (kids.length) t.children = { attached: kids };
      return t;
    };
    const top = tree(0);
    if (rnd(2)) openBoard(top);
    const s = sheetOf(top);
    const was = clone(top);
    let out;
    try { out = makeDoc(s, top.id, 'x.md', 'Map.forma', 'Map.forma', rules, () => ++rev)!; } catch { refused++; continue; }
    made++;
    takeDoc(s, out.sheet, top.id);
    const words = (t: RawTopic): unknown => [t.id, (t.title ?? '').trim().replace(/ \^abcd12/, '') || 'Untitled', noteOf(t).replace(/\s+/g, ' '), taskOf(t).kind, statusOf(t), t.branch, t.markers, attached(t).map(words)];
    assert.deepEqual(words(at(s, top.id)), words(was), out.text);
    assert.deepEqual(words(at(again(s), top.id)), words(was), out.text);
  }
  console.log(`made ${made}, refused ${refused}`);
  assert.ok(refused < made / 50);
}

console.log('a Node or board as an .md ok');

// A Node whose note the file cannot hold (it has a list) keeps what it remembers for that note's lines: a note box
// that was turned into a map and back, then hung under a branch. It stays with the note, in the .forma.
{
  const kept = { v: 1, shown: 'backlog', lines: [
    { n: 0, h: 'self', id: 'x' },
    { n: 3, h: 'first', id: 'r1', title: 'first', more: { labels: ['refactor'] } },
    { n: 4, h: 'second', id: 'r2', title: 'second', more: { markers: [{ markerId: 'priority-1' }] } },
  ] };
  for (const note of ['words\n\n1. first\n2. second', '']) { // (also when the note was emptied since)
    const x = node('x', [], { formaKeep: clone(kept), ...(note ? { notes: { plain: { content: note } } } : {}) });
    const s = sheetOf(node('P', [node('m', [x, node('y')])]));
    const made = make(s, 'P');
    assert.equal(made.text, '- m\n\t- x\n\t- y\n');
    assert.deepEqual(at(s, 'x').formaKeep, kept);
    assert.equal(at(s, 'P').formaKeep, undefined);
    const after = again(s);
    assert.deepEqual([at(after, 'x').formaKeep, noteOf(at(after, 'x'))], [kept, note]);
  }
}
// Nodes made from a numbered list before Forma showed numbers (no formaNumbers on their parent) can be turned into a
// file, and go on showing no numbers.
{
  const s = sheetOf({ id: 'n', title: '', formaNote: true });
  setNoteText(at(s, 'n'), 'Plan\n\n- a\n\t1. one\n\t2. two\n- b');
  turnIntoMap(s, 'n');
  const all = (t: RawTopic): RawTopic[] => [t, ...attached(t).flatMap(all)];
  const top = attached(s.rootTopic).concat(detachedOf(s.rootTopic))[0];
  for (const x of all(top)) delete x.formaNumbers;
  const a = all(top).find((x) => x.title === 'a')!;
  make(s, top.id);
  const shown = (sheet: RawSheet): unknown => at(sheet, a.id).formaNumbers;
  assert.deepEqual([shown(s), shown(again(s))], [false, false]);
}
// Ones that were numbered somewhere else and were moved here have no such lines any more: a plain list, as before.
{
  const moved = (id: string, n: number): RawTopic => node(id, [], { formaSrc: { n, up: 7, k: n, line: `${n}. ${id}`, title: id, indent: '', head: `${n}. `, style: 'num', mark: '1', ord: n } });
  const s = sheetOf(node('Q', [moved('one', 1), moved('two', 2), node('new')]));
  assert.equal(make(s, 'Q').text, '- one\n- two\n- new\n');
  assert.equal(at(s, 'Q').formaNumbers, undefined);
}
