// Two devices, and a Node or board that one of them turned into an .md, or brought back (EM4): its words are never in the
// map as well as in the file, and nothing one of them typed is gone without a copy. Run with `npm test`.
import assert from 'node:assert/strict';
import { clone } from '../core/ids';
import { type RawSheet, type RawTopic, type XmindDoc, attached, findTopic } from '../xmind';
import { docOf } from '../dockey';
import { letGoOfDoc } from '../docsettle';
import { noteOf, setNote } from '../note/model';
import { setStatus, statusOf } from '../board/model';
import { turnIntoMap } from '../note/convert';
import { expandDoc, foldSheets } from './fold';
import { showDoc } from './mapdocs';
import { makeDoc, showAs, takeDoc } from './makedoc';
import { type Side, mergeMaps } from './merge';
import { clashNote } from './savewords';

const rules = { resolve: () => null, textFor: (p: string) => p };
const node = (id: string, kids: RawTopic[] = [], more: Partial<RawTopic> = {}): RawTopic => ({ id, title: id, ...more, ...(kids.length ? { children: { attached: kids } } : {}) });
const doc = (s: RawSheet): XmindDoc => ({ entries: {}, sheets: [s] });
const base = (): RawSheet => ({
  id: 's', relationships: [{ id: 'r', end1Id: 'c1', end2Id: 'c2' }, { id: 'q', end1Id: 'c1', end2Id: 'o' }],
  rootTopic: node('root', [
    node('b', [node('l1', [node('c1'), node('c2')], { branch: 'folded' }), node('l2', [node('c3')])], { formaKanban: { open: true, grouping: 'all' }, notes: { plain: { content: 'about' } }, position: { x: 1, y: 1 } }),
    node('o'),
  ]),
});
const at = (s: RawSheet, id: string): RawTopic => findTopic(s.rootTopic, id)!;
const edit = (s: RawSheet, f: (s: RawSheet) => void): RawSheet => { const c = clone(s); f(c); return c; };
/** The map as it is on disk once [id] is a file, and the file. */
function filed(s: RawSheet, id: string, then: (s: RawSheet) => void = () => {}): { sheet: RawSheet; text: string } {
  const c = clone(s);
  takeDoc(c, makeDoc(c, id, `${id}.md`, 'M.forma', 'M.forma', rules, () => 1)!.sheet, id);
  then(c);
  const [d] = foldSheets([c]);
  return { sheet: c, text: d.text };
}
const open = (s: RawSheet, id: string, text: string): RawTopic => { const c = clone(s); expandDoc(c, at(c, id), text, 2); return at(c, id); };
const tree = (t: RawTopic): unknown => (attached(t).length ? [t.id, ...attached(t).map(tree)] : t.id);
const ids = (s: RawSheet): string[] => { const out: string[] = []; const walk = (t: RawTopic): void => { out.push(t.id); attached(t).forEach(walk); }; walk(s.rootTopic); return out; };

for (const later of ['mine', 'theirs'] as Side[]) for (const filer of ['mine', 'theirs'] as Side[]) {
  const other: Side = filer === 'mine' ? 'theirs' : 'mine';
  const B = base();
  const merge = (was: RawSheet, a: RawSheet, b: RawSheet) => { const r = filer === 'mine' ? mergeMaps(doc(was), doc(a), doc(b), later) : mergeMaps(doc(was), doc(b), doc(a), later); return { ...r, s: r.doc.sheets[0] }; };
  const F = filed(B, 'b');

  // Nothing done on the other one, or only elsewhere: the file, and no clash.
  let r = merge(B, F.sheet, edit(B, (s) => { at(s, 'o').title = 'O'; at(s, 'b').title = 'Board'; }));
  assert.deepEqual([ids(r.s), at(r.s, 'b').title, at(r.s, 'b').notes, docOf(at(r.s, 'b'))?.view, r.clashes, r.keep], [['root', 'b', 'o'], 'Board', undefined, 'board', [], []]);
  assert.deepEqual(tree(open(r.s, 'b', F.text)), ['b', ['l1', 'c1', 'c2'], ['l2', 'c3']]);

  // A card changed there, a note typed, a card taken out, the branch folded: left out, and that whole map is kept.
  for (const f of [
    (s: RawSheet): void => { at(s, 'c1').title = 'C1'; },
    (s: RawSheet): void => { setNote(at(s, 'b'), 'other words'); },
    (s: RawSheet): void => { setStatus(at(s, 'c3'), 'done', '2026-01-01'); },
    (s: RawSheet): void => { const [c] = at(s, 'l1').children!.attached!.splice(0, 1); attached(s.rootTopic).push(c); },
    (s: RawSheet): void => { at(s, 'b').branch = 'folded'; },
    (s: RawSheet): void => { attached(at(s, 'l1')).push(node('new')); },
    // (Only gone, or in another order: no Node there says so.)
    (s: RawSheet): void => { at(s, 'l1').children!.attached!.pop(); },
    (s: RawSheet): void => { at(s, 'b').children!.attached!.shift(); },
    (s: RawSheet): void => { at(s, 'l1').children!.attached!.reverse(); },
    (s: RawSheet): void => { at(s, 'b').children!.attached!.reverse(); },
  ]) {
    r = merge(B, F.sheet, edit(B, f));
    assert.deepEqual([ids(r.s), noteOf(at(r.s, 'b')), at(r.s, 'b').branch], [['root', 'b', 'o'], '', undefined], String(f));
    assert.deepEqual(r.keep, [other], String(f));
    assert.ok(r.clashes.every((c) => c.what === 'moved' && c.file === 'b.md' && c.side === other), JSON.stringify(r.clashes));
    assert.match(clashNote(r.clashes, { [other]: 'copy.forma' }, later), /now in b\.md .* that version is in copy\.forma/);
    assert.deepEqual(tree(open(r.s, 'b', F.text)), ['b', ['l1', 'c1', 'c2'], ['l2', 'c3']]);
  }
  // A new lane right under it comes along, below the file's.
  r = merge(B, F.sheet, edit(B, (s) => { attached(at(s, 'b')).push(node('l3', [node('c4')])); }));
  assert.deepEqual([tree(open(r.s, 'b', F.text)), r.keep], [['b', ['l1', 'c1', 'c2'], ['l2', 'c3'], ['l3', 'c4']], []]);
  // A Node added on this side just before it became a file is in the file only.
  const N = filed(edit(B, (s) => { attached(at(s, 'l1')).push(node('n')); }), 'b');
  r = merge(B, N.sheet, B);
  assert.deepEqual([ids(r.s), r.clashes], [['root', 'b', 'o'], []]);
  // No version they share is known: the later map whole, the words in one place.
  const none = filer === 'mine' ? mergeMaps(null, doc(F.sheet), doc(B), later) : mergeMaps(null, doc(B), doc(F.sheet), later);
  assert.deepEqual([ids(none.doc.sheets[0]).length, !!docOf(at(none.doc.sheets[0], 'b')), none.keep], [later === filer ? 3 : 8, later === filer, [later === 'mine' ? 'theirs' : 'mine']]);

  // A note box of an older file, which only its note says it is: made a file on one, Nodes on the other.
  {
    const old: RawSheet = { id: 's', rootTopic: { id: 'root', title: 'Root', children: { detached: [{ id: 'p', title: 'Plan', notes: { plain: { content: '- a\n- b' } }, position: { x: 1, y: 1 } }] } } };
    const one = edit(old, (s) => { showDoc(s, at(s, 'p'), 'Plan.md', 'note', '- a\n- b\n'); foldSheets([s]); });
    r = merge(old, one, edit(old, (s) => { turnIntoMap(s, 'p'); }));
    assert.deepEqual([docOf(at(r.s, 'p')), attached(at(r.s, 'p')).map((x) => x.title), r.clashes.map((c) => c.what)], [null, ['a', 'b'], ['unfiled']]);
  }
  // Renamed on one, a card marked on the other: both.
  r = merge(F.sheet, edit(F.sheet, (s) => { expandDoc(s, at(s, 'b'), F.text, 3); at(s, 'b').title = 'Board'; foldSheets([s]); }), edit(F.sheet, (s) => { expandDoc(s, at(s, 'b'), F.text, 3); at(s, 'c1').markers = [{ markerId: 'flag' }]; foldSheets([s]); }));
  assert.deepEqual([at(r.s, 'b').title, findTopic({ id: '', title: '', children: { attached: [open(r.s, 'b', F.text)] } }, 'c1')!.markers, r.clashes, r.keep], ['Board', [{ markerId: 'flag' }], [], []]);

  // Dragged into the file that was there: a change of it on the other one is left out, and it is in the file only.
  for (const f of [(s: RawSheet): void => { at(s, 'o').title = 'O'; }, null]) {
    const into = edit(F.sheet, (s) => { expandDoc(s, at(s, 'b'), F.text, 3); const [o] = s.rootTopic.children!.attached!.splice(1, 1); attached(at(s, 'l1')).push(o); foldSheets([s]); });
    r = merge(F.sheet, into, f ? edit(F.sheet, f) : F.sheet);
    assert.deepEqual([ids(r.s), r.clashes.map((c) => [c.what, c.file, c.side]), r.keep], [['root', 'b'], f ? [['moved', 'b.md', other]] : [], f ? [other] : []]);
  }

  // Brought back on the other one meanwhile: there is no file it could be in, so it stays where it was.
  {
    const into = edit(F.sheet, (s) => { expandDoc(s, at(s, 'b'), F.text, 3); const [o] = s.rootTopic.children!.attached!.splice(1, 1); attached(at(s, 'l1')).push(o); foldSheets([s]); });
    r = merge(F.sheet, into, edit(F.sheet, (s) => { expandDoc(s, at(s, 'b'), F.text, 3); letGoOfDoc(at(s, 'b')); }));
    assert.deepEqual([ids(r.s).sort(), docOf(at(r.s, 'b')), r.keep], [['b', 'c1', 'c2', 'c3', 'l1', 'l2', 'o', 'root'], null, [filer]]);
    // Taken away there instead: the board comes back with its file, which has it.
    r = merge(F.sheet, into, edit(F.sheet, (s) => { s.rootTopic.children!.attached!.shift(); }));
    assert.deepEqual([ids(r.s), docOf(at(r.s, 'b'))?.file], [['root', 'b'], 'b.md']);
  }
  // Made a file and shown as a note box between two syncs: it is one, with the file; what the other one did to its Nodes is in a copy.
  for (const f of [null, (s: RawSheet): void => { at(s, 'c1').title = 'C1'; }]) {
    const loose = edit(B, (s) => { s.rootTopic.children = { attached: [at(s, 'o')], detached: [at(s, 'b')] }; });
    const made = filed(loose, 'b');
    const box = edit(made.sheet, (s) => { expandDoc(s, at(s, 'b'), made.text, 3); showAs(s, at(s, 'b'), 'note'); foldSheets([s]); });
    r = merge(loose, box, edit(loose, f ?? ((s) => { at(s, 'o').title = 'O'; })));
    assert.deepEqual([ids(r.s), docOf(at(r.s, 'b'))?.view, at(r.s, 'b').formaNote, findTopic(r.s.rootTopic, 'c1'), r.keep], [['root', 'o'], 'note', true, null, f ? [other] : []]);
  }

  // Brought back on the other one: the Nodes stay, the file is let go of, also when a card of it was changed here.
  const back = edit(F.sheet, (s) => { expandDoc(s, at(s, 'b'), F.text, 3); letGoOfDoc(at(s, 'b')); });
  r = merge(F.sheet, F.sheet, back);
  assert.deepEqual([tree(at(r.s, 'b')), docOf(at(r.s, 'b')), at(r.s, 'b').formaKeep, noteOf(at(r.s, 'b')), r.keep], [['b', ['l1', 'c1', 'c2'], ['l2', 'c3']], null, undefined, 'about', []]);
  const kept = edit(F.sheet, (s) => { expandDoc(s, at(s, 'b'), F.text, 3); at(s, 'c1').markers = [{ markerId: 'flag' }]; foldSheets([s]); });
  r = merge(F.sheet, kept, back);
  assert.deepEqual([tree(at(r.s, 'b')), docOf(at(r.s, 'b')), at(r.s, 'b').formaKeep, r.clashes.map((c) => c.what), r.keep], [['b', ['l1', 'c1', 'c2'], ['l2', 'c3']], null, undefined, ['unfiled'], [filer]]);
  assert.match(clashNote(r.clashes, { [filer]: 'copy.forma' }, later), /b\.md is not shown any more.*copy\.forma/);

  // Shown as a note box on one, its card's status changed on the other: one whole way of showing it, never half of each.
  const floats = filed(edit(B, (s) => { s.rootTopic.children = { attached: [at(s, 'o')], detached: [at(s, 'b')] }; }), 'b');
  const asNote = edit(floats.sheet, (s) => { expandDoc(s, at(s, 'b'), floats.text, 3); showAs(s, at(s, 'b'), 'note'); foldSheets([s]); });
  const asBoard = edit(floats.sheet, (s) => { expandDoc(s, at(s, 'b'), floats.text, 3); at(s, 'b').formaKanban = undefined; showAs(s, at(s, 'b'), 'branch'); setStatus(at(s, 'c1'), 'wip', '2026-01-01'); foldSheets([s]); });
  r = merge(floats.sheet, asNote, asBoard);
  assert.deepEqual([docOf(at(r.s, 'b'))!.view, at(r.s, 'b').formaNote], ['note', true]);
  // A lane's note, a card's time and the board's name have no place in the .md: the version that has them is kept in a copy.
  const more = edit(floats.sheet, (s) => { expandDoc(s, at(s, 'b'), floats.text, 3); setNote(at(s, 'l1'), 'about the lane'); at(s, 'c1').formaDate = { on: '2026-12-24' }; at(s, 'b').title = 'Board'; foldSheets([s]); });
  r = merge(floats.sheet, asNote, more);
  assert.deepEqual([docOf(at(r.s, 'b'))!.view, r.keep, r.clashes.map((c) => [c.what, c.side, c.file, c.title])], ['note', [other], [['shown', other, 'b.md', 'Board']]]);
  assert.match(clashNote(r.clashes, { [other]: 'copy.forma' }, later), /b\.md is shown another way on the two, so what was changed on "Board" .* that version is in copy\.forma/);
  // Nothing changed there: no copy.
  r = merge(floats.sheet, asNote, edit(floats.sheet, (s) => { at(s, 'o').title = 'O'; }));
  assert.deepEqual([docOf(at(r.s, 'b'))!.view, at(r.s, 'o').title, r.keep, r.clashes], ['note', 'O', [], []]);
}

// Both turned it into a file, or one turned the lane above it into one: every word is in a file.
{
  const B = base();
  const one = filed(B, 'l1'), all = filed(B, 'b');
  const r = mergeMaps(doc(B), doc(one.sheet), doc(all.sheet), 'mine');
  const s = r.doc.sheets[0];
  assert.deepEqual([ids(s), r.keep], [['root', 'b', 'o'], ['mine']]);
  assert.deepEqual(tree(open(s, 'b', all.text)), ['b', ['l1', 'c1', 'c2'], ['l2', 'c3']]);
}
assert.equal(statusOf(node('x')), 'backlog');
console.log('merging Nodes and boards that are files ok');
