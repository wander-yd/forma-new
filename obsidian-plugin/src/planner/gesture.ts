// Day Planner Circle gestures, independent of the DOM so they can be tested.
// Press on an hour and release on the same hour → edit that hour.
// Press on an hour and drag over others it is connected to (same ring, no gap) → select the range (lo..hi).
// Leaving the ring, crossing into the other ring, or past a gap (night: midnight) keeps the last hour.
// Tap a Quarter Checkpoint button → that Quarter (by start hour).

import { Hit as FaceHit } from './face';

/** The centre is handled by the view, never dragged. */
type Hit = Exclude<FaceHit, { kind: 'centre' }>;

export type Action =
  | { kind: 'hours'; from: number; to: number } // from === to for a single tap
  | { kind: 'quarter'; start: number }
  | null;

/** Planner long-press (lift a slot, palette magnifier); slower than the mind map's MAP_LONG_PRESS_MS. */
export const PLANNER_LONG_PRESS_MS = 400;

export const TAP_SLOP = 10; // px a finger may move and still count as a tap on a line or button

/** Default rule: AM and PM halves are separate (am, pm and 24h faces). */
const sameHalf = (a: number, b: number) => (a < 12) === (b < 12);

export class CircleGesture {
  /** Whether hours `a`..`b` can be one range; the view sets it from the current face. */
  connected: (a: number, b: number) => boolean = sameHalf;
  private first: Hit | null = null;
  private last: number | null = null; // last hour under the pointer while dragging hours
  private moved = false;
  private x0 = 0;
  private y0 = 0;

  down(hit: Hit | null, x: number, y: number): void {
    this.first = hit;
    this.last = hit?.kind === 'hour' ? hit.hour : null;
    this.moved = false;
    this.x0 = x;
    this.y0 = y;
  }

  /** Returns the hour range being selected, for highlighting, or null. */
  move(hit: Hit | null, x: number, y: number): [number, number] | null {
    if (!this.first) return null;
    if (Math.hypot(x - this.x0, y - this.y0) > TAP_SLOP) this.moved = true;
    if (this.first.kind !== 'hour') return null;
    if (hit?.kind === 'hour' && hit.ring === this.first.ring && this.connected(this.first.hour, hit.hour)) this.last = hit.hour;
    return this.range();
  }

  get active(): boolean { return this.first !== null; }

  range(): [number, number] | null {
    if (this.first?.kind !== 'hour' || this.last === null) return null;
    const a = this.first.hour, b = this.last;
    return a <= b ? [a, b] : [b, a];
  }

  up(): Action {
    const first = this.first;
    const r = this.range();
    this.first = null;
    if (!first) return null;
    if (first.kind === 'hour') return r ? { kind: 'hours', from: r[0], to: r[1] } : null;
    if (this.moved) return null;
    return { kind: 'quarter', start: first.start };
  }

  cancel(): void { this.first = null; }
}
