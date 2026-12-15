// Where an attachment dropped or pasted goes (src/attach/place.ts), and the line it becomes (src/attach/line.ts).
// Run with `npm test` (imported by xmind.test.ts).

import assert from 'node:assert/strict';
import { layoutTree } from '../layout';
import { textToNote } from '../note';
import { RawTopic } from '../xmind';
import { attachLine } from './line';
import { boxAt, sheetPoint, whereTo } from './place';
import { Saved } from './store';

function root(): RawTopic {
  const note = textToNote('Shopping\n- eggs');
  note.id = 'note';
  note.position = { x: 0, y: 260 };
  return {
    id: 'root', title: 'Central',
    children: { attached: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }], detached: [note] },
  };
}
const measure = (text: string): { w: number; h: number; lines: string[] } => ({ w: 20 + text.length * 7, h: 24, lines: [text] });
const boxes = layoutTree(root(), measure as never, measure as never);
const box = (id: string) => boxes.find((b) => b.id === id)!;
const centre = (id: string) => ({ x: box(id).x + box(id).w / 2, y: box(id).y + box(id).h / 2 });

// A point on screen → the map's own coordinates (the root's centre is 0,0), and back to the box under it.
{
  const view = { tx: 40, ty: 30, scale: 2 };
  const world = { x: box('a').x + 3, y: box('a').y + 3 };
  const screen = { x: view.tx + world.x * view.scale, y: view.ty + world.y * view.scale };
  assert.equal(boxAt(boxes, world)?.id, 'a');
  assert.equal(boxAt(boxes, { x: 100000, y: 100000 }), null);
  const s = sheetPoint(boxes, view, screen);
  assert.deepEqual(s, { x: world.x - (box('root').x + box('root').w / 2), y: world.y - (box('root').y + box('root').h / 2) });
}

// Selected or dropped on a note: into it. On a map node: a new note beside it (the picture shows in a note; a
// picture on the node itself comes with attachments step A5). On nothing: a new note at the point.
{
  const r = root();
  assert.deepEqual(whereTo(r, boxes, 'note', { x: 5, y: 6 }), { kind: 'into-note', id: 'note' });
  const beside = whereTo(r, boxes, 'a', { x: 5, y: 6 });
  assert.equal(beside.kind, 'beside');
  if (beside.kind === 'beside') {
    const c = centre('root');
    assert.equal(beside.id, 'a');
    assert.equal(beside.at.x, Math.round(box('a').x + box('a').w + 40 - c.x), 'to the right of the node');
    assert.equal(beside.at.y, Math.round(box('a').y - c.y), 'level with its top');
  }
  assert.deepEqual(whereTo(r, boxes, null, { x: 5, y: 6 }), { kind: 'new-note', at: { x: 5, y: 6 } });
  assert.deepEqual(whereTo(r, boxes, 'gone', { x: 5, y: 6 }), { kind: 'new-note', at: { x: 5, y: 6 } }, 'an id that is not there');
  assert.equal(whereTo(r, boxes, 'root', { x: 5, y: 6 }).kind, 'beside', 'the root is a node too');
}

// The line a saved file becomes: a picture is stored at its own size (300 wide at most); other files have none.
{
  const saved = (name: string): Saved => ({ path: `Att/${name}`, line: `![[${name}]]`, embed: { target: name } });
  const png = (w: number, h: number): Uint8Array => {
    const be32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
    return new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...be32(13), 73, 72, 68, 82, ...be32(w), ...be32(h), 8, 6, 0, 0, 0]);
  };
  assert.equal(attachLine(saved('a.png'), png(1920, 1080)), '![[a.png|300x169]]');
  assert.equal(attachLine(saved('a.png'), png(120, 80)), '![[a.png|120x80]]');
  assert.equal(attachLine(saved('a.png'), new Uint8Array([1, 2, 3])), '![[a.png]]', 'a picture whose size is unknown: none stored');
  assert.equal(attachLine(saved('a.svg'), new Uint8Array(2)), '![[a.svg]]');
  assert.equal(attachLine(saved('clip.mp4'), png(1920, 1080)), '![[clip.mp4]]', 'only pictures get a size');
  assert.equal(attachLine({ ...saved('a b.png'), embed: { target: 'Att/a b.png' } }, png(10, 10)), '![[Att/a b.png|10x10]]', 'a path target is kept');
}

console.log('attach place ok');
