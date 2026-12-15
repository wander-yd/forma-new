import assert from 'node:assert/strict';
import { CardRest, NEST_MS } from './rest';

// A pointer resting on a card before a drop there nests (B2's rule, used by a map drag over a board in K1).
const clock = () => {
  let now = 0, next = 1;
  const due = new Map<number, { at: number; fn: () => void }>();
  return {
    timers: {
      set: (fn: () => void, ms: number) => { const h = next++; due.set(h, { at: now + ms, fn }); return h; },
      clear: (h: unknown) => { due.delete(h as number); },
    },
    tick(ms: number) {
      now += ms;
      for (const [h, d] of [...due]) if (d.at <= now) { due.delete(h); d.fn(); }
    },
  };
};

{
  // A rest of NEST_MS on one card lights it; moving less than 8 px keeps the timer, a bigger move starts it again.
  const c = clock();
  const lit: string[] = [];
  const rest = new CardRest(c.timers, card => { lit.push(card); return true; });
  assert.equal(rest.at('a', false, 10, 10), null);
  c.tick(NEST_MS - 1);
  assert.equal(rest.at('a', false, 15, 13), null, 'a small move keeps the rest');
  c.tick(1);
  assert.deepEqual(lit, ['a']);
  assert.equal(rest.lit, 'a');
  // Lit: the light stays anywhere on the card, however far the pointer moves on it.
  assert.equal(rest.at('a', true, 90, 40), 'a');
  assert.equal(rest.at(null, true, 95, 44), 'a', 'on the lit card where nothing else takes it');
  // Off the card: dark at once.
  assert.equal(rest.at(null, false, 300, 300), null);
  assert.equal(rest.lit, null);
  console.log('ok - resting on a card lights it');
}

{
  // A slow pass is no rest: a move of 8 px or more before the light starts the timer again.
  const c = clock();
  const lit: string[] = [];
  const rest = new CardRest(c.timers, card => { lit.push(card); return true; });
  rest.at('a', false, 0, 0);
  c.tick(300);
  rest.at('a', false, 8, 0);
  c.tick(300);
  assert.deepEqual(lit, [], 'the timer started again at the move');
  c.tick(200);
  assert.deepEqual(lit, ['a']);
  // Another card puts the light out and rests on that one.
  const other = new CardRest(c.timers, () => true);
  other.at('a', false, 0, 0);
  c.tick(NEST_MS);
  assert.equal(other.at('b', false, 0, 30), null, 'another card: the old light goes');
  c.tick(NEST_MS);
  assert.equal(other.lit, 'b');
  console.log('ok - a slow pass or another card is no rest');
}

{
  // A card inside the lit one: the outer light stays while the pointer rests on it, until the inner one lights up.
  const c = clock();
  const rest = new CardRest(c.timers, () => true);
  rest.at('outer', false, 0, 0);
  c.tick(NEST_MS);
  assert.equal(rest.at('inner', true, 20, 20), 'outer');
  c.tick(NEST_MS - 1);
  assert.equal(rest.lit, 'outer');
  c.tick(1);
  assert.equal(rest.lit, 'inner');
  console.log('ok - a card inside the lit card takes the light after its own rest');
}

{
  // The light is refused (the card is gone, or the pointer left it while still): nothing lights; stop forgets all.
  const c = clock();
  const rest = new CardRest(c.timers, () => false);
  rest.at('a', false, 0, 0);
  c.tick(NEST_MS);
  assert.equal(rest.lit, null);
  const ok = new CardRest(c.timers, () => true);
  ok.at('a', false, 0, 0);
  ok.stop();
  c.tick(NEST_MS);
  assert.equal(ok.lit, null, 'stopped before the rest was over');
  ok.at('b', false, 0, 0);
  c.tick(NEST_MS);
  ok.stop();
  assert.equal(ok.lit, null);
  console.log('ok - a refused light or a stop leaves no card lit');
}
