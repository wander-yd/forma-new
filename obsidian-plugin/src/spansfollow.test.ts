// Boundaries and summaries already in a file stay on the right Nodes through every edit (docs/design/boundary-summary.md,
// B1). Everything here goes through what a person does (ViewHost, quick capture, a merge) and reads the result the way
// XMind does, by the numbers in `range`; that the ids say the same is checked with it. src/spans.test.ts has the module's own rules.
import assert from 'node:assert/strict';
import { ViewHost } from './viewhost';
import { MapStore } from './store/mapstore';
import { mergeMaps } from './store/merge';
import { docOf } from './dockey';
import { keepDocs } from './store/docundo';
import { expandDoc, foldSheets } from './store/fold';
import { type RawSheet, type RawTopic, type XmindDoc, attached, detachedOf, findTopic } from './xmind';
import { addChild, addSibling, deleteTopics, floatTopics, moveTopic, moveTopics } from './edit';
import { copyTopics, cut, paste } from './paste';
import { noteText, setNoteText, turnIntoMap, turnIntoNote } from './note';
import { capture } from './capture';
import { reorderLane } from './board/objectcards';
import { closeBoard, openBoard } from './board/display';
import { isReference, rolledStatus, setStatus, statusOf } from './board/model';
import { restoreKept } from './note/keep';
import { diffNodes, applySteps, undoSteps } from './doorpatch';
import { turnBack, turnIntoPage } from './centre';
import { bringIn } from './doormove';

type Json = Record<string, unknown>;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const node = (id: string, ...kids: RawTopic[]): RawTopic => ({ id, title: id.toUpperCase(), ...(kids.length ? { children: { attached: kids } } : {}) });

/** p has a b c d e; a frame "F" on b c d; a summary "S" of c d. q has x y. */
function sheetOf(): RawSheet {
  const p = node('p', node('a'), node('b'), node('c', node('c1')), node('d'), node('e'));
  p.boundaries = [{ id: 'f', range: '(1,3)', title: 'F' }];
  p.summaries = [{ id: 'g', range: '(2,3)', topicId: 's' }];
  p.children!.summary = [{ id: 's', title: 'S', children: { attached: [node('s1')] } }];
  return { id: 'sheet', rootTopic: node('root', p, node('q', node('x'), node('y'))) };
}
const docWith = (sheet: RawSheet): XmindDoc => ({ entries: {}, sheets: [sheet] });

const every = (t: RawTopic): RawTopic[] => [t, ...Object.values(t.children ?? {}).flatMap((l) => (Array.isArray(l) ? (l as RawTopic[]).flatMap(every) : []))];

/** What each frame and summary is round, read by its numbers: "p F: b c d". The ids beside the numbers must say the same. */
function round(root: RawTopic): string[] {
  const out: string[] = [];
  for (const t of every(root)) {
    for (const key of ['boundaries', 'summaries']) {
      for (const e of (t[key] as Json[] | undefined) ?? []) {
        const label = key === 'boundaries' ? e.title : ((t.children?.summary as RawTopic[] | undefined) ?? []).find((s) => s.id === e.topicId)?.title ?? '(no words)';
        if (e.range === 'master') { out.push(`${t.id} ${label}: itself`); continue; }
        const [from, to] = /^\((\d+),(\d+)\)$/.exec(String(e.range))!.slice(1).map(Number);
        const ids = attached(t).slice(from, to + 1).map((c) => c.id);
        assert.equal(ids.length, to - from + 1, `the numbers of ${label} are of Nodes that are there`);
        if (e.formaIds !== undefined) assert.deepEqual(e.formaIds, ids, `the ids of ${label} are the Nodes its numbers say`);
        out.push(`${t.id} ${label}: ${ids.map((id) => (/^([a-z]\d?|n\d+x\d+)$/.test(id) ? id : '+')).join(' ')}`);
      }
    }
  }
  return out;
}

function open(sheet = sheetOf()): { host: ViewHost; root: () => RawTopic; sheet: () => RawSheet; at: () => string[] } {
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false, notice: () => {},
    plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }),
  });
  host.open(docWith(sheet));
  const now = (): RawSheet => host.doc!.sheets[0];
  return { host, sheet: now, root: () => now().rootTopic, at: () => round(now().rootTopic) };
}
const START = ['p F: b c d', 'p S: c d'];

// The file as it is, then one edit each: what the frame and the summary are round afterwards. Undo brings all of it back.
const cases: [string, (root: RawTopic, sheet: RawSheet) => unknown, string[]][] = [
  ['Enter before the frame', (r) => addSibling(r, 'a'), START],
  ['Shift+Enter on the first Node of all', (r) => addSibling(r, 'a', true), START],
  ['Enter inside', (r) => addSibling(r, 'b'), ['p F: b + c d', 'p S: c d']],
  ['Enter on the last one inside', (r) => addSibling(r, 'd'), ['p F: b c d +', 'p S: c d +']],
  ['Shift+Enter on the first one inside', (r) => addSibling(r, 'b', true), ['p F: + b c d', 'p S: c d']],
  ['Shift+Enter right after the frame stays outside', (r) => addSibling(r, 'e', true), START],
  ['Tab on the parent adds at the end, outside', (r) => addChild(r, 'p'), START],
  ['delete one before', (r) => deleteTopics(r, ['a']), START],
  ['delete one inside', (r) => deleteTopics(r, ['c']), ['p F: b d', 'p S: d']],
  ['delete the first and the one before', (r) => deleteTopics(r, ['a', 'b']), ['p F: c d', 'p S: c d']],
  ['drag one before it to the end', (r) => moveTopics(r, ['a'], 'p', 4), START],
  ['drag one from outside in between', (r) => moveTopics(r, ['x'], 'p', 2), ['p F: b x c d', 'p S: c d']],
  ['drag the next one in between', (r) => moveTopics(r, ['e'], 'p', 3), ['p F: b c e d', 'p S: c e d']],
  ['drag the last one out, past the next', (r) => moveTopics(r, ['d'], 'p', 4), ['p F: b c', 'p S: c']],
  ['drag the first one out, before the one in front', (r) => moveTopics(r, ['b'], 'p', 0), ['p F: c d', 'p S: c d']],
  ['put two inside in another order', (r) => moveTopics(r, ['b'], 'p', 2), ['p F: c b d', 'p S: c b d']],
  ['drag one to another branch', (r) => moveTopics(r, ['b'], 'q', 1), ['p F: c d', 'p S: c d']],
  ['drag all of them to another branch: both go along', (r) => moveTopics(r, ['b', 'c', 'd'], 'q', 1), ['q F: b c d', 'q S: c d']],
  ['drag the whole stretch along its branch', (r) => moveTopics(r, ['b', 'c', 'd'], 'p', 2), START],
  ['drag the parent: everything goes along', (r) => moveTopics(r, ['p'], 'q', 0), START],
  ['drag one out onto empty space', (r) => floatTopics(r, ['c'], [{ x: 0, y: 0 }]), ['p F: b d', 'p S: d']],
];
for (const [name, edit, want] of cases) {
  const s = open();
  assert.deepEqual(s.at(), START);
  const before = JSON.stringify(s.sheet());
  s.host.change(() => { edit(s.root(), s.sheet()); return 'p'; });
  assert.deepEqual(s.at(), want, name);
  const after = JSON.stringify(s.sheet());
  s.host.undo();
  assert.equal(JSON.stringify(s.sheet()), before, `${name}: undo`);
  s.host.redo();
  assert.equal(JSON.stringify(s.sheet()), after, `${name}: redo`);
}

// A second edit goes on from the first (the ids are there by now, the numbers moved).
{
  const s = open();
  s.host.change(() => addSibling(s.root(), 'a'));
  s.host.change(() => deleteTopics(s.root(), ['a']));
  s.host.change(() => moveTopics(s.root(), ['d'], 'q', 0));
  s.host.change(() => moveTopics(s.root(), ['d'], 'p', 3));
  assert.deepEqual(s.at(), ['p F: b c', 'p S: c'], 'one dragged back beside the frame is not in it by itself');
}

// All of them gone: the frame goes too; the words of the summary stay, as a plain Node where it was.
{
  const s = open();
  s.host.change(() => deleteTopics(s.root(), ['c', 'd']));
  assert.deepEqual(s.at(), ['p F: b s']);
  assert.deepEqual(attached(findTopic(s.root(), 'p')!).map((t) => t.id), ['a', 'b', 's', 'e']);
  assert.ok(findTopic(s.root(), 's1'), 'with what is under it');
  assert.equal(findTopic(s.root(), 'p')!.summaries, undefined);
  assert.equal(findTopic(s.root(), 'p')!.children!.summary, undefined);
  s.host.change(() => deleteTopics(s.root(), ['b', 's']));
  assert.deepEqual(s.at(), []);
  assert.equal(findTopic(s.root(), 'p')!.boundaries, undefined);
  s.host.undo();
  s.host.undo();
  assert.deepEqual(s.at(), START);
}

// A frame round one Node ("master") is that Node's own and goes where it goes; one round a single child does as well.
{
  const sheet = sheetOf();
  findTopic(sheet.rootTopic, 'x')!.boundaries = [{ id: 'm', range: 'master', title: 'M' }];
  findTopic(sheet.rootTopic, 'q')!.boundaries = [{ id: 'o', range: '(1,1)', title: 'O' }];
  const s = open(sheet);
  s.host.change(() => moveTopics(s.root(), ['x'], 'p', 0));
  s.host.change(() => floatTopics(s.root(), ['y'], [{ x: 9, y: 9 }]));
  assert.deepEqual(s.at(), ['p F: b c d', 'p S: c d', 'x M: itself', 'y O: itself']);
}

// Numbers that point at no Node: kept as they are, and they never catch a Node added later.
{
  const sheet = sheetOf();
  findTopic(sheet.rootTopic, 'q')!.boundaries = [{ id: 'o', range: '(4,5)', title: 'O' }];
  const s = open(sheet);
  for (let i = 0; i < 5; i++) s.host.change(() => addChild(s.root(), 'q'));
  const o = (findTopic(s.root(), 'q')!.boundaries as Json[])[0];
  assert.equal(o.range, '(4,5)');
  assert.deepEqual(o.formaIds, []);
}

// Ctrl+D: the copy is in the frame its original is in. A pasted copy of the parent has a frame of its own, on its own Nodes.
{
  const s = open();
  s.host.selected = 'd';
  s.host.duplicateSelected();
  assert.deepEqual(s.at(), ['p F: b c d +', 'p S: c d +']);
  const clip = copyTopics(s.sheet(), ['p']);
  s.host.change(() => paste(s.sheet(), ['q'], clip)[0]);
  assert.deepEqual(s.at(), ['p F: b c d +', 'p S: c d +', ...round(attached(findTopic(s.root(), 'q')!)[2])]);
  const copy = attached(findTopic(s.root(), 'q')!)[2];
  assert.deepEqual(round(copy).map((l) => l.split(' ').length), [6, 5]);
  s.host.change(() => deleteTopics(s.root(), [attached(copy)[0].id]));
  assert.deepEqual(s.at().slice(0, 2), ['p F: b c d +', 'p S: c d +'], 'the copy and the original do not follow each other');
  assert.equal(((findTopic(s.root(), copy.id)!.boundaries as Json[])[0]).range, '(0,3)');
}
{
  const s = open();
  let clip = copyTopics(s.sheet(), []);
  s.host.change(() => { clip = cut(s.sheet(), ['p']); return 'root'; });
  s.host.change(() => paste(s.sheet(), ['q'], clip)[0]);
  assert.deepEqual(s.at(), START, 'cut and pasted');
}

// Turn into note box and back: what is still there of the lines is framed again, whatever was typed in between.
{
  const s = open();
  const back = (type?: (text: string) => string): string[] => {
    s.host.change(() => turnIntoNote(s.sheet(), 'p')[0] ?? null);
    const p = findTopic(s.root(), 'p')!;
    assert.equal(p.boundaries, undefined);
    if (type) s.host.setNoteBody('p', type(noteText(p)));
    s.host.change(() => turnIntoMap(s.sheet(), 'p')[0] ?? null);
    return s.at();
  };
  assert.deepEqual(back(), START);
  assert.deepEqual(back((t) => t.replace(/^(\s*)(.*A)$/m, '$1$2\n$1$2 again')), START, 'a line more in front');
  assert.deepEqual(back((t) => t.split('\n').filter((l) => !/C$/.test(l)).join('\n')), ['p F: b d', 'p S: d'], 'a line less inside');
  assert.deepEqual(back((t) => t.split('\n').filter((l) => !/D$/.test(l)).join('\n')), ['p F: b s'], 'the summary has nothing left to sum up: its words are a Node');
}

// A line whose old id is another Node's by now comes back with a new id: the frame means the line, not the other Node.
{
  const s = open();
  s.host.change(() => turnIntoNote(s.sheet(), 'p')[0] ?? null);
  s.host.change(() => { attached(findTopic(s.root(), 'q')!).push(node('b')); return 'q'; });
  s.host.change(() => turnIntoMap(s.sheet(), 'p')[0] ?? null);
  const kids = attached(findTopic(s.root(), 'p')!);
  assert.equal(kids[1].title, 'B');
  assert.notEqual(kids[1].id, 'b');
  assert.deepEqual(s.at(), ['p F: + c d', 'p S: c d']);
}

// A frame round the Node itself is not about the lines: it stays while the Node is a note.
{
  const sheet = sheetOf();
  (findTopic(sheet.rootTopic, 'p')!.boundaries as Json[]).push({ id: 'm', range: 'master', title: 'M' });
  const s = open(sheet);
  s.host.change(() => turnIntoNote(s.sheet(), 'p')[0] ?? null);
  assert.deepEqual(s.at(), ['p M: itself']);
  s.host.change(() => turnIntoMap(s.sheet(), 'p')[0] ?? null);
  assert.deepEqual(s.at().sort(), [...START, 'p M: itself'].sort());
}

// Two Nodes folded into one note, one with a frame of its own: the frame is that one's again, not the whole note's.
{
  const p = node('p', node('a')), q = node('q', node('x'));
  p.boundaries = [{ id: 'm', range: 'master', title: 'M' }];
  const s = open({ id: 'sheet', rootTopic: node('root', p, q) });
  s.host.change(() => turnIntoNote(s.sheet(), ['p', 'q'])[0] ?? null);
  s.host.change(() => turnIntoMap(s.sheet(), 'p')[0] ?? null);
  const framed = every(s.root()).filter((t) => t.boundaries);
  assert.deepEqual(framed.map((t) => t.title), ['P']);
}

// A frame whose Nodes an older Forma deleted points at nothing, whatever is done: no card is made up for them, and none of it counts as a change.
{
  const dead = (): RawSheet => {
    const m: RawTopic = { ...node('m', node('n')), formaDoc: { file: 'M.md', view: 'branch' }, formaDocOpen: { rev: 1 } };
    const p = { ...node('p', node('a', node('a1')), node('b')), boundaries: [{ id: 'f', range: '(5,5)', title: 'F', formaIds: ['zz'] }], summaries: [{ id: 'g', range: '(5,5)', topicId: 's', formaIds: ['zz'] }] } as RawTopic;
    p.children!.summary = [{ id: 's', title: 'S' }];
    return { id: 'sheet', rootTopic: node('root', p, m) };
  };
  const kept = (root: RawTopic): void => {
    const p = findTopic(root, 'p')!;
    assert.deepEqual([attached(p).map((t) => t.id), (p.boundaries as Json[] | undefined)?.length, (p.summaries as Json[] | undefined)?.length], [['a', 'b'], 1, 1]);
  };
  const s = open(dead());
  s.host.change(() => turnIntoNote(s.sheet(), 'p')[0] ?? null);
  s.host.change(() => turnIntoMap(s.sheet(), 'p')[0] ?? null);
  kept(s.root());
  assert.equal(restoreKept(s.sheet(), 'p').length, 0);
  // Cut and pasted, or brought in from another file: still.
  const c = open(dead());
  let clip: ReturnType<typeof cut> = null!;
  c.host.change(() => { clip = cut(c.sheet(), ['p']); return 'root'; });
  c.host.change(() => paste(c.sheet(), ['root'], clip)[0]);
  kept(c.root());
  const now = dead();
  (findTopic(now.rootTopic, 'm')!.formaDocOpen as Json).rev = 2;
  const back = dead();
  keepDocs([back], [now]);
  kept(back.rootTopic);
}

// Dropped where it was: no step to undo, nothing saved, also in a file that has no ids yet.
{
  const s = open();
  s.host.change(() => moveTopics(s.root(), ['b'], 'p', 1));
  assert.equal(s.host.canUndo, false);
  s.host.change(() => moveTopics(s.root(), ['b'], 'p', 2));
  assert.equal(s.host.canUndo, true);
}

// Several Nodes let go on a board card or a Sprint card go one after another, in one edit: the frame goes with all of them.
for (const [to, want] of [['x', ['x F: b c d', 'x S: c d']], ['p', START]] as const) {
  const s = open();
  s.host.change(() => { for (const id of ['b', 'c', 'd']) moveTopic(s.root(), id, to, 99); return to; });
  assert.deepEqual(s.at(), want);
}

// A lane, or a card among the Nodes of the map, goes one place up or down: nobody else leaves its frame.
for (const after of [false, true]) {
  const p = node('p', node('a'), node('b'), node('c'), node('d'));
  p.boundaries = [{ id: 'f', range: '(0,1)', title: 'F' }];
  const s = open({ id: 'sheet', rootTopic: node('root', clone(p)) });
  s.host.change(() => reorderLane(s.root(), 'p', after ? 'a' : 'c', 'b', after));
  assert.deepEqual(s.at(), [after ? 'p F: b a' : 'p F: a c b']);
  const cards = open({ id: 'sheet', rootTopic: node('root', clone(p)) });
  // (As a board puts its cards in a new order: the list is written again, nobody says which one moved.)
  cards.host.change(() => { const c = findTopic(cards.root(), 'p')!.children!; c.attached = ['a', 'c', 'b', 'd'].map((id) => attached(findTopic(cards.root(), 'p')!).find((t) => t.id === id)!); return 'p'; });
  assert.deepEqual(cards.at(), ['p F: a c b']);
}

// Neighbours folded into one note, a frame and a summary round only one that folds in: they are round the note.
{
  const p = node('p', node('a'), node('b', node('b1')), node('c', node('c1')), node('d'));
  p.boundaries = [{ id: 'f', range: '(2,2)', title: 'F' }];
  p.summaries = [{ id: 'g', range: '(2,2)', topicId: 's' }];
  p.children!.summary = [{ id: 's', title: 'S' }];
  const s = open({ id: 'sheet', rootTopic: node('root', p) });
  s.host.change(() => turnIntoNote(s.sheet(), ['b', 'c'])[0] ?? null);
  assert.deepEqual(s.at(), ['p F: b', 'p S: b']);
}

// The same when the note is elsewhere (another Node's child, or floating): the frame is that note's own then.
for (const floats of [false, true]) {
  const p = node('p', node('a', node('a1')), node('b', node('b1')), node('c'));
  p.boundaries = [{ id: 'f', range: '(0,1)', title: 'F' }];
  const z = { ...node('z', node('z1')), ...(floats ? { position: { x: 0, y: -900 } } : {}) };
  const root = node('root', ...(floats ? [p] : [node('q', z), p]));
  if (floats) root.children!.detached = [z];
  const s = open({ id: 'sheet', rootTopic: root });
  s.host.change(() => turnIntoNote(s.sheet(), ['z', 'a', 'b'])[0] ?? null);
  assert.equal(s.at().length, 1);
  assert.match(s.at()[0], /^\S+ F: itself$/);
}

// A finished Node whose tasks are deleted stays finished: the words of a summary of them are no task.
{
  const p = node('p', node('a'), node('b'));
  p.summaries = [{ id: 'g', range: '(0,1)', topicId: 's' }];
  p.children!.summary = [{ id: 's', title: 'S' }];
  for (const t of attached(p)) setStatus(t, 'done', '2026-12-23');
  const s = open({ id: 'sheet', rootTopic: node('root', p) });
  assert.equal(rolledStatus(findTopic(s.root(), 'p')!), 'done');
  s.host.change(() => deleteTopics(s.root(), ['a', 'b']));
  assert.ok(isReference(findTopic(s.root(), 's')!));
  assert.equal(statusOf(findTopic(s.root(), 'p')!), 'done');
}

// A Node folded inside a note, with a frame of its own and one round its lines, whose lines are deleted: both wait for it.
{
  const wip = (id: string): RawTopic => ({ ...node(id), formaTask: { status: 'wip' } });
  const a = node('a', wip('a1'), wip('a2'));
  a.boundaries = [{ id: 'm', range: 'master', title: 'M' }, { id: 'f', range: '(0,1)', title: 'F' }];
  const s = open({ id: 'sheet', rootTopic: node('root', node('p', a, node('b'))) });
  s.host.change(() => turnIntoNote(s.sheet(), 'a')[0] ?? null);
  s.host.change(() => turnIntoNote(s.sheet(), 'p')[0] ?? null);
  s.host.change(() => { setNoteText(findTopic(s.root(), 'p')!, 'P\n- B'); return 'p'; });
  s.host.change(() => turnIntoMap(s.sheet(), 'p')[0] ?? null);
  s.host.change(() => restoreKept(s.sheet(), 'p')[0] ?? null);
  assert.deepEqual(s.at().sort(), ['a M: itself', 'p F: a1 a2']);
}

// A note among the children that becomes several Nodes: they are all in the frame the note was in.
{
  const sheet = sheetOf();
  setNoteText(findTopic(sheet.rootTopic, 'd')!, '# one\n- 1\n# two\n- 2');
  const s = open(sheet);
  s.host.change(() => turnIntoMap(s.sheet(), 'd')[0] ?? null);
  assert.deepEqual(s.at(), ['p F: b c d +', 'p S: c d +']);
}

// Two Nodes of a frame folded into one note and back, where the second gets its old id again: both are in the frame.
{
  const sheet = sheetOf();
  setNoteText(findTopic(sheet.rootTopic, 'd')!, '# one\n- 1\n# two\n- 2');
  const s = open(sheet);
  s.host.change(() => turnIntoMap(s.sheet(), 'd')[0] ?? null);
  const ids = (): string[] => (findTopic(s.root(), 'p')!.children!.attached as RawTopic[]).slice(3, 5).map((x) => x.id);
  const parts = ids();
  s.host.change(() => turnIntoNote(s.sheet(), parts)[0] ?? null);
  assert.deepEqual(s.at(), START);
  s.host.change(() => turnIntoMap(s.sheet(), 'd')[0] ?? null);
  assert.deepEqual(ids(), parts);
  assert.deepEqual(s.at(), ['p F: b c d +', 'p S: c d +']);
}

// A note turned into a map touches no frame elsewhere, not even one that points at nothing (it only says so from then on).
{
  const sheet = sheetOf();
  const lost = [{ id: 'o', range: '(0,0)', title: 'O', formaIds: ['gone'] }];
  findTopic(sheet.rootTopic, 'q')!.boundaries = clone(lost);
  const s = open(sheet);
  s.host.change(() => turnIntoNote(s.sheet(), 'p')[0] ?? null);
  s.host.change(() => turnIntoMap(s.sheet(), 'p')[0] ?? null);
  assert.deepEqual(findTopic(s.root(), 'q')!.boundaries, [{ ...lost[0], formaIds: [] }]);
}

// A note box copied while it keeps a folded branch: the copy's frame is on the copy's Nodes.
{
  const s = open();
  s.host.change(() => turnIntoNote(s.sheet(), 'p')[0] ?? null);
  const clip = copyTopics(s.sheet(), ['p']);
  let made = '';
  s.host.change(() => (made = paste(s.sheet(), ['q'], clip)[0]));
  s.host.change(() => turnIntoMap(s.sheet(), 'p')[0] ?? null);
  s.host.change(() => turnIntoMap(s.sheet(), made)[0] ?? null);
  assert.deepEqual(s.at().slice(0, 2), START);
  assert.deepEqual(round(findTopic(s.root(), made)!).map((l) => l.replace(/^\S+ /, '')), ['F: + + +', 'S: + +']);
  const ids = every(s.root()).map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, 'no Node is there twice, the summary\'s neither');
}

// Quick capture (no view does it): one step of the file, followed as well.
{
  const sheet = sheetOf();
  const doc = docWith(sheet);
  const store = new MapStore(doc, { save: () => {}, idle: () => Promise.resolve(), pending: 0, failures: 0 });
  store.edit((d) => moveTopics(d.sheets[0].rootTopic, ['a'], 'q', 0) !== null);
  assert.deepEqual(round(doc.sheets[0].rootTopic), START);
  store.edit((d) => capture(d.sheets[0].rootTopic, 'new', 'p') !== null);
  assert.deepEqual(round(doc.sheets[0].rootTopic), START);
}

// A change behind a door taken back: the file had only numbers before it, so those say what the frame was round.
for (const gone of ['a', 'd', 'e']) {
  const doc = docWith(sheetOf());
  const store = new MapStore(doc, { save: () => {}, idle: () => Promise.resolve(), pending: 0, failures: 0 });
  const before = clone(doc.sheets[0].rootTopic);
  store.edit((d) => { deleteTopics(d.sheets[0].rootTopic, [gone]); return true; });
  const changes = diffNodes(before, clone(doc.sheets[0].rootTopic));
  assert.ok(store.edit((d) => applySteps(d.sheets[0].rootTopic, undoSteps(changes))));
  assert.deepEqual(round(doc.sheets[0].rootTopic), START, `${gone} is back where it was`);
}

// The same when the numbers happen to be the ones from before: a summary's words stood up in the place of the Node.
{
  const p = node('p', node('a'), node('b'), node('c'));
  p.boundaries = [{ id: 'f', range: '(0,1)', title: 'F' }];
  p.summaries = [{ id: 'g', range: '(0,0)', topicId: 's' }];
  p.children!.summary = [{ id: 's', title: 'S' }];
  const doc = docWith({ id: 'sheet', rootTopic: node('root', p) });
  const store = new MapStore(doc, { save: () => {}, idle: () => Promise.resolve(), pending: 0, failures: 0 });
  const before = clone(doc.sheets[0].rootTopic);
  store.edit((d) => { deleteTopics(d.sheets[0].rootTopic, ['a']); return true; });
  const changes = diffNodes(before, clone(doc.sheets[0].rootTopic));
  assert.ok(store.edit((d) => applySteps(d.sheets[0].rootTopic, undoSteps(changes))));
  assert.deepEqual(round(doc.sheets[0].rootTopic), ['p F: a b', 'p S: a']);
}

// Turn into page and back: the frames of the central Node are the central Node's.
{
  const sheet = sheetOf();
  sheet.rootTopic.boundaries = [{ id: 'r', range: '(1,1)', title: 'R' }];
  const s = open(sheet);
  s.host.change(() => turnIntoPage(s.root(), [], new Date(0)));
  assert.deepEqual(s.at().map((l) => l.replace(/^\S+ /, '')), ['R: q', 'F: b c d', 'S: c d']);
  s.host.change(() => deleteTopics(s.root(), ['p']));
  s.host.change(() => turnBack(s.root()));
  assert.deepEqual(s.at(), ['root R: q']);
}

// Bring back into this map: what the file's central Node has round its branches comes along, behind the door's own Nodes.
{
  const file = sheetOf().rootTopic.children!.attached![0];
  const sheet: RawSheet = { id: 'sheet', rootTopic: node('root', { ...node('h', node('h1')), formaDoor: { file: 'P.forma', id: 'p' } }) };
  const s = open(sheet);
  s.host.change(() => (bringIn(s.sheet(), 'h', { id: 'other', rootTopic: file }) ? 'h' : null));
  assert.deepEqual(attached(findTopic(s.root(), 'h')!).map((t) => t.id), ['h1', 'a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(s.at(), ['h F: b c d', 'h S: c d']);
}

// A relationship that ends at the Node of a summary comes along too.
{
  const file: RawSheet = { id: 'other', rootTopic: sheetOf().rootTopic.children!.attached![0], relationships: [{ id: 'l', end1Id: 's', end2Id: 'a' }] };
  const s = open({ id: 'sheet', rootTopic: node('root', { ...node('h'), formaDoor: { file: 'P.forma', id: 'p' } }) });
  s.host.change(() => (bringIn(s.sheet(), 'h', file) ? 'h' : null));
  assert.deepEqual((s.sheet().relationships as Json[]).map((r) => r.id), ['l']);
}

// Lines that are gone from a note, brought back as Nodes while their old ids are other Nodes' now: the frame is theirs.
{
  const wip = (id: string): RawTopic => ({ ...node(id), formaTask: { status: 'wip' } });
  const a = node('a', wip('a1'), wip('a2'));
  a.boundaries = [{ id: 'f', range: '(0,1)', title: 'F' }];
  const s = open({ id: 'sheet', rootTopic: node('root', node('p', a, node('b')), node('q')) });
  s.host.change(() => turnIntoNote(s.sheet(), 'p')[0] ?? null);
  s.host.change(() => { setNoteText(findTopic(s.root(), 'p')!, 'P\n- B'); return 'p'; });
  s.host.change(() => { findTopic(s.root(), 'q')!.children = { attached: [node('a1'), node('a2')] }; return 'q'; });
  s.host.change(() => turnIntoMap(s.sheet(), 'p')[0] ?? null);
  s.host.change(() => restoreKept(s.sheet(), 'p')[0] ?? null);
  assert.deepEqual(s.at(), ['p F: + +']);
}

// The lines of a frame are not in the note when it becomes a map, but wait there: the frame waits with them, and comes back
// with the cards (Bring back) or with the words when they are typed again. A copy of the note has a frame of its own.
for (const how of ['bring back', 'typed again', 'copied'] as const) {
  const done = (id: string): RawTopic => ({ ...node(id), formaTask: { status: 'wip' } });
  const p = node('p', done('a'), done('b'), node('c'));
  p.boundaries = [{ id: 'f', range: '(0,1)', title: 'F' }];
  const s = open({ id: 'sheet', rootTopic: node('root', p, node('q')) });
  const note = (id: string): string | null => turnIntoNote(s.sheet(), id)[0] ?? null, map = (id: string): string | null => turnIntoMap(s.sheet(), id)[0] ?? null;
  s.host.change(() => note('p'));
  s.host.change(() => { setNoteText(findTopic(s.root(), 'p')!, 'P\n- C'); return 'p'; });
  s.host.change(() => map('p'));
  assert.deepEqual(s.at(), []);
  s.host.change(() => { addSibling(s.root(), 'c'); return 'c'; });
  if (how === 'typed again') {
    s.host.change(() => note('p'));
    s.host.change(() => { setNoteText(findTopic(s.root(), 'p')!, 'P\n- A\n- B\n- C'); return 'p'; });
    s.host.change(() => map('p'));
    assert.deepEqual(s.at(), ['p F: a b']);
  } else if (how === 'bring back') {
    s.host.change(() => restoreKept(s.sheet(), 'p')[0] ?? null);
    assert.deepEqual(s.at(), ['p F: a b']);
  } else {
    const clip = copyTopics(s.sheet(), ['p']);
    let made = '';
    s.host.change(() => (made = paste(s.sheet(), ['q'], clip)[0]));
    s.host.change(() => restoreKept(s.sheet(), made)[0] ?? null);
    assert.deepEqual(s.at(), [`${made} F: + +`]);
    s.host.change(() => restoreKept(s.sheet(), 'p')[0] ?? null);
    assert.equal(s.at().filter((l) => l === 'p F: a b').length, 1);
  }
}

// Damaged kept data counts as none: the note still opens. And a frame without an id that waits is there once.
{
  const wip = (id: string): RawTopic => ({ ...node(id), formaTask: { status: 'wip' } });
  const s = open({ id: 'sheet', rootTopic: node('root', node('p', wip('a'), node('b'))) });
  s.host.change(() => turnIntoNote(s.sheet(), 'p')[0] ?? null);
  s.host.change(() => { setNoteText(findTopic(s.root(), 'p')!, 'P\n- A\n- B'); for (const r of (findTopic(s.root(), 'p')!.formaKeep as { lines: Json[] }).lines) r.round = {}; return 'p'; });
  s.host.change(() => turnIntoMap(s.sheet(), 'p')[0] ?? null);
  assert.deepEqual(attached(findTopic(s.root(), 'p')!).map((t) => t.id), ['a', 'b']);

  const a = node('a', wip('a1'), wip('a2'));
  a.boundaries = [{ range: '(0,1)', title: 'F' }];
  const o = open({ id: 'sheet', rootTopic: node('root', node('p', a, node('b'))) });
  o.host.change(() => turnIntoNote(o.sheet(), 'a')[0] ?? null);
  o.host.change(() => turnIntoNote(o.sheet(), 'p')[0] ?? null);
  o.host.change(() => { setNoteText(findTopic(o.root(), 'p')!, 'P\n- B'); return 'p'; });
  o.host.change(() => turnIntoMap(o.sheet(), 'p')[0] ?? null);
  o.host.change(() => restoreKept(o.sheet(), 'p')[0] ?? null);
  assert.deepEqual(o.at(), ['p F: a1 a2']);
}

// Several lines typed between two lines of a frame: they are in it, and nobody else left it.
{
  const p = node('p', node('a'), node('b'), node('c'));
  p.boundaries = [{ id: 'f', range: '(0,1)', title: 'F' }];
  const s = open({ id: 'sheet', rootTopic: node('root', p) });
  s.host.change(() => turnIntoNote(s.sheet(), 'p')[0] ?? null);
  s.host.change(() => { setNoteText(findTopic(s.root(), 'p')!, 'P\n- A\n- new 1\n- new 2\n- new 3\n- B\n- C'); return 'p'; });
  s.host.change(() => turnIntoMap(s.sheet(), 'p')[0] ?? null);
  assert.deepEqual(s.at(), ['p F: a + + + b']);
}

// A line a frame waited with is typed again as a part of its own, which floats: the frame is its own.
{
  const wip = (id: string): RawTopic => ({ ...node(id), formaTask: { status: 'wip' } });
  const p: RawTopic = { ...node('p', wip('a'), node('c')), position: { x: 0, y: 900 } };
  p.boundaries = [{ id: 'f', range: '(0,0)', title: 'F' }];
  const root = node('root');
  root.children = { attached: [], detached: [p] };
  const s = open({ id: 'sheet', rootTopic: root });
  const text = (x: string): void => { s.host.change(() => { setNoteText(findTopic(s.root(), 'p')!, x); return 'p'; }); };
  s.host.change(() => turnIntoNote(s.sheet(), 'p')[0] ?? null);
  text('# P\n- C');
  s.host.change(() => turnIntoMap(s.sheet(), 'p')[0] ?? null);
  assert.deepEqual(s.at(), []);
  s.host.change(() => turnIntoNote(s.sheet(), 'p')[0] ?? null);
  text('# P\n- C\n# A\n- x');
  s.host.change(() => turnIntoMap(s.sheet(), 'p')[0] ?? null);
  assert.equal(detachedOf(s.root()).length, 2);
  assert.deepEqual(s.at(), ['a F: itself']);
}

// A Node whose words are in an .md: folded into the file and read again, also after the file was changed elsewhere.
{
  const sheet = sheetOf();
  const p = findTopic(sheet.rootTopic, 'p')!;
  p.formaDoc = { file: 'P.md', view: 'branch' };
  p.formaDocOpen = { rev: 1 };
  assert.ok(docOf(p));
  const [doc] = foldSheets([sheet]);
  assert.equal(attached(p).length, 0);
  expandDoc(sheet, p, `- first\n${doc.text}`, 2);
  assert.deepEqual(round(sheet.rootTopic), START);
}

// Lines cut out of an .md in another editor and pasted back a moment later: what was round them waits with them, whether a
// line has a status or not, through a save in between, and none of a summary's words is written into the file.
for (const done of [false, true]) {
  for (const [gone, more] of [['', false], ['', true], ['1. A\n2. E', false], ['1. A\n2. E', true]] as const) {
    const sheet = sheetOf(), p = findTopic(sheet.rootTopic, 'p')!;
    Object.assign(p, { formaDoc: { file: 'P.md', view: 'branch' }, formaDocOpen: { rev: 1 } });
    if (done) Object.assign(findTopic(p, 'c')!, { formaTask: { status: 'done' } });
    const { text } = foldSheets([sheet])[0];
    if (more) p.children = { ...p.children, attached: [node('z')] };
    expandDoc(sheet, p, gone, 2);
    assert.deepEqual(attached(p).map((t) => t.title), [...(gone ? ['A', 'E'] : []), ...(more ? ['Z'] : [])]);
    for (let rev = 3; rev < 5; rev++) {
      const [doc] = foldSheets([sheet]);
      assert.ok(!/S/.test(doc.text), doc.text);
      expandDoc(sheet, p, doc.text, rev);
    }
    foldSheets([sheet]);
    expandDoc(sheet, p, text, 5);
    assert.deepEqual(round(sheet.rootTopic), START, `${done} ${JSON.stringify(gone)} ${more}`);
    assert.ok(every(p).some((t) => t.title === 'S1'), 'with what is under the summary');
    assert.equal(every(p).find((t) => t.id === 's')!.formaTask, undefined);
  }
}

// The same further down in the .md's branch, and the lines stay as somebody else wrote them.
for (const theirs of ['*  A\n\n5) q', '1. A\n2. C', '*  c1\n\t-  z\n\n5) q']) {
  const c = node('c', node('c1'), node('c2'));
  c.summaries = [{ id: 'g', range: '(0,1)', topicId: 's' }];
  c.children!.summary = [{ id: 's', title: 'Sum' }];
  const p: RawTopic = { ...node('p', node('a'), c), formaDoc: { file: 'P.md', view: 'branch' }, formaDocOpen: { rev: 1 } };
  const sheet: RawSheet = { id: 'sheet', rootTopic: node('root', p) };
  const { text } = foldSheets([sheet])[0];
  expandDoc(sheet, p, theirs, 2);
  assert.equal(foldSheets([sheet])[0].text, theirs);
  expandDoc(sheet, p, text, 3);
  assert.deepEqual(round(sheet.rootTopic), ['c Sum: c1 c2'], theirs);
}

// Nodes with a frame and a summary put under it while its .md is not there: they are still in them when the file is back.
{
  const p: RawTopic = { ...node('p', node('a'), node('b')), formaDoc: { file: 'P.md', view: 'branch' }, formaDocOpen: { rev: 1 } };
  p.boundaries = [{ id: 'o', range: '(0,0)', title: 'O' }];
  p.summaries = [{ id: 'k', range: '(1,1)', topicId: 't' }];
  p.children!.summary = [{ id: 't', title: 'T' }];
  const q = node('q', node('x'), node('y'));
  q.boundaries = [{ id: 'f', range: '(0,1)', title: 'F' }];
  q.summaries = [{ id: 'g', range: '(1,1)', topicId: 's' }];
  q.children!.summary = [{ id: 's', title: 'S' }];
  const sheet: RawSheet = { id: 'sheet', rootTopic: node('root', p, q) };
  const [doc] = foldSheets([sheet]);
  const s = open(sheet);
  s.host.change(() => moveTopics(s.root(), ['x', 'y'], 'p', 0));
  assert.deepEqual(s.at(), ['p F: x y', 'p S: y']);
  expandDoc(s.sheet(), findTopic(s.root(), 'p')!, doc.text, 2);
  assert.deepEqual(s.at().sort(), ['p F: x y', 'p O: a', 'p S: y', 'p T: b']);
}

// The lines go one after another, the Node with the frame first: they wait with their words, and come back into the frame.
{
  const q = node('p1', node('q1'), node('q2'));
  q.boundaries = [{ id: 'f', range: '(0,1)', title: 'F' }];
  const p: RawTopic = { ...node('p', node('a'), q, node('z')), formaDoc: { file: 'P.md', view: 'branch' }, formaDocOpen: { rev: 1 } };
  const sheet: RawSheet = { id: 'sheet', rootTopic: node('root', p) };
  const { text } = foldSheets([sheet])[0], without = (...words: string[]): string => text.split('\n').filter((l) => !words.some((w) => l.endsWith(w))).join('\n');
  let rev = 2;
  for (const t of [without('P1', 'Q1'), without('P1', 'Q1', 'Q2')]) { expandDoc(sheet, p, t, rev++); foldSheets([sheet]); }
  const other = clone(sheet), o = findTopic(other.rootTopic, 'p')!;
  expandDoc(other, o, without('P1', 'Q1', 'Q2'), rev);
  restoreKept(other, 'p');
  assert.ok(!every(o).some((t) => t.title === 'Untitled' || t.title === ''), JSON.stringify(every(o).map((t) => t.title)));
  expandDoc(sheet, p, text, rev);
  assert.deepEqual(round(sheet.rootTopic), ['p1 F: q1 q2']);
}

// Random trees in an .md, random lines cut out in another editor and pasted back: every frame and summary is there again,
// round the same Nodes when all of its lines were gone or none was, and no words of a summary went into the file.
{
  let seed = 7;
  const rand = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let run = 0; run < 200; run++) {
    let n = 0;
    const grow = (depth: number): RawTopic => {
      const t = node(`n${run}x${n++}`, ...(depth < 3 ? Array.from({ length: rand(4) }, () => grow(depth + 1)) : []));
      if (rand(4) === 0) t.formaTask = { status: 'done' };
      const kids = attached(t).length;
      if (kids && rand(2)) { const from = rand(kids); t.boundaries = [{ id: `f${t.id}`, range: `(${from},${from + rand(kids - from)})`, title: `frame ${t.id}` }]; }
      if (kids && rand(3) === 0) {
        const from = rand(kids);
        t.summaries = [{ id: `g${t.id}`, range: `(${from},${from + rand(kids - from)})`, topicId: `s${t.id}` }];
        t.children!.summary = [{ id: `s${t.id}`, title: `sum ${t.id}` }];
      }
      return t;
    };
    const p = Object.assign(node('p', ...Array.from({ length: 1 + rand(3) }, () => grow(1))), { formaDoc: { file: 'P.md', view: 'branch' }, formaDocOpen: { rev: 1 } });
    const sheet: RawSheet = { id: 'sheet', rootTopic: node('root', p) };
    const start = round(sheet.rootTopic), { text } = foldSheets([sheet])[0], lines = text.split('\n');
    const from = rand(lines.length), cut = lines.slice(from, from + 1 + rand(lines.length - from));
    const gone = new Set(cut.map((l) => l.replace(/^\s*\S+\s+(\[.\]\s+)?/, '').toLowerCase()));
    // (In one go, or some lines after the others.)
    const steps = rand(2) ? [cut] : [cut.filter(() => rand(2) === 0), cut];
    steps.forEach((out, i) => { if (i > 0) foldSheets([sheet]); expandDoc(sheet, p, lines.filter((l) => !out.includes(l)).join('\n'), 2 + i); });
    for (let rev = 4, more = rand(3); more > 0; more--) { const [d] = foldSheets([sheet]); assert.ok(!d.text.includes('sum ')); expandDoc(sheet, p, d.text, rev++); }
    foldSheets([sheet]);
    expandDoc(sheet, p, text, 9);
    const back = round(sheet.rootTopic), what = `run ${run}\n${text}\ncut ${[...gone].join(' ')}\n`;
    const label = (l: string): string => l.slice(l.indexOf(' '), l.indexOf(':')); // (a Node read in two steps may have another id)
    assert.deepEqual(back.map(label).sort(), start.map(label).sort(), `${what}first ${steps[0].join('|')}`);
    for (const l of start) {
      const ids = l.slice(l.indexOf(':') + 2).split(' '), out = ids.filter((id) => gone.has(id)).length;
      if (steps.length === 1 && (out === 0 || out === ids.length)) assert.ok(back.includes(l), `${what}${l}\n${back.join('\n')}`);
    }
  }
}

// Undo past a change of an .md made elsewhere: a Node that is in that file's text now does not come back into the map, and
// the frame of the Nodes it stood before is still round them (the step is from before the frame had ids).
{
  const step = sheetOf(), now = sheetOf();
  const md = (rev: number, ...kids: RawTopic[]): RawTopic => ({ ...node('m', ...kids), formaDoc: { file: 'M.md', view: 'branch' }, formaDocOpen: { rev } });
  step.rootTopic.children!.attached!.push(md(1, node('m1')));
  now.rootTopic.children!.attached!.push(md(2, node('m1'), node('a')));
  findTopic(now.rootTopic, 'p')!.children!.attached!.shift();
  keepDocs([step], [now]);
  assert.equal(findTopic(step.rootTopic, 'm')!.children!.attached!.length, 2);
  assert.deepEqual(attached(findTopic(step.rootTopic, 'p')!).map((t) => t.id), ['b', 'c', 'd', 'e']);
  assert.deepEqual(round(step.rootTopic), START);
}

// The same for random moves between the map and an .md that then changed elsewhere, all taken back: every frame and summary
// that is in both is there once, and every summary has its words and its bracket.
{
  let seed = 11;
  const rand = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let run = 0; run < 300; run++) {
    const parent = (name: string): RawTopic => {
      const t = node(name, ...Array.from({ length: 2 + rand(4) }, (_, i) => node(`${name}${i}`))), n = attached(t).length;
      if (rand(3)) { const from = rand(n); t.boundaries = [{ id: `f${name}`, range: `(${from},${from + rand(n - from)})`, title: `F${name}` }]; }
      if (rand(3)) { const from = rand(n); t.summaries = [{ id: `g${name}`, range: `(${from},${from + rand(n - from)})`, topicId: `s${name}` }]; t.children!.summary = [{ id: `s${name}`, title: `S${name}` }]; }
      return t;
    };
    const s = open({ id: 'sheet', rootTopic: node('root', parent('p'), parent('q'), { ...parent('m'), formaDoc: { file: 'M.md', view: 'branch' }, formaDocOpen: { rev: 1 } }) });
    const step = clone(s.sheet());
    for (let i = 1 + rand(3); i > 0; i--) {
      const from = findTopic(s.root(), 'pqm'[rand(3)])!, kids = attached(from).map((t) => t.id), at = rand(kids.length);
      if (kids.length) s.host.change(() => moveTopics(s.root(), kids.slice(at, at + 1 + rand(3)), 'pqm'[rand(3)], rand(5)));
    }
    const now = clone(s.sheet());
    (findTopic(now.rootTopic, 'm')!.formaDocOpen as Json).rev = 2;
    const back = clone(step), what = `run ${run}\n${JSON.stringify([step, now].map((x) => every(x.rootTopic).slice(1).map((t) => `${t.id}(${attached(t).map((c) => c.id).join(' ')})`).filter((l) => !l.endsWith('()')).concat(round(x.rootTopic))), null, 1)}`;
    keepDocs([back], [now]);
    const ids = every(back.rootTopic).map((t) => t.id);
    assert.equal(new Set(ids).size, ids.length, what);
    const names = (r: RawTopic): string[] => round(r).map((l) => l.slice(l.indexOf(' ') + 1, l.indexOf(':'))), there = names(back.rootTopic), mine = names(now.rootTopic);
    assert.equal(new Set(there).size, there.length, `${what}\ntwice: ${round(back.rootTopic).join(' | ')}`);
    for (const n of names(step.rootTopic)) if (mine.includes(n)) assert.ok(there.includes(n), `${what}\n${n} is lost: ${round(back.rootTopic).join(' | ')}`);
    for (const t of every(back.rootTopic)) assert.deepEqual(((t.summaries as Json[] | undefined) ?? []).map((e) => e.topicId).sort(), ((t.children?.summary as RawTopic[] | undefined) ?? []).map((x) => x.id).sort(), what);
  }
}

// Two devices changed the map since the version they share.
{
  const base = docWith(sheetOf());
  const side = (edit: (root: RawTopic) => unknown): XmindDoc => {
    const s = open(clone(base.sheets[0]));
    s.host.change(() => { edit(s.root()); return 'root'; });
    return { entries: {}, sheets: [clone(s.sheet())] };
  };
  const both = (mine: (r: RawTopic) => unknown, theirs: (r: RawTopic) => unknown, later: 'mine' | 'theirs' = 'mine'): { at: string[]; clashes: number; root: RawTopic } => {
    const r = mergeMaps(clone(base), side(mine), side(theirs), later);
    return { at: round(r.doc.sheets[0].rootTopic), clashes: r.clashes.length, root: r.doc.sheets[0].rootTopic };
  };
  const frame = (r: RawTopic): Json => (findTopic(r, 'p')!.boundaries as Json[])[0];
  for (const later of ['mine', 'theirs'] as const) {
    let m = both((r) => addSibling(r, 'a'), (r) => deleteTopics(r, ['e']), later);
    assert.deepEqual([m.at, m.clashes], [START, 0], 'the numbers changed on one side only');
    m = both((r) => deleteTopics(r, ['a']), (r) => addSibling(r, 'd'), later);
    assert.deepEqual([m.at, m.clashes], [['p F: b c d +', 'p S: c d +'], 0]);
    m = both((r) => addSibling(r, 'd'), (r) => addSibling(r, 'd'), later);
    assert.deepEqual([m.at, m.clashes], [['p F: b c d + +', 'p S: c d + +'], 0], 'both added a Node in the frame: both are in it, and no clash');
    m = both((r) => { frame(r).title = 'New'; }, (r) => deleteTopics(r, ['b']), later);
    assert.deepEqual([m.at, m.clashes], [['p New: c d', 'p S: c d'], 0]);
    m = both((r) => { frame(r).title = 'One'; }, (r) => { frame(r).title = 'Two'; }, later);
    assert.deepEqual([m.at[0], m.clashes], [later === 'mine' ? 'p One: b c d' : 'p Two: b c d', 1], 'the same name changed on both: the later one, and a copy');
    m = both((r) => { delete findTopic(r, 'p')!.boundaries; }, (r) => addSibling(r, 'b'), later);
    assert.deepEqual([m.at, m.clashes], [['p S: c d'], 0], 'a frame taken away stays away when only its Nodes changed');
    m = both((r) => deleteTopics(r, ['c', 'd']), (r) => { (findTopic(r, 'p')!.children!.summary as RawTopic[])[0].title = 'S2'; }, later);
    assert.ok(every(m.root).some((t) => t.title === 'S2'), 'the words of a summary changed on the other side are not lost');
    m = both((r) => moveTopics(r, ['b', 'c', 'd'], 'q', 0), (r) => addSibling(r, 'a'), later);
    assert.deepEqual([m.at, m.clashes], [['q F: b c d', 'q S: c d'], 0]);
  }
  // All of a frame's Nodes moved on one side, its name changed on the other: one frame, where they are, with the new name.
  const go = (r: RawTopic): unknown => moveTopics(r, ['b', 'c', 'd'], 'q', 0);
  for (const later of ['mine', 'theirs'] as const) {
    let m = both(go, (r) => { frame(r).title = 'New'; }, later);
    assert.deepEqual([m.at, m.clashes], [['q New: b c d', 'q S: c d'], 0]);
    m = both((r) => { frame(r).title = 'New'; }, go, later);
    assert.deepEqual([m.at, m.clashes], [['q New: b c d', 'q S: c d'], 0]);
    m = both((r) => { frame(r).title = 'One'; go(r); }, (r) => { frame(r).title = 'Two'; }, later);
    assert.deepEqual([m.at[0], m.clashes], [later === 'mine' ? 'q One: b c d' : 'q Two: b c d', 1]);
  }
  // One side deletes the whole branch, the other only what the frame and the summary were about: the branch goes, no clash.
  const p1 = both((r) => deleteTopics(r, ['p']), (r) => deleteTopics(r, ['b', 'c', 'd']));
  assert.deepEqual([attached(p1.root).map((t) => t.id), p1.clashes], [['q'], 0]);
  // One side takes all of a frame's Nodes away, the other gives it a new name: the name is not lost without a word.
  for (const later of ['mine', 'theirs'] as const) {
    const r = mergeMaps(clone(base), side((x) => floatTopics(x, ['b', 'c', 'd'], [0, 300, 600].map((x0) => ({ x: x0, y: 900 })))), side((x) => { frame(x).title = 'New'; }), later);
    assert.equal(round(r.doc.sheets[0].rootTopic).some((l) => / (F|New):/.test(l)), false);
    assert.equal(r.clashes.length, 1);
    assert.ok(r.keep.includes('theirs'), 'the map with the new name is kept in a copy');
  }
  // A frame taken away on one side stays away when the other side only took it along; with a new name it stays.
  for (const later of ['mine', 'theirs'] as const) {
    const unframe = (r: RawTopic): unknown => delete findTopic(r, 'p')!.boundaries;
    assert.deepEqual(both(unframe, go, later).at, ['q S: c d']);
    assert.deepEqual(both(go, unframe, later).at, ['q S: c d']);
    assert.deepEqual(both(unframe, (r) => { frame(r).title = 'New'; go(r); }, later).at, ['q New: b c d', 'q S: c d']);
  }
  // The one Node of a frame: floated on one side, put under another Node on the other. There is still one frame, round it.
  for (const later of ['mine', 'theirs'] as const) {
    const one = docWith({ id: 'sheet', rootTopic: node('root', { ...node('p', node('a'), node('b'), node('e')), boundaries: [{ id: 'f', range: '(1,1)', title: 'F' }] }) });
    const by = (edit: (root: RawTopic) => unknown): XmindDoc => {
      const s = open(clone(one.sheets[0]));
      s.host.change(() => { edit(s.root()); return 'root'; });
      return { entries: {}, sheets: [clone(s.sheet())] };
    };
    const r = mergeMaps(clone(one), by((x) => floatTopics(x, ['b'], [{ x: 0, y: 900 }])), by((x) => moveTopics(x, ['b'], 'e', 0)), later);
    assert.deepEqual(round(r.doc.sheets[0].rootTopic), [later === 'mine' ? 'b F: itself' : 'e F: b']);
  }
  // A Node deleted on one side and changed on the other stays, in the frame and the summary it was in.
  for (const later of ['mine', 'theirs'] as const) {
    const rename = (r: RawTopic): unknown => (findTopic(r, 'c')!.title = 'C!');
    assert.deepEqual(both((r) => deleteTopics(r, ['c']), rename, later).at, START);
    assert.deepEqual(both(rename, (r) => deleteTopics(r, ['c', 'd']), later).at, ['p F: b c', 'p S: c']);
    assert.deepEqual(both((r) => deleteTopics(r, ['b', 'c', 'd']), rename, later).at, ['p F: c', 'p S: c']);
    // All of a frame's Nodes deleted on one side, a new one put among them on the other: it stays, in the frame.
    const add = (r: RawTopic): unknown => addSibling(r, 'c');
    assert.deepEqual(both((r) => deleteTopics(r, ['b', 'c', 'd']), add, later).at, ['p F: +', 'p S: +']);
    assert.deepEqual(both(add, (r) => deleteTopics(r, ['b', 'c', 'd']), later).at, ['p F: +', 'p S: +']);
  }
  // A branch cut and pasted keeps its frame, the same one: renamed on the other side, there is still one.
  for (const later of ['mine', 'theirs'] as const) {
    const s = open(clone(base.sheets[0]));
    let clip: ReturnType<typeof cut> = null!;
    s.host.change(() => { clip = cut(s.sheet(), ['p']); return 'root'; });
    s.host.change(() => paste(s.sheet(), ['q'], clip)[0]);
    const r = mergeMaps(clone(base), { entries: {}, sheets: [clone(s.sheet())] }, side((x) => { frame(x).title = 'New'; }), later);
    assert.deepEqual(round(r.doc.sheets[0].rootTopic), ['p New: b c d', 'p S: c d']);
  }
  // One side deletes a Node of a frame, the other drags the rest of them out of it: the frame is not lost.
  for (const later of ['mine', 'theirs'] as const) {
    const m = both((r) => deleteTopics(r, ['b']), (r) => moveTopics(r, ['c', 'd'], 'p', 5), later);
    assert.ok(m.at.some((l) => / F:/.test(l)), m.at.join(' | '));
  }
  // A frame whose Nodes an older Forma deleted points at nothing: a merge of changes elsewhere leaves it, as any edit does.
  {
    const old = docWith({ id: 'sheet', rootTopic: node('root', { ...node('p', node('a'), node('b')), boundaries: [{ id: 'f', range: '(5,6)', title: 'F', formaIds: ['x', 'y'] }] }) });
    const by = (id: string): XmindDoc => { const d = clone(old); findTopic(d.sheets[0].rootTopic, id)!.title = 'new'; return d; };
    const r = mergeMaps(clone(old), by('root'), by('a'), 'mine');
    assert.equal((findTopic(r.doc.sheets[0].rootTopic, 'p')!.boundaries as Json[] | undefined)?.[0].title, 'F');
    assert.equal(r.clashes.length, 0);
  }
  // A map whose frames nobody touched comes out as it went in, without the ids.
  const plain = mergeMaps(clone(base), clone(base), clone(base), 'mine');
  assert.equal(JSON.stringify(plain.doc.sheets), JSON.stringify(base.sheets));
  // No shared version: the words of a summary only one side has come with their bracket.
  const bare = clone(base);
  const p = findTopic(bare.sheets[0].rootTopic, 'p')!;
  delete p.summaries;
  delete p.children!.summary;
  assert.deepEqual(round(mergeMaps(null, bare, clone(base), 'mine').doc.sheets[0].rootTopic), START);
}

// Out to a Kanban and back (B6): lanes and cards put in another order on the board, and the board closed again. The
// frames and summaries are round the same Nodes, and the summary's Node is still one (no card, no lost words).
{
  const p = node('p', node('a', node('a1'), node('a2'), node('a3')), node('b'), node('c'), node('d'));
  p.boundaries = [{ id: 'f', range: '(1,2)', title: 'F' }];
  p.summaries = [{ id: 'g', range: '(1,2)', topicId: 's' }];
  p.children!.summary = [{ id: 's', title: 'S' }];
  findTopic(p, 'a')!.boundaries = [{ id: 'f2', range: '(0,1)', title: 'G' }];
  const s = open({ id: 'sheet', rootTopic: node('root', p) });
  s.host.change(() => { openBoard(findTopic(s.root(), 'p')!); return 'p'; });
  s.host.change(() => reorderLane(s.root(), 'p', 'a', 'd', true)); // a lane
  s.host.change(() => reorderLane(s.root(), 'a', 'a2', 'a1', false)); // a card among its lane's
  s.host.change(() => moveTopics(s.root(), ['a3'], 'b', 0)); // a card to another lane
  s.host.change(() => { closeBoard(findTopic(s.root(), 'p')!); return 'p'; });
  assert.deepEqual(s.at(), ['p F: b c', 'p S: b c', 'a G: a2 a1']);
}

// An edit that touches no frame leaves a map without any as it was (no field appears).
{
  const s = open({ id: 'sheet', rootTopic: node('root', node('p', node('a'))) });
  s.host.change(() => addSibling(s.root(), 'a'));
  assert.ok(!/boundaries|summaries|formaIds/.test(JSON.stringify(s.sheet())));
  assert.equal(detachedOf(s.root()).length, 0);
}
console.log('spans follow their Nodes ok');
