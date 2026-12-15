// Resting on a card before a drop there nests it (B2, owner's choice 2026-12-15: about half a second, then the card
// lights up "Make subtask of …"). The pointer stays on one card for NEST_MS, moving less than 8 px, before that card
// lights up; a lit card stays lit while the pointer is anywhere on it, also over a card inside it, until that one lights
// up after its own rest. Only ids, points and a timer: the caller finds the card under the pointer and draws the light.
// A map drag over an in-place board uses it (K1); a card drag inside a board keeps its own copy in board/drag.ts.

/** How long the pointer rests on a card before a drop there makes the carried card its subtask (owner's choice: about half a second). */
export const NEST_MS = 500;

/** The timer this runs on (the window's, or a test clock). */
export interface RestTimers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export class CardRest {
  /** The card lit now: a drop goes onto it. */
  lit: string | null = null;
  private resting: string | null = null;
  private timer: unknown = null;
  private x = 0;
  private y = 0;

  /**
   * [light] is called when a rest is over: it lights card [card] up and returns true, or false when it cannot (the card
   * is gone, or no longer under the pointer); nothing is lit then.
   */
  constructor(private readonly timers: RestTimers, private readonly light: (card: string) => boolean) {}

  /**
   * The pointer is at ([x], [y]) over [card], the card a drop there would go onto (null: none). [onLit]: the pointer is
   * on the lit card and [card] is that card, one inside it, or none. Returns the card lit after this move (null: none).
   */
  at(card: string | null, onLit: boolean, x: number, y: number): string | null {
    if (!onLit) this.lit = null;
    // Over the lit card where nothing inside it takes the drop: resting on the lit card itself.
    const target = card ?? (onLit ? this.lit : null);
    const still = Math.hypot(x - this.x, y - this.y) < 8;
    // The same card: the light stays; the timer goes on unless the pointer moved on (a slow pass is no rest).
    if (target === this.resting && (target === this.lit || still)) return this.lit;
    this.clearTimer();
    this.x = x;
    this.y = y;
    this.resting = target;
    if (target === null || target === this.lit) return this.lit;
    this.timer = this.timers.set(() => {
      this.timer = null;
      if (this.resting === target && this.light(target)) this.lit = target;
    }, NEST_MS);
    return this.lit;
  }

  /** The drag ended: no rest, no light. */
  stop(): void {
    this.clearTimer();
    this.resting = null;
    this.lit = null;
  }

  private clearTimer(): void {
    if (this.timer !== null) this.timers.clear(this.timer);
    this.timer = null;
  }
}
