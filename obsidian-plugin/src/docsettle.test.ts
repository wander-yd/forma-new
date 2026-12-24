// What an edit leaves to put right about note boxes that show an .md (docsettle.ts, EM3), and where such a box is
// placed (layout.ts: its top-left corner). Run with `npm test`.
import assert from 'node:assert/strict';
import { settleDocs } from './docsettle';
import { type MeasureNote, layoutTree, preserveFloatingPositions } from './layout';
import type { LinkRules } from './note/movelinks';
import { noteText } from './note/model';
import { showDoc } from './store/mapdocs';
import { docOf, openOf } from './dockey';
import { type RawSheet, type RawTopic, findTopic } from './xmind';

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
/** 10 px a letter, 20 px a line. */
const plain: MeasureNote = (text, width) => { const lines = text.split('\n'); return { w: width ?? Math.max(...lines.map((l) => l.length)) * 10, h: lines.length * 20, lines }; };
const sheet = (...floats: RawTopic[]): RawSheet => ({ id: 's', title: 'S', rootTopic: { id: 'root', title: 'Life', children: { attached: [{ id: 'a', title: 'A' }], detached: floats } } }) as unknown as RawSheet;
const box = (id: string, text: string, x = 100, y = 200): RawTopic => ({ id, title: text, formaNote: true, position: { x, y } });
const at = (s: RawSheet, id: string): RawTopic => findTopic(s.rootTopic, id)!;
const OWN = 'Plans/Life.forma';
/** A picture of the same name in each folder: a name means the one beside the file it is in. */
const PICS = ['Plans/a.png', 'Notes/a.png', 'Notes/b.png'];
const rules: LinkRules = {
  resolve: (name, from) => (name === OWN ? OWN : PICS.find((p) => p === from.slice(0, from.lastIndexOf('/') + 1) + name) ?? PICS.find((p) => p === name || p.endsWith(`/${name}`)) ?? null),
  textFor: (path) => path,
  exists: (path) => path !== 'Plans/Gone.md',
};
const settle = (before: RawSheet, after: RawSheet): string[] => {
  const left = settleDocs(before, after, OWN, plain, rules);
  preserveFloatingPositions(before.rootTopic, after.rootTopic, plain);
  return left;
};
const cornerIn = (s: RawSheet, id: string): { x: number; y: number } => {
  const b = layoutTree(s.rootTopic, (t) => ({ w: t.length * 10, h: 20 }), plain).find((x) => x.id === id)!;
  return { x: b.x, y: b.y };
};

// A box that starts to show a file stays where it is, though its place is now its corner; text from outside moves nothing.
const start = sheet(box('n', 'one two\nthree'));
const corner = cornerIn(start, 'n');
const doc = copy(start);
showDoc(doc, at(doc, 'n'), 'Plans/one two.md', 'note', 'one two\nthree\n');
assert.deepEqual(settle(start, doc), []);
assert.equal(noteText(at(doc, 'n')), 'one two\nthree');
assert.deepEqual(at(doc, 'n').position, corner);
assert.deepEqual(cornerIn(doc, 'n'), corner, 'drawn where it was');
{
  const longer = copy(doc);
  at(longer, 'n').notes = { plain: { content: 'three\nfour\nfive and more words than before' } };
  settle(doc, longer);
  assert.deepEqual(cornerIn(longer, 'n'), corner, 'it grows from its corner');
}
// Back to an ordinary box: where it is, once more.
{
  const back = copy(doc);
  const t = at(back, 'n');
  delete t.formaDoc; delete t.formaDocOpen;
  assert.deepEqual(settle(doc, back), ['Plans/one two.md'], 'a box that let go is said');
  assert.deepEqual(cornerIn(back, 'n'), corner);
}
// A copy beside it has the words, no file, and stays where it was put.
{
  const two = copy(doc);
  const twin = { ...copy(at(two, 'n')), id: 'm', position: { x: 400, y: 50 } };
  (two.rootTopic.children!.detached as RawTopic[]).unshift(twin);
  assert.deepEqual(settle(doc, two), []);
  assert.ok(docOf(at(two, 'n')) && openOf(at(two, 'n')), 'the box that had the file keeps it, also when it comes later');
  assert.equal(docOf(at(two, 'm')), null);
  assert.equal(noteText(at(two, 'm')), 'one two\nthree');
  assert.deepEqual(cornerIn(two, 'm'), { x: 400, y: 50 });
}
// Pasted after a cut: the only one, so it keeps the file.
{
  const s = copy(doc);
  at(s, 'n').id = 'p';
  assert.deepEqual(settle(sheet(), s), []);
  assert.equal(docOf(at(s, 'p'))?.file, 'Plans/one two.md');
}
// A box that became a Node under another, or was read into cards, lets go of its file.
{
  const s = copy(doc);
  const t = at(s, 'n');
  s.rootTopic.children!.detached = [];
  s.rootTopic.children!.attached!.push(t);
  assert.deepEqual(settle(doc, s), ['Plans/one two.md']);
  assert.equal(docOf(t), null);
  assert.equal(noteText(t), 'one two\nthree', 'its words are in the map');
  const gone = copy(doc);
  gone.rootTopic.children!.detached = [];
  assert.deepEqual(settle(doc, gone), [], 'deleted: said by the delete itself');
}
// One whose file is missing lets go of it too when it becomes a Node (the file would write over what is typed in the Node).
{
  const s = copy(doc);
  delete at(s, 'n').formaDocOpen;
  const under = copy(s);
  at(under, 'n').children = { attached: [{ id: 'k', title: 'K' }] };
  assert.deepEqual(settle(s, under), ['Plans/one two.md']);
  assert.equal(docOf(at(under, 'n')), null);
  assert.deepEqual(settle(s, copy(s)), [], 'left as a box it keeps the file');
}
// Pasted when its file is not there any more (brought back after the copy): an ordinary note box with its words.
{
  const s = sheet(box('n', ''));
  showDoc(s, at(s, 'n'), 'Plans/Gone.md', 'note', 'the words\n');
  assert.deepEqual(settle(sheet(), s), []);
  assert.equal(docOf(at(s, 'n')), null);
  assert.equal(noteText(at(s, 'n')), 'the words');
  assert.deepEqual(cornerIn(s, 'n'), { x: 100, y: 200 });
}
// A box that becomes a Node (a Node is let go on it) stays where it was: its place is its centre now, not its corner.
{
  const s = copy(doc);
  at(s, 'n').children = { attached: [{ id: 'k', title: 'K' }] };
  assert.deepEqual(settle(doc, s), ['Plans/one two.md']);
  const size = plain('one two\nthree');
  assert.deepEqual(at(s, 'n').position, { x: corner.x + size.w / 2, y: corner.y + size.h / 2 });
}
// A link to a place of the map names the map in the .md; one to a line of the text, or one the file had before, stays.
{
  const was = copy(doc);
  was.rootTopic.children!.attached!.push({ id: '01HAAAAAAAAAAAAAAAAAAAAAAA', title: 'A' });
  at(was, 'n').title = 'old [[#^old123|block]]';
  const s = copy(was);
  at(s, 'n').title = 'old [[#^old123|block]] new [[#^01HAAAAAAAAAAAAAAAAAAAAAAA|A]] [[#^lin3id|line]] ^lin3id';
  settle(was, s);
  assert.equal(at(s, 'n').title, `old [[#^old123|block]] new [[${OWN}#^01HAAAAAAAAAAAAAAAAAAAAAAA|A]] [[#^lin3id|line]] ^lin3id`);
  // An id that is no place of the map (Obsidian's own, alone on its line under a table) is the .md's: left as typed.
  at(s, 'n').title = 'see [[#^budget]]';
  settle(was, s);
  assert.equal(at(s, 'n').title, 'see [[#^budget]]');
}
// Words that come into the map this way still lead where they led from the .md's own folder: a copy, a box that became a
// Node, and one read into a branch (its new Nodes, not one that was there).
{
  const lines = 'pic\n![[a.png]]\n![[b.png]]\n[x](a.png)';
  const moved = '![[Notes/a.png]]\n![[b.png]]\n[x](Notes/a.png)';
  const s = sheet(box('n', ''));
  showDoc(s, at(s, 'n'), 'Notes/pic.md', 'note', `${lines}\n`);
  const two = copy(s);
  (two.rootTopic.children!.detached as RawTopic[]).push({ ...copy(at(two, 'n')), id: 'm', position: { x: 400, y: 50 } });
  settle(s, two);
  assert.equal(noteText(at(two, 'm')), `pic\n${moved}`);
  assert.equal(noteText(at(two, 'n')), lines, 'the box with the file is as it was');
  const node = copy(s);
  const t = at(node, 'n');
  node.rootTopic.children!.detached = [];
  node.rootTopic.children!.attached!.push(t);
  settle(s, node);
  assert.equal(noteText(t), `pic\n${moved}`);
  const branch = copy(s);
  const b = at(branch, 'n');
  delete b.formaDoc; delete b.formaDocOpen; delete b.notes; delete b.formaNote;
  b.title = 'pic';
  b.children = { attached: [{ id: 'k1', title: '![[a.png]]' }, { id: 'k2', title: 'x', notes: { plain: { content: '![[a.png]]' } } }, at(branch, 'a')] };
  at(branch, 'a').title = 'old ![[a.png]]';
  branch.rootTopic.children!.attached = [];
  assert.deepEqual(settle(s, branch), ['Notes/pic.md']);
  assert.deepEqual([b.title, b.children.attached![0].title, noteText(b.children.attached![1])], ['pic', '![[Notes/a.png]]', 'x\n![[Notes/a.png]]']);
  assert.equal(b.children.attached![2].title, 'old ![[a.png]]', 'a Node that was in the map');
}
console.log('docsettle.test.ts: ok');
