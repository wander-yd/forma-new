// A lifted Node undone while it is carried (src/space/nodedrag.ts): letting go then does not throw and moves nothing.
// More of the drop: refactor step F4.

import assert from 'node:assert/strict';
import { centreFor, layoutTree } from '../layout';
import { ViewHost } from '../viewhost';
import { Viewport } from './viewport';
import { NodeDrag, NodeDragSurface } from './nodedrag';
import { textToNote } from '../note';
import { type RawTopic, type XmindDoc, findTopic } from '../xmind';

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
  const fake = { createElementNS: () => ({ ...g }) };
  Object.assign(globalThis, { document: fake, activeDocument: fake });
  const surface: NodeDragSurface = {
    host, viewport,
    boxes: () => boxes,
    world: () => world,
    viewRect: () => ({ left: 0, top: 0 }),
    render: () => { boxes = layoutTree(host.doc!.sheets[0].rootTopic, () => ({ w: 60, h: 20, lines: ['x'] }), plain); },
    updateChrome: () => {},
    objects: { alone: () => false, landsFree: () => false, canBeChild: () => false, dropAt: () => undefined, endDrop: () => {}, dropIn: () => {}, pictureDropAt: () => undefined, pictureDropIn: () => {} },
    unpin: () => {}, keepCorner: () => {},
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
    objects: { alone: () => false, landsFree: () => false, canBeChild: () => false, dropAt: () => undefined, endDrop: () => {}, dropIn: () => {}, pictureDropAt: () => undefined, pictureDropIn: () => {} }, unpin: () => {}, keepCorner: () => {},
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
    objects: { alone: () => false, landsFree: () => false, canBeChild: () => false, dropAt: () => undefined, endDrop: () => {}, dropIn: () => {}, pictureDropAt: () => undefined, pictureDropIn: () => {} }, unpin: () => {}, keepCorner: () => {},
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

// A free picture (F1) lifted with other Nodes lands free: Node A goes into B by the usual rules, the picture is only
// moved by the drag (it never becomes a child of B). Lifted alone (or with other pictures) and let go on a Node, it
// becomes that Node's child (F3), which shows only the picture; let go on empty space it is a free picture again.
{
  const pic: RawTopic = { id: 'p', title: '![[a.png|100x50]]', position: { x: 300, y: 300 }, formaFile: {} };
  const doc: XmindDoc = {
    entries: {},
    sheets: [{ id: 'sheet', rootTopic: { id: 'root', title: 'Root', children: { attached: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }], detached: [pic] } } }],
  };
  const plain = (text: string) => ({ w: 120, h: 30, lines: text.split('\n') });
  // Only a floating picture lands free; once it is a child it moves like any Node.
  const floating = (id: string): boolean => (doc.sheets[0].rootTopic.children!.detached as RawTopic[] | undefined ?? []).some((t) => t.id === id);
  const panels = { right: null, measure: (t: RawTopic) => (t.id === 'p' ? { w: 100, h: 50, anchor: { w: 0, h: 0 }, ...(floating('p') ? {} : { leaf: true }) } : undefined) };
  const layout = () => layoutTree(doc.sheets[0].rootTopic, () => ({ w: 60, h: 20, lines: ['x'] }), plain, panels);
  let boxes = layout();
  const host = new ViewHost({ cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: plain, notice: () => {} });
  host.open(doc);
  const viewport = new Viewport({ size: () => ({ w: 800, h: 600 }), apply: () => {} });
  viewport.jumpTo({ tx: 400, ty: 300, scale: 1 });
  const world = { appendChild() {}, querySelector: () => null, querySelectorAll: () => [] } as unknown as SVGGElement;
  const drag = new NodeDrag({
    host, viewport, boxes: () => boxes, world: () => world, viewRect: () => ({ left: 0, top: 0 }),
    render: () => { boxes = layout(); }, updateChrome: () => {},
    objects: { alone: () => false, landsFree: (id) => id === 'p' && floating(id), canBeChild: (id) => id === 'p' && floating(id), dropAt: () => undefined, endDrop: () => {}, dropIn: () => {}, pictureDropAt: () => undefined, pictureDropIn: () => {} }, unpin: () => {}, keepCorner: () => {},
  });
  const root = (): RawTopic => doc.sheets[0].rootTopic;
  const kids = (id: string): string[] => (findTopic(root(), id)?.children?.attached ?? []).map((t) => t.id);
  const centre = (id: string): { x: number; y: number } => { const b = boxes.find((x) => x.id === id)!; return viewport.toScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 }); };
  // Lifted together with A, and let go on B: A becomes B's child, the picture stays a free picture at its dragged place.
  host.selectedIds = ['a', 'p'];
  const p0 = boxes.find((b) => b.id === 'p')!;
  const from = centre('a');
  assert.equal(drag.start('a', from), true);
  // A child's slot is just right of B's box.
  const bb = boxes.find((b) => b.id === 'b')!;
  const onB = viewport.toScreen({ x: bb.x + bb.w + 30, y: bb.y + bb.h / 2 });
  drag.move({ x: onB.x, y: onB.y });
  drag.end(true);
  assert.deepEqual(kids('b'), ['a'], 'A went into B');
  assert.deepEqual((root().children!.detached as RawTopic[]).map((t) => t.id), ['p'], 'the picture is still floating');
  assert.deepEqual(kids('p'), [], 'and nothing went into it');
  const moved = boxes.find((b) => b.id === 'p')!;
  assert.deepEqual([moved.x - p0.x, moved.y - p0.y], [onB.x - from.x, onB.y - from.y], 'it moved by what the drag moved');
  // Lifted alone and let go beside B (where a child goes): the picture becomes B's second child (F3).
  host.selectedIds = ['p'];
  const at = centre('p');
  assert.equal(drag.start('p', at), true);
  const b2 = boxes.find((b) => b.id === 'b')!, a2 = boxes.find((b) => b.id === 'a')!;
  const over = viewport.toScreen({ x: b2.x + b2.w + 30, y: a2.y + a2.h + 4 });
  drag.move({ x: over.x, y: over.y });
  drag.end(true);
  assert.deepEqual(kids('b').sort(), ['a', 'p'], 'the picture is a child of B now');
  assert.deepEqual((root().children!.detached as RawTopic[] | undefined ?? []).map((t) => t.id), [], 'and no longer floating');
  assert.equal(findTopic(root(), 'p')!.position, undefined, 'a child has no position');
  assert.ok(findTopic(root(), 'p')!.formaFile, 'it is still marked as a file');
  // Dragged out to empty space it is a free picture again, its top-left corner where it was let go.
  const child = boxes.find((b) => b.id === 'p')!;
  assert.equal(child.leaf, true, 'a picture child takes no children');
  host.selectedIds = ['p'];
  const from2 = centre('p');
  assert.equal(drag.start('p', from2), true);
  drag.move({ x: from2.x + 200, y: from2.y + 250 });
  drag.end(true);
  assert.deepEqual((root().children!.detached as RawTopic[]).map((t) => t.id), ['p'], 'a free picture again');
  const out = boxes.find((b) => b.id === 'p')!;
  assert.deepEqual(findTopic(root(), 'p')!.position, { x: Math.round(child.x + 200), y: Math.round(child.y + 250) }, 'its top-left corner moved by the drag');
  assert.equal(out.floating, true);
  // Nothing may be dropped into a picture either.
  host.selectedIds = ['b'];
  const atB = centre('b');
  const atP = centre('p');
  assert.equal(drag.start('b', atB), true);
  drag.move({ x: atP.x, y: atP.y });
  drag.end(true);
  assert.deepEqual(kids('p'), [], 'a Node let go on a picture does not become its child');
}

// F3: pictures lifted alone and let go where an object refuses Nodes (a board cell that has no room for a picture) only
// move, and the marks that asking the object painted are taken away; over a note that refuses them they only move too.
{
  const mk = (id: string, x: number): RawTopic => ({ id, title: `![[${id}.png|100x50]]`, position: { x, y: 300 }, formaFile: {} });
  const doc: XmindDoc = {
    entries: {},
    sheets: [{ id: 'sheet', rootTopic: { id: 'root', title: 'Root', children: { attached: [{ id: 'a', title: 'A' }], detached: [mk('p', 300)] } } }],
  };
  const plain = (text: string) => ({ w: 120, h: 30, lines: text.split('\n') });
  const panels = { right: null, measure: (t: RawTopic) => (t.id === 'p' ? { w: 100, h: 50, anchor: { w: 0, h: 0 } } : undefined) };
  const layout = () => layoutTree(doc.sheets[0].rootTopic, () => ({ w: 60, h: 20, lines: ['x'] }), plain, panels);
  let boxes = layout();
  const host = new ViewHost({ cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: plain, notice: () => {} });
  host.open(doc);
  const viewport = new Viewport({ size: () => ({ w: 800, h: 600 }), apply: () => {} });
  viewport.jumpTo({ tx: 400, ty: 300, scale: 1 });
  const world = { appendChild() {}, querySelector: () => null, querySelectorAll: () => [] } as unknown as SVGGElement;
  let over: unknown = null, picture: unknown = undefined, ended = 0;
  const drag = new NodeDrag({
    host, viewport, boxes: () => boxes, world: () => world, viewRect: () => ({ left: 0, top: 0 }),
    render: () => { boxes = layout(); }, updateChrome: () => {},
    objects: { alone: () => false, landsFree: (id) => id === 'p', canBeChild: (id) => id === 'p', dropAt: () => over as never, endDrop: () => { ended++; }, dropIn: () => {}, pictureDropAt: () => picture as never, pictureDropIn: () => {} }, unpin: () => {}, keepCorner: () => {},
  });
  const root = (): RawTopic => doc.sheets[0].rootTopic;
  const centre = (id: string): { x: number; y: number } => { const b = boxes.find((x) => x.id === id)!; return viewport.toScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 }); };
  const beside = (): { x: number; y: number } => { const a = boxes.find((b) => b.id === 'a')!; return viewport.toScreen({ x: a.x + a.w + 30, y: a.y + a.h / 2 }); };
  const letGoBesideA = (): void => {
    host.selectedIds = ['p'];
    assert.equal(drag.start('p', centre('p')), true);
    const to = beside();
    drag.move({ x: to.x, y: to.y });
    drag.end(true);
  };
  const kids = (): string[] => (findTopic(root(), 'a')?.children?.attached ?? []).map((t) => t.id);
  over = null; // over a board cell that refuses the picture
  letGoBesideA();
  assert.deepEqual(kids(), [], 'over an object that refuses it, a picture only moves');
  assert.ok(ended > 0, 'the marks the object painted are taken away');
  over = undefined; picture = null; // over a note that refuses it
  letGoBesideA();
  assert.deepEqual(kids(), [], 'over a note that refuses it, a picture only moves');
  picture = undefined; // over nothing: it is let go on a Node
  letGoBesideA();
  assert.deepEqual(kids(), ['p'], 'over no object, beside A: the picture is A\'s child');
}

// F2: free pictures lifted alone (or only with other pictures) can be let go on an object that takes pictures (a note
// box): they are asked of pictureDropAt, and let go there they go to pictureDropIn, not to the map's own rules. Lifted
// with a Node they still only travel (the Node's rules decide where it goes).
{
  const mk = (id: string, x: number): RawTopic => ({ id, title: `![[${id}.png|100x50]]`, position: { x, y: 300 }, formaFile: {} });
  const doc: XmindDoc = {
    entries: {},
    sheets: [{ id: 'sheet', rootTopic: { id: 'root', title: 'Root', children: { attached: [{ id: 'a', title: 'A' }], detached: [mk('p', 300), mk('q', 500)] } } }],
  };
  const plain = (text: string) => ({ w: 120, h: 30, lines: text.split('\n') });
  const panels = { right: null, measure: (t: RawTopic) => (t.id === 'p' || t.id === 'q' ? { w: 100, h: 50, anchor: { w: 0, h: 0 } } : undefined) };
  const layout = () => layoutTree(doc.sheets[0].rootTopic, () => ({ w: 60, h: 20, lines: ['x'] }), plain, panels);
  let boxes = layout();
  const host = new ViewHost({ cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: plain, notice: () => {} });
  host.open(doc);
  const viewport = new Viewport({ size: () => ({ w: 800, h: 600 }), apply: () => {} });
  viewport.jumpTo({ tx: 400, ty: 300, scale: 1 });
  const world = { appendChild() {}, querySelector: () => null, querySelectorAll: () => [] } as unknown as SVGGElement;
  const asked: string[] = [], taken: string[] = [];
  let answer: object | null | undefined = { gap: 1 };
  const target = { object: {} as never, to: { note: 'n', line: 1 } };
  const drag = new NodeDrag({
    host, viewport, boxes: () => boxes, world: () => world, viewRect: () => ({ left: 0, top: 0 }),
    render: () => { boxes = layout(); }, updateChrome: () => {},
    objects: {
      alone: () => false, landsFree: (id) => id === 'p' || id === 'q', canBeChild: () => false, dropAt: () => { asked.push('dropAt'); return undefined; }, endDrop: () => {}, dropIn: () => { taken.push('dropIn'); },
      pictureDropAt: (ids) => { asked.push(`pictureDropAt ${ids.join(',')}`); return answer === undefined ? undefined : answer === null ? null : target; },
      pictureDropIn: (ids, to) => { taken.push(`pictureDropIn ${ids.join(',')} ${(to.to as { note: string }).note}`); },
    }, unpin: () => {}, keepCorner: () => {},
  });
  const centre = (id: string): { x: number; y: number } => { const b = boxes.find((x) => x.id === id)!; return viewport.toScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 }); };
  const pos = (id: string) => JSON.stringify((doc.sheets[0].rootTopic.children!.detached as RawTopic[]).find((t) => t.id === id)!.position);
  // Two pictures lifted together and let go on the object: both go in.
  host.selectedIds = ['p', 'q'];
  assert.equal(drag.start('p', centre('p')), true);
  drag.move({ x: 100, y: 100 });
  assert.deepEqual(asked, ['pictureDropAt p,q'], 'only the pictures are asked, and the map\'s own question is not');
  const before = [pos('p'), pos('q')];
  drag.end(true);
  assert.deepEqual(taken, ['pictureDropIn p,q n']);
  assert.deepEqual([pos('p'), pos('q')], before, 'the map moved nothing: the object took them');
  // Over no object they only move.
  taken.length = 0; asked.length = 0; answer = undefined;
  host.selectedIds = ['p'];
  assert.equal(drag.start('p', centre('p')), true);
  drag.move({ x: 100, y: 100 });
  drag.end(true);
  assert.deepEqual(taken, []);
  assert.notEqual(pos('p'), before[0], 'it moved');
  // Over an object that does not take them there (a note open for typing): they only move, as on empty space.
  answer = null;
  const still = pos('q');
  host.selectedIds = ['q'];
  assert.equal(drag.start('q', centre('q')), true);
  drag.move({ x: 100, y: 100 });
  drag.end(true);
  assert.deepEqual(taken, []);
  assert.notEqual(pos('q'), still, 'a refused place lets the picture move');
  host.undo();
  // Escape (not letting go) gives nothing.
  answer = { gap: 1 };
  host.selectedIds = ['q'];
  assert.equal(drag.start('q', centre('q')), true);
  drag.move({ x: 100, y: 100 });
  drag.end(false);
  assert.deepEqual(taken, []);
  // With a Node in the drag the pictures are not asked.
  asked.length = 0;
  host.selectedIds = ['a', 'q'];
  assert.equal(drag.start('a', centre('a')), true);
  drag.move({ x: 100, y: 100 });
  assert.deepEqual(asked, ['dropAt'], 'the map\'s question, for the Node');
  drag.end(false);
}


// A board or Sprint box painted grey zoomed far out (G3, docs/design/grey-boards.md) has no cells to drop into: Nodes let
// go over it land nowhere (as over a board's title bar), not by the map's rules among its neighbours.
for (const grey of [false, true]) {
  const doc: XmindDoc = {
    entries: {},
    sheets: [{ id: 'sheet', rootTopic: { id: 'root', title: 'Root', children: { attached: [{ id: 'a', title: 'A' }, { id: 'p', title: 'Board' }] } } }],
  };
  const plain = (text: string) => ({ w: 120, h: 30, lines: text.split('\n') });
  const layout = () => layoutTree(doc.sheets[0].rootTopic, () => ({ w: 60, h: 20, lines: ['x'] }), plain);
  let boxes = layout();
  const host = new ViewHost({ cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: plain, notice: () => {} });
  host.open(doc);
  const viewport = new Viewport({ size: () => ({ w: 800, h: 600 }), apply: () => {} });
  viewport.jumpTo({ tx: 400, ty: 300, scale: 1 });
  const world = { appendChild() {}, querySelector: () => null, querySelectorAll: () => [] } as unknown as SVGGElement;
  const p = boxes.find((b) => b.id === 'p')!;
  const drag = new NodeDrag({
    host, viewport, boxes: () => boxes, world: () => world, viewRect: () => ({ left: 0, top: 0 }),
    render: () => { boxes = layout(); }, updateChrome: () => {},
    objects: { alone: () => false, landsFree: () => false, canBeChild: () => false, dropAt: () => undefined, endDrop: () => {}, dropIn: () => {}, pictureDropAt: () => undefined, pictureDropIn: () => {} }, unpin: () => {}, keepCorner: () => {},
    greyAt: (w) => grey && w.x >= p.x && w.x <= p.x + p.w && w.y >= p.y && w.y <= p.y + p.h,
  });
  const a = boxes.find((b) => b.id === 'a')!;
  assert.equal(drag.start('a', viewport.toScreen({ x: a.x + 5, y: a.y + 5 })), true);
  drag.move(viewport.toScreen({ x: p.x + p.w / 2, y: p.y + p.h / 2 + 1 }));
  drag.end(true);
  const order = doc.sheets[0].rootTopic.children!.attached!.map((t) => t.id);
  if (grey) assert.deepEqual(order, ['a', 'p'], 'let go over a grey board: nothing moves');
  else assert.deepEqual(order, ['p', 'a'], '(over a plain Node there the map\'s rules move it)');
}

console.log('space nodedrag ok');

// A note box that was made a Node (dropped on one) and is dragged back out: it is a note box again, tall, and its
// top-left corner is where the preview's was, not half its height above.
{
  const note = textToNote(Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n'));
  note.id = 'n';
  const doc: XmindDoc = {
    entries: {},
    sheets: [{ id: 'sheet', rootTopic: { id: 'root', title: 'Root', children: { attached: [note] } } }],
  };
  const plain = (text: string) => ({ w: 120, h: 18 * text.split('\n').length, lines: text.split('\n') });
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
    objects: { alone: () => false, landsFree: () => false, canBeChild: () => false, dropAt: () => undefined, endDrop: () => {}, dropIn: () => {}, pictureDropAt: () => undefined, pictureDropIn: () => {} }, unpin: () => {},
    keepCorner: (sheet, id, corner) => { findTopic(sheet.rootTopic, id)!.position = centreFor(layout().find((b) => b.id === id)!, corner); },
  });
  const asNode = boxes.find((b) => b.id === 'n')!;
  assert.equal(asNode.h, 20, 'it is drawn as a Node while it is a child');
  const at = viewport.toScreen({ x: asNode.x + 5, y: asNode.y + 5 });
  assert.equal(drag.start('n', at), true);
  drag.move({ x: at.x, y: at.y + 300 });
  drag.end(true);
  const asNote = boxes.find((b) => b.id === 'n')!;
  assert.ok(asNote.floating && asNote.h === 360, 'a tall note box again');
  assert.deepEqual({ x: asNote.x, y: asNote.y }, { x: asNode.x, y: asNode.y + 300 }, 'where the preview was, nothing above it');
}
