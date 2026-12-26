// The numbers of the Try drawing page (docs/design/drawing.md, D1): how long a stroke took from the finger or the pen to
// the picture. Calculation only. What the screen itself adds (reading the finger, lighting the pixels) no page can see.

import type { InkHelp } from './space/inkpen';

/** One stroke: when each point was read (ms), and for each paint how long after the newest point it was done, and shown. */
interface Stroke { points: number[]; painted: number[]; shown: number[] }

export interface StrokeSpeed {
  /** From the newest point to the frame that shows it (ms): the middle one, and the worst. */
  delay: number;
  worst: number;
  /** The same to the moment it was painted, which a quick canvas may show without waiting for the frame. */
  painted: number;
  /** Points read in a second, and the longest time without one (ms). */
  perSecond: number;
  gap: number;
}

const middle = (all: readonly number[]): number => [...all].sort((a, b) => a - b)[all.length >> 1] ?? 0;

/** A stroke in numbers; null when it is too short to say anything (a dot). */
export function strokeSpeed(s: Stroke): StrokeSpeed | null {
  if (s.shown.length === 0 || s.points.length < 3) return null;
  const gaps = s.points.slice(1).map((t, i) => t - s.points[i]), time = s.points[s.points.length - 1] - s.points[0];
  return {
    delay: middle(s.shown), worst: Math.max(...s.shown), painted: middle(s.painted),
    perSecond: time > 0 ? ((s.points.length - 1) * 1000) / time : 0, gap: Math.max(...gaps),
  };
}

export class InkSpeed {
  /** Strokes with the help against the delay, and without. */
  private readonly all: { fast: boolean; stroke: Stroke }[] = [];

  begin(fast: boolean): void { this.all.push({ fast, stroke: { points: [], painted: [], shown: [] } }); }

  /** The stroke that is being drawn was none. */
  drop(): void { this.all.pop(); }

  /** A paint of the stroke that is being drawn: call what it gives when the frame with it is there. */
  paint(at: number, points: readonly number[], now: number): (now: number) => void {
    const s = this.all[this.all.length - 1]?.stroke;
    if (!s) return () => {};
    s.points.push(...points);
    s.painted.push(now - at);
    return (then) => { s.shown.push(then - at); };
  }

  /** The last stroke that says something. */
  last(): StrokeSpeed | null {
    for (let i = this.all.length - 1; i >= 0; i--) {
      const s = strokeSpeed(this.all[i].stroke);
      if (s) return s;
    }
    return null;
  }

  /** All strokes drawn [fast] or not: how many, and the middle of each number (the worst: of all). */
  sum(fast: boolean): { strokes: number; speed: StrokeSpeed } | null {
    const all = this.all.filter((x) => x.fast === fast).map((x) => strokeSpeed(x.stroke)).filter((s) => s !== null);
    if (all.length === 0) return null;
    const of = (k: keyof StrokeSpeed): number[] => all.map((s) => s[k]);
    return { strokes: all.length, speed: { delay: middle(of('delay')), worst: Math.max(...of('worst')), painted: middle(of('painted')), perSecond: middle(of('perSecond')), gap: Math.max(...of('gap')) } };
  }
}

const ms = (v: number): string => `${Math.round(v)} ms`;

/** The line at the top of the page. */
export function speedLine(s: StrokeSpeed | null): string {
  return s ? `Delay ${ms(s.delay)} (worst ${ms(s.worst)}) · ${Math.round(s.perSecond)} points/s · longest gap ${ms(s.gap)}` : 'Draw something. Nothing here is kept.';
}

/** What else the page saw. */
export interface Seen { pen: boolean; penButtons: readonly number[]; palms: number; cancelled: number; help: InkHelp; screen: string; browser: string }

/** Everything, to paste into the chat. */
export function speedReport(speed: InkSpeed, seen: Seen): string {
  const row = (name: string, fast: boolean): string => {
    const s = speed.sum(fast);
    return `${name}: ${s ? `${s.strokes} strokes, delay ${ms(s.speed.delay)}, worst ${ms(s.speed.worst)}, painted after ${ms(s.speed.painted)}, ${Math.round(s.speed.perSecond)} points/s, longest gap ${ms(s.speed.gap)}` : 'no strokes'}`;
  };
  const yes = (v: boolean): string => (v ? 'yes' : 'no');
  const { help } = seen;
  return [
    'Forma: Try drawing',
    row('Fast on', true),
    row('Fast off', false),
    `Pen: ${yes(seen.pen)}, its buttons: ${seen.penButtons.length ? seen.penButtons.join(', ') : 'none'}. Palms ignored: ${seen.palms}. Taken away by the system: ${seen.cancelled}.`,
    `Browser: all points ${yes(help.held)}, guess ${yes(help.guess)}, quick canvas ${yes(help.quick)}, system ink ${yes(help.system)}`,
    `Screen: ${seen.screen}`,
    seen.browser,
  ].join('\n');
}
