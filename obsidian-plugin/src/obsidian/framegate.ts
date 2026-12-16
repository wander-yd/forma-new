// The moment after the screen was drawn (Q2, docs/design/speed-review.md): a save compresses and writes only then, so
// the edit that asked for it is on the screen first. Used by the plugin and by the web version.

import type { FrameGate } from '../store/mapstore';

/** How long a save waits for a frame at most: a hidden window or tab draws none. */
const LONGEST = 200;

export class DrawnFrame implements FrameGate {
  /** The frame being waited for, shared by every save asked for before it comes. */
  private current: { done: Promise<void>; go: () => void } | null = null;

  /** [win]: the window the map is shown in (a pop-out window has its own frames). */
  constructor(private readonly win: () => Window = () => activeWindow) {}

  next(): Promise<void> {
    if (this.current) return this.current.done;
    const w = this.win();
    let go!: () => void;
    const done = new Promise<void>((resolve) => { go = resolve; });
    const mine = { done, go };
    this.current = mine;
    const end = (): void => { if (this.current === mine) this.current = null; go(); };
    // A timer set inside the frame's callback runs after the frame was painted. Saves asked for after the callback
    // belong to the next frame.
    w.requestAnimationFrame(() => {
      if (this.current === mine) this.current = null;
      w.setTimeout(go, 0);
    });
    w.setTimeout(end, LONGEST); // no frame is coming (hidden): do not hold the save back
    return done;
  }

  release(): void {
    const c = this.current;
    this.current = null;
    c?.go();
  }
}
