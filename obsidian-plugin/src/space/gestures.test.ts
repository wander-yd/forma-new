// The pointers on the map (src/space/gestures.ts) with a stand-in for the view: which gesture a press becomes (a tap,
// a double tap, a pan, a lift, a selection box, a border drag, a pinch), what a tap does, the right button and its
// menu, the wheel, the scrolling near an edge, and the rules of the module (it moves the map only by asking the
// viewport, has no page and no Obsidian in it). The real input, with a real page: smoke/map.mjs. Run with `npm test`.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Box, layoutTree } from '../layout';
import { MAP_LONG_PRESS_MS } from '../drag';
import { DOUBLE_TAP_MS } from '../newnote';
import { textToNote } from '../note';
import type { XmindDoc } from '../xmind';
import { ViewHost } from '../viewhost';
import { Gestures, GesturesSurface } from './gestures';
import { Viewport } from './viewport';
import { markRect } from './notemark';

// ---------------------------------------------------------------- a stand-in view

/** What a press began on, as the view would read it from the page. */
interface Target { typing?: boolean; textBox?: boolean; board?: boolean; sprint?: boolean; link?: string; play?: boolean; card?: string; owner?: string; swipe?: boolean }

interface Press {
  id?: number; type?: 'mouse' | 'touch'; button?: number; t?: number;
  ctrl?: boolean; meta?: boolean; shift?: boolean; on?: Target;
}

const makeDoc = (withNote = false): XmindDoc => {
  const note = textToNote('First line\nsecond');
  note.id = 'n';
  note.position = { x: 0, y: 200 };
  return {
    entries: {},
    sheets: [{ id: 'sheet', rootTopic: { id: 'root', title: 'Root', children: { attached: [{ id: 'a', title: 'A', ...(withNote ? { notes: { plain: { content: 'The note of A' } } } : {}) }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }], detached: [note] } } }],
  };
};

function make(opts: { mobile?: boolean; note?: boolean; lines?: boolean } = {}) {
  const log: string[] = [];
  // The page's timers, run by hand.
  let nextTimer = 1;
  const timeouts = new Map<number, { f: () => void; ms: number }>();
  const frames = new Map<number, () => void>();
  const timers: GesturesSurface['timers'] = {
    setTimeout: (f, ms) => { timeouts.set(nextTimer, { f, ms }); return nextTimer++; },
    clearTimeout: (id) => { timeouts.delete(id); },
    requestAnimationFrame: (f) => { frames.set(nextTimer, f); return nextTimer++; },
    cancelAnimationFrame: (id) => { frames.delete(id); },
  };
  let clock = 1_000_000;
  const viewport = new Viewport({ size: () => ({ w: 800, h: 600 }), apply: () => { log.push('apply'); } });
  viewport.jumpTo({ tx: 400, ty: 300, scale: 1 });
  let boxes: Box[] = [];
  const plain = (text: string) => ({ w: 120, h: 20 * text.split('\n').length + 10, lines: text.split('\n') });
  const draw = (): void => { boxes = layoutTree(host.doc!.sheets[0].rootTopic, (text) => ({ w: 60, h: 20, lines: [text] }), plain); log.push('render'); };
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => draw(), save: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: plain, notice: () => {},
  });
  host.open(makeDoc(opts.note));
  draw();
  const state = { menuBusy: false, edge: null as 'left' | 'right' | null, lifting: false, widening: false, liftAll: true, page: null as string | null, cursor: '', editing: null as string | null, line: null as string | null, picking: false, pulling: false, carrying: false, grab: null as 'dot' | 'to' | 'bend' | null };
  const surface: GesturesSurface = {
    host,
    viewport,
    timers,
    now: () => clock,
    mobile: () => !!opts.mobile,
    boxes: () => boxes,
    viewRect: () => ({ left: 10, top: 20, width: 800, height: 600 }),
    viewHeight: () => 600,
    capture: (id) => { log.push(`capture ${id}`); },
    cursor: (css) => { state.cursor = css; },
    render: () => draw(),
    updateChrome: () => {},
    revealSoon: () => { log.push('reveal'); },
    targets: {
      typing: (t) => !!(t as Target | null)?.typing,
      textBox: (t) => !!(t as Target | null)?.textBox,
      // As the view's objects answer: a board's controls are its own unless Ctrl is down, a Sprint box's always.
      inObject: (t, ctrl) => (!ctrl && !!(t as Target | null)?.board) || !!(t as Target | null)?.sprint,
      link: (t) => (t as Target | null)?.link ?? null,
      owner: (t) => (t as Target | null)?.owner ?? null,
      play: (t) => ((t as Target | null)?.play ? ({ card: true } as unknown as HTMLElement) : null),
      // A card in a phone's Sprint list: its tap is the object's own, asked at the press.
      object: (t) => { const id = (t as Target | null)?.card; return id ? () => { log.push(`card ${id}`); } : null; },
      swipe: (t) => ((t as Target | null)?.swipe ? (dx) => { log.push(`swipe ${dx}`); } : null),
    },
    menuBusy: () => state.menuBusy,
    showMenu: () => { log.push('menu'); },
    toggleFold: () => { log.push('fold'); },
    openLink: (href, newTab, from) => { log.push(`link ${href} ${newTab ? 'new tab' : 'here'} from ${from}`); },
    play: () => { log.push('play'); },
    // A connector runs along y = 150, and nothing else is there.
    connectors: opts.lines ? {
      get selected() { return state.line === null ? null : ({} as never); },
      at: (p) => (Math.abs(p.y - 150) < 6 ? 'line' : null),
      select: (key) => { state.line = key; log.push(`line ${key}`); },
      rename: () => { log.push('line words'); },
      grabAt: () => state.grab,
      get pulling() { return state.pulling; },
      get carrying() { return state.carrying; },
      get pressed() { return state.grab === 'bend' && state.pulling && !state.carrying; },
      startPull: (g, p) => { state.pulling = true; log.push(`pull ${g} at ${p.x},${p.y}`); },
      movePull: (p) => { state.carrying = true; log.push(`pulled ${p.x},${p.y}`); },
      endPull: (commit) => { state.pulling = state.carrying = false; log.push(commit ? 'connected' : 'pull back'); },
      get picking() { return state.picking; },
      pickAt: (p) => { log.push(`picked ${p.x},${p.y}`); },
      hoverPick: () => {},
    } : undefined,
    notePage: { get isOpen() { return state.page !== null; }, get id() { return state.page; } },
    openNotePage: (id) => { log.push(`page ${id}`); },
    editing: {
      get preview() { return state.editing ? { id: state.editing, text: '' } : null; },
      start: (box, at) => { log.push(`edit ${box.id}${at ? ` at ${at.x},${at.y}` : ''}`); },
      newNoteAt: (at) => { log.push(`new note ${at.x},${at.y}`); },
    },
    selectBox: () => ({
      show: (a, b) => { log.push(`box ${a.x},${a.y} ${b.x},${b.y}`); },
      hide: () => { log.push('box hidden'); },
    }),
    lift: {
      get active() { return state.lifting; },
      can: (id) => id !== 'root',
      start: (id, at) => { log.push(`lift ${id} at ${at.x},${at.y}`); state.lifting = state.liftAll; return state.liftAll; },
      move: (p) => { log.push(`carry ${p.x},${p.y}`); },
      end: (drop) => { log.push(drop ? 'drop' : 'put back'); state.lifting = false; },
    },
    width: {
      get active() { return state.widening; },
      edgeAt: () => state.edge,
      start: (box, edge, at) => { log.push(`width ${box.id} ${edge} at ${at.x},${at.y}`); state.widening = true; },
      move: (p) => { log.push(`widen ${p.x},${p.y}`); },
      end: (commit) => { log.push(commit ? 'width set' : 'width back'); state.widening = false; },
    },
  };
  const gestures = new Gestures(surface);
  let prevented = 0;
  // An event at the view point [x, y] (the view's drawing begins at 10, 20 in the window).
  const event = (x: number, y: number, o: Press = {}) => ({
    pointerId: o.id ?? 1, pointerType: o.type ?? 'mouse', button: o.button ?? 0, clientX: x + 10, clientY: y + 20,
    ctrlKey: !!o.ctrl, metaKey: !!o.meta, shiftKey: !!o.shift, timeStamp: o.t ?? 0, target: o.on ?? null,
    preventDefault: () => { prevented++; }, stopPropagation: () => {},
  }) as unknown as PointerEvent;
  const box = (id: string): Box => { const b = boxes.find((x) => x.id === id); assert.ok(b, `box ${id}`); return b; };
  /** The middle of box [id], in view px. */
  const mid = (id: string): { x: number; y: number } => { const b = box(id); return viewport.toScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 }); };
  return {
    gestures, host, viewport, log, state, box, mid,
    down: (x: number, y: number, o?: Press) => gestures.down(event(x, y, o)),
    move: (x: number, y: number, o?: Press) => gestures.move(event(x, y, o)),
    up: (x: number, y: number, o?: Press) => gestures.up(event(x, y, o)),
    cancel: (x: number, y: number, o?: Press) => gestures.up(event(x, y, o), true),
    /** A press and its release on one spot. */
    click(x: number, y: number, o?: Press): void { gestures.down(event(x, y, o)); gestures.up(event(x, y, o)); },
    menuEvent: (x: number, y: number, o?: Press) => gestures.contextMenu(event(x, y, o)),
    wheel: (x: number, y: number, w: { dx?: number; dy?: number; ctrl?: boolean; mode?: number; on?: Target }) => gestures.wheel({
      ...event(x, y, { ctrl: w.ctrl, on: w.on }), deltaX: w.dx ?? 0, deltaY: w.dy ?? 0, deltaMode: w.mode ?? 0,
    } as unknown as WheelEvent),
    /** The hold timer fires, if one is waiting. */
    hold(): void { for (const [id, t] of [...timeouts]) { assert.equal(t.ms, MAP_LONG_PRESS_MS); timeouts.delete(id); t.f(); } },
    waiting: () => timeouts.size,
    /** One frame of the page: every frame asked for runs once. */
    frame(): void { for (const [id, f] of [...frames]) { frames.delete(id); f(); } },
    frames: () => frames.size,
    later: (ms: number) => { clock += ms; },
    prevented: () => prevented,
    pan: () => viewport.pan,
    /** What happened since the last call, without the redraws. */
    did(): string[] { const d = log.filter((l) => l !== 'render' && l !== 'apply' && !l.startsWith('capture')); log.length = 0; return d; },
    selected: () => [...host.selectedIds],
  };
}

// ---------------------------------------------------------------- a swipe over a Gantt's time

{
  const v = make({ mobile: true }), a = v.mid('a'), on = { swipe: true };
  const go = (...to: [number, number][]): void => {
    v.down(a.x, a.y, { type: 'touch', on });
    for (const [x, y] of to) v.move(a.x + x, a.y + y, { type: 'touch', on });
  };
  v.viewport.jumpTo({ tx: 400, ty: 300, scale: 2 });
  const before = v.pan();
  go([20, 5], [40, 60]);
  v.up(a.x + 40, a.y + 60, { type: 'touch', on });
  assert.deepEqual(v.did(), ['swipe 10', 'swipe 10'], 'sideways first: the time moves, in map px, wherever the finger goes after');
  assert.deepEqual([v.pan(), v.selected()], [before, []], 'the map does not, and it is no tap');
  go([5, 20], [60, 30]);
  assert.deepEqual([v.did(), v.pan()], [[], { ...before, tx: before.tx + 60, ty: before.ty + 30 }], 'up or down first: the map moves, sideways too');
  v.up(a.x + 60, a.y + 30, { type: 'touch', on });
  // A second finger ends it and zooms the map.
  go([20, 0]);
  assert.deepEqual(v.did(), ['swipe 10']);
  v.down(a.x + 100, a.y, { type: 'touch', id: 2 });
  v.move(a.x + 200, a.y, { type: 'touch', id: 2 });
  assert.deepEqual(v.did(), []);
  assert.ok(v.viewport.scale > 2);
}

// ---------------------------------------------------------------- a tap

{
  const v = make();
  const a = v.mid('a');
  assert.equal(v.gestures.pressing, false);
  v.down(a.x, a.y, { t: 100 });
  assert.equal(v.gestures.pressing, true, 'a button is down');
  assert.ok(v.log.includes('capture 1'), 'the view keeps the pointer until it is up');
  v.up(a.x, a.y, { t: 150 });
  assert.equal(v.gestures.pressing, false);
  assert.deepEqual(v.selected(), ['a'], 'a click selects');
  assert.deepEqual(v.gestures.lastTapPoint, a, 'where the tap landed, for the menu');
  assert.deepEqual(v.did(), []);

  // A second click soon after edits; a later one is a first click again.
  v.click(a.x, a.y, { t: 150 + DOUBLE_TAP_MS - 1 });
  assert.deepEqual(v.did(), ['edit a']);
  v.click(a.x, a.y, { t: 1000 });
  v.click(a.x, a.y, { t: 1000 + DOUBLE_TAP_MS });
  assert.deepEqual(v.did(), [], 'too slow: two single clicks');
  v.click(a.x, a.y, { t: 1100 + DOUBLE_TAP_MS });
  assert.deepEqual(v.did(), ['edit a']);

  // forgetTap: the next click is a first one whatever came before (a board was opened under the pointer).
  v.click(a.x, a.y, { t: 5000 });
  v.gestures.forgetTap();
  v.click(a.x, a.y, { t: 5100 });
  assert.deepEqual(v.did(), []);

  // Ctrl toggles, Shift adds the siblings in between.
  const c = v.mid('c');
  v.click(a.x, a.y, { t: 9000 });
  v.click(c.x, c.y, { t: 9100, ctrl: true });
  assert.deepEqual(v.selected(), ['a', 'c']);
  v.click(c.x, c.y, { t: 9200, meta: true });
  assert.deepEqual(v.selected(), ['a']);
  v.click(c.x, c.y, { t: 9300, shift: true });
  assert.deepEqual(v.selected().sort(), ['a', 'b', 'c'], 'B is between A and C in the tree');
  assert.deepEqual(v.did(), [], 'none of these edits');
}

// Empty space: the first tap deselects, the next shows Paste there, two quick ones make a note.
{
  const v = make();
  const a = v.mid('a');
  v.click(a.x, a.y, { t: 0 });
  v.click(700, 500, { t: 1000 });
  assert.deepEqual(v.selected(), []);
  assert.deepEqual(v.gestures.floatingPoint, v.viewport.toWorld({ x: 700, y: 500 }), 'where a paste would go, on the map');
  assert.equal(v.gestures.blankTapAt, null, 'the tap that deselects shows no Paste');
  v.click(700, 500, { t: 2000 });
  assert.deepEqual(v.gestures.blankTapAt, { x: 700, y: 500 }, 'with nothing selected it does');
  v.click(700, 500, { t: 3000 });
  assert.equal(v.gestures.blankTapAt, null, 'and the next one takes it away');
  assert.deepEqual(v.did(), []);
  v.click(705, 498, { t: 3000 + DOUBLE_TAP_MS - 1 });
  assert.deepEqual(v.did(), ['new note 705,498']);

  // In multi-select mode a tap on empty space does nothing, and a tap on a Node toggles it.
  v.host.selectedIds = ['a', 'b'];
  v.host.multiMode = true;
  v.click(700, 500, { t: 9000 });
  assert.deepEqual(v.selected(), ['a', 'b']);
  v.click(a.x, a.y, { t: 9100 });
  assert.deepEqual(v.selected(), ['b']);
}

// A tap on a space object's own content (a card of a phone's Sprint list) is the object's: it runs, and the map does not
// select the object's Node or edit it; a pan that begins there still pans, and a second tap is no edit either.
{
  const v = make({ mobile: true });
  const a = v.mid('a');
  v.click(a.x, a.y, { type: 'touch', t: 0, on: { card: 'x' } });
  assert.deepEqual(v.did(), ['card x'], 'the tap runs the object\'s action');
  assert.deepEqual(v.selected(), [], 'the map selects nothing');
  v.click(a.x, a.y, { type: 'touch', t: 100, on: { card: 'x' } });
  assert.deepEqual(v.did(), ['card x'], 'a second tap is another tap, not an edit');
  const before = v.pan();
  v.down(a.x, a.y, { type: 'touch', t: 1000, on: { card: 'x' } });
  v.move(a.x + 60, a.y, { type: 'touch', t: 1010, on: { card: 'x' } });
  v.up(a.x + 60, a.y, { type: 'touch', t: 1020, on: { card: 'x' } });
  assert.notDeepEqual(v.pan(), before, 'a finger that moves pans the map');
  assert.deepEqual(v.did(), [], 'and runs nothing');
  v.click(a.x, a.y, { type: 'touch', t: 3000 });
  assert.deepEqual(v.did(), [], 'a tap that began elsewhere runs nothing of the last one');
}

// A video's card in a Node's title (refactor step 4) plays by the rule of a link there. Desktop: a click plays it and selects
// the Node, a second click of a double click does nothing more, Ctrl+click only picks the Node. Phone: the first tap
// selects, a tap on the card of the selected Node plays, a double tap types.
{
  const v = make();
  const a = v.mid('a'), on = { play: true, owner: 'a' };
  v.click(a.x, a.y, { t: 0, on });
  assert.deepEqual([v.did(), v.selected()], [['play'], ['a']]);
  v.click(a.x, a.y, { t: 100, on });
  assert.deepEqual(v.did(), [], 'a double click plays once, and does not type');
  v.click(v.mid('b').x, v.mid('b').y, { t: 2000 });
  v.did();
  v.click(a.x, a.y, { t: 3000, ctrl: true, on });
  assert.deepEqual([v.did(), v.selected()], [[], ['b', 'a']], 'Ctrl+click is the selection\'s');
  v.click(a.x, a.y, { t: 4000, on: { play: true, owner: 'other' } });
  assert.deepEqual(v.did(), [], 'a card of another Node under the pointer is not this Node\'s');
}
{
  const v = make({ mobile: true });
  const a = v.mid('a'), on = { play: true, owner: 'a' };
  v.click(a.x, a.y, { type: 'touch', t: 0, on });
  assert.deepEqual([v.did().filter((x) => x === 'play'), v.selected()], [[], ['a']], 'the first tap selects');
  v.click(a.x, a.y, { type: 'touch', t: 3000, on });
  assert.deepEqual(v.did().filter((x) => x === 'play' || x.startsWith('edit')), ['play'], 'the next one plays');
  v.click(a.x, a.y, { type: 'touch', t: 6000, on: {} });
  v.click(a.x, a.y, { type: 'touch', t: 6100, on });
  assert.deepEqual(v.did().filter((x) => x === 'play' || x.startsWith('edit')), ['edit a'], 'a double tap types in the title');
}

// A note on a desktop: a click in it edits there at once; a link in it opens instead.
{
  const v = make();
  const n = v.mid('n');
  v.click(n.x, n.y, { t: 0 });
  assert.deepEqual(v.selected(), ['n']);
  assert.deepEqual(v.did(), [`edit n at ${n.x},${n.y}`]);
  v.click(n.x, n.y, { t: 1000, on: { link: 'https://example.com' } });
  assert.deepEqual(v.did(), ['link https://example.com here from n']);
  v.click(n.x, n.y, { t: 2000, ctrl: true, on: { link: '[[Other]]' } });
  assert.deepEqual(v.did(), ['link [[Other]] new tab from n']);
  v.click(n.x, n.y, { t: 3000, on: { play: true } });
  assert.deepEqual(v.did(), ['play']);
  // Its grip (just above it, shown while it is selected) selects without editing, and drags it at once.
  const grip = { x: n.x, y: v.viewport.toScreen({ x: 0, y: v.box('n').y }).y - 4 };
  assert.equal(v.gestures.hit(grip)?.id, 'n', 'the grip is part of the note while it shows');
  v.click(grip.x, grip.y, { t: 4000 });
  assert.deepEqual(v.did(), []);
  v.down(grip.x, grip.y, { t: 5000 });
  v.move(grip.x + 20, grip.y, { t: 5010 });
  assert.deepEqual(v.did(), [`lift n at ${grip.x},${grip.y}`, `carry ${grip.x + 20},${grip.y}`]);
  v.up(grip.x + 20, grip.y, { t: 5020 });
  assert.deepEqual(v.did(), ['drop']);
  // Pressing its middle and moving pans the map: a note moves only by its grip.
  const before = v.pan();
  v.down(n.x, n.y, { t: 6000 });
  v.move(n.x + 30, n.y + 5, { t: 6010 });
  v.up(n.x + 30, n.y + 5, { t: 6020 });
  assert.deepEqual(v.did(), []);
  assert.deepEqual(v.pan(), { ...before, tx: before.tx + 30, ty: before.ty + 5 });
}

// A note on a phone: the first tap selects, the second opens its page; with the page open another note takes its place.
{
  const v = make({ mobile: true });
  const n = v.mid('n'), a = v.mid('a');
  v.click(n.x, n.y, { type: 'touch', t: 0 });
  assert.deepEqual(v.selected(), ['n']);
  assert.deepEqual(v.did(), []);
  v.click(n.x, n.y, { type: 'touch', t: 1000 });
  assert.deepEqual(v.did(), ['page n']);
  v.state.page = 'other';
  v.click(n.x, n.y, { type: 'touch', t: 2000 });
  assert.deepEqual(v.did(), ['reveal'], 'the page shows the note tapped, and the map brings it up');
  v.state.page = 'n';
  v.click(a.x, a.y, { type: 'touch', t: 3000 });
  assert.deepEqual(v.selected(), ['n'], 'a Node tapped while the page is open changes nothing');
}

// ---------------------------------------------------------------- presses that are not the map's

{
  const v = make();
  const a = v.mid('a');
  v.click(a.x, a.y, { on: { typing: true } });
  v.click(a.x, a.y, { on: { board: true } });
  v.click(a.x, a.y, { on: { sprint: true } });
  v.state.menuBusy = true;
  v.click(a.x, a.y);
  assert.deepEqual(v.selected(), [], 'a text box, a card, a Sprint card and a menu just closed keep their presses');
  assert.equal(v.prevented(), 2, 'the controls of a board and a Sprint box get the click, the browser does not select text');
  assert.ok(!v.log.some((l) => l.startsWith('capture')));
  v.state.menuBusy = false;
  // Ctrl+click on a card is the map's (it adds the board's Node to the selection).
  v.click(a.x, a.y, { ctrl: true, on: { board: true } });
  assert.deepEqual(v.selected(), ['a']);
}

// ---------------------------------------------------------------- a Node lifted

{
  const v = make();
  const a = v.mid('a');
  const before = v.pan();
  v.down(a.x, a.y);
  v.move(a.x + 3, a.y);
  assert.deepEqual(v.did(), [], 'within the mouse slop: still a click');
  v.move(a.x + 10, a.y + 2);
  assert.deepEqual(v.did(), [`lift a at ${a.x},${a.y}`, `carry ${a.x + 10},${a.y + 2}`]);
  assert.equal(v.frames(), 1, 'the scrolling near an edge runs while a Node is carried');
  v.move(a.x + 40, a.y + 20);
  v.up(a.x + 40, a.y + 20);
  assert.deepEqual(v.did(), [`carry ${a.x + 40},${a.y + 20}`, 'drop']);
  assert.equal(v.frames(), 0);
  assert.deepEqual(v.pan(), before, 'a drag never pans');
  assert.deepEqual(v.selected(), [], 'and its button-up is not a click');

  // Taken away by the system (pointercancel), or by a second finger: put back.
  v.down(a.x, a.y);
  v.move(a.x + 10, a.y);
  v.cancel(a.x + 10, a.y);
  assert.deepEqual(v.did(), [`lift a at ${a.x},${a.y}`, `carry ${a.x + 10},${a.y}`, 'put back']);

  // The central Node stays put: the press becomes a pan.
  const r = v.mid('root');
  v.down(r.x, r.y);
  v.move(r.x + 10, r.y);
  v.move(r.x + 25, r.y);
  v.up(r.x + 25, r.y);
  assert.deepEqual(v.did(), []);
  assert.deepEqual(v.pan(), { ...before, tx: before.tx + 15 });

  // Nothing to lift (only the central Node was selected): the same.
  v.state.liftAll = false;
  v.down(a.x + 15, a.y);
  v.move(a.x + 25, a.y);
  assert.deepEqual(v.did(), [`lift a at ${a.x + 15},${a.y}`]);
  assert.equal(v.frames(), 0);
  v.up(a.x + 25, a.y);
}

// A finger: moving first pans, holding 300 ms lifts; near an edge the map scrolls under the finger.
{
  const v = make({ mobile: true });
  const a = v.mid('a');
  const before = v.pan();
  v.down(a.x, a.y, { type: 'touch' });
  assert.equal(v.waiting(), 1, 'a hold is waited for');
  v.move(a.x + 5, a.y, { type: 'touch' });
  assert.deepEqual(v.pan(), before, 'holding still on a Node does not nudge the map');
  v.move(a.x + 20, a.y + 10, { type: 'touch' });
  assert.deepEqual(v.pan(), { ...before, tx: before.tx + 15, ty: before.ty + 10 }, 'moving first is a pan');
  v.hold();
  assert.deepEqual(v.did(), [], 'and the hold then lifts nothing');
  v.up(a.x + 20, a.y + 10, { type: 'touch' });
  assert.deepEqual(v.selected(), [], 'a pan is not a tap');

  const at = v.mid('a');
  v.down(at.x, at.y, { type: 'touch' });
  v.hold();
  assert.deepEqual(v.did(), [`lift a at ${at.x},${at.y}`]);
  v.frame();
  assert.deepEqual(v.did(), [], 'away from the edges nothing scrolls');
  const still = v.pan();
  v.move(2, 300, { type: 'touch' });
  assert.deepEqual(v.did(), ['carry 2,300']);
  v.frame();
  assert.ok(v.pan().tx > still.tx && v.pan().ty === still.ty, 'at the left edge the map moves right, showing what is beyond');
  assert.deepEqual(v.did(), ['carry 2,300'], 'the finger now points at another spot on the map');
  assert.equal(v.frames(), 1, 'and it goes on each frame');
  v.up(2, 300, { type: 'touch' });
  assert.deepEqual(v.did(), ['drop']);
  v.frame();
  assert.equal(v.frames(), 0);

  // A finger lifted before the 300 ms is a tap; the hold is not waited for any more.
  v.down(at.x, at.y, { type: 'touch', t: 100 });
  v.up(at.x, at.y, { type: 'touch', t: 200 });
  assert.equal(v.waiting(), 0);
}

// ---------------------------------------------------------------- a selection box

{
  const v = make();
  // A and B sit one above the other, right of the central Node; C is on its left.
  const a = v.box('a'), b = v.box('b');
  const from = v.viewport.toScreen({ x: a.x + a.w + 40, y: a.y - 10 });
  const to = v.viewport.toScreen({ x: a.x + a.w - 5, y: b.y + b.h + 10 });
  v.down(from.x, from.y);
  v.move(from.x - 10, from.y + 10);
  assert.deepEqual(v.did(), [`box ${from.x},${from.y} ${from.x - 10},${from.y + 10}`]);
  assert.deepEqual(v.selected(), []);
  v.move(to.x, to.y);
  assert.deepEqual(v.selected().sort(), ['a', 'b'], 'what the box touches is selected, live');
  v.up(to.x, to.y);
  assert.deepEqual(v.did(), [`box ${from.x},${from.y} ${to.x},${to.y}`, 'box hidden']);
  assert.deepEqual(v.selected().sort(), ['a', 'b'], 'the selection stays');
  assert.equal(v.frames(), 0);

  // With Ctrl the box adds to the selection.
  v.host.selectedIds = ['root'];
  v.down(from.x, from.y, { ctrl: true });
  v.move(to.x, to.y, { ctrl: true });
  v.up(to.x, to.y, { ctrl: true });
  assert.deepEqual(v.selected().sort(), ['a', 'b', 'root']);

  // leave(): something else takes the screen while a box is drawn.
  v.did();
  v.down(from.x, from.y);
  v.move(to.x, to.y);
  v.gestures.leave();
  assert.equal(v.gestures.pressing, false);
  assert.deepEqual(v.did().pop(), 'box hidden');
  v.move(to.x + 50, to.y);
  assert.deepEqual(v.did(), [], 'what follows of that press is not the map\'s');
}

// A finger on empty space: a 300 ms hold starts the box, moving first pans.
{
  const v = make({ mobile: true });
  v.down(700, 100, { type: 'touch' });
  v.hold();
  v.move(650, 150, { type: 'touch' });
  assert.deepEqual(v.did(), ['box 700,100 650,150']);
  v.up(650, 150, { type: 'touch' });
  assert.deepEqual(v.did(), ['box hidden']);
}

// ---------------------------------------------------------------- a border dragged

{
  const v = make();
  const a = v.mid('a');
  v.click(a.x, a.y);
  v.state.edge = 'right';
  v.down(a.x + 30, a.y);
  assert.deepEqual(v.did(), [`width a right at ${a.x + 30},${a.y}`]);
  v.move(a.x + 60, a.y);
  v.up(a.x + 60, a.y);
  assert.deepEqual(v.did(), [`widen ${a.x + 60},${a.y}`, 'width set']);
  assert.deepEqual(v.selected(), ['a'], 'its button-up is not a click');
  v.down(a.x + 30, a.y);
  v.cancel(a.x + 30, a.y);
  assert.deepEqual(v.did(), [`width a right at ${a.x + 30},${a.y}`, 'width back']);
  // Only the main button takes a border.
  v.down(a.x + 30, a.y, { button: 2 });
  v.up(a.x + 30, a.y, { button: 2 });
  assert.deepEqual(v.did(), ['menu']);
}

// ---------------------------------------------------------------- the right button and its menu

{
  const v = make();
  const a = v.mid('a');
  // Not moved: the menu, when the button goes up. The browser's own event just after does not open a second one.
  v.down(a.x, a.y, { button: 2 });
  v.menuEvent(a.x, a.y, { button: 2 });
  assert.deepEqual(v.did(), [], 'while the button is down the event only keeps the browser\'s menu away (Linux, Mac)');
  v.up(a.x, a.y, { button: 2 });
  assert.deepEqual(v.did(), ['menu']);
  v.later(50);
  v.menuEvent(a.x, a.y, { button: 2 });
  assert.deepEqual(v.did(), [], 'Windows sends it after the button is up');
  v.later(500);
  v.menuEvent(a.x, a.y, { button: 2 });
  assert.deepEqual(v.did(), ['menu'], 'a menu key, or a system that sends only the event');
  assert.deepEqual(v.selected(), [], 'the gestures select nothing for a menu (the menu does)');

  // Moved: the right button pans, and no menu opens.
  const before = v.pan();
  v.down(a.x, a.y, { button: 2 });
  v.move(a.x + 50, a.y + 20, { button: 2 });
  v.up(a.x + 50, a.y + 20, { button: 2 });
  assert.deepEqual(v.did(), []);
  assert.deepEqual(v.pan(), { ...before, tx: before.tx + 50, ty: before.ty + 20 });

  // Mac: Ctrl+click is a right-click. The menu opens on the press, and the button-up is then not a click.
  v.later(1000);
  const at = v.mid('a'); // the map moved
  v.down(at.x, at.y, { ctrl: true });
  v.menuEvent(at.x, at.y, { ctrl: true });
  v.up(at.x, at.y, { ctrl: true });
  assert.deepEqual(v.did(), ['menu']);
  assert.deepEqual(v.selected(), []);
  v.click(at.x, at.y, { ctrl: true });
  assert.deepEqual(v.selected(), ['a'], 'the next Ctrl+click toggles as usual');
}

// ---------------------------------------------------------------- two fingers

{
  const v = make({ mobile: true });
  const before = v.pan();
  v.down(300, 300, { id: 1, type: 'touch' });
  v.down(500, 300, { id: 2, type: 'touch' });
  assert.equal(v.waiting(), 0, 'a second finger ends the hold');
  v.move(600, 300, { id: 2, type: 'touch' });
  assert.equal(v.pan().scale, before.scale * 1.5, 'the fingers 1.5 times as far apart: 1.5 times the zoom');
  const spot = v.viewport.toWorld({ x: 450, y: 300 });
  v.move(350, 400, { id: 1, type: 'touch' });
  v.move(650, 400, { id: 2, type: 'touch' });
  const w = v.viewport.toWorld({ x: 500, y: 400 });
  assert.ok(Math.abs(w.x - spot.x) < 1e-9 && Math.abs(w.y - spot.y) < 1e-9, 'two fingers moving together pan: the map stays under them');

  // A third finger comes and goes: the two left go on from where they are now, with no jump (PR 134).
  v.down(100, 100, { id: 3, type: 'touch' });
  v.move(300, 500, { id: 1, type: 'touch' });
  const held = v.pan();
  v.up(100, 100, { id: 3, type: 'touch' });
  assert.deepEqual(v.pan(), held);
  v.move(300, 500, { id: 1, type: 'touch' });
  const after = v.pan();
  assert.ok(Math.abs(after.scale - held.scale) < 1e-9 && Math.abs(after.tx - held.tx) < 1e-9 && Math.abs(after.ty - held.ty) < 1e-9, 'a move that moves nothing changes nothing');
  v.up(300, 500, { id: 1, type: 'touch' });
  v.up(650, 400, { id: 2, type: 'touch' });
  assert.deepEqual(v.selected(), [], 'a pinch is never a tap');
  assert.equal(v.gestures.pressing, false);

  // A second finger while a Node is carried puts it back.
  const a = v.mid('a');
  v.did();
  v.down(a.x, a.y, { id: 1, type: 'touch' });
  v.hold();
  v.down(a.x + 100, a.y, { id: 2, type: 'touch' });
  assert.deepEqual(v.did(), [`lift a at ${a.x},${a.y}`, 'put back']);
}

// ---------------------------------------------------------------- the wheel

{
  const v = make();
  const before = v.pan();
  v.wheel(400, 300, { dx: 10, dy: 30 });
  assert.deepEqual(v.pan(), { ...before, tx: before.tx - 10, ty: before.ty - 30 }, 'a wheel or two fingers on a trackpad pan');
  v.wheel(400, 300, { dy: 3, mode: 1 });
  assert.equal(v.pan().ty, before.ty - 30 - 48, 'a wheel that counts lines moves 16 px a line');
  const spot = v.viewport.toWorld({ x: 200, y: 100 });
  v.wheel(200, 100, { dy: -20, ctrl: true });
  assert.equal(v.pan().scale, 1.2, 'with Ctrl it zooms');
  const now = v.viewport.toWorld({ x: 200, y: 100 });
  assert.ok(Math.abs(now.x - spot.x) < 1e-9 && Math.abs(now.y - spot.y) < 1e-9, 'about the pointer');
  assert.equal(v.prevented(), 3, 'the page does not scroll or zoom itself');
  const held = v.pan();
  v.wheel(400, 300, { dy: 30, on: { textBox: true } });
  assert.deepEqual(v.pan(), held, 'a long title scrolls in its own box');
  assert.equal(v.prevented(), 3);
}

// ---------------------------------------------------------------- the mouse over the map

{
  const v = make();
  const n = v.mid('n'), a = v.mid('a');
  assert.equal(v.gestures.hoverId, null);
  v.log.length = 0;
  v.move(n.x, n.y);
  assert.equal(v.gestures.hoverId, 'n', 'a note under the mouse shows its grip and outline');
  assert.deepEqual(v.log, ['render']);
  assert.equal(v.state.cursor, 'text');
  assert.ok(v.gestures.gripShown(v.box('n')));
  v.move(n.x + 1, n.y);
  assert.deepEqual(v.log, ['render'], 'drawn again only when it changes');
  v.move(a.x, a.y);
  assert.equal(v.gestures.hoverId, null);
  assert.equal(v.state.cursor, '');
  v.state.edge = 'left';
  v.host.selected = 'a';
  v.move(a.x, a.y);
  assert.equal(v.state.cursor, 'ew-resize', 'over a selected Node\'s border');
  v.move(n.x, n.y, { type: 'touch' });
  assert.equal(v.gestures.hoverId, null, 'a finger does not hover');
}

// A finger's touches stay on the map (Obsidian's side panels do not hear them), but not those in a text box.
{
  const v = make({ mobile: true });
  let stopped = 0, prevented = 0;
  const touch = (type: string, on: Target | null) => v.gestures.keepTouch({ type, target: on, stopPropagation: () => { stopped++; }, preventDefault: () => { prevented++; } } as unknown as TouchEvent);
  touch('touchstart', null);
  touch('touchmove', null);
  touch('touchmove', { typing: true });
  assert.deepEqual([stopped, prevented], [2, 1]);
}

// ---------------------------------------------------------------- a gesture ended without a drop

// Escape puts a lifted Node back, a dragged border back, and a selection box's selection back; letting go afterwards
// drops nothing, and the pointer moving on does not pan or start again.
{
  const v = make();
  const a = v.mid('a');
  v.down(a.x, a.y, { t: 0 });
  v.move(a.x + 30, a.y + 30, { t: 10 });
  v.did();
  assert.equal(v.gestures.escape(), true, 'Escape ends a lifted Node');
  assert.deepEqual(v.did(), ['put back']);
  const before = v.pan();
  v.move(a.x + 60, a.y + 60, { t: 20 });
  v.up(a.x + 60, a.y + 60, { t: 30 });
  assert.deepEqual(v.did(), [], 'moving and letting go afterwards drops nothing');
  assert.deepEqual(v.pan(), before, 'and does not pan the map');
  assert.equal(v.gestures.pressing, false);
  assert.equal(v.gestures.escape(), false, 'nothing to end: Escape is the view\'s own');

  // The next press works as usual.
  v.down(a.x, a.y, { t: 100 });
  v.move(a.x + 30, a.y + 30, { t: 110 });
  assert.deepEqual(v.did(), [`lift a at ${a.x},${a.y}`, `carry ${a.x + 30},${a.y + 30}`]);
  v.up(a.x + 30, a.y + 30, { t: 120 });
  assert.deepEqual(v.did(), ['drop']);
}
{
  const v = make();
  v.host.selectedIds = ['b'];
  const a = v.mid('a');
  v.down(600, 500, { t: 0 });
  v.move(a.x, a.y, { t: 10 });
  assert.ok(v.selected().includes('a') && !v.selected().includes('x'), 'the box selected what it touches');
  assert.notDeepEqual(v.selected(), ['b']);
  v.did();
  assert.equal(v.gestures.escape(), true, 'Escape ends a selection box');
  assert.deepEqual(v.selected(), ['b'], 'with the selection it began with');
  assert.deepEqual(v.did(), ['box hidden']);
  v.move(a.x, a.y + 2, { t: 20 });
  v.up(a.x, a.y + 2, { t: 30 });
  assert.deepEqual(v.selected(), ['b'], 'moving on does not select it again');
}
{
  const v = make();
  v.host.selected = 'a';
  v.state.edge = 'right';
  const a = v.mid('a');
  v.down(a.x, a.y, { t: 0 });
  v.did();
  assert.equal(v.gestures.escape(), true, 'Escape ends a border drag');
  assert.deepEqual(v.did(), ['width back']);
  v.move(a.x + 20, a.y, { t: 10 });
  v.up(a.x + 20, a.y, { t: 20 });
  assert.deepEqual(v.did(), [], 'and it is not set on letting go');
}

// Mac: Ctrl+click opens the menu on the press; moving on does not lift a Node or start a box, and letting go ends
// whatever was running.
{
  const v = make();
  const a = v.mid('a');
  v.down(a.x, a.y, { t: 0, ctrl: true });
  v.menuEvent(a.x, a.y, { ctrl: true });
  v.did();
  v.move(a.x + 40, a.y + 40, { t: 10 });
  assert.deepEqual(v.did(), [], 'no lift after the menu');
  v.up(a.x + 40, a.y + 40, { t: 20 });
  assert.equal(v.state.lifting, false);
}

// The mouse leaves the map: the hover outline goes at once.
{
  const v = make();
  const n = v.mid('n');
  v.move(n.x, n.y, { t: 0 });
  assert.equal(v.gestures.hoverId, 'n');
  v.gestures.pointerLeave(false);
  assert.equal(v.gestures.hoverId, null);
  v.move(n.x, n.y, { t: 10 });
  assert.equal(v.gestures.hoverId, 'n');
  v.down(n.x, n.y, { t: 20 });
  v.gestures.pointerLeave(true);
  assert.equal(v.gestures.hoverId, 'n', 'a button is down (captured): the pointer is still the map\'s');
  v.up(n.x, n.y, { t: 30 });
}

// Another file opens: where the last tap landed, a tap waiting to be a double, a press on its way to a hold, are gone.
{
  const v = make();
  const a = v.mid('a');
  v.click(700, 500, { t: 0 });
  assert.ok(v.gestures.floatingPoint && v.gestures.blankTapAt);
  v.click(a.x, a.y, { t: 2000 });
  v.down(a.x, a.y, { t: 3000, type: 'touch' });
  assert.equal(v.waiting(), 1);
  v.gestures.reset();
  assert.equal(v.gestures.floatingPoint, null, 'the next paste does not land where the last file was tapped');
  assert.equal(v.gestures.blankTapAt, null);
  assert.equal(v.gestures.lastTapPoint, null);
  assert.equal(v.waiting(), 0, 'no hold left waiting');
  assert.equal(v.gestures.pressing, false);
  v.click(a.x, a.y, { t: 3100 });
  assert.deepEqual(v.did(), [], 'a tap right after is a first tap, not the second of a double');
}

// ---------------------------------------------------------------- the rules of the module
{
  const here = 'src';
  assert.ok(existsSync(join(here, 'space', 'gestures.ts')), 'run from obsidian-plugin/');
  const sources = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.ts$/.test(f) && !/\.test\.ts$/.test(f) ? [p] : [];
  });
  const files = sources(here).map((p) => p.split('\\').join('/'));
  assert.ok(files.length > 100, 'the sources were found');
  // Comments may say anything.
  const code = (p: string): string => readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

  // The map is panned and pinched by the gestures only (the keys zoom about the centre in view.ts; a reveal, a fit and
  // a jump are the viewport's other moves and have their own callers). While drawing, the pen has the fingers (inkpen.ts).
  const MOVES = /\.(?:panBy|pinch)\(/;
  assert.ok(MOVES.test('this.viewport.panBy(1, 2)') && MOVES.test('v.viewport.pinch(a, b, 2)') && !MOVES.test('panBy(dx: number'));
  const movers = files.filter((p) => !p.endsWith('/space/viewport.ts') && MOVES.test(code(p))).sort();
  assert.deepEqual(movers, ['src/space/gestures.ts', 'src/space/inkpen.ts'], 'who pans and pinches the map');

  // The view hands the pointers on: it keeps no pointer state and tells no gesture apart itself.
  const view = code('src/mapscreen.ts') + code('src/view.ts') + files.filter((p) => p.startsWith('src/screen/')).map(code).join('\n'); // the map screen, its parts and its Obsidian shell (S5)
  for (const kept of [/\bDragGesture\b/, /\bpointers\b/, /\bwheelAction\b/, /\bedgeScroll\b/, /\bdropTarget\b/, /\bresizeGesture\b/, /\bboxSelection\b/]) {
    assert.ok(!kept.test(view), `the map screen (src/mapscreen.ts, src/screen/, src/view.ts) has ${kept}: that is src/space/gestures.ts, nodedrag.ts or widthdrag.ts`);
  }
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel', 'contextmenu', 'touchstart', 'touchmove']) {
    assert.ok(new RegExp(`listen\\(until, el, '${type}', \\(e\\) => this\\.s\\.gestures\\.`).test(view), `the view hands ${type} to the gestures`);
  }

  // The gestures read the page through the surface (no global page, no Obsidian), so they run here; and they do not
  // write the document's tree: a drop and a new width are their own modules, typing is space/editing.ts.
  const own = code('src/space/gestures.ts');
  for (const banned of [/from 'obsidian'/, /\bwindow\./, /\bdocument\./, /\binstanceof\b/, /\bPlatform\b/, /from '\.\.\/edit'/, /\.change\(/, /\bDate\.now\b/]) {
    assert.ok(!banned.test(own), `src/space/gestures.ts has ${banned}`);
  }
  // A drop and a width drag never move the map.
  for (const p of ['src/space/nodedrag.ts', 'src/space/widthdrag.ts']) {
    for (const banned of [/from 'obsidian'/, /\.(?:panBy|zoomAt|pinch|jumpTo|fit|reveal|revealSoon)\(/, /\bsetTimeout\b/]) {
      assert.ok(!banned.test(code(p)), `${p} has ${banned}`);
    }
  }
}

// A phone: a tap on the page icon of the Node that is already selected opens its note in the note page (NP3, design
// note-preview.md). The first tap only selects, a tap beside the icon edits as before, and the icon has a 44 px touch area.
{
  const v = make({ mobile: true, note: true });
  const a = v.box('a');
  assert.equal(a.noteMark, true, 'the Node with a note has the icon');
  const icon = markRect(a)!;
  const at = (dx = 0, dy = 0) => v.viewport.toScreen({ x: icon.x + icon.w / 2 + dx, y: icon.y + icon.h / 2 + dy });
  let p = at();
  v.click(p.x, p.y, { type: 'touch', t: 0 });
  assert.deepEqual(v.selected(), ['a']);
  assert.deepEqual(v.did(), [], 'the first tap on the icon only selects the Node');
  p = at();
  v.click(p.x, p.y, { type: 'touch', t: 2000 });
  assert.deepEqual(v.did(), ['page a'], 'a tap on the icon of the selected Node opens the note page');
  // The touch area is 44 px high and reaches only the gap to the words on the left: a finger on the last letters edits.
  p = at(-5, 0);
  v.click(p.x, p.y, { type: 'touch', t: 4000 });
  assert.deepEqual(v.did(), ['page a'], 'a finger just left of the icon (the gap) opens the page');
  p = at(0, -10); // above the 14 px icon, still inside the (small) test box
  v.click(p.x, p.y, { type: 'touch', t: 4500 });
  assert.deepEqual(v.did(), ['page a'], 'the touch area is taller than the icon');
  p = at(-15, 0);
  v.click(p.x, p.y, { type: 'touch', t: 5000 });
  v.click(p.x, p.y, { type: 'touch', t: 5100 });
  assert.deepEqual(v.did(), ['edit a'], 'a tap on the words does not open the page, it edits as before');
  const b = v.box('a');
  const word = v.viewport.toScreen({ x: b.x + 6, y: b.y + b.h / 2 });
  v.click(word.x, word.y, { type: 'touch', t: 6000 });
  v.click(word.x, word.y, { type: 'touch', t: 6100 });
  assert.deepEqual(v.did(), ['edit a'], 'a tap on the words of the selected Node edits it, as before');
  // In multi-select a tap on the icon toggles the Node as anywhere on it.
  v.host.multiMode = true;
  p = at();
  v.click(p.x, p.y, { type: 'touch', t: 7000 });
  assert.deepEqual(v.did(), [], 'multi-select: no page');
  v.host.multiMode = false;
  v.host.selectedIds = ['a'];
  // A page that is open stays: a tap on the icon of another Node does nothing there (it is closed by hand).
  v.state.page = 'x';
  p = at();
  v.click(p.x, p.y, { type: 'touch', t: 8000 });
  assert.deepEqual(v.did(), [], 'with a page open, the icon opens nothing');
  v.state.page = null;
}

// The mouse: a click on the icon is a click on the Node (the hover window is the mouse's way to the note).
{
  const v = make({ note: true });
  const icon = markRect(v.box('a'))!;
  const p = v.viewport.toScreen({ x: icon.x + icon.w / 2, y: icon.y + icon.h / 2 });
  v.click(p.x, p.y, { t: 0 });
  v.click(p.x, p.y, { t: 2000 });
  assert.deepEqual(v.did(), [], 'a mouse click on the icon opens no page');
}

console.log('space gestures ok');

// ---------------------------------------------------------------- the lines between two things (C3)

{
  const quiet = (v: ReturnType<typeof make>): string[] => v.log.splice(0).filter((l) => !/^(apply|render|capture)/.test(l));
  const v = make({ lines: true });
  // A click on one selects it, a second one types its words; a click on blank lets go of it and makes no note.
  v.click(200, 450);
  v.click(200, 450);
  assert.deepEqual(quiet(v), ['line line', 'line line', 'line words']);
  v.click(200, 520);
  assert.deepEqual(quiet(v), ['line null']);
  // A Node comes first; with Ctrl a click is not for a line.
  const a = v.mid('a');
  v.click(a.x, a.y);
  assert.equal(v.host.selected, 'a');
  assert.deepEqual(quiet(v), []);
  v.click(200, 450, { ctrl: true });
  assert.deepEqual(quiet(v), []);
  // The dot in the hand: followed, let go, or put back with Escape and by a second finger's press.
  v.state.grab = 'dot';
  v.down(200, 200); v.move(240, 210); v.up(240, 210);
  assert.deepEqual(quiet(v), ['pull dot at 200,200', 'pulled 240,210', 'connected']);
  v.down(200, 200); v.move(240, 210);
  assert.equal(v.gestures.escape(), true);
  v.up(240, 210);
  assert.deepEqual(quiet(v), ['pull dot at 200,200', 'pulled 240,210', 'pull back']);
  // Near an edge the map runs only once the hand has moved: not under a press that is held.
  let tx = v.viewport.tx;
  v.down(795, 200); v.frame();
  assert.equal(v.viewport.tx, tx, 'held');
  v.move(796, 210); v.frame();
  assert.notEqual(v.viewport.tx, tx, 'pulled');
  v.up(796, 210);
  tx = v.viewport.tx; v.frame();
  assert.equal(v.viewport.tx, tx, 'let go');
  quiet(v);
  v.down(200, 200, { shift: true }); v.up(200, 200, { shift: true });
  assert.ok(!quiet(v).some((l) => l.startsWith('pull')), 'with Shift a press adds to the selection');
  v.state.grab = null;
  // Connect to… waits: a click is what it is connected to, a drag on a Node moves the view and carries nothing.
  v.host.selected = 'a';
  v.state.picking = true;
  const b = v.mid('b'), was = v.viewport.tx;
  v.click(b.x, b.y);
  assert.deepEqual([quiet(v), v.host.selected], [[`picked ${b.x},${b.y}`], 'a']);
  v.down(b.x, b.y); v.move(b.x + 40, b.y); v.move(b.x + 80, b.y); v.up(b.x + 80, b.y);
  assert.deepEqual(quiet(v), []);
  assert.ok(v.viewport.tx > was + 30, 'the view moved');
}

// The selected line itself in the hand, to bend it (C4): pulled, it follows; let go where it was pressed, it was a click
// on the line (a second one types its words).
{
  const quiet = (v: ReturnType<typeof make>): string[] => v.log.splice(0).filter((l) => !/^(apply|render|capture)/.test(l));
  const v = make({ lines: true });
  v.click(200, 450);
  quiet(v);
  v.state.grab = 'bend';
  v.click(200, 450);
  assert.deepEqual(quiet(v), ['pull bend at 200,450', 'connected', 'line line', 'line words']);
  const tx = v.viewport.tx;
  v.down(200, 450); v.move(240, 410); v.up(240, 410);
  assert.deepEqual(quiet(v), ['pull bend at 200,450', 'pulled 240,410', 'connected']);
  assert.equal(v.viewport.tx, tx, 'the map stayed');
}
