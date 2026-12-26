// The steps of a Pitch with what was opened during it (docs/design/pitch-mode.md section 5, step PM3): the steps of the
// space, and right after the step where a fold or a door was clicked the steps of what is in it. So › goes on in the order
// there was, and ‹ comes back the same way. A click on something already opened, on a number whose Node has a step of its
// own, or on a link goes there; ‹ on the step it led to goes back to where the click was. Only calculates; the steps are
// src/pitch/steps.ts's.
import { type PitchStep, type PitchStop, samePlace, stepOf, stepUp } from './steps';

/** One file as the Pitch shows it: where its steps come from. */
export interface PitchSource {
  /** Its steps, worked out again. */
  steps(): PitchStep[];
  /** The steps of a fold clicked in it (steps.ts pitchInto). */
  into(opened: readonly string[]): PitchStep[];
}

/** What is shown one after the other from one source: all of it, or what is in a fold of it. */
export interface PitchRun<S> {
  readonly source: S;
  /** The folds clicked to get here, the outer one first; none: all of it. */
  readonly folds: readonly string[];
  steps: PitchStep[];
  /** Where it was clicked; null for the space the Pitch is of. */
  up: { readonly run: PitchRun<S>; readonly id: string; readonly kind: 'fold' | 'door'; at: PitchStep } | null;
  under: PitchRun<S>[];
}

/** A step, and what it is a step of. */
export interface PitchPlace<S> { readonly run: PitchRun<S>; readonly step: PitchStep }

const has = (s: PitchStep, id: string, kind: PitchStop['kind']): boolean => s.stops.some((x) => x.id === id && x.kind === kind);
const alike = (a: PitchStep, b: PitchStep): boolean => a.at === b.at && a.turn === b.turn;

export class Playlist<S extends PitchSource> {
  private readonly main: PitchRun<S>;
  /** Every step there is now, in order. */
  list: readonly PitchPlace<S>[] = [];
  /** The clicks that led somewhere else than to the next step, the last one last. */
  private jumps: { from: PitchPlace<S>; to: PitchPlace<S> }[] = [];

  /** [gone]: the file behind a door is shown no more (its door is gone). */
  constructor(source: S, private readonly gone: (source: S) => void = () => {}) {
    this.main = { source, folds: [], steps: source.steps(), up: null, under: [] };
    this.flatten();
  }

  /** The steps are worked out again; what was opened stays open where it can still be clicked. */
  refresh(): void {
    const again = (run: PitchRun<S>): void => {
      run.steps = run.folds.length > 0 ? run.source.into(run.folds) : run.source.steps();
      run.under = run.under.filter((u) => {
        const up = u.up!, holds = run.steps.filter((s) => has(s, up.id, up.kind)), at = holds.find((s) => alike(s, up.at)) ?? holds[0];
        if (at) { up.at = at; again(u); if (u.steps.length > 0) return true; }
        this.leave(u);
        return false;
      });
    };
    again(this.main);
    this.flatten();
  }

  /** What was opened in [run] is let go, and the file itself when it was behind a door. */
  private leave(run: PitchRun<S>): void {
    for (const u of run.under) this.leave(u);
    if (run.up?.kind === 'door') this.gone(run.source);
  }

  private flatten(): void {
    const out: PitchPlace<S>[] = [];
    const add = (run: PitchRun<S>): void => {
      for (const step of run.steps) {
        out.push({ run, step });
        const order = (u: PitchRun<S>): number => step.stops.findIndex((x) => x.id === u.up!.id && x.kind === u.up!.kind);
        run.under.filter((u) => u.up!.at === step).sort((a, b) => order(a) - order(b)).forEach(add);
      }
    };
    add(this.main);
    this.list = out;
  }

  private first(run: PitchRun<S>): number { return this.list.findIndex((p) => p.run === run); }

  /** The first step of what was opened by a click on [id] in step [i]; -1: it was not yet. */
  opened(i: number, id: string, kind: 'fold' | 'door'): number {
    const run = this.list[i].run.under.find((u) => u.up!.id === id && u.up!.kind === kind);
    return run ? this.first(run) : -1;
  }

  /** Fold [id] of step [i] is opened: its first step; -1: there is nothing in it to show. */
  openFold(i: number, id: string): number {
    const was = this.opened(i, id, 'fold'), { run } = this.list[i];
    if (was >= 0) return was;
    const folds = [...run.folds, id];
    return this.put(i, { source: run.source, folds, steps: run.source.into(folds), up: null, under: [] }, id, 'fold');
  }

  /** The same for the file behind door [id]: [source]. */
  openDoor(i: number, id: string, source: S): number {
    return this.put(i, { source, folds: [], steps: source.steps(), up: null, under: [] }, id, 'door');
  }

  private put(i: number, made: PitchRun<S>, id: string, kind: 'fold' | 'door'): number {
    if (made.steps.length === 0) return -1;
    const { run, step } = this.list[i];
    made.up = { run, id, kind, at: step };
    run.under.push(made);
    this.flatten();
    return this.first(made);
  }

  /** The step that shows [id] of the same file as step [i]; -1: none does now. */
  find(i: number, id: string): number {
    const mine = this.list.filter((p) => p.run.source === this.list[i].run.source), k = stepOf(mine.map((p) => p.step), id);
    return k < 0 ? -1 : this.list.indexOf(mine[k]);
  }

  /** The step that has fold [id] of the same file as step [i] to click on; -1: none has. */
  holds(i: number, id: string): number {
    const { source } = this.list[i].run;
    return this.list.findIndex((p) => p.run.source === source && has(p.step, id, 'fold'));
  }

  /**
   * The step that shows [id] of the same file as step [i], also when it is folded away: [folds] over it, the outer one
   * first, are opened. -1: it is not in the Pitch, and nothing was opened.
   */
  reach(i: number, id: string, folds: readonly string[]): number {
    const there = this.find(i, id), from = this.list[i], made: PitchRun<S>[] = [];
    if (there >= 0) return there;
    for (const fold of folds) {
      const at = this.holds(this.same(from), fold);
      if (at < 0) continue;
      const { under } = this.list[at].run, had = under.length;
      this.openFold(at, fold);
      made.push(...under.slice(had));
    }
    const to = this.find(this.same(from), id);
    if (to < 0) { for (const run of made) run.up!.run.under = run.up!.run.under.filter((u) => u !== run); this.flatten(); }
    return to;
  }

  /** One level above step [i]; for the first level of what was opened, the step where it was clicked; -1: there is none. */
  up(i: number): number {
    const { run, step } = this.list[i], above = stepUp(run.steps, run.steps.indexOf(step));
    const to = above >= 0 ? run.steps[above] : run.up?.at;
    return to ? this.list.findIndex((p) => p.step === to) : -1;
  }

  /** A click in step [from] led to step [to]: ‹ there comes back. */
  jumped(from: number, to: number): void {
    if (from !== to) this.jumps.push({ from: this.list[from], to: this.list[to] });
  }

  /** The step before step [i]; for one that a click led to, the step of that click. */
  back(i: number): number {
    const last = this.jumps[this.jumps.length - 1], at = this.list[i];
    if (last && last.to.run === at.run && alike(last.to.step, at.step)) { this.jumps.pop(); return this.same(last.from); }
    return i - 1;
  }

  /** Where the clicks led is forgotten: the Pitch goes from somewhere else on. */
  forget(): void { this.jumps = []; }

  /** Where [was] is now: at the same Node; when what it was in is gone, where that was opened. -1: there are no steps. */
  same(was: PitchPlace<S>): number {
    for (let at: PitchPlace<S> | null = was; at; at = at.run.up && { run: at.run.up.run, step: at.run.up.at }) {
      const { run, step } = at;
      if (this.first(run) < 0) continue;
      const here = run.steps[samePlace(run.steps, step)];
      return this.list.findIndex((p) => p.run === run && p.step === here);
    }
    return this.list.length > 0 ? 0 : -1;
  }

  /** The names from where the Pitch began down to step [i]: files gone through, each with what is shown of it. */
  path(i: number): { source: S; id: string }[] {
    const { run, step } = this.list[i], out = step.path.map((id) => ({ source: run.source, id }));
    for (let at = run; at.up; at = at.up.run) {
      const { run: from, kind, at: clicked } = at.up;
      if (kind === 'door') out.unshift(...clicked.path.map((id) => ({ source: from.source, id })));
    }
    return out;
  }
}
