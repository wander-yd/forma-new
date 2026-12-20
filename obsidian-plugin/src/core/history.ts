// Forma Core undo / redo: two lists of steps, shared by every module (Daywheel, mind map).
// A step can be anything; each module decides what it holds and how to put it back.
// No Obsidian, no DOM, no module imports here (see core.test.ts).

export const MAX_STEPS = 100;

export interface HistoryOptions<S> {
  /** Most steps kept for undo; the oldest is dropped first. Default MAX_STEPS. */
  limit?: number;
  /** True for a step that changes nothing: it is not recorded. */
  isEmpty?: (step: S) => boolean;
}

export class History<S> {
  private undoSteps: S[] = [];
  private redoSteps: S[] = [];
  private readonly limit: number;
  private readonly isEmpty: (step: S) => boolean;

  constructor(opts: HistoryOptions<S> = {}) {
    this.limit = opts.limit ?? MAX_STEPS;
    this.isEmpty = opts.isEmpty ?? (() => false);
  }

  get canUndo(): boolean { return this.undoSteps.length > 0; }
  get canRedo(): boolean { return this.redoSteps.length > 0; }
  /** How many steps can be taken back / done again now. */
  get undoCount(): number { return this.undoSteps.length; }
  get redoCount(): number { return this.redoSteps.length; }

  /** A new edit: kept for undo; anything that was undone can no longer be redone. False if it was empty. */
  record(step: S): boolean {
    if (this.isEmpty(step)) return false;
    this.undoSteps.push(step);
    if (this.undoSteps.length > this.limit) this.undoSteps.shift();
    this.redoSteps = [];
    return true;
  }

  /** The step to take back (it moves to redo), or null if there is none. */
  undo(): S | null { return this.move(this.undoSteps, this.redoSteps); }

  /** The step to do again (it moves back to undo), or null if there is none. */
  redo(): S | null { return this.move(this.redoSteps, this.undoSteps); }

  /** The steps now, oldest first: [undo] ends with the next step to take back, [redo] with the next to do again. For a module that keeps its steps small. */
  get stacks(): { undo: readonly S[]; redo: readonly S[] } { return { undo: this.undoSteps, redo: this.redoSteps }; }

  clear(): void {
    this.undoSteps = [];
    this.redoSteps = [];
  }

  private move(from: S[], to: S[]): S | null {
    const step = from.pop();
    if (step === undefined) return null;
    to.push(step);
    return step;
  }
}
