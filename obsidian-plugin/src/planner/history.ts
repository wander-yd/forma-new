// Undo / redo for the Day Planner: a step is the two days (the day and the next, see joinDays) before and after one edit.
// Only the day(s) a step changed are put back, so undoing on one day never touches the other day's later edits.
// The lists of steps (limit, redo cleared on a new edit, empty steps skipped) are Forma Core's (src/core/history.ts).

import { History as CoreHistory, MAX_STEPS } from '../core/history';
import { Day } from './model';
import { serializeDay } from './store';

export { MAX_STEPS };
export interface Step { before: [Day, Day]; after: [Day, Day] }

const same = (a: Day, b: Day) => serializeDay(a) === serializeDay(b);

/** Indexes (0 = the day, 1 = the next) that differ between two pairs. */
export const changedDays = (a: [Day, Day], b: [Day, Day]): number[] => [0, 1].filter((i) => !same(a[i], b[i]));

export class History {
  private steps = new CoreHistory<Step>({ isEmpty: (s) => changedDays(s.before, s.after).length === 0 });

  get canUndo(): boolean { return this.steps.canUndo; }
  get canRedo(): boolean { return this.steps.canRedo; }

  /** A new edit: kept for undo; anything that was undone can no longer be redone. */
  record(step: Step): void { this.steps.record(step); }

  /**
   * Is there a step to undo (or redo) from `cur`? Not when a day it changed is different now (edited from that day's own
   * Daywheel, or read again from the file): putting the step back would lose that. Undone there, the step can go again.
   */
  can(dir: 'undo' | 'redo', cur: [Day, Day]): boolean {
    const step = this.steps.stacks[dir].slice(-1)[0] as Step | undefined;
    if (!step) return false;
    const from = dir === 'undo' ? step.after : step.before;
    return changedDays(step.before, step.after).every((i) => same(from[i], cur[i]));
  }

  /** The days after undoing (or redoing) one step from `cur`, or null if there is nothing to do. */
  travel(dir: 'undo' | 'redo', cur: [Day, Day]): [Day, Day] | null {
    const step = dir === 'undo' ? this.steps.undo() : this.steps.redo();
    if (!step) return null;
    const [from, to] = dir === 'undo' ? [step.after, step.before] : [step.before, step.after];
    const out: [Day, Day] = [cur[0], cur[1]];
    for (const i of changedDays(from, to)) out[i] = to[i];
    return out;
  }
}
