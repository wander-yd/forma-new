// The mouse has hold of a bar of a Gantt, or of an empty row (docs/design/planner-levels.md section 7, G2): follows it, moves
// the time along when it comes near a side of the window, and says what time the Node would get. What a drag makes of a time is
// bardrag.ts; showing it and writing it is mapview/gantts.ts.
import { edgeScroll } from '../drag';
import { type Grip, dragged } from './bardrag';
import { type When, sameWhen } from '../when';

/** The time axis as it is on the screen now, or null when the Gantt is not drawn. */
export interface Axis {
  /** Its part in sight, from [left] to [right], window px. */
  left: number;
  right: number;
  /** The day (and a part of it) at window px [x]. */
  day(x: number): number;
}

export interface BarDragEffects {
  axis(): Axis | null;
  /** Moves the time by [dx] window px, as if a mouse dragged it. */
  scroll(dx: number): void;
  /** The Node would get the time [when]. */
  show(when: When | null): void;
}

export class BarDrag {
  /** The day the mouse took hold of. */
  private readonly from: number;
  private x: number;
  private frame = 0;
  /** The time the Node would get now. */
  when: When | null;

  constructor(readonly id: string, readonly was: When | null, private readonly grip: Grip, private readonly startX: number, private readonly win: Window, private readonly fx: BarDragEffects) {
    this.x = startX;
    this.from = fx.axis()?.day(startX) ?? 0;
    this.when = was;
  }

  /** The mouse is at window px [x]. */
  to(x: number): void {
    this.x = x;
    this.follow();
    if (!this.frame && this.pull() !== 0) this.frame = this.win.requestAnimationFrame(() => this.scroll());
  }

  end(): void {
    this.win.cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private follow(): void {
    const axis = this.fx.axis();
    if (!axis) return;
    const when = dragged(this.was, this.grip, this.from, axis.day(Math.min(axis.right, Math.max(axis.left, this.x))));
    if (sameWhen(when, this.when)) return;
    this.when = when;
    this.fx.show(when);
  }

  /** How far the time moves in this frame: near a side of its window, once the mouse has gone that way. */
  private pull(): number {
    const axis = this.fx.axis();
    if (!axis) return 0;
    const { dx } = edgeScroll({ x: this.x - axis.left, y: 0 }, axis.right - axis.left, 0);
    return (dx > 0 && this.x < this.startX) || (dx < 0 && this.x > this.startX) ? dx : 0;
  }

  private scroll(): void {
    this.frame = 0;
    const dx = this.pull();
    if (dx === 0) return;
    this.fx.scroll(dx);
    this.follow();
    this.frame = this.win.requestAnimationFrame(() => this.scroll());
  }
}
