// A finger held still for a moment: the one rule for "long press to lift" on a phone, outside the map (the map's own
// press is src/drag.ts, with the same numbers). Used by the note page's touch tools (a picture lifted to move it, a
// table cell opening its menu). Hold 300 ms without moving more than 8 px; moving further first is a pan or a scroll,
// lifting early is a tap. No DOM: the caller feeds it the finger's positions, so it is tested with a fake clock.

import { MAP_LONG_PRESS_MS, TOUCH_SLOP } from '../drag';

export const HOLD_MS = MAP_LONG_PRESS_MS;
export const HOLD_SLOP = TOUCH_SLOP;

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const realTimers: Timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };

export interface LongPressOptions {
  /** The hold is over and the finger has not moved away: lift. Called once. */
  fire(): void;
  ms?: number;
  slop?: number;
  timers?: Timers;
}

export interface LongPress {
  /** The finger moved (screen px). Past the slop before the hold is over, the press is a pan: nothing will fire. */
  move(x: number, y: number): void;
  /** The finger lifted. True when the hold had fired (so what follows is the caller's, not a tap). */
  end(): boolean;
  /** The press was cancelled (a second finger, a cancelled pointer): nothing fires. */
  cancel(): void;
  readonly fired: boolean;
  /** Still waiting for the hold to end. */
  readonly active: boolean;
}

export function longPress(from: { x: number; y: number }, o: LongPressOptions): LongPress {
  const timers = o.timers ?? realTimers;
  const slop = o.slop ?? HOLD_SLOP;
  let fired = false, active = true;
  let handle: unknown = timers.set(() => {
    handle = null;
    if (!active) return;
    active = false;
    fired = true;
    o.fire();
  }, o.ms ?? HOLD_MS);
  const stop = (): void => {
    active = false;
    if (handle !== null) { timers.clear(handle); handle = null; }
  };
  return {
    move(x, y) {
      if (active && Math.hypot(x - from.x, y - from.y) > slop) stop();
    },
    end() { stop(); return fired; },
    cancel: stop,
    get fired() { return fired; },
    get active() { return active; },
  };
}
