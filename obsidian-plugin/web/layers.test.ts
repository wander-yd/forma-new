// The back gesture on a phone (web/layers.ts): it closes what is open on top of the map, one layer at a time, before it
// leaves the page. Run with `npm test`.

import assert from 'node:assert/strict';
import { Layers, type HistoryLike } from './layers';

(async () => {

/** A history that records what the page did. pop() is the back gesture (or the page's own back()): one entry less, then popstate. */
function setup(): { layers: Layers; log: string[]; depth(): number; pop(): void } {
  let depth = 0;
  const log: string[] = [];
  let layers!: Layers;
  const h: HistoryLike = { pushState: () => { depth++; log.push('push'); }, back: () => { log.push('back'); } };
  layers = new Layers(h);
  return {
    layers, log, depth: () => depth,
    pop() { depth--; layers.popped(); },
  };
}

// one layer: opened, then the back gesture closes it
{
  const s = setup();
  const closed: string[] = [];
  s.layers.open('page', () => closed.push('page'));
  assert.equal(s.depth(), 1, 'a layer is one history entry');
  s.pop();
  assert.deepEqual(closed, ['page'], 'the back gesture closed it');
  assert.equal(s.layers.depth, 0);
}

// a layer closed by the page itself (its own close button) takes its history entry away, and that is not a gesture
{
  const s = setup();
  const closed: string[] = [];
  s.layers.open('page', () => closed.push('page'));
  s.layers.closed('page');
  assert.deepEqual(s.log, ['push', 'back']);
  s.pop(); // the page's own back() arrives as a pop
  assert.deepEqual(closed, [], 'the layer was already closed: its close is not run again');
  assert.equal(s.layers.depth, 0);
  s.layers.closed('page'); // closing again is harmless
  assert.deepEqual(s.log, ['push', 'back']);
}

// two layers: the gesture closes the top one first
{
  const s = setup();
  const closed: string[] = [];
  s.layers.open('list', () => closed.push('list'));
  s.layers.open('page', () => closed.push('page'));
  s.layers.open('page', () => closed.push('again')); // already open: no second entry
  assert.equal(s.depth(), 2);
  s.pop();
  assert.deepEqual(closed, ['page']);
  s.pop();
  assert.deepEqual(closed, ['page', 'list']);
}

// a lower layer closed by the page while one above it stays open: its entry cannot be taken out of the middle, so it is left
// as it is and goes quietly when the layers above are gone (one more step back, which the person does not see)
{
  const s = setup();
  const closed: string[] = [];
  s.layers.open('list', () => closed.push('list'));
  s.layers.open('page', () => closed.push('page'));
  s.layers.closed('list');
  assert.equal(s.layers.depth, 1, 'only the page is open');
  assert.deepEqual(s.log, ['push', 'push'], 'no step back while the page is on top of it');
  s.pop();
  assert.deepEqual(closed, ['page']);
  assert.deepEqual(s.log, ['push', 'push', 'back'], 'the list entry left behind is stepped over');
  s.pop();
  assert.deepEqual(closed, ['page'], 'the list was closed already: not closed again');
}

// a gesture with no layer open is not ours: the page leaves as the person asked
{
  const s = setup();
  s.layers.popped();
  assert.equal(s.layers.depth, 0);
  assert.deepEqual(s.log, []);
}
// a layer opened right after another was closed (choosing a space closes the list, and the space shows a note page at once): the
// browser runs history.back() a moment later, so the new entry is pushed after it, or the back would take the new one away
{
  const s = setup();
  const closed: string[] = [];
  s.layers.open('list', () => closed.push('list'));
  s.layers.closed('list');
  s.layers.open('page', () => closed.push('page'));
  assert.deepEqual(s.log, ['push', 'back'], 'not pushed while a back is on its way');
  assert.equal(s.layers.depth, 1, 'but it counts as open');
  s.pop(); // the back arrives
  assert.deepEqual(s.log, ['push', 'back', 'push'], 'now it is pushed');
  s.pop(); // the person's Back
  assert.deepEqual(closed, ['page']);
}

// the page closes a layer that is still waiting to be pushed: nothing was pushed, so nothing is given back
{
  const s = setup();
  s.layers.open('list', () => {});
  s.layers.closed('list');
  s.layers.open('page', () => {});
  s.layers.closed('page');
  assert.equal(s.layers.depth, 0);
  s.pop();
  assert.deepEqual(s.log, ['push', 'back'], 'no entry for the page ever');
}

// a back that never comes (the browser had nothing to go back to) does not stop layers for good: they are pushed after a short wait
{
  const s = setup();
  s.layers.open('list', () => {});
  s.layers.closed('list');
  s.layers.open('page', () => {});
  await new Promise((r) => setTimeout(r, 700));
  assert.deepEqual(s.log, ['push', 'back', 'push']);
}
console.log('web layers ok');
})().catch((e) => { console.error(e); process.exit(1); });
