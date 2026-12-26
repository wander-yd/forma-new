// The fingers (or the mouse) down on a picture shown full screen (ui/pictureview.ts) or a PDF's page (ui/pdfview.ts):
// how far one moved, and with two how far apart they are against when the second came down. Plain: the pointer events
// are the caller's.

/** A move: of the finger that moved ([dx], [dy]); with two down, [ratio] of the spread and the middle between them. */
export interface FingerMove {
  dx: number;
  dy: number;
  two?: { ratio: number; x: number; y: number; dx: number; dy: number };
}

export class Fingers {
  private readonly down = new Map<number, { x: number; y: number }>();
  private start = 0;
  /** Two fingers were down: what the one left does until it lifts is not a swipe. */
  pinched = false;

  get count(): number { return this.down.size; }

  private pair(): { dist: number; x: number; y: number } {
    const [a, b] = [...this.down.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  /** A finger came down. True when it is the second: the pinch starts here. */
  press(id: number, x: number, y: number): boolean {
    this.down.set(id, { x, y });
    if (this.down.size !== 2) return false;
    this.start = this.pair().dist || 1;
    this.pinched = true;
    return true;
  }

  /** A finger moved; null for one that is not down. */
  move(id: number, x: number, y: number): FingerMove | null {
    const p = this.down.get(id);
    if (!p) return null;
    const dx = x - p.x, dy = y - p.y;
    const was = this.down.size >= 2 ? this.pair() : null;
    p.x = x;
    p.y = y;
    if (!was) return { dx, dy };
    const now = this.pair();
    return { dx, dy, two: { ratio: now.dist / this.start, x: now.x, y: now.y, dx: now.x - was.x, dy: now.y - was.y } };
  }

  /** A finger lifted. True when it was the last one down (false too for one that was not down). */
  lift(id: number): boolean {
    if (!this.down.delete(id) || this.down.size > 0) return false;
    this.pinched = false;
    return true;
  }
}
