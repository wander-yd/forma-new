// The frame gate (Q2): what a save waits for, with a window whose frames and timers the test drives. Run with `npm test`.

import assert from 'node:assert/strict';
import { DrawnFrame } from './framegate';

function fakeWindow() {
  const frames: Array<() => void> = [];
  const timers: Array<{ f: () => void; ms: number }> = [];
  const win = {
    document: { visibilityState: 'visible' },
    requestAnimationFrame: (f: () => void) => { frames.push(f); return frames.length; },
    setTimeout: (f: () => void, ms: number) => { timers.push({ f, ms }); return timers.length; },
  };
  return {
    win: win as unknown as Window,
    hide: () => { win.document.visibilityState = 'hidden'; },
    /** The frame is drawn: its callbacks, then the timers of 0 ms set so far. */
    draw: () => { for (const f of frames.splice(0)) f(); for (const t of timers.splice(0).filter((x) => x.ms === 0)) t.f(); },
    /** The 200 ms fallback comes. */
    late: () => { for (const t of timers.splice(0)) t.f(); },
    frames, timers,
  };
}
const settles = async (p: Promise<void>): Promise<boolean> => Promise.race([p.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 5))]);

async function run(): Promise<void> {
  // Saves asked for before a frame share it, and wait for it (and the timer after it).
  {
    const w = fakeWindow();
    const gate = new DrawnFrame(() => w.win);
    const a = gate.next(), b = gate.next();
    assert.equal(w.frames.length, 1, 'one frame is asked for, not one per save');
    assert.equal(await settles(a), false, 'a save waits for the frame');
    w.draw();
    assert.ok(await settles(a) && await settles(b), 'both go on after the frame');
    // A save asked for after that waits for its own frame.
    const c = gate.next();
    assert.equal(await settles(c), false);
    assert.equal(w.frames.length, 1, 'a new frame is asked for');
    w.draw();
    assert.ok(await settles(c));
  }
  // A save asked for after the frame callback but before its timer belongs to the next frame.
  {
    const w = fakeWindow();
    const gate = new DrawnFrame(() => w.win);
    const a = gate.next();
    for (const f of w.frames.splice(0)) f(); // the frame callback runs; its timer has not
    const b = gate.next();
    assert.equal(w.frames.length, 1, 'the later save asks for the next frame');
    for (const t of w.timers.splice(0).filter((x) => x.ms === 0)) t.f();
    assert.ok(await settles(a));
    assert.equal(await settles(b), false, 'and is not let go by the earlier frame');
    w.draw();
    assert.ok(await settles(b));
  }
  // No frame comes (a window nobody sees): the wait ends by itself.
  {
    const w = fakeWindow();
    const gate = new DrawnFrame(() => w.win);
    const a = gate.next();
    w.late();
    assert.ok(await settles(a), 'the fallback timer lets the save go');
    const b = gate.next();
    assert.equal(await settles(b), false, 'and the next save waits for a frame again');
  }
  // release(): what waits goes at once, and a handler right after it does not wait either; a later task waits again.
  {
    const w = fakeWindow();
    const gate = new DrawnFrame(() => w.win);
    const a = gate.next();
    gate.release();
    assert.ok(await settles(a), 'release lets what waits go');
    assert.ok(await settles(gate.next()), 'a save made by the next handler does not wait');
    w.late(); // the end of the task
    const c = gate.next();
    assert.equal(await settles(c), false, 'a later save waits for its frame again');
    w.draw();
    assert.ok(await settles(c));
  }
  // A hidden page: nothing waits.
  {
    const w = fakeWindow();
    const gate = new DrawnFrame(() => w.win);
    w.hide();
    assert.ok(await settles(gate.next()), 'a hidden page draws no frame: the save goes on at once');
    assert.equal(w.frames.length, 0);
  }
  console.log('ok - frame gate (Q2)');
}

export const frameGateDone = run();
frameGateDone.catch((e) => { console.error(e); process.exit(1); });
