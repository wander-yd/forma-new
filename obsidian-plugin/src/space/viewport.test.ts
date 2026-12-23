// The viewport: where the content is on screen, and the only code that moves it (src/space/viewport.ts).
// Run with `npm test`.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Edge, REVEAL_DELAY, RevealReason, Viewport, fitPan, mayReveal, revealShift } from './viewport';

/** A viewport over a 1000 x 600 view, with a clock that is moved by hand. */
function make(size = { w: 1000, h: 600 }) {
  let now = 0, next = 1, applied = 0;
  const timers = new Map<number, { at: number; f: () => void }>();
  const vp = new Viewport({
    size: () => size,
    apply: () => { applied++; },
    timers: {
      later: (f, ms) => { timers.set(next, { at: now + ms, f }); return next++; },
      cancel: (id) => { timers.delete(id); },
    },
  });
  const pass = (ms: number): void => {
    now += ms;
    for (const [id, t] of [...timers]) if (t.at <= now) { timers.delete(id); t.f(); }
  };
  return { vp, pass, size, applied: () => applied, waiting: () => timers.size };
}
const near = (a: number, b: number, what: string): void => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} is not ${b}`);

// ---------------------------------------------------------------- where it starts, and reading it
{
  const { vp } = make();
  assert.deepEqual(vp.pan, { tx: 40, ty: 40, scale: 1 }, 'a new viewport starts 40 px in, at 100%');
  assert.equal(vp.fitted, false, 'nothing was fitted yet');
  // The pan handed out is a copy: changing it does not move the view.
  const p = vp.pan;
  p.tx = 999; p.scale = 9;
  assert.deepEqual(vp.pan, { tx: 40, ty: 40, scale: 1 });
  // Nobody outside can write the numbers: they have no setter. (The write throws or is dropped, as the bundle is built.)
  for (const key of ['tx', 'ty', 'scale', 'fitted', 'pan'] as const) {
    try { (vp as unknown as Record<string, unknown>)[key] = 5; } catch { /* a TypeError in strict code */ }
    assert.deepEqual(vp.pan, { tx: 40, ty: 40, scale: 1 }, `${key} cannot be set from outside`);
    assert.equal(vp.fitted, false);
  }
}

// ---------------------------------------------------------------- content <-> screen
{
  const { vp, applied } = make();
  vp.jumpTo({ tx: -100, ty: 50, scale: 1.5 });
  assert.deepEqual(vp.pan, { tx: -100, ty: 50, scale: 1.5 });
  assert.equal(applied(), 0, 'a jump is drawn by the redraw that follows it');
  assert.deepEqual(vp.toScreen({ x: 200, y: 100 }), { x: 200, y: 200 });
  assert.deepEqual(vp.toWorld({ x: 200, y: 200 }), { x: 200, y: 100 });
  assert.deepEqual(vp.rectToScreen({ x: 200, y: 100, w: 40, h: 20 }), { x: 200, y: 200, w: 60, h: 30 });
  // The part of the content a view of this size shows.
  const seen = vp.visible({ w: 900, h: 600 });
  near(seen.x, 100 / 1.5, 'left'); near(seen.y, -50 / 1.5, 'top'); near(seen.w, 600, 'width'); near(seen.h, 400, 'height');
}

// ---------------------------------------------------------------- pan
{
  const { vp, applied } = make();
  vp.panBy(12, -7);
  assert.deepEqual(vp.pan, { tx: 52, ty: 33, scale: 1 });
  assert.equal(applied(), 1, 'one move, drawn once');
}

// ---------------------------------------------------------------- zoom
for (const start of [1, 1.5]) {
  const { vp, applied } = make();
  vp.jumpTo({ tx: -300, ty: -120, scale: start });
  const before = applied();
  const at = { x: 640, y: 210 };
  const under = vp.toWorld(at);
  vp.zoomAt(at, start * 1.3);
  near(vp.scale, start * 1.3, 'the new zoom');
  const after = vp.toWorld(at);
  near(after.x, under.x, 'the point under the pointer stays (x)');
  near(after.y, under.y, 'the point under the pointer stays (y)');
  assert.equal(applied() - before, 1);
  // The zoom stops at the ends of the range (Xmind's 10% to 500%).
  vp.zoomAt(at, 100);
  assert.equal(vp.scale, 5);
  vp.zoomAt(at, 0.0001);
  assert.equal(vp.scale, 0.1);
  near(vp.toWorld(at).x, under.x, 'still the same point at the smallest zoom');
}
// A view with its own range (a planner view need not zoom like the map).
{
  const vp = new Viewport({ size: () => ({ w: 100, h: 100 }), apply: () => {} }, { min: 0.5, max: 2 });
  vp.zoomAt({ x: 0, y: 0 }, 9);
  assert.equal(vp.scale, 2);
  vp.zoomAt({ x: 0, y: 0 }, 0.01);
  assert.equal(vp.scale, 0.5);
}

// A fit may go below the lowest zoom (a very wide space): zooming out must never zoom in.
{
  const { vp } = make();
  vp.jumpTo({ tx: 0, ty: 0, scale: 0.05 });
  const at = { x: 100, y: 100 };
  vp.zoomAt(at, 0.04);
  assert.ok(vp.scale <= 0.05, 'zooming out below the lowest zoom does not zoom in: ' + vp.scale);
  vp.zoomAt(at, 0.0501);
  near(vp.scale, 0.0501, 'a tiny zoom in goes where asked, not to the limit');
  vp.pinch(at, at, 0.049);
  assert.ok(vp.scale <= 0.0501 && vp.scale > 0.04, 'a pinch below the lowest zoom does not jump: ' + vp.scale);
  vp.zoomAt(at, 0.08);
  vp.zoomAt(at, 0.06);
  near(vp.scale, 0.06, 'pinching back in a gesture returns toward the fit');
  vp.zoomAt(at, 0.3);
  assert.equal(vp.scale, 0.3, 'zooming in goes up as asked');
  vp.zoomAt(at, 0.01);
  assert.equal(vp.scale, 0.1, 'back in the normal range the limit holds');
}
// With content to show, zooming out stops at half size, or lower where the whole of it needs that (owner, 2026-12-23).
{
  let content: { x: number; y: number; w: number; h: number } | null = { x: 0, y: 0, w: 400, h: 300 };
  const vp = new Viewport({ size: () => ({ w: 1000, h: 600 }), apply: () => {}, content: () => content });
  const at = { x: 500, y: 300 };
  vp.zoomAt(at, 0.01);
  assert.equal(vp.scale, 0.5, 'a small map stops at half size, though it fits long before');
  vp.zoomAt(at, 1);
  vp.pinch(at, at, 0.2);
  assert.equal(vp.scale, 0.5, 'a pinch too');
  content = { x: -100, y: 0, w: 4760, h: 1000 }; // fits at (1000 - 2 x 24) / 4760 = 0.2
  vp.zoomAt(at, 0.01);
  near(vp.scale, 0.2, 'a big map zooms out until all of it fits');
  content = { x: 0, y: 0, w: 19040, h: 1000 }; // 0.05
  vp.zoomAt(at, 0.01);
  near(vp.scale, 0.05, 'and a very big one past the lowest key level');
  // Below the stop already (a kept position, or Nodes were deleted): zooming out never zooms in.
  content = { x: 0, y: 0, w: 400, h: 300 };
  vp.zoomAt(at, 0.01);
  near(vp.scale, 0.05, 'zooming out stays where it is');
  vp.zoomAt(at, 0.3);
  near(vp.scale, 0.3, 'zooming in goes as asked');
  vp.zoomAt(at, 0.1);
  near(vp.scale, 0.1, 'and a pinch can go back to where it came from');
  vp.zoomAt(at, 0.8);
  vp.zoomAt(at, 0.01);
  assert.equal(vp.scale, 0.5, 'once in the normal range the stop holds');
  // A jump to another place forgets how low the last one was.
  vp.jumpTo({ tx: 0, ty: 0, scale: 0.2 });
  vp.zoomAt(at, 1);
  vp.jumpTo({ tx: 0, ty: 0, scale: 1 });
  vp.zoomAt(at, 0.01);
  assert.equal(vp.scale, 0.5);
  // A lower place from before is forgotten once the map changed: the new whole-map stop holds.
  content = { x: 0, y: 0, w: 400, h: 300 };
  vp.jumpTo({ tx: 0, ty: 0, scale: 0.2 });
  vp.zoomAt(at, 0.3);
  content = { x: 0, y: 0, w: 3808, h: 100 }; // fits at 0.25
  vp.zoomAt(at, 0.01);
  near(vp.scale, 0.25, 'not back to where it was before the map grew');
  // Nothing drawn: the range's own lowest zoom.
  content = null;
  vp.zoomAt(at, 0.01);
  assert.equal(vp.scale, 0.1);
}
// A scale that is not a number (two fingers that began on one point) changes nothing.
for (const bad of [NaN, Infinity, -Infinity]) {
  const { vp, applied } = make();
  vp.jumpTo({ tx: 10, ty: 20, scale: 1 });
  const before = applied();
  vp.zoomAt({ x: 5, y: 5 }, bad);
  assert.deepEqual(vp.pan, { tx: 10, ty: 20, scale: 1 }, 'zoomAt with ' + bad + ' changes nothing');
  vp.pinch({ x: 5, y: 5 }, { x: 5, y: 5 }, bad);
  assert.deepEqual(vp.pan, { tx: 10, ty: 20, scale: 1 }, 'pinch with ' + bad + ' and no move changes nothing');
  assert.equal(applied() - before, 2);
  assert.ok(Number.isFinite(vp.tx) && Number.isFinite(vp.ty) && vp.scale === 1, 'no NaN in the position for ' + bad);
  assert.equal(vp.scale, 1);
}
{
  // The fingers still pan when the zoom is ignored.
  const { vp } = make();
  vp.jumpTo({ tx: 10, ty: 20, scale: 1 });
  vp.pinch({ x: 5, y: 5 }, { x: 9, y: 9 }, NaN);
  assert.deepEqual(vp.pan, { tx: 14, ty: 24, scale: 1 });
}

// ---------------------------------------------------------------- two fingers: zoom about where they were, then follow them
{
  const { vp, applied } = make();
  vp.jumpTo({ tx: 10, ty: 20, scale: 1 });
  const before = applied();
  const from = { x: 200, y: 300 }, to = { x: 230, y: 280 };
  const under = vp.toWorld(from);
  vp.pinch(from, to, 2);
  assert.equal(vp.scale, 2);
  const now = vp.toWorld(to);
  near(now.x, under.x, 'the content between the fingers stays between them (x)');
  near(now.y, under.y, 'the content between the fingers stays between them (y)');
  assert.equal(applied() - before, 1, 'zoom and pan are drawn as one move');
}

// ---------------------------------------------------------------- fit
{
  // Content 400 x 200 at (-100, -50) in a 1000 x 600 view: 24 px clear all round, never above 150%.
  const content = { x: -100, y: -50, w: 400, h: 200 };
  assert.deepEqual(fitPan(content, { w: 1000, h: 600 }), { scale: 1.5, tx: (1000 - 600) / 2 + 150, ty: (600 - 300) / 2 + 75 });
  // Wide content: the width decides.
  const wide = fitPan({ x: 0, y: 0, w: 4760, h: 100 }, { w: 1000, h: 600 })!;
  near(wide.scale, 0.2, 'zoomed out to fit the width');
  near(wide.tx, 24, 'the left edge is 24 px in');
  near(wide.ty, (600 - 100 * 0.2) / 2, 'centred up and down');
  // No room, or nothing to fit: no answer.
  assert.equal(fitPan(content, { w: 48, h: 600 }), null);
  assert.equal(fitPan(content, { w: 1000, h: 0 }), null);
  assert.equal(fitPan(null, { w: 1000, h: 600 }), null);

  const { vp, applied } = make();
  assert.equal(vp.fit(null, { w: 1000, h: 600 }), false, 'nothing to fit yet');
  assert.equal(vp.fitted, false);
  assert.equal(vp.fit(content, { w: 0, h: 0 }), false, 'the view has no size yet');
  assert.equal(vp.fitted, false, 'so the next draw tries again');
  assert.deepEqual(vp.pan, { tx: 40, ty: 40, scale: 1 });
  assert.equal(vp.fit(content, { w: 1000, h: 600 }), true);
  assert.deepEqual(vp.pan, { tx: 350, ty: 225, scale: 1.5 });
  assert.equal(vp.fitted, true);
  assert.equal(applied(), 0, 'a fit is part of a draw: the draw that asked for it shows it');
  // A new file is fitted afresh.
  vp.unfit();
  assert.equal(vp.fitted, false);
  assert.deepEqual(vp.pan, { tx: 350, ty: 225, scale: 1.5 }, 'until then the view stays');
}

// ---------------------------------------------------------------- reveal: how far to move
{
  const view = { w: 1000, h: 600 };
  const shift = (x: number, y: number, w: number, h: number, typing = false, below = 0) => revealShift({ x, y, w, h }, view, typing, below);
  // In view, clear of the margin (max(20 px, 5%) = 50 px across, 30 px up and down): nothing moves.
  assert.deepEqual(shift(400, 300, 100, 40), { x: 0, y: 0 });
  // Past an edge: the least move that brings it inside the margin.
  assert.deepEqual(shift(980, 300, 100, 40), { x: 950 - 1080, y: 0 });
  assert.deepEqual(shift(-30, 300, 100, 40), { x: 80, y: 0 });
  assert.deepEqual(shift(400, 590, 100, 40), { x: 0, y: 570 - 630 });
  assert.deepEqual(shift(400, -100, 100, 40), { x: 0, y: 130 });
  // Bigger than the room: its middle goes to the middle.
  assert.deepEqual(shift(0, 0, 2000, 40), { x: 500 - 1000, y: 300 - 20 });
  // Less than a pixel: not worth a move.
  assert.deepEqual(shift(49.5, 300, 100, 40), { x: 0, y: 0 });
  // Typing: 64 px at the bottom are under the buttons, and an axis the text is not cut off on gets no margin, so a
  // keyboard that covers the caret does not pull a visible first column sideways.
  assert.deepEqual(shift(5, 300, 100, 40, true, 64), { x: 0, y: 0 });
  assert.deepEqual(shift(5, 520, 100, 40, true, 64), { x: 0, y: 506 - 560 });
  assert.deepEqual(shift(5, 520, 100, 40, false, 0), { x: 45, y: 0 }, 'not typing: the margin applies on both axes');
  // The bar fixed at the top (40 px, T1) covers the top of the view the way the buttons cover the bottom: a caret under it
  // is brought down below it; a caret clear of it does not move the view (opening or closing the bar moves nothing).
  assert.deepEqual(revealShift({ x: 5, y: 10, w: 100, h: 20 }, view, true, 64, 40), { x: 0, y: 30 }, 'a caret under the bar is brought under its edge');
  assert.deepEqual(revealShift({ x: 5, y: 41, w: 100, h: 20 }, view, true, 64, 40), { x: 0, y: 0 }, 'a caret just below the bar stays');
  assert.deepEqual(revealShift({ x: 5, y: 100, w: 100, h: 20 }, view, true, 64, 40), { x: 0, y: 0 }, 'a caret in the open space stays');
  assert.deepEqual(revealShift({ x: 5, y: 10, w: 100, h: 20 }, view, true, 64, 0), { x: 0, y: 0 }, 'without a bar the same caret is in view');
  // No view, or the buttons cover all of it: nothing to do.
  assert.deepEqual(revealShift({ x: 5000, y: 0, w: 10, h: 10 }, { w: 0, h: 600 }, false), { x: 0, y: 0 });
  assert.deepEqual(revealShift({ x: 5000, y: 0, w: 10, h: 10 }, { w: 300, h: 60 }, true, 64), { x: 0, y: 0 });
}

// ---------------------------------------------------------------- reveal: who may ask
{
  const moves: RevealReason[] = ['navigate', 'caret', 'editor', 'keyboard'];
  const stays: RevealReason[] = ['resize', 'content'];
  for (const r of moves) assert.equal(mayReveal(r), true, `${r} may move the view`);
  for (const r of stays) assert.equal(mayReveal(r), false, `${r} never moves the view`);

  const off = { rect: { x: 1500, y: 300, w: 100, h: 40 }, typing: false };
  for (const r of moves) {
    const { vp, applied } = make();
    assert.equal(vp.reveal(r, off), true);
    assert.deepEqual(vp.pan, { tx: 40 + 950 - 1600, ty: 40, scale: 1 }, `${r}: the least move that shows it`);
    assert.equal(applied(), 1);
    assert.equal(vp.reveal(r, { rect: { x: 400, y: 300, w: 100, h: 40 }, typing: false }), false, 'already in view: no move');
    assert.equal(vp.reveal(r, null), false, 'nothing to show: no move');
    assert.equal(applied(), 1);
  }
  for (const r of stays) {
    const { vp, applied } = make();
    assert.equal(vp.reveal(r, off), false);
    assert.deepEqual(vp.pan, { tx: 40, ty: 40, scale: 1 }, `${r}: the view stays where the user put it`);
    assert.equal(applied(), 0);
  }
}

// ---------------------------------------------------------------- reveal in a moment
{
  assert.equal(REVEAL_DELAY, 200);
  const off = { rect: { x: 1500, y: 300, w: 100, h: 40 }, typing: false };
  const ask = (current = true, target: typeof off | null = off) => ({ current: () => current, target: () => target });

  // After the delay, once.
  {
    const { vp, pass, applied } = make();
    vp.revealSoon('navigate', ask());
    assert.equal(vp.revealPending, true);
    pass(199);
    assert.equal(vp.tx, 40, 'not yet');
    pass(1);
    assert.equal(vp.tx, 40 + 950 - 1600);
    assert.equal(vp.revealPending, false);
    pass(1000);
    assert.equal(applied(), 1);
  }
  // What it is about is asked when the delay is over, not when it is requested.
  {
    const { vp, pass } = make();
    let rect = { x: 1500, y: 300, w: 100, h: 40 };
    vp.revealSoon('caret', { current: () => true, target: () => ({ rect, typing: false }) });
    rect = { x: 2500, y: 300, w: 100, h: 40 };
    pass(200);
    assert.equal(vp.tx, 40 + 950 - 2600);
  }
  // A request that is no longer about what it was made for does nothing (the selection or the editor changed).
  {
    const { vp, pass, applied } = make();
    let fresh = true;
    vp.revealSoon('navigate', { current: () => fresh, target: () => off });
    fresh = false;
    pass(200);
    assert.deepEqual(vp.pan, { tx: 40, ty: 40, scale: 1 });
    assert.equal(applied(), 0);
  }
  // A newer request takes the place of the old one: an old one is never retargeted, and they never add up.
  {
    const { vp, pass, waiting } = make();
    vp.revealSoon('navigate', ask());
    pass(150);
    vp.revealSoon('navigate', { current: () => true, target: () => ({ rect: { x: 400, y: 900, w: 100, h: 40 }, typing: false }) });
    assert.equal(waiting(), 1);
    pass(150);
    assert.deepEqual(vp.pan, { tx: 40, ty: 40, scale: 1 }, 'the first one is gone, the second is not due yet');
    pass(50);
    assert.deepEqual(vp.pan, { tx: 40, ty: 40 + 570 - 940, scale: 1 });
  }
  // Cancelled: by hand, and by a request with nothing to show.
  {
    const { vp, pass, waiting } = make();
    vp.revealSoon('navigate', ask());
    vp.cancelReveal();
    assert.equal(vp.revealPending, false);
    assert.equal(waiting(), 0);
    vp.revealSoon('navigate', ask());
    vp.revealSoon('navigate', null);
    assert.equal(vp.revealPending, false);
    pass(500);
    assert.deepEqual(vp.pan, { tx: 40, ty: 40, scale: 1 });
  }
  // A reason that may not move the view is ignored altogether: it starts nothing and stops nothing. So a table border
  // dragged while the caret is off screen does not pan (R2), and a move asked for just before it still happens.
  for (const r of ['resize', 'content'] as const) {
    const { vp, pass, waiting } = make();
    vp.revealSoon(r, ask());
    assert.equal(vp.revealPending, false, `${r} starts nothing`);
    assert.equal(waiting(), 0);
    vp.revealSoon('caret', ask());
    vp.revealSoon(r, ask());
    vp.revealSoon(r, null);
    assert.equal(vp.revealPending, true, `${r} stops nothing`);
    pass(200);
    assert.equal(vp.tx, 40 + 950 - 1600);
  }
}

// With no clock given, the page's own timers are used (Node's here), and a reveal that waits can be dropped.
{
  let applied = 0;
  const vp = new Viewport({ size: () => ({ w: 1000, h: 600 }), apply: () => { applied++; }, timers: { later: () => 1, cancel: () => {} } });
  vp.cancelReveal();
  vp.revealSoon('navigate', { current: () => true, target: () => ({ rect: { x: 1500, y: 300, w: 100, h: 40 }, typing: false }) });
  assert.equal(vp.revealPending, true);
  vp.cancelReveal();
  assert.equal(vp.revealPending, false);
  assert.equal(applied, 0);
}

// ---------------------------------------------------------------- the boundary: one owner
// Only src/space/viewport.ts changes tx / ty / scale. Everything else reads them and asks the viewport to move.
{
  const here = 'src';
  assert.ok(existsSync(join(here, 'space', 'viewport.ts')), 'run from obsidian-plugin/');
  const sources = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.(ts|mjs)$/.test(f) && !/\.test\.ts$/.test(f) ? [p] : [];
  });
  const files = [...sources(here), ...sources('smoke')].map((p) => p.split('\\').join('/'));
  assert.ok(files.length > 100, 'the sources were found');
  // `x.tx = `, `x.ty += `, `x.scale *= `, `x.tx++`, `x['tx'] = `: a write. `===`, `=>` and a `tx:` in an object are not,
  // and neither is the CSS property `style.scale`.
  const WRITE = /(?<!\bstyle)(?:\.(?:tx|ty|scale)|\[\s*['"](?:tx|ty|scale)['"]\s*\])\s*(?:[-+*/]?=(?![=>])|\+\+|--)/;
  // A field of a class called tx or ty: a second viewport in the making.
  const FIELD = /^\s*(?:private|protected|public)\s+(?:readonly\s+)?(?:tx|ty)\b/m;
  // Comments may say anything.
  const code = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  for (const write of ['this.tx += dx;', 'v.ty = 3', 'at.scale *= 2;', 'v.tx++', "v['scale'] = 2", '  private tx = 40;']) {
    assert.ok(WRITE.test(code(write)) || FIELD.test(code(write)), `a write is found: ${write}`);
  }
  for (const read of ['a.tx === b.tx', 'const p = { tx: v.tx, ty: v.ty, scale: v.scale };', 'if (v.scale == 1) f((p) => p.scale)', 'readonly tx: number;',
    "el.style.scale = '1';", '// old: this.tx += dx', '/* v.scale = 2 */ go();']) {
    assert.ok(!WRITE.test(code(read)) && !FIELD.test(code(read)), `a read is let through: ${read}`);
  }
  const owner = files.filter((p) => p.endsWith('/space/viewport.ts'));
  assert.equal(owner.length, 1);
  assert.ok(WRITE.test(code(readFileSync(owner[0], 'utf8'))), 'the viewport does write them');
  for (const p of files) {
    if (p === owner[0]) continue;
    const line = code(readFileSync(p, 'utf8')).split('\n').find((l) => WRITE.test(l) || FIELD.test(l));
    assert.equal(line, undefined, `${p} moves the view itself (${line?.trim()}): ask src/space/viewport.ts`);
  }
}

// ---------------------------------------------------------------- a page's top and left edge (a hard stop)
{
  // The top-left corner of a page is at content (100, 50); the view keeps it at least 48 px / 32 px from its own left / top
  // (where Back to top puts it). Right and down are free.
  const edge = { x: 100, y: 50, left: 48, top: 32 };
  let applied = 0;
  const mk = () => {
    const vp = new Viewport({ size: () => ({ w: 1000, h: 600 }), apply: () => { applied++; }, edge: () => edge });
    vp.jumpTo({ tx: 48 - 100, ty: 32 - 50, scale: 1 }); // Back to top
    return vp;
  };
  let vp = mk();
  vp.panBy(500, 400);
  assert.deepEqual([vp.tx, vp.ty], [-52, -18], 'dragging right and down (the content going further right and down) stops at the edge');
  vp.panBy(-300, -200);
  assert.deepEqual([vp.tx, vp.ty], [-352, -218], 'dragging the other way (towards the right and down of the page) is free');
  vp.panBy(100000, 0);
  assert.equal(vp.tx, -52, 'a huge drag left stops at the edge');
  vp.panBy(0, 100000);
  assert.equal(vp.ty, -18, 'a huge drag up stops at the edge');
  vp.panBy(-30, 0);
  assert.equal(vp.tx, -82, 'then it moves away again at once, no sticking');

  // Zoom: the edge keeps its margin in screen px, at any zoom.
  vp = mk();
  vp.zoomAt({ x: 500, y: 300 }, 2);
  assert.ok(vp.tx <= 48 - 100 * 2 + 1e-9 && vp.ty <= 32 - 50 * 2 + 1e-9, 'zoomed in about the middle: the corner is not pulled right of its margin');
  vp.zoomAt({ x: 900, y: 500 }, 0.5);
  assert.ok(vp.tx <= 48 - 100 * 0.5 + 1e-9 && vp.ty <= 32 - 50 * 0.5 + 1e-9, 'zoomed out: the corner stays within its margin');
  // At the edge, zooming out about a point inside the page keeps the corner exactly on its margin (not pulled in).
  vp = mk();
  vp.zoomAt({ x: 500, y: 300 }, 0.5);
  near(vp.tx, 48 - 100 * 0.5, 'zoomed out at the edge: tx on the margin');
  near(vp.ty, 32 - 50 * 0.5, 'zoomed out at the edge: ty on the margin');
  vp.zoomAt({ x: 500, y: 300 }, 2);
  assert.ok(vp.tx <= 48 - 100 * 2 + 1e-9, 'zoomed in again: still not past the margin');
  // A reveal that the edge stops completely does not claim to have moved the view.
  vp = mk();
  assert.equal(vp.reveal('navigate', { rect: { x: -300, y: 100, w: 50, h: 20 }, typing: false }), false, 'the edge stopped the whole move: nothing moved');

  // Pinch: two fingers moving the content right drag it only as far as the edge.
  vp = mk();
  vp.pinch({ x: 300, y: 300 }, { x: 700, y: 500 }, 1.2);
  assert.ok(vp.tx <= 48 - 100 * vp.scale + 1e-9 && vp.ty <= 32 - 50 * vp.scale + 1e-9, 'a pinch that drags the page right and down stops at the edge');

  // A jump (a followed link) and a fit go no further either.
  vp = mk();
  vp.jumpTo({ tx: 400, ty: 300, scale: 1 });
  assert.deepEqual([vp.tx, vp.ty], [-52, -18], 'a jump to a place left of the edge lands on the edge');
  vp.jumpTo({ tx: -900, ty: -700, scale: 1 });
  assert.deepEqual([vp.tx, vp.ty], [-900, -700], 'a jump to the right and below is as given');

  // Opening: a remembered view left of the edge (made before the edge existed) opens on the edge.
  vp = new Viewport({ size: () => ({ w: 1000, h: 600 }), apply: () => {}, edge: () => edge });
  vp.open({ x: 100, y: 50, w: 500, h: 300 }, { w: 1000, h: 600 }, { tx: 300, ty: 200, scale: 1 }, null);
  assert.deepEqual([vp.tx, vp.ty], [-52, -18], 'a remembered view beyond the edge is brought back to it');
  vp.open({ x: 100, y: 50, w: 500, h: 300 }, { w: 1000, h: 600 }, null, { tx: -52, ty: -18, scale: 1 });
  assert.deepEqual([vp.tx, vp.ty], [-52, -18], 'a page opens at its top: exactly on the edge, so Back to top is the edge');

  // A reveal (the caret) goes where it must, and the edge holds there too.
  vp = mk();
  vp.panBy(-600, -400);
  assert.ok(vp.reveal('navigate', { rect: { x: -400, y: -200, w: 50, h: 20 }, typing: false }), 'a reveal still moves the view');
  assert.ok(vp.tx <= -52 && vp.ty <= -18, 'and not past the edge');

  // The edge may change (a Node dragged out beyond it): the next move uses the new one.
  let e: typeof edge | null = { ...edge };
  vp = new Viewport({ size: () => ({ w: 1000, h: 600 }), apply: () => {}, edge: () => e });
  vp.panBy(1000, 0);
  assert.equal(vp.tx, 48 - 100, 'edge 100');
  e = { ...edge, x: -200 };
  vp.panBy(1000, 0);
  assert.equal(vp.tx, 48 + 200, 'a Node further left moved the edge with it');
  // A mind map has no edge: nothing is stopped.
  e = null;
  vp.panBy(5000, 5000);
  assert.ok(vp.tx > 5000 && vp.ty > 4900, 'no edge, no limit (a mind map)');

  // The pan applies once per move and a stopped move still draws (the owner's view may need the same frame).
  const before = applied;
  vp = mk();
  vp.panBy(1, 1);
  assert.equal(applied, before + 1, 'one apply for one move');
}

// ---------------------------------------------------------------- a page's right and bottom limit (one screen past its last thing)
{
  // The page ends at content (1100, 750); the view may show up to one screen beyond: its left edge goes no further right than
  // that end (so the last thing can sit at the view's left edge, and no more), at any zoom.
  const edge: Edge = { x: 100, y: 50, left: 48, top: 32, far: { x: 1100, y: 750 } };
  let e: Edge | null = edge;
  const vp = new Viewport({ size: () => ({ w: 1000, h: 600 }), apply: () => {}, edge: () => e });
  vp.jumpTo({ tx: 48 - 100, ty: 32 - 50, scale: 1 });
  vp.panBy(-100000, 0);
  assert.equal(vp.tx, -1100, 'far to the right: the end of the page is at the left edge of the view');
  vp.panBy(0, -100000);
  assert.equal(vp.ty, -750, 'far down: the same');
  assert.equal(vp.visible({ w: 1000, h: 600 }).x + 1000, 2100, 'so the view shows one screen of nothing past the last thing');
  vp.panBy(30, 0);
  assert.equal(vp.tx, -1070, 'it moves back at once, no sticking');
  vp.zoomAt({ x: 500, y: 300 }, 0.5);
  assert.ok(vp.tx >= -1100 * 0.5 - 1e-9 && vp.ty >= -750 * 0.5 - 1e-9, 'zoomed out, the limit holds at the new zoom');
  vp.zoomAt({ x: 500, y: 300 }, 2);
  vp.panBy(-100000, -100000);
  assert.deepEqual([vp.tx, vp.ty], [-2200, -1500], 'zoomed in, the end is further away in px');
  vp.jumpTo({ tx: -90000, ty: -90000, scale: 1 });
  assert.deepEqual([vp.tx, vp.ty], [-1100, -750], 'a jump or a remembered view beyond the end comes back to it');
  // Something put near the end moves it: the limit follows at the next move.
  e = { ...edge, far: { x: 2500, y: 750 } };
  vp.panBy(-100000, 0);
  assert.equal(vp.tx, -2500, 'the page grew');
  // The setting's extra space: [hold] px of the page stay in view at the end, at any zoom (Medium: a quarter of the view empty).
  e = { ...edge, hold: { x: 750, y: 450 } };
  vp.jumpTo({ tx: -90000, ty: -90000, scale: 1 });
  assert.deepEqual([vp.tx, vp.ty], [-350, -300], 'the view stops sooner: only a quarter of it is empty past the last thing');
  vp.zoomAt({ x: 500, y: 300 }, 2);
  vp.panBy(-100000, -100000);
  assert.deepEqual([vp.tx, vp.ty], [-2200 + 750, -1500 + 450], 'zoomed in: the page end moves with the zoom, the held px do not');
  // No far end given (older callers) or no edge at all: free.
  e = { x: 100, y: 50, left: 48, top: 32 };
  vp.panBy(-100000, -100000);
  assert.ok(vp.tx < -90000, 'no far end: free to the right');
  e = null;
  vp.panBy(-100000, 0);
  assert.ok(vp.tx < -190000, 'no edge: a mind map');
}

console.log('space viewport ok');
