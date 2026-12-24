// Boundaries worked by hand (src/space/boundaries.ts) with the real gestures and the real Node drag, over a stand-in page:
// what a press on one is with a mouse and with a finger, ends pulled, its Nodes carried, Nodes dropped in and out, making
// and removing as one undo step, keys. The name's text box and the drawing need a page: smoke/boundaries.mjs. Run with `npm test`.

import assert from 'node:assert/strict';
import { type Box, layoutTree } from '../layout';
import { entersMultiSelect } from '../selection';
import { addBoundaries, boundariesOf, dropInBoundaries, movingSpans, roundsOf, settleSpans, spansOf } from '../spans';
import { type FramesLaid, frameSpecs, framesIn, handlesOf } from '../treeframes';
import { type RawTopic, type XmindDoc, detachedOf, findTopic } from '../xmind';
import { ViewHost } from '../viewhost';
import { Boundaries } from './boundaries';
import { Gestures, type GesturesSurface } from './gestures';
import { NodeDrag } from './nodedrag';
import { Viewport } from './viewport';

const node = (id: string, ...kids: RawTopic[]): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}) });

function make(mobile = false) {
  const doc: XmindDoc = { entries: {}, sheets: [{ id: 'sheet', rootTopic: { ...node('root', node('a', node('a1'), node('a2'), node('a3'), node('a4')), node('b')), structureClass: 'org.xmind.ui.logic.right' } as RawTopic }] };
  const plain = (text: string) => ({ w: 120, h: 30, lines: text.split('\n') });
  // A page of elements that only take attributes (the drag's preview and the outline of a pull).
  const el = (): unknown => ({ classList: { add() {} }, style: {}, dataset: {}, appendChild() {}, insertBefore() {}, setAttribute() {}, remove() {}, firstChild: null, querySelector: () => null });
  const page = { createElementNS: el };
  Object.assign(globalThis, { document: page, activeDocument: page });
  const world = { appendChild() {}, querySelector: () => null, querySelectorAll: () => [], ownerDocument: page } as unknown as SVGGElement;
  const viewport = new Viewport({ size: () => ({ w: 1000, h: 800 }), apply: () => {} });
  viewport.jumpTo({ tx: 200, ty: 400, scale: 1 });
  let boxes: Box[] = [], laid: FramesLaid = { frames: [], reach: new Map() }, cursor = '', focus: string | null = null, hidden: string[] = [];
  const without = (t: RawTopic): RawTopic => (t.children?.attached ? { ...t, children: { ...t.children, attached: t.children.attached.filter((x) => !hidden.includes(x.id)).map(without) } } : t);
  const told: string[] = [];
  const draw = (): void => {
    const root = host.doc!.sheets[0].rootTopic, specs = frameSpecs(root, (s) => s.length * 7, bounds.naming, focus);
    boxes = layoutTree(without(root), () => ({ w: 60, h: 20, lines: ['x'] }), plain, undefined, undefined, specs);
    laid = framesIn(specs, boxes);
    const ids = new Set(boxes.map((b) => b.id));
    host.selectedIds = host.selectedIds.filter((id) => ids.has(id));
    if (mobile && entersMultiSelect(host.selectedIds.length, host.multiMode)) host.multiMode = true; // (as the map's draw does)
    bounds.chosen();
  };
  const host = new ViewHost({ cancelReveal: () => {}, render: () => draw(), save: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: plain, notice: () => {} });
  const bounds = new Boundaries({
    host, viewport, container: {} as HTMLElement, world: () => world, boxes: () => boxes, laid: () => laid, colourOf: () => null, lookedAt: () => focus,
    render: () => draw(), updateChrome: () => {}, cursor: (c) => { cursor = c; }, revealSoon: () => {}, notice: (m) => told.push(m),
  });
  const named: string[] = [];
  bounds.rename = () => { if (bounds.selected) named.push(bounds.selected.key); }; // (the text box needs a page)
  const lift = new NodeDrag({
    host, viewport, boxes: () => boxes, world: () => world, viewRect: () => ({ left: 0, top: 0 }), render: () => draw(), updateChrome: () => {}, boundaries: bounds,
    objects: { alone: () => false, landsFree: () => false, canBeChild: () => false, dropAt: () => undefined, endDrop: () => {}, dropIn: () => {}, pictureDropAt: () => undefined, pictureDropIn: () => {} }, unpin: () => {}, keepCorner: () => {},
  });
  let holds: (() => void)[] = [], pasted = 0;
  const gestures = new Gestures({
    host, viewport, lift, boundaries: bounds, mobile: () => mobile, now: () => 0, boxes: () => boxes,
    timers: { setTimeout: (f: () => void) => { holds.push(f); return holds.length; }, clearTimeout: () => { holds = []; }, requestAnimationFrame: () => 0, cancelAnimationFrame: () => {} },
    viewRect: () => ({ left: 0, top: 0, width: 1000, height: 800 }), viewHeight: () => 800, capture: () => {}, cursor: (c: string) => { cursor = c; },
    render: () => draw(), updateChrome: () => {}, revealSoon: () => {}, menuBusy: () => false, showMenu: () => {}, toggleFold: () => {}, openLink: () => {}, play: () => {},
    targets: { typing: () => false, textBox: () => false, inObject: () => false, link: () => null, play: () => null },
    notePage: { isOpen: false, id: null }, openNotePage: () => {},
    editing: { preview: null, start: () => {}, newNoteAt: () => { pasted++; } },
    selectBox: () => ({ show: () => {}, hide: () => {} }),
    width: { active: false, edgeAt: () => null, start: () => {}, move: () => {}, end: () => {} },
  } as unknown as GesturesSurface);
  host.open(doc);
  draw();
  const type = mobile ? 'touch' : 'mouse';
  let t = 0;
  const event = (p: Pt, o: { id?: number; ctrl?: boolean } = {}): PointerEvent => ({ pointerId: o.id ?? 1, pointerType: type, button: 0, clientX: p.x, clientY: p.y, ctrlKey: !!o.ctrl, metaKey: false, shiftKey: false, timeStamp: t, target: null, preventDefault() {}, stopPropagation() {} }) as unknown as PointerEvent;
  type Pt = { x: number; y: number };
  const root = (): RawTopic => host.doc!.sheets[0].rootTopic;
  return {
    host, bounds, viewport, gestures, event, told, named, root,
    cursor: () => cursor, fresh: () => pasted,
    /** Hide Done hides these. */
    hide: (...ids: string[]) => { hidden = ids; draw(); },
    focus: (id: string | null) => { focus = id; draw(); },
    kids: (id: string) => (findTopic(root(), id)?.children?.attached ?? []).map((x) => x.id).join(' '),
    round: () => boundariesOf(root()).map((b) => b.ids.join(' ')),
    /** What each summary is about. */
    about: () => roundsOf(root()).filter((b) => b.topic).map((b) => b.ids.join(' ')),
    sum(...ids: string[]): string { host.selectedIds = ids; draw(); bounds.makeSummary(); return host.selected!; },
    /** The first bracket: a point on it near its top, and the handle at an end. */
    bracket: (end: 'from' | 'to' = 'to') => { const f = laid.frames.find((x) => x.sum)!, h = handlesOf(f, boxes).find((x) => x.end === end)!, top = handlesOf(f, boxes)[0]; return { on: viewport.toScreen({ x: top.x, y: top.y + 9 }), end: viewport.toScreen(h) }; },
    make(...ids: string[]): void { host.selectedIds = ids; draw(); bounds.make(); },
    /** The first boundary's only piece in view px, and the handle at an end. */
    piece: () => { const p = laid.frames[0].pieces[0], at = viewport.toScreen(p); return { ...at, r: at.x + p.w, b: at.y + p.h }; },
    handle: (end: string): Pt => { const f = laid.frames[0], p = f.pieces[0]; return viewport.toScreen({ x: p.x + p.w, y: end === 'from' ? p.y : p.y + p.h }); },
    box: (id: string) => { const b = boxes.find((x) => x.id === id)!, at = viewport.toScreen(b); return { ...at, r: at.x + b.w, b: at.y + b.h, cx: at.x + b.w / 2, cy: at.y + b.h / 2 }; },
    tap(p: Pt, ctrl = false): void { t += 1000; gestures.down(event(p, { ctrl })); gestures.up(event(p, { ctrl })); },
    twice(p: Pt): void { t += 1000; for (let i = 0; i < 2; i++) { gestures.down(event(p)); gestures.up(event(p)); t += 100; } },
    slide(from: Pt, to: Pt, drop = true): void {
      t += 1000;
      gestures.down(event(from));
      gestures.move(event({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 })); gestures.move(event(to));
      if (drop) gestures.up(event(to));
    },
  };
}

// Made round the selected Nodes: one for each stretch of neighbours, the first selected and its name typed; one undo step each way.
{
  const v = make();
  v.make('a1', 'a2', 'a4');
  assert.deepEqual(v.round(), ['a1 a2', 'a4']);
  assert.deepEqual([v.bounds.selected?.ids, v.host.selectedIds, v.named.length], [['a1', 'a2'], [], 1], 'the first is the selected one, no Node is, and its name is typed');
  v.host.undo();
  assert.deepEqual(v.round(), [], 'one undo step');
  v.host.redo();
  assert.deepEqual(v.round(), ['a1 a2', 'a4']);
  v.make('a1', 'a2');
  assert.deepEqual([v.round().length, v.bounds.selected?.ids], [2, ['a1', 'a2']], 'they have one already: it is selected, no second one');
  v.make('root');
  assert.deepEqual([v.round().length, v.told.length], [2, 1], 'not round the central Node: it says so');
  v.focus('a1');
  v.make('a1');
  assert.deepEqual([v.round().length, v.told.length], [2, 2], 'nor round the Node looked at alone');
}

// A summary: one for each stretch, the first one's Node selected (and typed), one undo step; made again it is only selected.
{
  const v = make();
  const id = v.sum('a1', 'a2', 'a4');
  assert.deepEqual([v.about(), v.host.selectedIds, findTopic(v.root(), id)?.title, v.bounds.selected], [['a1 a2', 'a4'], [id], 'Summary', null]);
  v.host.undo();
  assert.deepEqual(v.about(), []);
  v.host.redo();
  assert.deepEqual([v.sum('a1', 'a2'), v.about().length], [id, 2]);
  v.sum('root');
  assert.deepEqual([v.about().length, v.told.length], [2, 1], 'not of the central Node');
}

// Its bracket: a press on it selects its Node (it is no handle to carry what it is about); its ends are pulled while that Node
// is selected alone; then the end is where it was let go, and the Node is still selected.
for (const mobile of [false, true]) {
  const v = make(mobile);
  const id = v.sum('a2');
  assert.ok(v.bounds.chosen(), 'its ends are shown');
  v.slide(v.bracket().end, { x: v.bracket().end.x, y: v.box('a4').b });
  assert.deepEqual([v.about(), v.host.selectedIds], [['a2 a3 a4'], [id]]);
  v.slide(v.bracket('from').end, { x: v.bracket('from').end.x, y: v.box('a1').y });
  assert.deepEqual(v.about(), ['a1 a2 a3 a4']);
  v.host.undo();
  v.host.selectedIds = [];
  v.focus(null);
  assert.equal(v.bounds.chosen(), null);
  const was = JSON.stringify(v.root());
  v.tap(v.bracket().on);
  assert.deepEqual([v.host.selectedIds, v.bounds.selected], [[id], null], 'tapped');
  v.host.selectedIds = [];
  v.focus(null);
  v.slide(v.bracket().on, { x: v.box('a1').x + 20, y: v.box('a1').y - 1 });
  assert.equal(JSON.stringify(v.root()), was, 'nothing is carried by it');
  // Another Node with it: two are selected, no ends.
  v.host.selectedIds = ['a1', id];
  assert.equal(v.bounds.chosen(), null);
}

// Dropped in and out, as with a boundary; and on its Node: under it.
{
  const v = make();
  const id = v.sum('a2', 'a3');
  v.slide({ x: v.box('b').cx, y: v.box('b').cy }, { x: v.box('a2').x + 20, y: v.box('a2').b + 2 });
  assert.deepEqual(v.about(), ['a2 b a3'], 'between two of its Nodes');
  v.slide({ x: v.box('b').cx, y: v.box('b').cy }, { x: v.box(id).x + 10, y: v.box(id).cy });
  assert.deepEqual([v.about(), v.kids(id)], [['a2 a3'], 'b'], 'on the summary');
  v.slide({ x: v.box(id).cx, y: v.box(id).cy }, { x: 600, y: 700 });
  assert.deepEqual([v.about(), detachedOf(v.root()).length, v.kids(id)], [[], 1, 'b'], 'the summary itself, to blank: a plain Node');
}

// The keys of the selected one; a Node selected takes them back.
{
  const v = make();
  v.make('a2');
  for (const k of ['a', 'Enter', 'Tab']) assert.equal(v.bounds.keyOn(k), null, k);
  v.bounds.keyOn('F2')!();
  assert.equal(v.named.length, 2);
  v.bounds.keyOn('ArrowUp')!();
  assert.deepEqual([v.host.selectedIds, v.bounds.selected, v.bounds.keyOn('Delete')], [['a2'], null, null], 'an arrow goes in, to its first Node');
  v.host.selectedIds = [];
  assert.equal(v.bounds.selected, null, 'and it does not come back when no Node is selected');
  v.bounds.select(boundariesOf(v.root())[0].key);
  v.bounds.keyOn('Delete')!();
  assert.deepEqual([v.round(), v.kids('a')], [[], 'a1 a2 a3 a4'], 'Delete: the Nodes stay');
  assert.equal(v.bounds.keyOn('Delete'), null);
}

// A mouse: its edge and name are it, its inside is not; Ctrl, Shift and multi-select are about Nodes.
{
  const v = make();
  v.make('a2', 'a3');
  let p = v.piece();
  v.tap({ x: p.x - 60, y: p.b + 200 });
  assert.equal(v.bounds.selected, null, 'a click on empty space');
  assert.equal(v.gestures.blankTapAt, null, 'which only takes the selection away');
  p = v.piece();
  v.tap({ x: p.r - 1, y: (p.y + p.b) / 2 });
  assert.ok(v.bounds.selected, 'its edge');
  v.tap({ x: v.box('a2').cx, y: v.box('a2').cy });
  assert.deepEqual([v.bounds.selected, v.host.selectedIds], [null, ['a2']], 'a Node in it');
  v.tap({ x: p.r - 1, y: (p.y + p.b) / 2 }, true);
  assert.equal(v.bounds.selected, null, 'with Ctrl it is empty space');
  const n = v.named.length;
  v.twice({ x: p.x + 30, y: p.y });
  assert.ok(v.bounds.selected);
  assert.equal(v.named.length, n, 'twice on the edge: selected only');
  v.host.change(() => { boundariesOf(v.root())[0].entry.title = 'Name'; return ''; }, false, true);
  p = v.piece();
  v.twice({ x: p.x + 20, y: p.y + 10 });
  assert.equal(v.named.length, n + 1, 'twice on the name: typed');
  assert.equal(v.fresh(), 0, 'never a new note');
}

// Ends pulled; Escape and a second finger give it back.
for (const mobile of [false, true]) {
  const v = make(mobile);
  v.make('a2', 'a3');
  const to = (id: string) => ({ x: v.handle('to').x, y: v.box(id).b + 2 });
  v.slide(v.handle('to'), to('a4'));
  assert.deepEqual(v.round(), ['a2 a3 a4']);
  v.host.undo();
  assert.deepEqual(v.round(), ['a2 a3'], 'one undo step');
  v.bounds.select(boundariesOf(v.root())[0].key);
  v.slide(v.handle('from'), { x: v.handle('from').x, y: v.box('a4').b + 200 });
  assert.deepEqual(v.round(), ['a3'], 'never past the other end');
  v.slide(v.handle('to'), to('a4'), false);
  assert.ok(v.bounds.pulling);
  if (mobile) v.gestures.down(v.event({ x: 10, y: 10 }, { id: 2 })); else v.gestures.escape();
  assert.deepEqual([v.bounds.pulling, v.round()], [false, ['a3']], 'given up');
}

// Nodes let go inside it are in it, outside it are not, at the same place among the Nodes.
{
  const v = make();
  v.make('a2', 'a3');
  let p = v.piece();
  v.slide({ x: v.box('b').cx, y: v.box('b').cy }, { x: v.box('a2').x + 20, y: p.y + 2 });
  assert.deepEqual([v.kids('a'), v.round()], ['a1 b a2 a3 a4', ['b a2 a3']], 'let go inside, above its first Node');
  p = v.piece();
  v.slide({ x: v.box('b').cx, y: v.box('b').cy }, { x: v.box('a2').x + 20, y: p.y - 2 });
  assert.deepEqual([v.kids('a'), v.round()], ['a1 b a2 a3 a4', ['a2 a3']], 'let go just above it');
  v.slide({ x: v.box('a1').cx, y: v.box('a1').cy }, { x: v.box('a3').x + 20, y: v.box('a3').y - 1 });
  assert.deepEqual(v.round(), ['a2 a1 a3'], 'between two of its Nodes: in it');
  v.host.undo();
  assert.deepEqual([v.kids('a'), v.round()], ['a1 b a2 a3 a4', ['a2 a3']], 'the move and the boundary are one undo step');
}

// Carried by its edge or name: all its Nodes, in their order, and it stays the selected one. Several never land free.
{
  const v = make();
  v.make('a2', 'a3');
  const p = v.piece(), edge = { x: p.x + 40, y: p.b };
  v.slide(edge, { x: v.box('a1').x + 20, y: v.box('a1').y - 1 });
  assert.deepEqual([v.kids('a'), v.round(), v.bounds.selected?.ids, v.host.selectedIds], ['a2 a3 a1 a4', ['a2 a3'], ['a2', 'a3'], []]);
  const q = v.piece();
  v.slide({ x: q.x + 40, y: q.b }, { x: q.x + 500, y: q.b + 300 });
  assert.deepEqual([v.kids('a'), v.root().children?.detached ?? []], ['a2 a3 a1 a4', []], 'let go on empty space: nothing moves');
}

// A finger: a slide over it moves the map; by the name of the selected one it carries; a tap near its edge selects it.
{
  const v = make(true);
  v.make('a2', 'a3');
  v.host.change(() => { boundariesOf(v.root())[0].entry.title = 'Name'; return ''; }, false, true);
  v.bounds.select(null);
  let p = v.piece();
  const pan = v.viewport.pan;
  v.slide({ x: p.x + 20, y: p.y + 10 }, { x: p.x + 20, y: p.y + 60 });
  assert.deepEqual([v.viewport.pan.ty - pan.ty > 30, v.kids('a')], [true, 'a1 a2 a3 a4'], 'not selected: the map moves');
  p = v.piece();
  v.tap({ x: p.r + 10, y: (p.y + p.b) / 2 });
  assert.ok(v.bounds.selected, 'a finger is less exact than a mouse');
  v.slide({ x: p.x + 20, y: p.y + 10 }, { x: v.box('a1').x + 20, y: v.box('a1').y - 1 });
  assert.deepEqual([v.kids('a'), v.round()], ['a2 a3 a1 a4', ['a2 a3']], 'selected: carried by its name');
  v.host.multiMode = true;
  p = v.piece();
  v.bounds.select(null);
  v.tap({ x: p.x + 20, y: p.y + 10 });
  assert.equal(v.bounds.selected, null, 'while Nodes are being picked, a tap on it is no tap on it');
}

// Nodes that Hide Done hides: touching an end, or letting a Node go just outside, changes nothing about them.
{
  const v = make();
  v.make('a1', 'a2', 'a3', 'a4');
  v.hide('a4');
  const h = v.handle('to');
  v.slide(h, { x: h.x, y: h.y + 3 });
  assert.deepEqual(v.round(), ['a1 a2 a3 a4'], 'the end only touched');
  v.slide(h, { x: h.x, y: v.box('a2').b });
  assert.deepEqual(v.round(), ['a1 a2'], 'pulled in: what is past it is out');
  v.host.undo();
  // B let go below it: out of it, after the hidden one; the same upwards.
  v.slide({ x: v.box('b').cx, y: v.box('b').cy }, { x: v.box('a3').x + 20, y: v.piece().b + 3 });
  assert.deepEqual([v.kids('a'), v.round()], ['a1 a2 a3 a4 b', ['a1 a2 a3 a4']]);
  v.slide({ x: v.box('a3').cx, y: v.box('a3').cy }, { x: v.box('a3').x + 20, y: v.piece().b + 3 });
  assert.deepEqual([v.kids('a'), v.round()], ['a1 a2 a4 a3 b', ['a1 a2 a4']], 'its last one in sight can be dragged out');
  v.hide('a1');
  v.slide({ x: v.box('b').cx, y: v.box('b').cy }, { x: v.box('a2').x + 20, y: v.piece().y - 3 });
  assert.deepEqual([v.kids('a'), v.round()], ['b a1 a2 a4 a3', ['a1 a2 a4']], 'above it, before the hidden one');
  // Carried whole: only what is in sight is selected (so nothing pops up while it is dragged), the hidden go along.
  const p = v.piece(), from = { x: p.x + 40, y: p.b };
  v.slide(from, { x: v.box('b').x + 20, y: v.box('b').y - 1 }, false);
  assert.deepEqual(v.host.selectedIds, ['a2', 'a4']);
  v.gestures.up(v.event({ x: v.box('b').x + 20, y: v.box('b').y - 1 }));
  assert.deepEqual([v.kids('a'), v.round()], ['a1 a2 a4 b a3', ['a1 a2 a4']]);
}

// Let go inside it with a hidden Node between it and the next one in sight: in it all the same, and the hidden one is not.
{
  const v = make();
  v.make('a2');
  v.hide('a3');
  v.slide({ x: v.box('b').cx, y: v.box('b').cy }, { x: v.box('a2').x + 20, y: v.piece().b - 1 });
  assert.deepEqual([v.kids('a'), v.round()], ['a1 a2 b a3 a4', ['a2 b']]);
}

// The same with hidden Nodes before it too, and of several let go together all are in it (the rule itself).
{
  const root = node('r', node('x'), node('h1'), node('a'), node('b'), node('h2'), node('y'), node('z'), node('c'));
  const [key] = addBoundaries(root, ['a', 'b'], () => 'f');
  dropInBoundaries(root, root, new Set(['x', 'y', 'z']), new Set([key]), (id) => id.startsWith('h'));
  assert.deepEqual([root.children!.attached!.map((t) => t.id).join(' '), boundariesOf(root)[0].ids.join(' ')], ['h1 x a b y z h2 c', 'x a b y z']);
}

// Another boundary round the last one in sight and the hidden one: in the one it was let go in, whichever is first in the
// file. (Then it is between two Nodes of the other: in that one and in a summary round all of them too.)
for (const order of [['a b', 'b h1'], ['b h1', 'a b']]) {
  const root = node('r', node('a'), node('b'), node('h1'), node('c'), node('x'));
  let n = 0;
  const keys = order.map((ids) => addBoundaries(root, ids.split(' '), () => `f${n++}`)[0]);
  root.summaries = [{ id: 's', range: '(0,2)', topicId: 't' }];
  root.children!.summary = [node('t')];
  const list = root.children!.attached!;
  const settled = movingSpans(root);
  list.splice(3, 0, list.pop()!); // (let go under b: past the hidden one)
  settled(new Set(['x']));
  dropInBoundaries(root, root, new Set(['x']), new Set([keys[order.indexOf('a b')]]), (id) => id === 'h1');
  settleSpans(root);
  const round = Object.fromEntries(boundariesOf(root).map((b) => [b.key, b.ids.join(' ')]));
  assert.deepEqual([list.map((t) => t.id).join(' '), round[keys[order.indexOf('a b')]], round[keys[order.indexOf('b h1')]]], ['a b x h1 c', 'a b x', 'b x h1']);
  assert.deepEqual(spansOf(root).find((x) => x.kind === 'summary')!.ids, ['a', 'b', 'x', 'h1']);
}

// Boundaries from XMind have places, no ids: one beside it keeps its Nodes when the order changes here only; and when
// nothing changes, nothing is written.
for (const last of ['x', 'none']) {
  const root = node('r', node('a'), node('b'), node('h1'), node('h2'), node('x'));
  root.boundaries = [{ id: 'i', range: '(0,1)' }, { id: 'j', range: '(2,3)' }];
  const was = JSON.stringify(root);
  const [i] = boundariesOf(root);
  dropInBoundaries(root, root, new Set([last]), new Set([i.key]), (id) => id.startsWith('h'));
  if (last === 'none') assert.equal(JSON.stringify(root), was);
  else assert.deepEqual([root.children!.attached!.map((t) => t.id).join(' '), ...boundariesOf(root).map((b) => b.ids.join(' '))], ['a b x h1 h2', 'a b x', 'h1 h2']);
}

// Two with the same id in the file: a Node that passes the other's keeps its own.
{
  const own = (id: string): RawTopic => ({ ...node(id), boundaries: [{ id: 'same', range: 'master', title: id }] });
  const root = node('r', node('a'), own('h1'), own('m'), node('c'));
  const [key] = addBoundaries(root, ['a'], () => 'f');
  dropInBoundaries(root, root, new Set(['m']), new Set([key]), (id) => id === 'h1');
  assert.deepEqual(boundariesOf(root).map((b) => `${b.entry.title ?? b.key}: ${b.ids.join(' ')}`).sort(), ['f: a m', 'h1: h1', 'm: m']);
}

// And the only Node of one let go in the other: that one is still known when the first is round nothing for a moment.
{
  const v = make();
  const root = v.root();
  findTopic(root, 'a')!.boundaries = [{ id: 'same', range: '(1,2)' }];
  root.boundaries = [{ id: 'same', range: '(1,1)' }];
  v.focus(null);
  v.slide({ x: v.box('b').cx, y: v.box('b').cy }, { x: v.box('a3').x + 20, y: v.box('a3').b + 1 });
  assert.deepEqual([v.kids('a'), boundariesOf(v.root()).find((b) => b.t.id === 'a')?.ids], ['a1 a2 a3 b a4', ['a2', 'a3', 'b']]);
}

// Any Nodes let go anywhere, with any boundaries and summaries over any and any hidden: what was let go in a boundary is in it, and no
// other Node ever changes boundaries by it.
{
  let seed = 1;
  const below = (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  for (let run = 0; run < 4000; run++) {
    const ids = Array.from({ length: 3 + below(6) }, (_, i) => `n${i}`), hid = new Set(ids.filter(() => below(3) === 0));
    const sight = ids.filter((id) => !hid.has(id));
    if (sight.length < 2) continue;
    const root = node('r', ...ids.map((id) => node(id)));
    const spans = Array.from({ length: 1 + below(3) }, (_, i) => { const from = below(ids.length); return { id: `f${i}`, range: `(${from},${Math.min(ids.length - 1, from + below(4))})` }; });
    // (Some are summaries: they take in and let go by the same rules.)
    const about = spans.filter(() => below(3) === 0);
    root.boundaries = spans.filter((s) => !about.includes(s));
    if (about.length > 0) { root.summaries = about.map((s) => ({ ...s, topicId: `t${s.id}` })); root.children!.summary = about.map((s) => node(`t${s.id}`)); }
    const before = structuredClone(root), was = roundsOf(root), told = JSON.stringify([root, [...hid]]);
    const first = below(sight.length), moved = new Set(sight.slice(first, first + 1 + below(2)));
    const list = root.children!.attached!, rest = list.filter((t) => !moved.has(t.id)), at = below(rest.length + 1);
    const settled = movingSpans(root);
    list.splice(0, list.length, ...rest.slice(0, at), ...list.filter((t) => moved.has(t.id)), ...rest.slice(at));
    settled(moved);
    const seen = (t: RawTopic): boolean => !hid.has(t.id);
    const beside = [rest.slice(0, at).reverse().find(seen), rest.slice(at).find(seen)].map((t) => t?.id);
    const over = roundsOf(root).filter((b) => below(2) === 0 && b.ids.some((id) => beside.includes(id)))[0];
    dropInBoundaries(root, root, moved, new Set(over ? [over.key] : []), (id) => hid.has(id));
    settleSpans(root, before);
    const say = `run ${run}: ${told}, ${[...moved].join(' ')} to ${at}, in ${over?.key}`;
    for (const b of roundsOf(root)) {
      const others = (x: string[]): string[] => x.filter((id) => !moved.has(id)).sort(), had = others(was.find((x) => x.key === b.key)!.ids);
      if (had.length > 0) assert.deepEqual(others(b.ids), had, say);
      if (b.key === over?.key) assert.ok([...moved].every((id) => b.ids.includes(id)), say);
    }
  }
}

// Carried on a phone, its Nodes are selected for a while: that is no multi-select, not after a drop nor when given up.
for (const drop of [true, false]) {
  const v = make(true);
  v.make('a2', 'a3');
  const p = v.piece();
  v.slide({ x: p.x + 20, y: p.y }, { x: v.box('a1').x + 20, y: v.box('a1').y - 1 }, false);
  assert.deepEqual([v.host.selectedIds, v.host.multiMode], [['a2', 'a3'], false], 'while it is carried');
  if (drop) v.gestures.up(v.event({ x: v.box('a1').x + 20, y: v.box('a1').y - 1 })); else v.gestures.escape();
  assert.deepEqual([v.kids('a'), v.host.multiMode, v.bounds.selected?.ids], [drop ? 'a2 a3 a1 a4' : 'a1 a2 a3 a4', false, ['a2', 'a3']]);
}

// A press beside a round handle: the Node there is pressed, not the handle; and an end does not jump to where the press was.
{
  const v = make(true);
  v.make('a1', 'a2');
  const h = v.handle('to'), b = v.box('a3'), on = { x: h.x - 12, y: b.y + 4 };
  assert.ok(Math.hypot(on.x - h.x, on.y - h.y) < 22 && on.x < b.r, 'a finger near both');
  v.tap(on);
  assert.deepEqual([v.host.selectedIds, v.round()], [['a3'], ['a1 a2']], 'the Node is tapped');
  v.bounds.select(boundariesOf(v.root())[0].key);
  v.viewport.jumpTo({ tx: 200, ty: 400, scale: 0.5 });
  const g = v.handle('to'), off = { x: g.x + 10, y: g.y + 15 };
  v.slide(off, { x: off.x, y: off.y + 1 });
  assert.deepEqual(v.round(), ['a1 a2'], 'a press 15 px below the end, moved by 1');
}

console.log('boundaries ok');
