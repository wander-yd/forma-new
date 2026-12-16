// The back gesture on a phone (docs/design/web-shell.md, blind spot 9): Android's Back leaves the page, and with it the map. So
// what is open on top of the map (the file list, a note's page) is a "layer": it takes one history entry when it opens, and Back
// then closes the top layer instead of leaving. A layer the page closes itself gives its entry back. No page here, so a test
// can drive it with a fake history.

export interface HistoryLike {
  pushState(state: unknown, unused: string): void;
  back(): void;
}

interface Layer { id: string; close: (() => void) | null }

export class Layers {
  private readonly stack: Layer[] = [];
  /** Backs this class asked for itself: the popstate they bring is not a gesture. */
  private own = 0;
  /** Layers opened while one of those backs was on its way: the browser runs a back a moment later, and a step pushed before it would be the one taken away. */
  private waiting: Layer[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly history: HistoryLike) {}

  /** Layers open now (closed ones that still hold an entry are not counted). */
  get depth(): number { return this.stack.filter((l) => l.close).length + this.waiting.length; }

  /** [id] opened: Back now runs [close]. A layer that is open already is left as it is. */
  open(id: string, close: () => void): void {
    if (this.stack.some((l) => l.id === id && l.close) || this.waiting.some((l) => l.id === id)) return;
    if (this.own > 0) { this.waiting.push({ id, close }); return; }
    this.history.pushState({ forma: id }, '');
    this.stack.push({ id, close });
  }

  /** The page closed [id] itself. */
  closed(id: string): void {
    const w = this.waiting.findIndex((l) => l.id === id);
    if (w >= 0) { this.waiting.splice(w, 1); return; } // never pushed: nothing to give back
    const i = this.stack.findIndex((l) => l.id === id && l.close);
    if (i < 0) return;
    if (i === this.stack.length - 1) { this.stack.pop(); this.back(); this.stepOver(); return; }
    this.stack[i].close = null; // not on top: its entry is stepped over once the layers above it are gone
  }

  /** The window's popstate: the top layer is closed (nothing when none is open: the page leaves, as asked). */
  popped(): void {
    if (this.own > 0) { this.own--; this.flush(); return; }
    const top = this.stack.pop();
    if (!top) return;
    top.close?.();
    this.stepOver();
  }

  private back(): void {
    this.own++;
    this.history.back();
    // A back that never arrives (nothing to go back to) must not hold the layers for good.
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.own = 0; this.flush(); }, 600);
  }

  /** No back is on its way: the layers that waited are pushed, in the order they were asked for. */
  private flush(): void {
    if (this.own > 0) return;
    clearTimeout(this.timer);
    for (const l of this.waiting.splice(0)) { this.history.pushState({ forma: l.id }, ''); this.stack.push(l); }
  }

  /** Entries of layers that were closed by the page, now on top: gone one by one, without the person seeing a thing. */
  private stepOver(): void {
    while (this.stack.length > 0 && this.stack[this.stack.length - 1].close === null) {
      this.stack.pop();
      this.back();
    }
  }
}
