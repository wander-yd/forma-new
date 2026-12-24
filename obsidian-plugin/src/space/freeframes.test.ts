// Free frames worked by hand (src/space/freeframes.ts, docs/design/boundary-summary.md, B4) with the real gestures, the real
// Node drag and the real undo, over a stand-in page: made round things on the space, carried with what is in them, corners
// pulled, things dragged in and out, growing with a note in one undo step, copied, taken away. Run with `npm test`.

import assert from 'node:assert/strict';
import { type Box, layoutTree } from '../layout';
import { entersMultiSelect } from '../selection';
import { boundariesOf } from '../spans';
import { type Area, type FramesLaid, type Pt, frameSpecs, framesIn, handlesOf } from '../treeframes';
import { type RawTopic, type XmindDoc, detachedOf, findTopic } from '../xmind';
import { FRAME_KEY, FREE, encloses, foldedOver, isFreeFrame, savedArea } from '../frame';
import { noteText } from '../note/model';
import { TopicClipboard, copyTopics, paste, pasteFloating, turnIntoNote } from '../paste';
import { placeClear } from '../placement';
import { ViewHost } from '../viewhost';
import type { MapStore } from '../store/mapstore';
import { Boundaries } from './boundaries';
import { FreeFrames } from './freeframes';
import { Gestures, type GesturesSurface } from './gestures';
import { NodeDrag } from './nodedrag';
import { CornerPins } from './pins';
import { Viewport } from './viewport';

const node = (id: string, ...kids: RawTopic[]): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}) });
/** A board (its Nodes are its cards) whose middle is saved at [x], [y]: 100 wide, and 20 for itself and for each card. */
const board = (id: string, x: number, y: number, ...cards: string[]): RawTopic => ({ ...node(id, ...cards.map((c) => node(c))), position: { x, y } });
/** A note box whose middle is saved at [x], [y]; it is 100 wide and 20 for each line. */
const note = (id: string, x: number, y: number): RawTopic => ({ id, title: 'x', formaNote: true, position: { x, y }, width: 100 });

function make(mobile = false) {
  const doc: XmindDoc = { entries: {}, sheets: [{ id: 'sheet', rootTopic: { ...node('root', node('a', node('a1'), node('a2'))), structureClass: 'org.xmind.ui.logic.right' } as RawTopic }] };
  doc.sheets[0].rootTopic.children!.detached = [note('n1', 100, 300), note('n2', 300, 300), { ...node('t', node('t1'), node('t2')), position: { x: 100, y: 500 } }, note('far', 700, 300)];
  const plain = (text: string) => ({ w: 100, h: font * text.split('\n').length, lines: text.split('\n') });
  const el = (): unknown => ({ classList: { add() {} }, style: {}, dataset: {}, appendChild() {}, insertBefore() {}, setAttribute() {}, remove() {}, append() {}, firstChild: null, querySelector: () => null });
  const page = { createElementNS: el };
  Object.assign(globalThis, { document: page, activeDocument: page });
  const world = { appendChild() {}, append() {}, querySelector: () => null, querySelectorAll: () => [], ownerDocument: page } as unknown as SVGGElement;
  const viewport = new Viewport({ size: () => ({ w: 1000, h: 800 }), apply: () => {} });
  viewport.jumpTo({ tx: 100, ty: 100, scale: 1 });
  let font = 20, looking = false;
  const pins = new CornerPins();
  const boards = { right: null, measure: (t: RawTopic) => (t.id.startsWith('kb') ? { w: 100, h: 20 + 20 * (t.children?.attached?.length ?? 0) } : undefined) };
  let boxes: Box[] = [], laid: FramesLaid = { frames: [], reach: new Map() }, focus: string | null = null, hidden: string[] = [], drawn = 0;
  const without = (t: RawTopic): RawTopic => ({ ...t, children: { ...t.children, attached: (t.children?.attached ?? []).filter((x) => !hidden.includes(x.id)).map(without), ...(t.children?.detached ? { detached: detachedOf(t).filter((x) => !hidden.includes(x.id)).map(without) } : {}) } });
  const lay = (root: RawTopic): Box[] => layoutTree(root, () => ({ w: 60, h: 20, lines: ['x'] }), plain, boards, undefined, frameSpecs(root, (s) => s.length * 7, null, null));
  const draw = (): void => {
    drawn++;
    const root = host.doc!.sheets[0].rootTopic, specs = frameSpecs(root, (s) => s.length * 7, bounds.naming, focus);
    boxes = lay(without(root));
    pins.apply(boxes, host.doc!.sheets); // (as the map's draw does)
    for (const b of boxes) { const n = (findTopic(root, b.id)?.children?.attached as RawTopic[] | undefined ?? []).filter((k) => hidden.includes(k.id)).length; if (n > 0 && !looking) b.hiddenHere = n; }
    const all = boxes, away = free.hidden(root);
    boxes = boxes.filter((b) => !away.has(b.id));
    const tree = framesIn(specs, boxes, true);
    laid = { frames: [...free.lay(without(root), { boxes: all, reach: framesIn(specs, all, true).reach }, bounds.naming), ...tree.frames], reach: tree.reach };
    const ids = new Set(boxes.map((b) => b.id));
    host.selectedIds = host.selectedIds.filter((id) => ids.has(id) || free.is(id));
    host.selectedIds = free.behind(host.selectedIds); // (as the map's draw does)
    if (mobile && entersMultiSelect(host.selectedIds.length, host.multiMode)) host.multiMode = true; // (as the map's draw does)
    bounds.chosen();
    free.drawn();
  };
  const host: ViewHost = new ViewHost({
    cancelReveal: () => {}, render: () => draw(), save: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: plain, notice: () => {},
    drawnPlaces: () => free.seen(), settled: (edited) => free.settle(edited), unpin: (id) => { pins.drop(id); }, withContents: (ids) => free.withContents(ids),
    placeCopies: (made, ids) => placeClear(host.doc!.sheets[0], [made], () => lay(host.doc!.sheets[0].rootTopic), undefined, { apart: free.others(ids) }),
  });
  const free = new FreeFrames({
    host, boxes: () => boxes, widthOf: (s) => s.length * 7, leaveOut: (ids) => ids, looking: () => looking, unpin: (id) => pins.drop(id),
    drawn: () => ({ boxes, reach: framesIn(frameSpecs(host.doc!.sheets[0].rootTopic, () => 0, null, null), boxes, true).reach }),
    everything: (root) => { const all = lay(root); return { boxes: all, reach: framesIn(frameSpecs(root, () => 0, null, null), all, true).reach }; },
  });
  let cursor = '';
  const notices: string[] = [];
  const bounds = new Boundaries({
    host, free, viewport, container: {} as HTMLElement, world: () => world, boxes: () => boxes, laid: () => laid, colourOf: () => null, lookedAt: () => focus,
    render: () => draw(), updateChrome: () => {}, cursor: (c) => { cursor = c; }, revealSoon: () => {}, notice: (text) => { notices.push(text); },
  });
  const named: string[] = [];
  bounds.rename = () => { if (bounds.selected) named.push(bounds.selected.key); }; // (the text box needs a page)
  const lift = new NodeDrag({
    host, viewport, boxes: () => boxes, world: () => world, viewRect: () => ({ left: 0, top: 0 }), render: () => draw(), updateChrome: () => {}, boundaries: bounds, freeFrames: free, reach: () => laid.reach,
    objects: { alone: () => false, landsFree: () => false, canBeChild: () => false, dropAt: () => undefined, endDrop: () => {}, dropIn: () => {}, pictureDropAt: () => undefined, pictureDropIn: () => {} }, unpin: (id) => { pins.drop(id); }, keepCorner: () => {},
  });
  let holds: (() => void)[] = [];
  const fresh: Pt[] = [];
  const gestures = new Gestures({
    host, viewport, lift, boundaries: bounds, framesIn: (a: Area) => free.within(a), mobile: () => mobile, now: () => 0, boxes: () => boxes,
    timers: { setTimeout: (f: () => void) => { holds.push(f); return holds.length; }, clearTimeout: () => { holds = []; }, requestAnimationFrame: () => 0, cancelAnimationFrame: () => {} },
    viewRect: () => ({ left: 0, top: 0, width: 1000, height: 800 }), viewHeight: () => 800, capture: () => {}, cursor: (c: string) => { cursor = c; },
    render: () => draw(), updateChrome: () => {}, revealSoon: () => {}, menuBusy: () => false, showMenu: () => {}, toggleFold: () => {}, openLink: () => {}, play: () => {},
    targets: { typing: () => false, textBox: () => false, inObject: () => false, link: () => null, play: () => null },
    notePage: { isOpen: false, id: null }, openNotePage: () => {},
    editing: { preview: null, start: () => {}, newNoteAt: (p: Pt) => { fresh.push(p); } },
    selectBox: () => ({ show: () => {}, hide: () => {} }),
    width: { active: false, edgeAt: () => null, start: () => {}, move: () => {}, end: () => {} },
  } as unknown as GesturesSurface);
  host.open(doc);
  draw();
  const type = mobile ? 'touch' : 'mouse';
  let t = 0;
  const event = (p: Pt, o: { ctrl?: boolean } = {}): PointerEvent => ({ pointerId: 1, pointerType: type, button: 0, clientX: p.x, clientY: p.y, ctrlKey: !!o.ctrl, metaKey: false, shiftKey: false, timeStamp: t, target: null, preventDefault() {}, stopPropagation() {} }) as unknown as PointerEvent;
  const root = (): RawTopic => host.doc!.sheets[0].rootTopic;
  const text = (): string => JSON.stringify(root());
  return {
    host, bounds, free, viewport, notices, fresh, named, root, text,
    cursor: () => cursor, draws: () => drawn,
    hide: (...ids: string[]) => { hidden = ids; draw(); },
    /** One branch looked at alone: [ids] are out of sight. */
    look: (...ids: string[]) => { hidden = ids; looking = true; draw(); },
    /** Another font, or a picture that came in: every note is [h] for each line from now on. */
    font: (h: number) => { font = h; draw(); },
    draw,
    floating: () => detachedOf(root()).map((x) => x.id),
    /** Is Node [id] drawn? */
    seen: (id: string): boolean => boxes.some((b) => b.id === id),
    /** Frame [id] as drawn. */
    drawnFrame: (id: string) => laid.frames.find((f) => f.key === id)!,
    make(...ids: string[]): string { host.selectedIds = ids; draw(); bounds.make(); return host.selected!; },
    /** What is in frame [id], by name. */
    inside: (id: string) => [...new Set(free.withContents([id]))].filter((x) => x !== id).sort().join(' '),
    saved: (id: string) => savedArea(findTopic(root(), id)!),
    pos: (id: string) => ({ ...(findTopic(root(), id)!.position as Pt) }),
    /** Where frame [id] is in the view: its corners, and a point on its top line right of the name. */
    on: (id: string) => { const a = free.area(id)!, p = viewport.toScreen(a); return { ...p, r: p.x + a.w, b: p.y + a.h, line: { x: p.x + a.w - 40, y: p.y } }; },
    corner: (id: string, c: string): Pt => viewport.toScreen(handlesOf(laid.frames.find((f) => f.key === id)!, boxes).find((h) => h.corner === c)!),
    box: (id: string) => { const b = boxes.find((x) => x.id === id)!, at = viewport.toScreen(b); return { ...at, r: at.x + b.w, b: at.y + b.h, w: b.w, h: b.h, cx: at.x + b.w / 2, cy: at.y + b.h / 2, c: { x: at.x + b.w / 2, y: at.y + b.h / 2 } }; },
    tap(p: Pt, ctrl = false): void { t += 1000; gestures.down(event(p, { ctrl })); gestures.up(event(p, { ctrl })); },
    twice(p: Pt): void { t += 1000; for (let i = 0; i < 2; i++) { gestures.down(event(p)); gestures.up(event(p)); t += 100; } },
    slide(from: Pt, to: Pt, drop = true): void {
      t += 1000;
      gestures.down(event(from));
      gestures.move(event({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 })); gestures.move(event(to));
      if (drop) gestures.up(event(to));
    },
    /** Note [id] carried by its grip until its grip is at [to]. */
    grip(id: string, to: Pt): void { host.selected = id; draw(); const b = this.box(id); this.slide({ x: b.cx, y: b.y - 4 }, to); },
    /** A finger held on [from], then slid to [to]. */
    lift(from: Pt, to: Pt): void { t += 1000; gestures.down(event(from)); for (const f of holds.splice(0)) f(); gestures.move(event({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 })); gestures.move(event(to)); gestures.up(event(to)); },
    escape: () => gestures.escape(),
    store: () => (host as unknown as { store: MapStore }).store,
    /** Board [id] shifted on screen by [dy], as when it got another height and kept its corner. */
    pin(id: string, dy: number): void { const b = boxes.find((x) => x.id === id)!; pins.hold(boxes, id, b.x, b.y + dy); draw(); },
    /** The file opened again: nothing is shifted. */
    reopen(...left: string[]): void { pins.clear(); free.reset(); hidden = left; looking = false; draw(); },
  };
}

// Made round what is selected, a tree with its branches among them: selected, its name typed, one undo step each way. Made again: the same one.
{
  const v = make(), was = v.text();
  const f = v.make('n1', 'n2', 't');
  assert.deepEqual([v.host.selectedIds, v.named, v.bounds.selected?.free], [[f], [f], true]);
  assert.equal(v.inside(f), 'n1 n2 t');
  const a = v.on(f);
  assert.ok(a.x < v.box('n1').x && a.y < v.box('n1').y && a.r > v.box('t2').r && a.b > v.box('t2').b, 'all of them, the tree with its branches, are in it');
  assert.equal(v.make('n1', 'n2', 't'), f, 'the same things again: that frame is selected');
  assert.equal(v.floating().length, 5);
  v.host.undo();
  assert.equal(v.text(), was, 'one undo step, and nothing of it stays');
  v.host.redo();
  assert.equal(v.inside(f), 'n1 n2 t');
}

// Nodes of a tree selected with them get a boundary of their own, in the same step.
{
  const v = make();
  const f = v.make('n1', 'a1');
  assert.deepEqual([v.inside(f), boundariesOf(v.root()).map((b) => b.ids.join(' '))], ['n1', ['a1']]);
  v.host.undo();
  assert.deepEqual([v.floating().length, boundariesOf(v.root()).length], [4, 0]);
}

// Its line drags it with everything in it, as one step; blank inside it is blank: a mouse draws a box there, a double click makes a note.
{
  const v = make();
  const f = v.make('n1', 'n2', 't'), was = v.text(), before = { f: v.saved(f), n1: v.pos('n1'), t: v.pos('t'), far: v.pos('far') };
  v.host.selected = null;
  v.slide(v.on(f).line, { x: v.on(f).line.x + 40, y: v.on(f).line.y + 60 });
  assert.deepEqual([v.saved(f).x - before.f.x, v.saved(f).y - before.f.y, v.saved(f).w, v.pos('far')], [40, 60, before.f.w, before.far]);
  for (const id of ['n1', 't'] as const) assert.deepEqual(v.pos(id), { x: before[id].x + 40, y: before[id].y + 60 }, id);
  assert.equal(v.inside(f), 'n1 n2 t');
  v.host.undo();
  assert.equal(v.text(), was, 'one undo step');
  const blank = { x: v.box('n1').r + 20, y: v.box('n1').cy };
  v.host.selected = null;
  v.slide(blank, { x: v.box('n2').r + 5, y: v.box('n2').b + 5 });
  assert.deepEqual([v.host.selectedIds, v.text()], [['n2'], was], 'a box drawn inside the frame takes the note, not the frame, and moves nothing');
  v.twice(blank);
  assert.equal(v.fresh.length, 1, 'a double click makes a note there');
  // A box round all of the frame takes the frame too.
  v.host.selected = null;
  v.slide({ x: v.on(f).x - 20, y: v.on(f).y - 20 }, { x: v.on(f).r + 20, y: v.on(f).b + 20 });
  assert.ok(v.host.selectedIds.includes(f) && v.host.selectedIds.includes('n1'));
  // Escape in the middle of a drag: nothing moved.
  v.host.selected = null;
  v.slide(v.on(f).line, { x: 700, y: 700 }, false);
  v.escape();
  assert.equal(v.text(), was);
}

// A press on a corner that slips a little, with a mouse or a finger, is no pull: nothing is saved, and what was undone can still be redone.
for (const mobile of [false, true]) {
  const v = make(mobile), f = v.make('n1');
  v.host.change(() => { findTopic(v.root(), 'n2')!.title = 'y'; return 'n2'; });
  v.host.undo();
  v.bounds.select(f);
  const was = v.saved(f), at = v.corner(f, 'se');
  v.slide(at, { x: at.x + 2, y: at.y + 1 });
  v.host.redo();
  assert.deepEqual([v.saved(f), findTopic(v.root(), 'n2')!.title], [was, 'y']);
}

// A picture that came in late made its note larger than its frame is saved: a copy is as large as the frame is seen, and undo and
// redo of a move leave in the frame what was in it.
{
  const v = make(), f = v.make('n1');
  v.font(150);
  assert.equal(v.inside(f), 'n1');
  const seen = v.on(f), saved = v.saved(f);
  v.slide(seen.line, { x: seen.line.x + 40, y: seen.line.y - 40 });
  v.host.undo();
  assert.deepEqual([v.inside(f), v.on(f), v.saved(f)], ['n1', seen, saved]);
  v.host.redo();
  assert.equal(v.inside(f), 'n1');
  v.host.undo();
  // (A pull is taken back as before: what it took in is out.)
  v.slide(v.corner(f, 'se'), { x: v.box('n2').r + 30, y: v.box('n2').b + 30 });
  assert.equal(v.inside(f), 'n1 n2');
  v.host.undo();
  assert.equal(v.inside(f), 'n1');
  v.host.selected = f;
  v.host.duplicateSelected();
  const copy = v.host.selected!;
  const clip = copyTopics(v.host.doc!.sheets[0], v.host.withContents([f]), v.host.drawnPlaces()), framed = savedArea(clip.topics.find(isFreeFrame)!);
  assert.deepEqual([framed.w, framed.h], [seen.r - seen.x, seen.b - seen.y], 'copied and cut as large too');
  assert.ok(copy !== f && v.inside(copy).split(' ').length === 1 && v.inside(copy) !== '' && v.inside(f) === 'n1', JSON.stringify([v.inside(copy), v.inside(f)]));
}

// The same in another tab of the file: undone in one, what is in the frame is the same in both.
{
  const v = make(), w = make(), f = v.make('n1');
  w.free.reset(); // (another file)
  w.host.attach(v.store());
  w.draw();
  v.font(150);
  w.font(150);
  assert.deepEqual([v.inside(f), w.inside(f)], ['n1', 'n1']);
  v.grip('n1', { x: 900, y: 700 });
  assert.deepEqual([v.inside(f), w.inside(f)], ['', '']);
  v.host.undo();
  assert.deepEqual([v.inside(f), w.inside(f)], ['n1', 'n1']);
}

// Asked again for a tree that is looked at alone: the frame round it is there, out of sight; no second one.
{
  const v = make(), f = v.make('t');
  v.look('n1', 'n2', 'far', f);
  const before = v.text(), said = v.notices.length;
  v.host.selectedIds = ['t'];
  v.bounds.make();
  assert.deepEqual([v.text() === before, v.notices.length], [true, said + 1]);
  assert.deepEqual(v.host.selectedIds, ['t']);
}

// Round a note that is in a frame and something outside it: the frame it is in goes along, so all that was selected is in the new one. Asked again, it is that one.
{
  const v = make(), f = v.make('n1', 'n2', 'far'), g = v.make('n1', 't');
  assert.ok(g !== f && ['n1', 't', f].every((x) => v.inside(g).split(' ').includes(x)), v.inside(g));
  assert.equal(v.make('n1', 't'), g);
  assert.equal(v.inside(f), 'far n1 n2');
}

// Its corners: covering a thing takes it in, letting it go leaves it where it is. The least size holds; one undo step.
{
  const v = make();
  const f = v.make('n1'), n2 = v.pos('n2');
  assert.equal(v.inside(f), 'n1');
  v.slide(v.corner(f, 'se'), { x: v.box('n2').r + 30, y: v.box('n2').b + 30 });
  assert.deepEqual([v.inside(f), v.pos('n2'), v.host.selectedIds], ['n1 n2', n2, [f]]);
  v.slide(v.corner(f, 'se'), { x: v.box('n1').r + 10, y: v.box('n1').b + 10 });
  assert.equal(v.inside(f), 'n1');
  v.slide(v.corner(f, 'nw'), { x: v.on(f).r + 200, y: v.on(f).b + 200 });
  assert.deepEqual([v.saved(f).w >= 80, v.saved(f).h >= 60], [true, true]);
  const undone = (): string => { v.host.undo(); return v.inside(f); };
  while (v.saved(f).w < 300) undone();
  assert.equal(v.inside(f), 'n1 n2', 'each pull is one undo step');
  assert.equal(undone(), 'n1');
}

// Things dragged in and out by themselves; the frame stays.
{
  const v = make();
  const f = v.make('n1', 'n2', 't'), at = v.saved(f);
  v.grip('far', { x: v.box('n2').cx, y: v.box('n2').cy + 90 });
  assert.equal(v.inside(f), 'far n1 n2 t');
  v.grip('n1', { x: 800, y: 700 });
  assert.equal(v.inside(f), 'far n2 t');
  assert.deepEqual(v.saved(f).x, at.x);
  // Both undo as they were done.
  v.host.undo(); v.host.undo();
  assert.deepEqual([v.inside(f), v.saved(f)], ['n1 n2 t', at]);
}

// A note in it that gets longer: the frame grows in the same undo step, and does not shrink when the note does.
{
  const v = make();
  const f = v.make('far'), was = v.text(), h = v.saved(f).h;
  const type = (lines: number): void => { v.host.change(() => { findTopic(v.root(), 'far')!.title = Array(lines).fill('x').join('\n'); return 'far'; }); };
  type(20);
  assert.ok(v.saved(f).h > h + 300, `saved as it is drawn (${v.saved(f).h})`);
  assert.deepEqual(v.free.area(f), v.saved(f));
  const large = v.saved(f);
  type(1);
  assert.deepEqual([v.saved(f), v.inside(f)], [large, 'far']);
  v.host.undo(); v.host.undo();
  assert.equal(v.text(), was, 'the note and its frame go back together');
  v.host.redo();
  assert.deepEqual(v.saved(f), large);
}

// A frame in a frame: the large one carries the small one; a thing belongs to the small one.
{
  const v = make();
  const small = v.make('n1'), large = v.make(small, 'n2');
  assert.notEqual(small, large);
  assert.deepEqual([v.inside(small), v.inside(large)], ['n1', ['n1', 'n2', small].sort().join(' ')]);
  const s = v.saved(small), n1 = v.pos('n1');
  v.slide(v.on(large).line, { x: v.on(large).line.x, y: v.on(large).line.y + 50 });
  assert.deepEqual([v.saved(small).y - s.y, v.pos('n1').y - n1.y], [50, 50]);
  v.host.selected = small;
  v.draw();
  v.slide(v.on(small).line, { x: 500, y: 650 });
  assert.equal(v.inside(large), 'n2', 'the small one carried out of it takes its note along');
  assert.equal(v.inside(small), 'n1');
}

// What Hide Done hides in a frame goes with it when it is carried and copied; the frame stays as large.
{
  const v = make();
  const f = v.make('n1', 'n2'), at = v.saved(f), n1 = v.pos('n1');
  v.hide('n1');
  assert.deepEqual([v.saved(f), v.inside(f)], [at, 'n1 n2']);
  v.slide(v.on(f).line, { x: v.on(f).line.x + 30, y: v.on(f).line.y });
  assert.deepEqual(v.pos('n1'), { x: n1.x + 30, y: n1.y });
}

// Only the edit that made something larger saves the frame larger: not one made after another font, a picture that came in, or
// a look that hid the frame, or what is in it, and showed it again.
{
  const v = make();
  const f = v.make('n1', 'n2'), at = v.saved(f);
  v.font(80);
  assert.ok(v.free.area(f)!.h > at.h, 'drawn larger');
  v.host.change(() => { findTopic(v.root(), 'far')!.title = 'y'; return 'far'; });
  assert.deepEqual(v.saved(f), at, 'an edit elsewhere leaves it as saved');
  v.hide(f, 'n1', 'n2');
  v.hide();
  v.host.change(() => { findTopic(v.root(), 'far')!.title = 'z'; return 'far'; });
  assert.deepEqual(v.saved(f), at, 'also after it was out of sight');
  v.hide('n1', 'n2');
  v.hide();
  v.host.change(() => { findTopic(v.root(), 'a')!.title = 'z'; return 'a'; });
  assert.deepEqual(v.saved(f), at, 'or what is in it was');
  v.host.change(() => { findTopic(v.root(), 'n1')!.title = 'x\nx'; return 'n1'; });
  assert.ok(v.saved(f).h > at.h && v.saved(f).h === v.free.area(f)!.h, 'the edit of a note in it saves it as it is drawn');
}

// Typed in, a note grows while the file is as it was; the edit that ends the typing saves the frame. In a frame in a frame both.
{
  const v = make();
  const f = v.make('n1', 'n2'), outer = v.make(f, 't'), inAt = v.saved(f), outAt = v.saved(outer);
  const n1 = findTopic(v.root(), 'n1')!, was = { title: n1.title, position: n1.position }, long = Array(18).fill('x').join('\n');
  Object.assign(n1, { title: long, position: { x: 100, y: 300 + 170 } }); // (typed: drawn with its corner where it was, before it is in the file)
  v.draw();
  const typed = [v.free.area(f), v.free.area(outer)];
  Object.assign(n1, was);
  v.host.change(() => { n1.title = long; return 'n1'; });
  assert.deepEqual([v.free.area(f), v.free.area(outer)], typed, 'as they were while it was typed');
  assert.ok(v.saved(f).h > inAt.h && v.saved(outer).h > outAt.h, `both are saved larger: ${JSON.stringify([v.saved(f), v.saved(outer)])}`);
  assert.deepEqual([v.free.area(f), v.free.area(outer)], [v.saved(f), v.saved(outer)]);
}

// A tree looked at alone (its frame is out of sight) that grows a lot is still in its frame when everything is back, in the same undo step.
{
  const v = make();
  const f = v.make('t'), at = v.saved(f);
  v.hide(f, 'n1', 'n2', 'far');
  v.host.change(() => { findTopic(v.root(), 'far')!.title = 'y'; return 't'; });
  assert.deepEqual(v.saved(f), at, 'an edit elsewhere leaves it');
  v.host.change(() => { (findTopic(v.root(), 't')!.children!.attached as RawTopic[]).push(...Array.from({ length: 20 }, (_, i) => node(`x${i}`))); return 't'; });
  const grown = v.saved(f);
  assert.ok(grown.h > at.h * 2, 'it is saved round the tree');
  v.hide();
  assert.deepEqual([v.inside(f), v.free.area(f)], ['n1 t', grown], 'the tree is in it (and the note it grew over)');
  v.host.undo();
  assert.deepEqual(v.saved(f), at);
}

// The first frame of a file is as large as what is seen, not as what Hide Done hides.
{
  const v = make();
  v.hide('t2');
  const f = v.make('t'), at = v.saved(f);
  assert.ok(at.y + at.h < v.box('t1').b + 40, JSON.stringify([at, v.box('t1')]));
  v.host.undo();
  const first = v.make('n1');
  const second = v.make('t');
  assert.ok(first !== second);
  assert.deepEqual(v.saved(second), at, 'as one made when there is a frame already');
}

// Selected with others, a frame is never the one the buttons and keys are for, however it was selected.
{
  const v = make();
  const f = v.make('n1'), up = v.on(f);
  v.host.selected = null;
  v.draw();
  v.slide({ x: up.x - 10, y: up.y - 10 }, { x: up.r + 10, y: up.b + 10 });
  assert.deepEqual([[...v.host.selectedIds].sort(), v.host.selected], [[f, 'n1'].sort(), 'n1'], 'a selection box');
  v.host.selected = 'n2';
  v.draw();
  v.tap(v.on(f).line, true);
  assert.deepEqual(v.host.selectedIds, [f, 'n2'], 'Ctrl and a click');
}

// A Node of a tree pressed while a frame is selected too is moved as ever; the frame stays. Pressed on what is in the frame, the frame goes.
{
  const v = make();
  const f = v.make('n1', 'n2'), at = v.saved(f);
  v.host.selectedIds = ['a1', f];
  v.draw();
  v.slide(v.box('a1').c, { x: v.box('t1').cx, y: v.box('t1').cy });
  assert.deepEqual([v.saved(f), (findTopic(v.root(), 'a')!.children!.attached as RawTopic[]).map((t) => t.id)], [at, ['a2']], 'a1 went, the frame did not');
  assert.ok(findTopic(findTopic(v.root(), 't')!, 'a1'));
}

// Duplicated over something else, the copy goes below that: what was there is not in it.
{
  const v = make();
  const f = v.make('n1'), under = note('u', 100, 0);
  v.host.change(() => { under.position = { x: 100, y: v.saved(f).y + v.saved(f).h + 40 }; (v.root().children!.detached as RawTopic[]).push(under); return 'u'; });
  v.host.selected = f;
  v.draw();
  v.host.duplicateSelected();
  const copy = v.host.selected!;
  assert.equal(v.inside(copy).split(' ').length, 1);
  assert.ok(!v.inside(copy).split(' ').includes('u') && v.saved(copy).y > v.box('u').y - 100);
}

// A Node of a tree copied with a frame has no place on the space: it is pasted below the frame, near where the paste is.
{
  const v = make();
  const f = v.make('n1', 'n2');
  const clip = copyTopics(v.host.doc!.sheets[0], v.host.withContents([f, 'a', 't']));
  let made: string[] = [];
  v.host.change(() => { made = pasteFloating(v.host.doc!.sheets[0], clip, { x: 5000, y: 5000 }); return made[0]; });
  const at = (title: string) => made.map((id) => findTopic(v.root(), id)!).find((t) => t.title === title)!.position as Pt, bottom = 5000 + v.saved(f).h;
  assert.ok(Math.abs(at('a').x - 5000) < 200 && at('a').y > bottom && at('a').y < bottom + 200, JSON.stringify(at('a')));
  assert.deepEqual({ x: at('t').x - 5000, y: at('t').y - 5000 }, { x: v.pos('t').x - v.saved(f).x, y: v.pos('t').y - v.saved(f).y }, 'what stands on the space keeps its place beside the frame');
}

// A copy pasted past the central Node: a tree in it keeps its side, so it is in the copy as it was in the frame.
{
  const v = make();
  const f = v.make('n1', 't'), dx = v.box('t1').x - v.box('t').x;
  const clip = copyTopics(v.host.doc!.sheets[0], v.host.withContents([f]));
  let made: string[] = [];
  v.host.change(() => { made = pasteFloating(v.host.doc!.sheets[0], clip, { x: -900, y: 1000 }); return made[0]; });
  assert.equal(v.inside(made[0]).split(' ').length, 2);
  const tree = made.map((id) => findTopic(v.root(), id)!).find((t) => t.title === 't')!;
  assert.equal(v.box((tree.children!.attached as RawTopic[])[0].id).x - v.box(tree.id).x, dx, 'its Nodes are on the side they were on');
  assert.equal(findTopic(v.root(), 't')!.growSide, undefined, 'the first tree is as it was');
}

// On a page a tree can be drawn away from its stored place: it is copied from where it is seen, as the frame round it is.
{
  const v = make();
  const f = v.make('n1', 't');
  const seen = (t: RawTopic) => (t.id === 't' ? { x: 130, y: 540 } : null);
  const clip = copyTopics(v.host.doc!.sheets[0], v.host.withContents([f]), seen);
  assert.deepEqual(clip.topics.find((t) => t.id === 't')!.position, { x: 130, y: 540 });
  assert.deepEqual(copyTopics(v.host.doc!.sheets[0], ['t'], seen).topics[0].position, v.pos('t'), 'without a frame nothing changes');
}

// Delete takes the frame only. Copied, cut and duplicated it goes with what is in it, and the copies are in the copy.
{
  const v = make();
  const f = v.make('n1', 'n2'), was = v.text(), n1 = v.pos('n1');
  v.host.duplicateSelected();
  const copy = v.host.selected!;
  assert.ok(copy !== f && v.free.is(copy));
  assert.equal(v.inside(copy).split(' ').length, 2);
  assert.deepEqual([v.inside(f), v.saved(copy).y >= v.saved(f).y + v.saved(f).h], ['n1 n2', true], 'below the first, not in it');
  v.host.undo();
  assert.equal(v.text(), was);
  const clip = copyTopics(v.host.doc!.sheets[0], v.host.withContents([f]));
  assert.equal(clip.topics.length, 3);
  let made: string[] = [];
  v.host.change(() => { made = pasteFloating(v.host.doc!.sheets[0], clip, { x: 0, y: 1000 }); return made[0]; });
  assert.ok(v.free.is(made[0]), 'the frame is the first of what was pasted');
  assert.deepEqual([v.inside(made[0]).split(' ').length, v.saved(made[0]).x, v.saved(made[0]).w], [2, 0, v.saved(f).w]);
  v.host.undo();
  // Into a Node goes what is in it, never the frame.
  v.host.change(() => { paste(v.host.doc!.sheets[0], ['a'], copyTopics(v.host.doc!.sheets[0], v.host.withContents([f]))); return 'a'; });
  assert.deepEqual((findTopic(v.root(), 'a')!.children!.attached as RawTopic[]).map((t) => FRAME_KEY in t), [false, false, false, false]);
  v.host.undo();
  v.host.selected = f;
  v.host.deleteSelected();
  assert.deepEqual([v.floating(), v.pos('n1')], [['n1', 'n2', 't', 'far'], n1]);
  v.host.undo();
  assert.equal(v.text(), was);
}

// A phone: a tap on the line selects it (also unnamed); a finger that slides inside pans; the selected one is carried by its line.
{
  const v = make(true);
  const f = v.make('n1', 'n2'), was = v.text();
  v.host.multiMode = false;
  v.host.selected = null;
  v.draw();
  v.tap({ x: v.on(f).line.x, y: v.on(f).y - 8 });
  assert.deepEqual(v.host.selectedIds, [f], 'a finger near the line picks it');
  const pan = v.viewport.pan.tx, blank = { x: v.box('n1').r + 40, y: v.box('n1').cy };
  v.host.selected = null;
  v.draw();
  v.slide(blank, { x: blank.x + 80, y: blank.y });
  assert.deepEqual([Math.round(v.viewport.pan.tx - pan), v.text()], [80, was], 'inside is blank: the map moves');
  v.tap(v.on(f).line);
  const x = v.saved(f).x;
  v.slide(v.on(f).line, { x: v.on(f).line.x + 50, y: v.on(f).line.y });
  assert.deepEqual([v.saved(f).x - x, v.inside(f)], [50, 'n1 n2'], 'selected, its line carries it');
}

// A board is kept by its middle: one in a frame that gets a card keeps its top, in the file too, and the frame grows below only.
{
  const v = make();
  v.host.change(() => { detachedOf(v.root()).push(board('kb', 1000, 300, 'c1')); return 'kb'; });
  const f = v.make('kb'), was = v.text(), a = v.saved(f), top = v.box('kb').y;
  v.host.change(() => { for (const c of ['c2', 'c3']) (findTopic(v.root(), 'kb')!.children!.attached as RawTopic[]).push(node(c)); return 'kb'; });
  const b = v.saved(f);
  assert.deepEqual([v.box('kb').y - top, v.pos('kb'), b.y - a.y, b.h - a.h], [0, { x: 1000, y: 320 }, 0, 40]);
  v.host.undo();
  assert.equal(v.text(), was, 'one undo step');
}

// One that stands close above a note is moved clear of it by the layout: its saved place is left alone, so it stays above it.
{
  const v = make();
  v.host.change(() => { detachedOf(v.root()).push(board('kb', 1000, 300, 'c1', 'c2'), note('close', 940, 325)); return 'kb'; });
  const f = v.make('kb', 'close');
  for (const c of ['c3', 'c4', 'c5']) {
    v.host.change(() => { (findTopic(v.root(), 'kb')!.children!.attached as RawTopic[]).push(node(c)); return 'kb'; });
    assert.deepEqual([v.box('kb').b <= v.box('close').y, v.inside(f)], [true, 'close kb'], c);
  }
}

// A board shifted on screen (its corner was held) is copied with its frame from where it is seen.
{
  const v = make();
  v.host.change(() => { detachedOf(v.root()).push(board('kb', 1000, 300, 'c1')); return 'kb'; });
  const f = v.make('kb'), shift = v.free.seen();
  const clip = copyTopics(v.host.doc!.sheets[0], v.host.withContents([f]), (t) => { const p = shift(t); return p && t.id === 'kb' ? { x: p.x, y: p.y + 30 } : p; });
  assert.deepEqual(clip.topics.find((t) => t.id === 'kb')!.position, { x: 1000, y: 330 });
  assert.deepEqual(clip.topics.find((t) => t.id === f)!.position, findTopic(v.root(), f)!.position, 'the frame has its own place');
}

// A frame made round a board that is shifted on screen, or pulled over it: the board is where it was seen when the file is opened again.
{
  const v = make();
  v.host.change(() => { detachedOf(v.root()).push(board('kb', 1000, 300, 'c1')); return 'kb'; });
  v.pin('kb', 60);
  const seen = v.box('kb').y, f = v.make('kb');
  assert.deepEqual([v.pos('kb'), v.box('kb').y], [{ x: 1000, y: 360 }, seen]);
  v.reopen();
  assert.deepEqual([v.box('kb').y, v.inside(f), v.free.area(f)], [seen, 'kb', v.saved(f)]);
  v.host.undo();
  assert.deepEqual(v.pos('kb'), { x: 1000, y: 300 }, 'the same undo step');
}

// A shifted board dragged into a frame: the frame grows round where it is let go, not round where the shift would put it.
{
  const v = make();
  v.host.change(() => { detachedOf(v.root()).push(board('kb', 900, 600, 'c1')); return 'kb'; });
  const f = v.make('n1', 'n2', 't'), a = v.saved(f);
  v.pin('kb', 20);
  v.host.selected = null;
  v.draw();
  const from = v.box('kb').c, to = { x: v.box('n2').cx, y: v.on(f).b - 36 };
  v.slide(from, to);
  assert.equal(v.inside(f), 'kb n1 n2 t');
  assert.ok(Math.abs(v.box('kb').cy - to.y) < 2);
  assert.deepEqual(v.saved(f), a, 'the board has room in it: it is as large as it was');
}

// A copy of a frame does not come down on another frame, an empty one either: neither would stay as it was.
{
  const v = make();
  const f = v.make('n1', 'n2'), other = v.make('t'), a = v.saved(f);
  v.host.change(() => { Object.assign(findTopic(v.root(), other)!, { position: { x: a.x + 40, y: a.y + a.h + 40 }, formaFrame: { width: 60, height: 30 } }); findTopic(v.root(), 't')!.position = { x: 2000, y: 500 }; return other; });
  assert.equal(v.inside(other), '');
  v.host.selected = f;
  v.host.duplicateSelected();
  const copy = v.host.selected!;
  assert.deepEqual([v.inside(copy).split(' ').length, v.inside(other), v.inside(f)], [2, '', 'n1 n2']);
}

// Edited in no view (a Sprint box of another file, quick capture): what grew is saved with it, in the same undo step.
{
  const v = make(), f = v.make('t'), a = v.saved(f), was = v.text();
  v.store().edit((doc) => { (findTopic(doc.sheets[0].rootTopic, 't')!.children!.attached as RawTopic[]).push(...['t3', 't4', 't5', 't6'].map((id) => node(id))); return true; });
  assert.ok(v.saved(f).h > a.h && v.free.area(f)!.h === v.saved(f).h);
  v.host.undo();
  assert.equal(v.text(), was);
}

// So it is when a view that draws no map (the Daywheel tab) is asked first.
{
  const v = make(), f = v.make('t'), h = v.saved(f).h, store = v.store();
  store.detach(v.host);
  store.attach({ typing: false, settle: () => {}, changed: () => {} });
  store.attach(v.host);
  store.edit((doc) => { (findTopic(doc.sheets[0].rootTopic, 't')!.children!.attached as RawTopic[]).push(...['t3', 't4', 't5', 't6'].map((id) => node(id))); return true; });
  assert.ok(v.saved(f).h > h);
}

// Opened as it was left, looking at one tree with its frame out of sight: the frame grows with what is added to the tree.
{
  const v = make(), f = v.make('t'), h = v.saved(f).h;
  v.reopen(f, 'n1');
  v.host.change(() => { (findTopic(v.root(), 't')!.children!.attached as RawTopic[]).push(...Array.from({ length: 12 }, (_, i) => node(`more${i}`))); return 't'; });
  assert.ok(v.saved(f).h > h);
  v.hide();
  assert.ok(v.inside(f).split(' ').includes('t'));
}

// A shifted board carried in its frame, while another view hands in what is typed there: it lands as far as the frame does.
{
  const v = make();
  v.host.change(() => { detachedOf(v.root()).push(board('kb', 1000, 300, 'c1')); return 'kb'; });
  const f = v.make('kb'), a = v.saved(f);
  v.pin('kb', 6);
  const y = v.box('kb').y, x = v.box('kb').x;
  let typed = false;
  v.store().attach({ typing: true, changed: () => {}, settle: () => { if (!typed) { typed = true; v.draw(); } } });
  v.host.selected = null;
  v.slide(v.on(f).line, { x: v.on(f).line.x + 40, y: v.on(f).line.y + 60 });
  assert.deepEqual([typed, v.box('kb').x - x, v.box('kb').y - y, v.saved(f).y - a.y], [true, 40, 60, 60]);
}

// Cut, a shifted board has its shift no more: pasted (the same Node) it is where the copy says.
{
  const v = make(), kb = board('kb', 1000, 300, 'c1');
  v.host.change(() => { detachedOf(v.root()).push(structuredClone(kb)); return 'kb'; });
  const y = v.box('kb').y;
  v.pin('kb', 60);
  v.host.selected = 'kb';
  Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: () => Promise.resolve() } }, configurable: true });
  v.host.bus.emit('command', { do: 'cut' });
  assert.equal(findTopic(v.root(), 'kb'), null);
  v.host.change(() => { detachedOf(v.root()).push(kb); return 'kb'; });
  assert.equal(v.box('kb').y, y);
}

// A copy of a frame round things with no words still has text to be known by: its name.
{
  const v = make(), f = v.make('n1');
  v.host.change(() => { findTopic(v.root(), 'n1')!.title = ''; findTopic(v.root(), f)!.title = 'Trip'; return f; });
  const words = (): string => new TopicClipboard().put(copyTopics(v.host.doc!.sheets[0], [f, 'n1']));
  assert.equal(words(), 'Trip');
  v.host.change(() => { findTopic(v.root(), f)!.title = ''; return f; });
  assert.equal(words(), 'Boundary');
  v.host.change(() => { findTopic(v.root(), 'n1')!.title = 'said'; return f; });
  assert.equal(words(), 'said');
}

// Made, or its corner pulled, while Hide Done hides most of a tree: it is saved round all of the tree, so the tree is in it when the file is opened again.
{
  const v = make(), more = Array.from({ length: 14 }, (_, i) => `d${i}`);
  v.host.change(() => { const t = findTopic(v.root(), 't')!; t.position = { x: 100, y: 2000 }; (t.children!.attached as RawTopic[]).push(...more.map((id) => node(id))); return 't'; });
  v.hide(...more);
  const f = v.make('t');
  assert.equal(v.inside(f), 't');
  v.reopen();
  assert.deepEqual([v.inside(f), v.free.area(f)], ['t', v.saved(f)]);
}

// Made while one branch of a tree is looked at: round all of the tree too (nothing says on a Node that others are out of sight).
{
  const v = make(), more = Array.from({ length: 14 }, (_, i) => `d${i}`);
  v.host.change(() => { const t = findTopic(v.root(), 't')!; t.position = { x: 100, y: 2000 }; (t.children!.attached as RawTopic[]).push(...more.map((id) => node(id))); return 't'; });
  v.look(...more);
  const f = v.make('t');
  v.reopen();
  assert.deepEqual([v.inside(f), v.free.area(f)], ['t', v.saved(f)]);
}

// A frame drawn larger than saved (a picture came in late): what is let go where it is seen now is in it, and it is saved so.
{
  const v = make(), f = v.make('n1', 'n2'), a = v.saved(f);
  v.font(150);
  assert.deepEqual(v.saved(f), a);
  const on = v.on(f);
  assert.ok(on.b - on.y > a.h + 40, 'it is drawn larger');
  v.host.change(() => { detachedOf(v.root()).push({ ...node('late'), position: { x: 200, y: a.y + a.h + 22 } }); return 'late'; });
  assert.deepEqual([v.inside(f), v.saved(f).h > a.h], ['late n1 n2', true]);
}

// A note typed longer over the copy of its frame just below stays in its own frame, which grows.
{
  const v = make(), f = v.make('n1', 'n2');
  v.host.selected = f;
  v.host.duplicateSelected();
  const copy = v.host.selected!, had = v.saved(copy);
  v.host.change(() => { findTopic(v.root(), 'n1')!.title = Array(6).fill('x').join('\n'); return 'n1'; });
  assert.ok(v.inside(f).split(' ').includes('n1') && !v.inside(copy).split(' ').includes('n1'), JSON.stringify([v.inside(f), v.inside(copy)]));
  assert.deepEqual(v.saved(copy), had);
}

// Back to note with a frame selected too (a phone's picked set): the frame is no part of the note.
{
  const v = make(), f = v.make('t'), sheet = v.host.doc!.sheets[0];
  v.host.change(() => turnIntoNote(sheet, [f, 't'])[0]);
  assert.ok(isFreeFrame(findTopic(v.root(), f)) && findTopic(v.root(), f)!.title === '' && noteText(findTopic(v.root(), 't')!).includes('t1'));
}

// ------------------------------------------------------------ folded, fitted, coloured, made empty (B5)

// Folded: a bar, what is in it out of sight and nothing else moved; opened: all as it was. One undo step each way.
{
  const v = make(), f = v.make('n1', 'n2', 't'), was = v.text(), a = v.saved(f), far = v.box('far'), tree = v.box('t2');
  v.bounds.fold(f, true);
  assert.deepEqual([v.seen('n1'), v.seen('n2'), v.seen('t'), v.seen('t2'), v.seen('far')], [false, false, false, false, true]);
  assert.deepEqual([v.box('far'), v.saved(f), v.free.area(f), v.host.selectedIds], [far, a, { ...a, h: FREE.bar }, [f]]);
  assert.deepEqual([v.inside(f), v.drawnFrame(f).folded, v.drawnFrame(f).pieces[0].h], ['n1 n2 t', 3, FREE.bar]);
  v.host.undo();
  assert.deepEqual([v.text(), v.seen('n1')], [was, true]);
  v.host.redo();
  assert.equal(v.seen('n1'), false);
  v.reopen();
  assert.deepEqual([v.seen('n1'), v.free.area(f)!.h, v.inside(f)], [false, FREE.bar, 'n1 n2 t']);
  v.bounds.fold(f, false);
  assert.deepEqual([v.seen('t2'), v.box('t2'), v.saved(f), v.text()], [true, tree, a, was]);
}

// A note put where the hidden ones are is not taken for one of them: it stays in sight, and the folded frame takes nothing.
{
  const v = make(), f = v.make('n1', 'n2');
  v.bounds.fold(f, true);
  const spot = v.pos('n1');
  v.host.change(() => { detachedOf(v.root()).push(note('late', spot.x, spot.y)); return 'late'; });
  assert.deepEqual([v.seen('late'), v.inside(f)], [true, 'n1 n2']);
  v.grip('far', v.box('late').c);
  assert.deepEqual([v.seen('far'), v.inside(f)], [true, 'n1 n2']);
  // A frame made round the new note does not take the hidden ones.
  const g = v.make('late');
  assert.deepEqual([v.inside(g).includes('n1'), v.inside(f)], [false, 'n1 n2']);
}

// Carried by its bar with what is in it (its size stays), copied with it (the copy folded over the copies), and taken away: the things are back.
{
  const v = make(), f = v.make('n1', 'n2');
  v.bounds.fold(f, true);
  const a = v.saved(f), n1 = v.pos('n1');
  v.host.selected = null;
  v.draw();
  v.slide(v.on(f).line, { x: v.on(f).line.x + 40, y: v.on(f).line.y + 60 });
  assert.deepEqual([v.saved(f), v.pos('n1'), v.seen('n1')], [{ ...a, x: a.x + 40, y: a.y + 60 }, { x: n1.x + 40, y: n1.y + 60 }, false]);
  v.host.selected = f;
  v.host.duplicateSelected();
  const copy = v.host.selected!;
  assert.notEqual(copy, f);
  const made = v.inside(copy).split(' ');
  assert.deepEqual([made.length, made.includes('n1'), made.filter((id) => v.seen(id)).length, v.saved(copy).h], [2, false, 0, a.h]);
  v.host.selected = f;
  v.draw();
  v.bounds.remove();
  assert.deepEqual([v.seen('n1'), v.seen('n2'), findTopic(v.root(), f)], [true, true, null]);
}

// A frame in a folded frame is out of sight with it, keeps its own things, and both open again as they were; a folded one in an open one is a bar there.
{
  const v = make(), inner = v.make('n1'), outer = v.make('n2', inner), was = v.text();
  v.bounds.fold(outer, true);
  assert.deepEqual([v.free.area(inner), v.free.is(inner), v.seen('n1'), v.drawnFrame(inner), v.drawnFrame(outer).folded], [null, false, false, undefined, 2]);
  v.bounds.fold(outer, false);
  assert.deepEqual([v.text(), v.inside(inner), v.inside(outer)], [was, 'n1', `${inner} n1 n2`.split(' ').sort().join(' ')]);
  v.bounds.fold(inner, true);
  assert.deepEqual([v.free.area(inner)!.h, v.seen('n1'), v.seen('n2'), v.inside(outer).split(' ').includes(inner)], [FREE.bar, false, true, true]);
}

// The arrow before the name folds and opens with a mouse and a finger; `/` does too.
for (const mobile of [false, true]) {
  const v = make(mobile), f = v.make('n1');
  const arrow = (): Pt => { const at = v.on(f); return { x: at.x + 13, y: at.y + (v.drawnFrame(f).folded === undefined ? 12 : FREE.bar / 2) }; };
  v.host.selected = null;
  v.draw();
  v.tap(arrow());
  assert.deepEqual([v.free.folded(f), v.seen('n1')], [true, false], `mobile ${mobile}`);
  v.tap(arrow());
  assert.deepEqual([v.free.folded(f), v.seen('n1')], [false, true]);
  v.bounds.select(f);
  v.bounds.keyOn('/')!();
  assert.equal(v.free.folded(f), true);
}

// A folded frame has no corners to pull; its bar is touched anywhere.
{
  const v = make(), f = v.make('n1', 'n2');
  v.bounds.fold(f, true);
  v.host.selected = null;
  v.draw();
  const at = v.on(f);
  v.tap({ x: at.x + 90, y: at.y + FREE.bar / 2 });
  assert.deepEqual([v.host.selectedIds, handlesOf(v.drawnFrame(f), [])], [[f], []]);
}

// Fit to contents: just round what is in it, larger or smaller; nothing to fit in an empty or a folded one.
{
  const v = make(), f = v.make('n1', 'n2'), a = v.saved(f);
  assert.equal(v.free.canFit(f), false, 'made just round them: nothing to fit');
  v.slide(v.corner(f, 'se'), { x: v.on(f).r + 150, y: v.on(f).b + 80 });
  assert.ok(v.saved(f).w > a.w + 100 && v.inside(f) === 'n1 n2');
  v.bounds.select(f);
  v.bounds.fit();
  assert.deepEqual([v.saved(f), v.inside(f)], [a, 'n1 n2']);
  v.bounds.fold(f, true);
  assert.equal(v.free.canFit(f), false);
}

// A colour of the branches, or grey again; several at once; one undo step.
{
  const v = make(), f = v.make('n1'), g = v.make('n2'), was = v.text();
  v.host.selectedIds = [f, g];
  v.draw();
  v.bounds.colour(2);
  assert.deepEqual([v.free.tint(f), v.drawnFrame(g).tint], [2, 2]);
  v.host.undo();
  assert.equal(v.text(), was);
  v.host.redo();
  v.host.selected = f;
  v.draw();
  v.bounds.colour(null);
  assert.deepEqual([v.free.tint(f), v.free.tint(g), 'color' in (findTopic(v.root(), f)![FRAME_KEY] as object)], [null, 2, false]);
}

// An empty frame where empty space was clicked: selected, its name typed, one undo step; folded it says 0.
{
  const v = make(), was = v.text();
  v.host.selected = null;
  v.bounds.makeHere({ x: 900, y: 100 });
  const f = v.host.selected!;
  assert.deepEqual([v.saved(f), v.named, v.inside(f)], [{ x: 900, y: 100, w: FREE.w, h: FREE.h }, [f], '']);
  v.bounds.fold(f, true);
  assert.equal(v.drawnFrame(f).folded, 0);
  v.host.undo();
  v.host.undo();
  assert.equal(v.text(), was);
}

// Something in a folded frame is gone to: the frame opens.
{
  const v = make(), inner = v.make('t'), outer = v.make(inner);
  v.bounds.fold(inner, true);
  v.bounds.fold(outer, true);
  assert.deepEqual(foldedOver(v.root(), 't2').sort(), [inner, outer].sort());
  v.free.open(foldedOver(v.root(), 't2'));
  assert.deepEqual([v.free.folded(inner), v.free.folded(outer), v.seen('t2')], [false, false, true]);
}

// A boundary made round a folded one is round all of it: opened again, the inner one is still in it. The same after Fit.
{
  const v = make(), inner = v.make('n1', 'n2');
  v.bounds.fold(inner, true);
  const outer = v.make(inner);
  assert.ok(encloses(v.saved(outer), v.saved(inner)), 'as large as the folded one is when open');
  v.bounds.fold(inner, false);
  assert.equal(v.inside(outer), [inner, 'n1', 'n2'].sort().join(' '));
  v.bounds.fold(inner, true);
  v.free.fit(outer);
  assert.ok(encloses(v.saved(outer), v.saved(inner)), 'Fit to contents keeps room for it');
  v.bounds.fold(inner, false);
  assert.equal(v.inside(outer), [inner, 'n1', 'n2'].sort().join(' '));
}

// Fit to contents is offered only while it would change something.
{
  const v = make(), f = v.make('n1', 'n2');
  v.slide(v.corner(f, 'se'), { x: v.corner(f, 'se').x + 40, y: v.corner(f, 'se').y + 40 });
  assert.equal(v.free.canFit(f), true);
  v.free.fit(f);
  assert.equal(v.free.canFit(f), false);
}

console.log('free frames on the map ok');
