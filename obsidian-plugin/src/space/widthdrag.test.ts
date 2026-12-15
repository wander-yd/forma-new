// Dragging a Node's or note's side border (src/space/widthdrag.ts) with a stand-in view: which border a point grabs, the
// live width while the pointer moves, one write on letting go, nothing for a tap or a cancel, and the Node that
// disappears mid-drag. The real mouse: smoke/map.mjs. Run with `npm test`.

import assert from 'node:assert/strict';
import { layoutTree, type Box } from '../layout';
import { textToNote } from '../note';
import { ViewHost } from '../viewhost';
import type { XmindDoc, RawTopic } from '../xmind';
import { WidthDrag } from './widthdrag';

function make() {
  const note = textToNote('First line');
  note.id = 'n';
  note.position = { x: 0, y: 200 };
  const doc: XmindDoc = {
    entries: {},
    sheets: [{ id: 'sheet', rootTopic: { id: 'root', title: 'Root', children: { attached: [{ id: 'a', title: 'A' }], detached: [note] } } }],
  };
  const plain = (text: string) => ({ w: 120, h: 30, lines: text.split('\n') });
  let boxes: Box[] = [];
  const layout = (): void => { boxes = layoutTree(doc.sheets[0].rootTopic, () => ({ w: 60, h: 20, lines: ['x'] }), plain); };
  layout();
  const host = new ViewHost({ cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: plain, notice: () => {} });
  host.open(doc);
  const log: string[] = [];
  const frames = new Map<number, () => void>();
  let next = 1;
  const drag = new WidthDrag({
    host,
    scale: () => 1,
    render: () => { log.push('render'); layout(); },
    cursor: (c) => { log.push(`cursor ${c}`); },
    timers: { requestAnimationFrame: (f) => { frames.set(next, f); return next++; }, cancelAnimationFrame: (id) => { frames.delete(id); } },
  });
  const topic = (id: string): RawTopic => (id === 'n' ? (doc.sheets[0].rootTopic.children!.detached as RawTopic[])[0] : doc.sheets[0].rootTopic.children!.attached![0]);
  return {
    drag, host, log, topic, doc,
    box: (id: string) => boxes.find((b) => b.id === id)!,
    frame: () => { for (const [id, f] of [...frames]) { frames.delete(id); f(); } },
  };
}

// Which border a point grabs: a Node has both, a note only its right one.
{
  const v = make();
  const a = v.box('a'), n = v.box('n');
  assert.equal(v.drag.edgeAt(a, { x: a.x + a.w + 3, y: a.y + a.h / 2 }, 6), 'right');
  assert.equal(v.drag.edgeAt(a, { x: a.x - 3, y: a.y + a.h / 2 }, 6), 'left');
  assert.equal(v.drag.edgeAt(a, { x: a.x + a.w / 2, y: a.y + a.h / 2 }, 6), null, 'the middle is no border');
  assert.equal(v.drag.edgeAt(n, { x: n.x - 3, y: n.y + n.h / 2 }, 6), null, 'a note has no left border');
  assert.equal(v.drag.edgeAt({ ...a, panel: true } as Box, { x: a.x + a.w + 3, y: a.y + a.h / 2 }, 6), null, 'a panel has its own corner');
}

// A drag shows the new width at once (drawn once a frame), writes it once on letting go, as one undo step.
{
  const v = make();
  const a = v.box('a');
  const from = { x: a.x + a.w + 3, y: a.y + a.h / 2 };
  v.drag.start(a, 'right', from);
  assert.equal(v.drag.active, true);
  v.drag.move({ x: from.x + 80, y: from.y });
  assert.equal(v.topic('a').customWidth, Math.round(a.w + 80), 'the width while dragging');
  v.frame();
  assert.ok(v.log.includes('render'), 'drawn at the new width');
  v.drag.end(true);
  assert.equal(v.drag.active, false);
  assert.equal(v.topic('a').customWidth, Math.round(a.w + 80), 'the width written');
  assert.ok(v.log.includes('cursor '), 'the usual cursor is back');
  v.host.undo();
  assert.equal(v.topic('a').customWidth, undefined, 'one undo step puts the old width back');
}

// A tap (the pointer hardly moved) writes nothing; a cancel puts the old width back.
{
  const v = make();
  const a = v.box('a');
  const from = { x: a.x + a.w + 3, y: a.y };
  v.drag.start(a, 'right', from);
  v.drag.move({ x: from.x + 1, y: from.y });
  v.drag.end(true);
  assert.equal(v.topic('a').customWidth, undefined, 'a tap changes no width');

  v.drag.start(a, 'right', from);
  v.drag.move({ x: from.x + 90, y: from.y });
  assert.ok(v.topic('a').customWidth !== undefined);
  v.drag.end(false);
  assert.equal(v.topic('a').customWidth, undefined, 'cancelled: the old width is back');
  assert.equal(v.drag.active, false);
}

// A note keeps its top-left corner while it is dragged wider; a Node does not pin anything.
{
  const v = make();
  const n = v.box('n');
  v.drag.start(n, 'right', { x: n.x + n.w, y: n.y });
  assert.deepEqual(v.drag.pinned, { id: 'n', x: n.x, y: n.y });
  v.drag.end(false);
  assert.equal(v.drag.pinned, null);
  const a = v.box('a');
  v.drag.start(a, 'right', { x: a.x + a.w, y: a.y });
  assert.equal(v.drag.pinned, null);
  v.drag.end(false);
}

// The Node goes (undone, deleted) while its border is dragged: letting go writes nothing and does not throw.
{
  const v = make();
  const a = v.box('a');
  v.drag.start(a, 'right', { x: a.x + a.w, y: a.y });
  v.drag.move({ x: a.x + a.w + 50, y: a.y });
  v.doc.sheets[0].rootTopic.children!.attached = [];
  assert.doesNotThrow(() => { v.drag.move({ x: a.x + a.w + 60, y: a.y }); v.drag.end(true); });
  assert.equal(v.drag.active, false);
}

console.log('space widthdrag ok');
