// The long press a finger uses to lift something (src/ui/long-press.ts). Run with `npm test`. A fake clock: no browser.

import assert from 'node:assert/strict';
import { HOLD_MS, HOLD_SLOP, longPress, Timers } from './long-press';

function clock(): Timers & { tick(ms: number): void } {
  let now = 0, next = 1;
  const due = new Map<number, { at: number; fn: () => void }>();
  return {
    set(fn, ms) { const id = next++; due.set(id, { at: now + ms, fn }); return id; },
    clear(h) { due.delete(h as number); },
    tick(ms) {
      now += ms;
      for (const [id, t] of [...due]) if (t.at <= now) { due.delete(id); t.fn(); }
    },
  };
}

assert.equal(HOLD_MS, 300, 'a hold is 300 ms (the same as on the map)');
assert.equal(HOLD_SLOP, 8, '…and the finger may move 8 px');

// A finger that stays fires once, after the hold.
{
  const c = clock(), log: string[] = [];
  const p = longPress({ x: 10, y: 10 }, { timers: c, fire: () => log.push('fire') });
  c.tick(299);
  assert.deepEqual(log, [], 'not before 300 ms');
  p.move(14, 14); // 5.7 px: inside the slop
  c.tick(1);
  assert.deepEqual(log, ['fire'], 'fires at 300 ms');
  assert.equal(p.fired, true);
  c.tick(1000);
  assert.deepEqual(log, ['fire'], 'only once');
  assert.equal(p.end(), true, 'end says it had fired');
}
// Moving more than 8 px first is a pan: no hold.
{
  const c = clock(), log: string[] = [];
  const p = longPress({ x: 0, y: 0 }, { timers: c, fire: () => log.push('fire') });
  p.move(8, 0);
  c.tick(300);
  assert.deepEqual(log, ['fire'], 'exactly 8 px is still a hold');
  const q = longPress({ x: 0, y: 0 }, { timers: c, fire: () => log.push('fire 2') });
  q.move(6, 7); // 9.2 px
  c.tick(500);
  assert.deepEqual(log, ['fire'], 'past 8 px before the hold: it is a pan, nothing fires');
  assert.equal(q.active, false);
  assert.equal(q.end(), false);
}
// Lifting the finger early is a tap.
{
  const c = clock(), log: string[] = [];
  const p = longPress({ x: 0, y: 0 }, { timers: c, fire: () => log.push('fire') });
  c.tick(100);
  assert.equal(p.end(), false, 'let go before the hold: a tap');
  c.tick(500);
  assert.deepEqual(log, [], 'and nothing fires later');
  // cancel() (a second finger, a cancelled pointer) does the same
  let fires = 0;
  const q = longPress({ x: 0, y: 0 }, { timers: c, fire: () => { fires++; } });
  q.cancel();
  c.tick(500);
  assert.equal(fires, 0);
}
// After it fired, moves are the caller's: they never un-fire it.
{
  const c = clock();
  const p = longPress({ x: 0, y: 0 }, { timers: c, fire: () => undefined });
  c.tick(300);
  p.move(200, 200);
  assert.equal(p.fired, true);
}
