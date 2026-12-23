// What an edit leaves to put right about note boxes that show an .md (docsettle.ts, EM3), and where such a box is
// placed (layout.ts: its top-left corner). Run with `npm test`.
import assert from 'node:assert/strict';
import { settleDocs } from './docsettle';
import { type MeasureNote, layoutTree, preserveFloatingPositions } from './layout';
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
const settle = (before: RawSheet, after: RawSheet): string[] => {
  const left = settleDocs(before, after, OWN, plain);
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
// While its file is missing nothing is changed about it.
{
  const s = copy(doc);
  delete at(s, 'n').formaDocOpen;
  const under = copy(s);
  at(under, 'n').children = { attached: [{ id: 'k', title: 'K' }] };
  assert.deepEqual(settle(s, under), []);
  assert.ok(docOf(at(under, 'n')));
}
// A link to a place of the map names the map in the .md; one to a line of the text, or one the file had before, stays.
{
  const was = copy(doc);
  at(was, 'n').title = 'old [[#^old123|block]]';
  const s = copy(was);
  at(s, 'n').title = 'old [[#^old123|block]] new [[#^01HAAAAAAAAAAAAAAAAAAAAAAA|A]] [[#^lin3id|line]] ^lin3id';
  settle(was, s);
  assert.equal(at(s, 'n').title, `old [[#^old123|block]] new [[${OWN}#^01HAAAAAAAAAAAAAAAAAAAAAAA|A]] [[#^lin3id|line]] ^lin3id`);
}
console.log('docsettle.test.ts: ok');
