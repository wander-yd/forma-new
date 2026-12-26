// Who draws and who moves the view while drawing (docs/design/drawing.md, sections 2 and 5): one finger draws and two
// move; once a pen was seen a finger only moves; a palm beside a pen does nothing; the left mouse button draws and the
// others move. It is told what the mouse, the fingers and the pen do, in screen px, and says what that means. No page.

import type { Point } from './viewport';

/** A press, a move or a lift. [t] in ms; [button] and [buttons] as in a PointerEvent. */
export interface HandEvent extends Point { id: number; kind: 'mouse' | 'touch' | 'pen'; t: number; button: number; buttons: number }

/** What the hand means. */
export interface HandEnds {
  /** A stroke begins, with the points it went through so far. [eraser]: the eraser end of the pen. */
  start(points: Point[], eraser: boolean): void;
  more(points: Point[]): void;
  end(): void;
  /** The stroke was none: a zoom, a palm, or the system took the press away. */
  drop(): void;
  pan(dx: number, dy: number): void;
  /** Two fingers: the middle went [from] - [to], their distance grew [by] times. */
  zoom(from: Point, to: Point, by: number): void;
}

/** A finger draws once it moved this far (px): until then it may be the first of two. */
export const FINGER_SLOP = 4;
/** A second finger this soon (ms) after the first makes both a zoom, also when the first drew a little. */
export const SECOND_FINGER = 150;
/** Fingers do nothing this long (ms) after the pen was last there. */
export const PALM_REST = 500;
/** A pen held still over the screen may say nothing: this long (ms) it is taken to be there still, unless it says it left. */
export const PEN_STILL = 5000;
/** The bit of `buttons` for the eraser end of a pen. */
const ERASER = 32;

/** [at]: where it is now; [held]: the points of a finger that did not begin to draw yet. */
interface Stroke { id: number; kind: HandEvent['kind']; from: Point; at: Point; t: number; begun: boolean; held: Point[] }

export class InkHand {
  /** A pen touched the screen or was held over it: from now on fingers only move the view. */
  penSeen = false;
  /** How many presses of a finger were taken for a palm. */
  palms = 0;
  private stroke: Stroke | null = null;
  /** The fingers, or the mouse with another button, that move the view (two at most), where each is. */
  private readonly movers = new Map<number, Point>();
  /** When the pen was last on the screen or over it. */
  private penAt = -Infinity;
  /** It is held over the screen, and did not say that it left. */
  private over = false;

  constructor(private readonly ends: HandEnds) {}

  /** The press that draws now, once there is a stroke. */
  get drawing(): number | null { return this.stroke?.begun ? this.stroke.id : null; }
  /** Is any press used, to draw or to move? */
  get busy(): boolean { return this.stroke !== null || this.movers.size > 0; }

  private drop(): void {
    const begun = this.stroke?.begun;
    this.stroke = null;
    if (begun) this.ends.drop();
  }

  /** The pen is there: a finger that rests on the screen is a palm. */
  private pen(t: number): void {
    this.penSeen = true;
    this.penAt = t;
    if (this.stroke?.kind === 'touch') { this.palms++; this.drop(); }
    this.palms += this.movers.size;
    this.movers.clear();
  }

  down(e: HandEvent): void {
    const at = { x: e.x, y: e.y };
    if (e.kind === 'touch') { this.finger(e, at); return; }
    if (e.kind === 'pen') this.pen(e.t);
    if (this.stroke) return;
    if (e.kind === 'mouse' && e.button !== 0) { this.movers.clear(); this.movers.set(e.id, at); return; }
    if (this.movers.size > 0) return;
    this.stroke = { id: e.id, kind: e.kind, from: at, at, t: e.t, begun: true, held: [] };
    this.ends.start([at], e.kind === 'pen' && (e.buttons & ERASER) !== 0);
  }

  private finger(e: HandEvent, at: Point): void {
    const s = this.stroke;
    if (s?.kind === 'pen' || e.t - this.penAt < (this.over ? PEN_STILL : PALM_REST)) { this.palms++; return; }
    if (s) {
      // A second finger while one draws is a hand that rests; so soon that it was meant as a zoom, neither draws.
      if (s.kind !== 'touch' || (s.begun && e.t - s.t > SECOND_FINGER)) return;
      this.drop();
      this.movers.set(s.id, s.at);
      this.movers.set(e.id, at);
    } else if (this.movers.size > 0 || this.penSeen) {
      if (this.movers.size < 2) this.movers.set(e.id, at);
    } else {
      this.stroke = { id: e.id, kind: 'touch', from: at, at, t: e.t, begun: false, held: [at] };
    }
  }

  /** [points]: every place it went through since the last move, the newest last (it is [e]'s own). */
  move(e: HandEvent, points: Point[]): void {
    const s = this.stroke;
    if (e.kind === 'pen') {
      if (s?.id === e.id) this.penAt = e.t;
      else { this.pen(e.t); this.over = true; return; }
    }
    if (s?.id === e.id) {
      s.at = { x: e.x, y: e.y };
      if (s.begun) { this.ends.more(points); return; }
      s.held.push(...points);
      if (Math.hypot(e.x - s.from.x, e.y - s.from.y) <= FINGER_SLOP) return;
      s.begun = true;
      this.ends.start(s.held, false);
      return;
    }
    const was = this.movers.get(e.id);
    if (!was) return;
    const at = { x: e.x, y: e.y };
    const other = [...this.movers].find(([id]) => id !== e.id)?.[1];
    this.movers.set(e.id, at);
    if (!other) { this.ends.pan(at.x - was.x, at.y - was.y); return; }
    const middle = (p: Point): Point => ({ x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 });
    const wide = (p: Point): number => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
    this.ends.zoom(middle(was), middle(at), wide(at) / wide(was));
  }

  /** The pen is gone from over the screen. */
  leave(e: HandEvent): void {
    if (e.kind !== 'pen') return;
    this.penAt = e.t;
    this.over = false;
  }

  up(e: HandEvent): void {
    this.leave(e); // (one that stays over the screen says so with its next move)
    this.movers.delete(e.id);
    const s = this.stroke;
    if (s?.id !== e.id) return;
    this.stroke = null;
    if (!s.begun) this.ends.start(s.held, false); // (a finger that only tapped: a dot)
    this.ends.end();
  }

  /** The system took the press away (a palm, a swipe from the edge). */
  cancel(e: HandEvent): void {
    this.leave(e);
    this.movers.delete(e.id);
    if (this.stroke?.id === e.id) this.drop();
  }
}
