// Two devices change different cards of the same .md (review 2026-12-24, 1): what Markdown has no place for (a time, tags,
// a status, a priority) is kept for each line of the file in one field of the Node that shows it, and is merged card by
// card, as the Nodes of a map are. Run with `npm test`.
import assert from 'node:assert/strict';
import { clone } from '../core/ids';
import { type RawSheet, type RawTopic, type XmindDoc, attached, findTopic } from '../xmind';
import { DOC_KEY, docOf, openOf, setDoc } from '../dockey';
import { letGoOfDoc, settleDocs } from '../docsettle';
import { rolledStatus, setStatus, taskOf } from '../board/model';
import { waitingCount } from '../note/keep';
import { setNote } from '../note/model';
import { deleteTopics, moveTopic } from '../edit';
import { setWhen, whenOf } from '../when';
import { docHolders, docTopics, expandDoc, foldSheets, under, seenOf } from './fold';
import { makeDoc, showAs, takeDoc } from './makedoc';
import { type Merged, type Side, mergeMaps } from './merge';
import { mergeKept } from './mergekeep';
import { mergeLines } from './linemerge';
import { clashNote } from './savewords';

const rules = { resolve: () => null, textFor: (p: string) => p };
const plain = (t: string, w?: number): { w: number; h: number; lines: string[] } => ({ w: w ?? 50, h: 20, lines: t.split('\n') });
const node = (id: string, title: string, kids: RawTopic[] = []): RawTopic => ({ id, title, ...(kids.length ? { children: { attached: kids } } : {}) });

/** A map as saved, and the .md files. */
interface Disk { sheet: RawSheet; files: Record<string, string> }
function open(d: Disk): RawSheet {
  const s = clone(d.sheet);
  for (;;) {
    const t = docTopics([s]).find((x) => !openOf(x) && d.files[docOf(x)!.file] !== undefined);
    if (!t) return s;
    expandDoc(s, t, d.files[docOf(t)!.file], 1);
  }
}
function save(s: RawSheet, files: Record<string, string>): Disk {
  const sheet = clone(s), out = { ...files };
  for (const f of foldSheets([sheet])) out[f.file] = f.text;
  return { sheet, files: out };
}
type Edit = (s: RawSheet) => void;
/** [s] after [edit], as the map does it. */
function edited(s: RawSheet, edit: Edit): RawSheet {
  const before = clone(s);
  edit(s);
  settleDocs(before, s, 'M.forma', plain, rules);
  return s;
}
const file = (id: string): Edit => (s) => { takeDoc(s, makeDoc(s, id, `${id}.md`, 'M.forma', 'M.forma', rules, () => 1)!.sheet, id); };
const at = (s: RawSheet, id: string): RawTopic => { const t = findTopic(s.rootTopic, id); assert.ok(t, `${id} is there`); return t; };
const ids = (s: RawSheet): string[] => { const out: string[] = []; const walk = (t: RawTopic): void => { out.push(t.id); under(t).forEach(walk); }; walk(s.rootTopic); return out.sort(); };
const doc = (d: Disk): XmindDoc => ({ entries: {}, sheets: [clone(d.sheet)] });

/** The two devices' versions of [base] merged, the .md files by their lines. */
function both(base: Disk, one: Edit, two: Edit, later: Side): Merged & { s: RawSheet } {
  const device = (f: Edit): Disk => save(edited(open(base), f), base.files);
  const mine = device(one), theirs = device(two);
  const r = mergeMaps(doc(base), doc(mine), doc(theirs), later);
  const files: Record<string, string> = {};
  for (const f of new Set([...Object.keys(mine.files), ...Object.keys(theirs.files)])) files[f] = f in mine.files && f in theirs.files ? mergeLines(base.files[f] ?? null, mine.files[f], theirs.files[f], later).text : mine.files[f] ?? theirs.files[f];
  return { ...r, s: open({ sheet: r.doc.sheets[0], files }) };
}

const time = (id: string, when = '2026-12'): Edit => (s) => { setWhen(at(s, id), { in: when }); };
const tag = (id: string, name = 'food'): Edit => (s) => { const t = at(s, id); t.labels = [...((t.labels as string[] | undefined) ?? []), name]; };
const title = (id: string, to: string): Edit => (s) => { at(s, id).title = to; };
const status = (id: string, to: 'backlog' | 'wip' | 'done', day = '2026-12-24'): Edit => (s) => { setStatus(at(s, id), to, day); };
const add = (id: string, to: string, i?: number): Edit => (s) => { const t = at(s, 'top'); t.children!.attached!.splice(i ?? 99, 0, node(id, to)); };
const remove = (id: string): Edit => (s) => { deleteTopics(s.rootTopic, [id]); };
const move = (id: string, to: string, i: number): Edit => (s) => { assert.ok(moveTopic(s.rootTopic, id, to, i)); };
const all = (...edits: Edit[]): Edit => (s) => { for (const e of edits) e(s); };

for (const view of ['branch', 'board'] as const) for (const later of ['mine', 'theirs'] as Side[]) for (const turned of [false, true]) {
  const start: RawSheet = { id: 's', rootTopic: { id: 'root', title: 'Root', children: {
    attached: [node('a', 'A')],
    detached: [{ ...node('top', 'Top', [node('x', 'Card X', [node('x1', 'Step')]), node('y', 'Card Y'), node('z', 'Card Z'), node('w', 'Card W')]), position: { x: 1, y: 1 } }],
  } } };
  edited(start, file('top'));
  if (view === 'board') edited(start, (s) => { showAs(s, at(s, 'top'), 'board'); });
  const base = save(start, {});
  const early: Side = later === 'mine' ? 'theirs' : 'mine';
  const say = `${view}, ${later} is later, ${turned ? 'the other way round' : 'as written'}`;
  const merge = (one: Edit, two: Edit, from = base) => (turned ? both(from, two, one, later) : both(from, one, two, later));
  /** Both changes are in the map, and nothing is said or kept in a copy. */
  const clean = (what: string, one: Edit, two: Edit, from = base): RawSheet => {
    const r = merge(one, two, from);
    assert.deepEqual([r.clashes, r.keep], [[], []], `${what}: no clash, ${say}`);
    return r.s;
  };

  // Another card each.
  let s = clean('time and time', time('x', '2026-W52'), time('y'));
  assert.deepEqual([whenOf(at(s, 'x')), whenOf(at(s, 'y'))], [{ in: '2026-W52' }, { in: '2026-12' }], say);
  s = clean('time and tag', time('x'), tag('y'));
  assert.deepEqual([whenOf(at(s, 'x')), at(s, 'y').labels], [{ in: '2026-12' }, ['food']], say);
  s = clean('new title and time', title('x', 'Renamed'), time('y'));
  assert.deepEqual([at(s, 'x').title, whenOf(at(s, 'y'))], ['Renamed', { in: '2026-12' }], say);
  s = clean('new card and time', all(add('n', 'New', 0), time('n', '2027')), time('y'));
  assert.deepEqual([whenOf(at(s, 'n')), whenOf(at(s, 'y')), attached(at(s, 'top')).map((t) => t.id)], [{ in: '2027' }, { in: '2026-12' }, ['n', 'x', 'y', 'z', 'w']], say);
  s = clean('new cards and times', all(add('n', 'New', 1), time('n', '2027')), all(add('m', 'More'), time('m', '2028'), time('y')));
  assert.deepEqual([whenOf(at(s, 'n')), whenOf(at(s, 'm')), whenOf(at(s, 'y')), attached(at(s, 'top')).map((t) => t.id)], [{ in: '2027' }, { in: '2028' }, { in: '2026-12' }, ['x', 'n', 'y', 'z', 'w', 'm']], say);
  s = clean('deleted and time', remove('z'), time('y'));
  assert.deepEqual([findTopic(s.rootTopic, 'z'), whenOf(at(s, 'y')), waitingCount(at(s, 'top'))], [null, { in: '2026-12' }, 0], say);
  s = clean('moved and time', move('w', 'top', 0), time('y'));
  assert.deepEqual([attached(at(s, 'top')).map((t) => t.id), whenOf(at(s, 'y'))], [['w', 'x', 'y', 'z'], { in: '2026-12' }], say);
  // (What the whole file shows as its status follows from its cards: it is no change of the same thing.)
  s = clean('done and done', status('x1', 'done', '2026-12-23'), status('y', 'done'));
  assert.deepEqual([rolledStatus(at(s, 'x')), rolledStatus(at(s, 'y')), rolledStatus(at(s, 'z'))], ['done', 'done', 'backlog'], say);
  {
    const half = save(edited(open(base), all(status('x1', 'done'), status('y', 'done'), status('z', 'done'))), base.files);
    s = clean('all done and not started', status('w', 'done'), all(status('x1', 'backlog'), status('y', 'backlog'), status('z', 'backlog')), half);
    assert.deepEqual(['x', 'y', 'z', 'w', 'top'].map((id) => rolledStatus(at(s, id))), ['backlog', 'backlog', 'backlog', 'done', 'wip'], say);
  }

  // The same card, another thing about it; tags of both.
  s = clean('time and tag of one card', time('x'), tag('x'));
  assert.deepEqual([whenOf(at(s, 'x')), at(s, 'x').labels], [{ in: '2026-12' }, ['food']], say);
  {
    const tagged = save(edited(open(base), tag('x', 'old')), base.files);
    s = clean('two tags', tag('x', 'one'), tag('x', 'two'), tagged);
    assert.deepEqual([...(at(s, 'x').labels as string[])].sort(), ['old', 'one', 'two'], say);
  }
  s = clean('new title and time of one card', title('x', 'Renamed'), time('x'));
  assert.deepEqual([at(s, 'x').title, whenOf(at(s, 'x'))], ['Renamed', { in: '2026-12' }], say);
  // The very same thing: the later one, and the other map in a copy. The card is named, not the file.
  {
    const r = merge(all(time('x', '2027'), tag('y')), all(time('x', '2028'), tag('z')));
    const won = (later === 'mine') !== turned ? '2027' : '2028';
    assert.deepEqual([whenOf(at(r.s, 'x')), at(r.s, 'y').labels, at(r.s, 'z').labels], [{ in: won }, ['food'], ['food']], say);
    assert.deepEqual([r.clashes.map((c) => [c.id, c.title]), r.keep], [[['x', 'Card X']], [early]], say);
    assert.match(clashNote(r.clashes, { [early]: 'copy.forma' }, later), /Both changed "Card X"/);
  }
  // Deleted here, changed there: what it had waits (its line is gone), and that is said.
  {
    const r = merge(remove('w'), time('w'));
    assert.deepEqual([r.keep, r.clashes.map((c) => [c.id, c.title, c.what]), waitingCount(at(r.s, 'top'))], [[early], [['w', 'Card W', 'deleted']], 1], say);
  }
  // Dragged out onto the map here, changed there: it is there once, and the version with the change is kept.
  {
    const other: Side = turned ? 'mine' : 'theirs';
    const r = merge(move('w', 'a', 0), all(time('w'), time('y')));
    assert.deepEqual([ids(r.s), attached(at(r.s, 'a')).map((t) => t.id), whenOf(at(r.s, 'y')), waitingCount(at(r.s, 'top')), r.keep], [ids(start), ['w'], { in: '2026-12' }, 0, [other]], say);
    assert.match(clashNote(r.clashes, { [other]: 'copy.forma' }, later), /"Card W" was moved out of top\.md on one of the devices, so what was changed on it (here|in the other version) is not merged in; that version is in copy\.forma/);
    s = clean('dragged out and time', move('w', 'a', 0), time('y'));
    assert.deepEqual([ids(s), whenOf(at(s, 'y'))], [ids(start), { in: '2026-12' }], say);
  }

  // A card that is a file of its own, in the file: its cards the same way, and its own time.
  {
    const nested = save(edited(open(base), file('x')), base.files);
    s = clean('a file in a file', all(time('x1'), time('y')), all(tag('x'), add('n', 'New')), nested);
    assert.deepEqual([whenOf(at(s, 'x1')), whenOf(at(s, 'y')), at(s, 'x').labels, docOf(at(s, 'x'))?.file], [{ in: '2026-12' }, { in: '2026-12' }, ['food'], 'x.md'], say);
    const more = save(edited(open(nested), (m) => { at(m, 'x').children!.attached!.push(node('x2', 'Step 2')); }), nested.files);
    s = clean('two cards of the file in the file', time('x1', '2027'), time('x2', '2028'), more);
    assert.deepEqual([whenOf(at(s, 'x1')), whenOf(at(s, 'x2'))], [{ in: '2027' }, { in: '2028' }], say);
    s = clean('two cards of it done', status('x1', 'done', '2026-12-23'), status('x2', 'done'), more);
    assert.deepEqual([rolledStatus(at(s, 'x1')), rolledStatus(at(s, 'x2'))], ['done', 'done'], say);
    // Made a file on one, given a time on the other.
    s = clean('made a file and time', file('x'), time('x'));
    assert.deepEqual([docOf(at(s, 'x'))?.file, whenOf(at(s, 'x')), ids(s)], ['x.md', { in: '2026-12' }, ids(start)], say);
  }

  // Found by the review of the first version: each was gone without a word.
  {
    const other: Side = turned ? 'mine' : 'theirs', self: Side = turned ? 'theirs' : 'mine';
    const parted = (what: string, r: Merged, sides: Side[]): void => assert.deepEqual([...r.keep].sort(), sides.sort(), `${what}: kept in a copy, ${say}`);
    // Made a file and given a time on one, folded and given another time on the other: both versions that lost something are kept.
    let r = merge(all(file('x'), time('x', '2027')), all((m) => { at(m, 'x').branch = 'folded'; }, time('x', '2028')));
    parted('made a file, and two times', r, [...new Set([other, early])]);
    assert.deepEqual([docOf(at(r.s, 'x'))?.file, whenOf(at(r.s, 'x'))], ['x.md', { in: (later === 'mine') !== turned ? '2027' : '2028' }], say);
    // A connection given a name on one, its card dragged out of the file on the other.
    const tied = clone(base);
    {
      const m = edited(open(base), (x) => { x.relationships = [{ id: 'r', end1Id: 'w', end2Id: 'a', title: 'old' }]; });
      Object.assign(tied, save(m, base.files));
    }
    const name = (to: string): Edit => (m) => { (m.relationships as { title: string }[])[0].title = to; };
    const called = (m: RawSheet): unknown => (m.relationships as { title: string }[]).map((x) => x.title);
    r = merge(move('w', 'a', 0), name('new'), tied);
    assert.deepEqual([called(r.s), r.clashes, r.keep], [['new'], [], []], say);
    r = merge(all(move('w', 'a', 0), name('one')), name('two'), tied);
    parted('two names', r, [early]);
    assert.deepEqual(called(r.s), [(later === 'mine') !== turned ? 'one' : 'two'], say);
    // One card dragged to two places. In two files its words are in both; what was kept for it is there once. (A file has it before the map.)
    const two = save(edited(open(base), (m) => { at(m, 'a').children = { attached: [node('o', 'Other', [node('o1', 'One')]), node('q', 'Third', [node('q1', 'Two')])] }; }), base.files);
    const files = save(edited(edited(open(two), file('o')), file('q')), two.files);
    r = merge(all(time('w'), move('w', 'o', 0)), move('w', 'a', 0), files);
    parted('into a file and onto the map', r, [other]);
    assert.deepEqual([ids(r.s), attached(at(r.s, 'o')).map((t) => t.id), whenOf(at(r.s, 'w'))], [ids(open(files)), ['w', 'o1'], { in: '2026-12' }], say);
    r = merge(move('w', 'o', 0), move('w', 'q', 0), files);
    parted('into two files', r, [early]);
    assert.deepEqual([r.clashes.map((c) => [c.id, c.what]), attached(at(r.s, (later === 'mine') !== turned ? 'o' : 'q'))[0].id], [[['w', 'place']], 'w'], say);
    // Words typed in a file in the file, which the other one brought back into it; a Node dragged into it meanwhile.
    const nested = save(edited(open(base), file('x')), base.files);
    const back: Edit = (m) => { letGoOfDoc(at(m, 'x')); };
    r = merge((m) => { setNote(at(m, 'x1'), 'typed words'); }, back, nested);
    parted('words in a file that was let go of', r, [self]);
    assert.match(clashNote(r.clashes, { [self]: 'copy.forma' }, later), /x\.md is not shown any more.*copy\.forma/);
    r = merge(move('a', 'x', 0), back, nested);
    parted('dragged into a file that was let go of', r, [self]);
    assert.deepEqual(ids(r.s), ids(start), `it stays on the map, ${say}`);
  }

  // Found by the second review.
  {
    const other: Side = turned ? 'mine' : 'theirs', oneWins = (later === 'mine') !== turned;
    const titles = (m: RawSheet): string[] => { const out: string[] = []; const walk = (t: RawTopic): void => { out.push(String(t.title)); under(t).forEach(walk); }; walk(m.rootTopic); return out.sort(); };
    // A card that one moved into a file in the file, dragged onto the map by the other: it is there once.
    const out = move('x1', 'a', 0);
    let r = merge(file('x'), out);
    assert.deepEqual([titles(r.s), r.keep, findTopic(at(r.s, 'x'), 'x1')?.title], [titles(start), [other], 'Step'], say);
    const nested = save(edited(open(base), file('x')), base.files);
    r = merge(move('y', 'x', 0), move('y', 'a', 0), nested);
    assert.deepEqual([titles(r.s), r.keep, findTopic(at(r.s, 'x'), 'y')?.title], [titles(start), [other], 'Card Y'], say);
    // Deleted on one, and WIP on the other: that is in the .md alone. Where the line stays, it has its time and tags.
    const dated = save(edited(open(base), all(time('z'), tag('z'))), base.files);
    r = merge(remove('z'), status('z', 'wip'), dated);
    if (oneWins) assert.deepEqual([findTopic(r.s.rootTopic, 'z'), waitingCount(at(r.s, 'top'))], [null, 1], say);
    else assert.deepEqual([rolledStatus(at(r.s, 'z')), whenOf(at(r.s, 'z')), at(r.s, 'z').labels, waitingCount(at(r.s, 'top'))], ['wip', { in: '2026-12' }, ['food'], 0], say);
    s = clean('deleted with a time, and a time', remove('z'), time('y'), dated);
    assert.deepEqual([findTopic(s.rootTopic, 'z'), waitingCount(at(s, 'top'))], [null, 0], say);
    // Two new cards with the same words: the .md may have one line for them, or two in either order, so it is said, with a copy.
    const call = (id: string, who: string, when: string): Edit => all((m) => { at(m, 'top').children!.attached!.splice(2, 0, node(id, 'Call', [node(`${id}1`, who)])); }, time(id, when));
    r = merge(call('n', 'Anna', '2027'), call('m', 'Bob', '2028'));
    assert.deepEqual([r.keep, r.clashes.map((c) => c.what)], [[oneWins ? other : other === 'mine' ? 'theirs' : 'mine'], ['formaKeep']], say);
    const plainCall = (id: string): Edit => all((m) => { at(m, 'top').children!.attached!.splice(2, 0, node(id, 'Call')); });
    clean('two calls with nothing', plainCall('n'), plainCall('m'));
    // A card that shows a file of its own: WIP on one (its line says so, its record does not), its first card ticked on the other. Nobody gave it a status by hand.
    const inner = save(edited(open(base), file('x')), base.files);
    r = merge(all((m) => { at(m, 'x').children!.attached!.push(node('x2', 'More')); }, status('x2', 'wip')), status('x1', 'done'), inner);
    assert.equal((taskOf(at(r.s, 'x')) as { manual?: string }).manual, undefined, say);
    // A card that waited on both, brought back and deleted on one, while the other changed a word: it is gone.
    const waits = clone(dated);
    waits.files['top.md'] = waits.files['top.md'].split('\n').filter((l) => !l.includes('Card Z')).join('\n');
    const waiting = save(open(waits), waits.files);
    assert.equal(waitingCount(at(waiting.sheet, 'top')), 1, say);
    r = merge((m) => { delete (at(m, 'top').formaKeep as { orphans?: unknown }).orphans; }, all((m) => { at(m, 'y').title = 'Reworded'; }), waiting);
    assert.equal(waitingCount(at(r.s, 'top')), 0, say);
    // Set back to Not started while the file was not there: a person said that, whatever the cards of the other say.
    const done = save(edited(open(base), all(...['x1', 'y', 'z', 'w'].map((id) => status(id, 'done')))), base.files);
    const reset = clone(done), going = save(edited(open(done), status('y', 'wip')), done.files);
    setStatus(at(reset.sheet, 'top'), 'backlog', '2026-12-24');
    const m = turned ? mergeMaps(doc(done), doc(going), doc(reset), later) : mergeMaps(doc(done), doc(reset), doc(going), later);
    const top = at(m.doc.sheets[0], 'top');
    assert.deepEqual([taskOf(top).status ?? 'backlog', (top.formaKeep as { shown?: string }).shown], ['backlog', 'done'], say);
    // A connection deleted on one, its card dragged out of the file on the other: it stays deleted. The other way too.
    const tie = (a: string, b: string): Disk => { const d = edited(open(base), (x) => { x.relationships = [{ id: 'r', end1Id: a, end2Id: b, title: 'old' }]; }); return save(d, base.files); };
    const cut: Edit = (x) => { x.relationships = []; };
    s = clean('connection deleted, card dragged out', cut, move('y', 'a', 0), tie('y', 'a'));
    assert.deepEqual(s.relationships ?? [], [], say);
    s = clean('connection deleted, card dragged in', cut, move('a', 'top', 0), tie('root', 'a'));
    assert.deepEqual(s.relationships ?? [], [], say);
  }

  // Found by the sixth review.
  {
    // Another card deleted on each: the others got their colours pinned, which nobody did.
    s = clean('two deleted', remove('w'), remove('z'));
    assert.deepEqual([attached(at(s, 'top')).map((t) => t.id), waitingCount(at(s, 'top'))], [['x', 'y'], 0], say);
    s = clean('two dragged out', move('w', 'a', 0), move('z', 'root', 0));
    assert.deepEqual([ids(s), attached(at(s, 'top')).map((t) => t.id)], [ids(start), ['x', 'y']], say);
    // Reworded before, which the .forma may not say yet: that is no change of the card that is gone.
    const older = clone(base);
    (at(older.sheet, 'top').formaKeep as { lines: { id: string; h: string }[] }).lines.find((r) => r.id === 'y')!.h = 'before';
    s = clean('reworded before, deleted now', title('a', 'A2'), remove('y'), older);
    assert.deepEqual([findTopic(s.rootTopic, 'y'), waitingCount(at(s, 'top'))], [null, 0], say);
    // The Node cut on one, a card in it changed on the other: it comes back with its connections.
    const linked = save(edited(open(base), (m) => { m.relationships = [{ id: 'r', end1Id: 'x', end2Id: 'y' }, { id: 'q', end1Id: 'x', end2Id: 'a' }]; }), base.files);
    const r = merge(all(remove('top'), (m) => { m.relationships = []; }), tag('x'), linked);
    assert.deepEqual([at(r.s, 'x').labels, (r.s.relationships as { id: string }[]).map((l) => l.id).sort()], [['food'], ['q', 'r']], say);
  }

  // What a newer Forma keeps there stays, and what this one cannot read is chosen as a whole, as before.
  {
    const odd = (f: (keep: Record<string, unknown>) => void): Disk => { const d = clone(base); f(at(d.sheet, 'top').formaKeep as Record<string, unknown>); return d; };
    const newer = odd((k) => { k.extra = { some: 1 }; });
    const r = mergeMaps(doc(newer), doc(odd((k) => { k.extra = { some: 1 }; k.more = 2; })), doc(odd((k) => { k.extra = { some: 2 }; })), later);
    const kept = at(r.doc.sheets[0], 'top').formaKeep as Record<string, unknown>;
    assert.deepEqual([kept.extra, kept.more, r.keep], [{ some: 2 }, 2, []], say);
    const bad = mergeMaps(doc(base), doc(odd((k) => { k.v = 2; })), doc(odd((k) => { k.lines = 'x'; })), later);
    assert.deepEqual([bad.keep, bad.clashes.map((c) => c.what)], [[early], ['formaKeep']], say);
  }
}

// A record that waits on both and was changed on both goes on waiting (without its place it could not be read any more).
{
  const keep = (more: object): object => ({ v: 1, orphans: [{ n: -1, h: 'x', id: 'x', title: 'X', more }] });
  const r = mergeKept('top', keep({}), keep({ labels: ['one'] }), keep({ width: 200 }), 'mine', { mine: true, theirs: true, same: false }, { clash: () => assert.fail(), leftOut: () => assert.fail(), where: () => undefined, named: () => false });
  assert.deepEqual(r, keep({ labels: ['one'], width: 200 }));
}

// A summary of each over other cards of one lane: the brackets and their Nodes stay together, the other one's are in a copy.
{
  const keep = (id?: string): object => ({ v: 1, lines: [{ n: 0, h: 'x', id: 'lane', title: 'Lane', more: { formaColour: 1, ...(id ? { summaries: [{ id: `b${id}`, topicId: id }], children: { summary: [{ id, title: id }] } } : {}) } }] });
  const said: string[] = [];
  const r = mergeKept('top', keep(), keep('one'), keep('two'), 'mine', { mine: false, theirs: false, same: false }, { clash: (id) => said.push(id), leftOut: () => assert.fail(), where: () => undefined, named: () => false });
  assert.deepEqual([r, said], [keep('one'), ['lane']]);
}

// The file cannot be written on one device (its text waits in the .forma): cards are still merged one by one.
{
  const start: RawSheet = { id: 's', rootTopic: { id: 'root', title: 'Root', children: { attached: [node('top', 'Top', [node('x', 'Card X'), node('y', 'Card Y')])] } } };
  edited(start, file('top'));
  const base = save(start, {});
  const mine = save(edited(open(base), time('x')), base.files), theirs = save(edited(open(base), time('y')), base.files);
  setDoc(at(mine.sheet, 'top'), { draft: { text: base.files['top.md'], at: 1 } });
  const r = mergeMaps(doc(base), doc(mine), doc(theirs), 'theirs');
  assert.deepEqual([r.clashes, r.keep, !!docOf(at(r.doc.sheets[0], 'top'))?.draft], [[], [], true]);
  const s = open({ sheet: r.doc.sheets[0], files: base.files });
  assert.deepEqual([whenOf(at(s, 'x')), whenOf(at(s, 'y')), DOC_KEY in at(s, 'x')], [{ in: '2026-12' }, { in: '2026-12' }, false]);
}
// A file in a file brought back into it here, while the other device tagged a card: that one typed nothing in the file, though the last
// common .forma names an older text of it (its words were changed before, in the .md alone). Not known here: it is said.
{
  const start: RawSheet = { id: 's', rootTopic: { id: 'root', title: 'Root', children: { attached: [node('top', 'Top', [node('x', 'Card X', [node('x1', 'Step')]), node('y', 'Card Y')])] } } };
  const base = save(edited(edited(start, file('x')), file('top')), {}), both = save(edited(open(base), title('x1', 'Step 1')), base.files);
  const mine = save(edited(open(both), (s) => { letGoOfDoc(at(s, 'x')); }), both.files), theirs = save(edited(open(both), tag('y')), both.files);
  for (const had of [new Set([seenOf(both.files['x.md'])]), new Set<string>()]) {
    const r = mergeMaps(doc(base), doc(mine), doc(theirs), 'mine', { kept: new Map(), had, came: new Set(), read: new Set() });
    assert.deepEqual(r.clashes.map((c) => c.what), had.size > 0 ? [] : ['unfiled']);
  }
}
// A sheet that one side deleted, where the other only changed words in an .md it shows: it stays deleted. With a tag on a card it is back.
for (const tagged of [false, true]) {
  const start: RawSheet = { id: 's', rootTopic: { id: 'root', title: 'Root', children: { attached: [node('top', 'Top', [node('y', 'Card Y'), node('z', 'Card Z'), node('in', 'Inner', [node('in1', 'I')])])] } } };
  const base = save(edited(edited(start, file('in')), file('top')), {}), other: RawSheet = { id: 'one', rootTopic: { id: 'r1', title: 'One' } };
  const disk = (d: Disk): XmindDoc => ({ entries: {}, sheets: [clone(other), clone(d.sheet)] });
  const mine = save(edited(open(base), (s) => { at(s, 'y').title = 'Reworded'; at(s, 'in1').title = 'Reworded too'; if (tagged) at(s, 'z').labels = ['t']; }), base.files);
  const written = { kept: new Map(docHolders([(tagged ? mine : base).sheet]).map(({ id, holder }) => [id, holder.formaKeep])), had: new Set<string>(), came: new Set<string>(), read: new Set<string>() };
  const r = mergeMaps(disk(base), disk(mine), { entries: {}, sheets: [clone(other)] }, 'mine', written);
  assert.deepEqual(r.doc.sheets.map((s) => s.id), tagged ? ['one', base.sheet.id] : ['one']);
}

console.log('merging what is kept for the cards of an .md ok');
