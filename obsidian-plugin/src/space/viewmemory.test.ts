// Where each file was last seen on screen (src/space/viewmemory.ts), and the viewport opening there. Run with `npm test`.

import assert from 'node:assert/strict';
import { MAX_REMEMBERED, VIEW_KEY, ViewMemory, usable, type KeyValue } from './viewmemory';
import { Viewport } from './viewport';

function store(): KeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, get: (k) => data.get(k) ?? null, set: (k, v) => { data.set(k, v); } };
}

// ---------------------------------------------------------------- remembering a file's position
{
  const kv = store();
  const m = new ViewMemory(kv);
  assert.equal(m.get('a.forma'), null, 'a file never seen has no position');
  m.set('a.forma', { tx: -120, ty: 35.5, scale: 0.6 });
  assert.deepEqual(m.get('a.forma'), { tx: -120, ty: 35.5, scale: 0.6 });
  assert.equal(m.get('b.forma'), null, 'another file is not touched');
  // A new memory over the same store (Obsidian restarted) finds it again.
  assert.deepEqual(new ViewMemory(kv).get('a.forma'), { tx: -120, ty: 35.5, scale: 0.6 }, 'it outlives the object');
  m.set('a.forma', { tx: 1, ty: 2, scale: 1 });
  assert.deepEqual(new ViewMemory(kv).get('a.forma'), { tx: 1, ty: 2, scale: 1 }, 'the newest position wins');
}
{
  // Bad data is never handed out: the map must not open at NaN or nowhere.
  const kv = store();
  kv.set(VIEW_KEY, '{not json');
  assert.equal(new ViewMemory(kv).get('a.forma'), null, 'unreadable storage: no position');
  kv.set(VIEW_KEY, JSON.stringify({ 'a.forma': { tx: 'x', ty: 0, scale: 1, t: 1 }, 'b.forma': { tx: 0, ty: 0, scale: 0, t: 1 }, 'c.forma': { tx: 0, ty: 0, scale: 1e9, t: 1 }, 'd.forma': { tx: null, ty: 0, scale: 1, t: 1 } }));
  for (const f of ['a', 'b', 'c', 'd']) assert.equal(new ViewMemory(kv).get(`${f}.forma`), null, `${f}: a number that is not usable`);
  const m = new ViewMemory(kv);
  m.set('x.forma', { tx: NaN, ty: 0, scale: 1 });
  m.set('y.forma', { tx: 0, ty: 0, scale: Infinity });
  assert.equal(m.get('x.forma'), null, 'NaN is not kept');
  assert.equal(m.get('y.forma'), null, 'Infinity is not kept');
  const thrower: KeyValue = { get: () => { throw new Error('denied'); }, set: () => { throw new Error('full'); } };
  const t = new ViewMemory(thrower);
  assert.equal(t.get('a.forma'), null, 'a store that throws: no position');
  t.set('a.forma', { tx: 0, ty: 0, scale: 1 }); // must not throw
}
{
  // The oldest files are forgotten past the cap.
  let now = 1000;
  const kv = store();
  const m = new ViewMemory(kv, () => now++);
  for (let i = 0; i < MAX_REMEMBERED + 5; i++) m.set(`f${i}.forma`, { tx: i, ty: 0, scale: 1 });
  const again = new ViewMemory(kv);
  assert.equal(again.get('f0.forma'), null, 'the oldest is forgotten');
  assert.deepEqual(again.get(`f${MAX_REMEMBERED + 4}.forma`), { tx: MAX_REMEMBERED + 4, ty: 0, scale: 1 }, 'the newest stays');
}

// ---------------------------------------------------------------- is a remembered position still any good?
{
  const content = { x: 0, y: 0, w: 1000, h: 800 };
  const view = { w: 800, h: 600 };
  assert.ok(usable({ tx: 40, ty: 40, scale: 1 }, content, view), 'the content is in view');
  assert.ok(usable({ tx: -900, ty: -700, scale: 1 }, content, view), 'a corner of it is in view');
  assert.ok(!usable({ tx: -5000, ty: 40, scale: 1 }, content, view), 'the content is far to the left');
  assert.ok(!usable({ tx: 40, ty: 5000, scale: 1 }, content, view), 'the content is far above');
  assert.ok(!usable({ tx: 40, ty: 40, scale: 0 }, content, view), 'no zoom');
  assert.ok(!usable({ tx: NaN, ty: 40, scale: 1 }, content, view), 'NaN');
  assert.ok(!usable({ tx: 40, ty: 40, scale: 1 }, null, view), 'nothing to look at');
}

// ---------------------------------------------------------------- the viewport opens where it was
{
  const content = { x: 0, y: 0, w: 2000, h: 1000 };
  const view = { w: 800, h: 600 };
  const mk = () => new Viewport({ size: () => view, apply: () => {} });

  const fresh = mk();
  assert.equal(fresh.open(content, view, null), true, 'nothing remembered: it fits');
  assert.ok(fresh.scale < 0.4 && fresh.fitted, 'the whole map is in view');
  assert.equal(fresh.touched, false, 'a fit is not the user\'s own position');

  const was = { tx: -300, ty: -120, scale: 1.25 };
  const back = mk();
  assert.equal(back.open(content, view, was), true);
  assert.deepEqual(back.pan, was, 'the remembered position is where it opens');
  assert.equal(back.fitted, true, 'and the next draw does not fit over it');

  const lost = mk();
  lost.open(content, view, { tx: -90000, ty: 0, scale: 1 });
  assert.ok(lost.scale < 0.4, 'a position that shows none of the map fits instead');

  const unsized = mk();
  assert.equal(unsized.open(content, { w: 0, h: 0 }, was), false, 'no size yet: nothing opens, the draw asks again');
  assert.equal(unsized.fitted, false);

  // A page (docs/design/page-space.md) opens at its top left, at 100%, unless it was seen somewhere on this device.
  const top = { tx: 48, ty: 32, scale: 1 };
  const page = mk();
  assert.equal(page.open(content, view, null, top), true);
  assert.deepEqual(page.pan, top, 'a page opens at its top, not fitted');
  assert.equal(page.fitted, true, 'and the next draw does not fit over it');
  assert.equal(page.touched, false, 'nor is it the user\'s own position');
  const pageBack = mk();
  pageBack.open(content, view, was, top);
  assert.deepEqual(pageBack.pan, was, 'where it was seen last still wins');
  const pageLost = mk();
  pageLost.open(content, view, { tx: -90000, ty: 0, scale: 1 }, top);
  assert.deepEqual(pageLost.pan, top, 'a lost position goes to the top');
  assert.equal(mk().open(content, { w: 0, h: 0 }, null, top), false, 'no size yet: the page does not open either');
}

// ---------------------------------------------------------------- what counts as the user's own move
{
  const view = { w: 800, h: 600 };
  const vp = new Viewport({ size: () => view, apply: () => {} });
  vp.open({ x: 0, y: 0, w: 2000, h: 1000 }, view, null);
  assert.equal(vp.touched, false);
  vp.panBy(10, 0);
  assert.equal(vp.touched, true, 'a drag');
  vp.unfit();
  assert.equal(vp.touched, false, 'a new file starts untouched');
  vp.zoomAt({ x: 0, y: 0 }, 2);
  assert.equal(vp.touched, true, 'a zoom');
  vp.unfit();
  vp.pinch({ x: 0, y: 0 }, { x: 5, y: 5 }, 1.2);
  assert.equal(vp.touched, true, 'a pinch');
  vp.unfit();
  vp.jumpTo({ tx: 1, ty: 2, scale: 1 });
  assert.equal(vp.touched, true, 'a jump (a link)');
  // The view following the caret, or a new Node, is the program's move: the map still fits next time.
  vp.unfit();
  assert.equal(vp.reveal('caret', { rect: { x: 5000, y: 5000, w: 50, h: 20 }, typing: true }), true, 'the view moved');
  assert.equal(vp.touched, false, 'a reveal is not where the user put the view');
}

// ---------------------------------------------------------------- Recentre
{
  const view = { w: 800, h: 600 };
  const vp = new Viewport({ size: () => view, apply: () => {} });
  vp.open({ x: -3000, y: -2000, w: 6000, h: 4000 }, view, null);
  const target = { x: -200, y: -100, w: 400, h: 200 };
  assert.equal(vp.recentre(target, view), true);
  // The target is the middle of the view, whole, and no more than 150%.
  const s = vp.scale;
  assert.ok(s <= 1.5 + 1e-9 && s > 0);
  const mid = vp.toScreen({ x: 0, y: 0 });
  assert.ok(Math.abs(mid.x - 400) < 1e-6 && Math.abs(mid.y - 300) < 1e-6, 'the middle of the target is the middle of the view');
  const tl = vp.toScreen({ x: target.x, y: target.y }), br = vp.toScreen({ x: target.x + target.w, y: target.y + target.h });
  assert.ok(tl.x >= 0 && tl.y >= 0 && br.x <= 800 && br.y <= 600, 'all of it is in view');
  assert.equal(vp.touched, true, 'it is a move of the user\'s: remembered');
  assert.equal(vp.recentre(null, view), false, 'nothing to go to');
  assert.equal(vp.recentre(target, { w: 0, h: 0 }), false, 'no room');
}
// ---- a file that moved is seen where it was last seen; a file made at its old place is not
{
  const kept = new Map<string, string>(), mem = new ViewMemory({ get: (k) => kept.get(k) ?? null, set: (k, v) => { kept.set(k, v); } });
  const at = (tx: number) => ({ tx, ty: 0, scale: 1 });
  mem.set('a/x.forma', at(1)); mem.set('a/b/y.forma', at(2)); mem.set('c/x.forma', at(3)); mem.set('ab.forma', at(4));
  mem.renamed('a/x.forma', 'c/x.forma');
  assert.deepEqual([mem.get('c/x.forma'), mem.get('a/x.forma')], [at(1), null]);
  mem.renamed('a', 'd');
  assert.deepEqual([mem.get('d/b/y.forma'), mem.get('a/b/y.forma'), mem.get('ab.forma')], [at(2), null, at(4)]);
}
console.log('viewmemory tests passed');
