// A lifted Node undone while it is carried (src/space/nodedrag.ts): letting go then does not throw and moves nothing.
// More of the drop: refactor step F4.

import assert from 'node:assert/strict';
import { layoutTree } from '../layout';
import { ViewHost } from '../viewhost';
import { Viewport } from './viewport';
import { NodeDrag, NodeDragSurface } from './nodedrag';
import { textToNote } from '../note';
import type { XmindDoc } from '../xmind';

{
  const note = textToNote('First line');
  note.id = 'n';
  note.position = { x: 0, y: 200 };
  const doc: XmindDoc = {
    entries: {},
    sheets: [{ id: 'sheet', rootTopic: { id: 'root', title: 'Root', children: { attached: [{ id: 'a', title: 'A' }], detached: [note] } } }],
  };
  const plain = (text: string) => ({ w: 120, h: 30, lines: text.split('\n') });
  let boxes = layoutTree(doc.sheets[0].rootTopic, () => ({ w: 60, h: 20, lines: ['x'] }), plain);
  const host = new ViewHost({ cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: plain, notice: () => {} });
  host.open(doc);
  const viewport = new Viewport({ size: () => ({ w: 800, h: 600 }), apply: () => {} });
  viewport.jumpTo({ tx: 400, ty: 300, scale: 1 });
  const world = { appendChild() {}, querySelector: () => null, querySelectorAll: () => [] } as unknown as SVGGElement;
  const g = { classList: { add() {} }, style: {}, appendChild() {}, insertBefore() {}, setAttribute() {}, firstChild: null };
  (globalThis as unknown as { document: unknown }).document = { createElementNS: () => ({ ...g }) };
  const surface: NodeDragSurface = {
    host, viewport,
    boxes: () => boxes,
    world: () => world,
    viewRect: () => ({ left: 0, top: 0 }),
    render: () => { boxes = layoutTree(host.doc!.sheets[0].rootTopic, () => ({ w: 60, h: 20, lines: ['x'] }), plain); },
    updateChrome: () => {},
    objects: { alone: () => false, dropAt: () => undefined, endDrop: () => {}, dropIn: () => {} },
    unpin: () => {},
  };
  const drag = new NodeDrag(surface);
  const n = boxes.find((b) => b.id === 'n')!;
  const at = viewport.toScreen({ x: n.x + 5, y: n.y + 5 });
  assert.equal(drag.start('n', at), true);
  drag.move({ x: at.x + 50, y: at.y + 50 });
  // The note is deleted (as an undo would) while it is carried.
  host.doc!.sheets[0].rootTopic.children!.detached = [];
  assert.doesNotThrow(() => drag.end(true), 'letting go of a Node that is gone');
  assert.equal(drag.active, false);
  assert.deepEqual(host.doc!.sheets[0].rootTopic.children!.detached, []);
}

// A Node that is still there still lands where it is dropped (the guard does not eat valid drops).
{
  const note = textToNote('First line');
  note.id = 'n';
  note.position = { x: 0, y: 200 };
  const doc: XmindDoc = {
    entries: {},
    sheets: [{ id: 'sheet', rootTopic: { id: 'root', title: 'Root', children: { attached: [], detached: [note] } } }],
  };
  const plain = (text: string) => ({ w: 120, h: 30, lines: text.split('\n') });
  const layout = () => layoutTree(doc.sheets[0].rootTopic, () => ({ w: 60, h: 20, lines: ['x'] }), plain);
  let boxes = layout();
  const host = new ViewHost({ cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: plain, notice: () => {} });
  host.open(doc);
  const viewport = new Viewport({ size: () => ({ w: 800, h: 600 }), apply: () => {} });
  viewport.jumpTo({ tx: 400, ty: 300, scale: 1 });
  const world = { appendChild() {}, querySelector: () => null, querySelectorAll: () => [] } as unknown as SVGGElement;
  const drag = new NodeDrag({
    host, viewport, boxes: () => boxes, world: () => world, viewRect: () => ({ left: 0, top: 0 }),
    render: () => { boxes = layout(); }, updateChrome: () => {},
    objects: { alone: () => false, dropAt: () => undefined, endDrop: () => {}, dropIn: () => {} }, unpin: () => {},
  });
  const n = boxes.find((b) => b.id === 'n')!;
  const at = viewport.toScreen({ x: n.x + 5, y: n.y + 5 });
  const before = { ...(doc.sheets[0].rootTopic.children!.detached as { position?: { x: number; y: number } }[])[0].position! };
  assert.equal(drag.start('n', at), true);
  drag.move({ x: at.x + 300, y: at.y + 200 });
  drag.end(true);
  const after = (doc.sheets[0].rootTopic.children!.detached as { position?: { x: number; y: number } }[])[0].position!;
  assert.notDeepEqual(after, before, 'the note moved');
}

// Letting go with [drop] false (Escape, a cancelled pointer) moves nothing; the preview is taken away.
{
  const note = textToNote('First line');
  note.id = 'n';
  note.position = { x: 0, y: 200 };
  const doc: XmindDoc = {
    entries: {},
    sheets: [{ id: 'sheet', rootTopic: { id: 'root', title: 'Root', children: { attached: [], detached: [note] } } }],
  };
  const plain = (text: string) => ({ w: 120, h: 30, lines: text.split('\n') });
  const layout = () => layoutTree(doc.sheets[0].rootTopic, () => ({ w: 60, h: 20, lines: ['x'] }), plain);
  let boxes = layout();
  const renders: number[] = [];
  const host = new ViewHost({ cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: plain, notice: () => {} });
  host.open(doc);
  const viewport = new Viewport({ size: () => ({ w: 800, h: 600 }), apply: () => {} });
  viewport.jumpTo({ tx: 400, ty: 300, scale: 1 });
  const world = { appendChild() {}, querySelector: () => null, querySelectorAll: () => [] } as unknown as SVGGElement;
  const drag = new NodeDrag({
    host, viewport, boxes: () => boxes, world: () => world, viewRect: () => ({ left: 0, top: 0 }),
    render: () => { renders.push(1); boxes = layout(); }, updateChrome: () => {},
    objects: { alone: () => false, dropAt: () => undefined, endDrop: () => {}, dropIn: () => {} }, unpin: () => {},
  });
  assert.equal(drag.can('root'), false, 'the central Node is never lifted');
  assert.equal(drag.can('n'), true);
  assert.equal(drag.start('root', { x: 0, y: 0 }), false, 'only the central Node selected: nothing lifts');
  const n = boxes.find((b) => b.id === 'n')!;
  const at = viewport.toScreen({ x: n.x + 5, y: n.y + 5 });
  const before = JSON.stringify((doc.sheets[0].rootTopic.children!.detached as { position?: unknown }[])[0].position);
  assert.equal(drag.start('n', at), true);
  assert.equal(drag.active, true);
  assert.deepEqual(host.selectedIds, ['n'], 'the lifted Node is selected');
  drag.move({ x: at.x + 200, y: at.y + 100 });
  const n0 = renders.length;
  drag.end(false);
  assert.equal(drag.active, false);
  assert.ok(renders.length > n0, 'the preview is redrawn away');
  assert.equal(JSON.stringify((doc.sheets[0].rootTopic.children!.detached as { position?: unknown }[])[0].position), before, 'a put-back moves nothing');
}

console.log('space nodedrag ok');
