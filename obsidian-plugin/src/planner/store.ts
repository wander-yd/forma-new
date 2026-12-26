// Day Planner storage: one platform-neutral JSON file per day, `<folder>/YYYY-MM-DD.json`.
// Saves through Forma Core's file interface (src/core/files.ts): Obsidian's adapter in the app, fakes in tests.

import { TextFiles, inTurn } from '../core/files';
import { Day, emptyDay, parseDay } from './model';

/** The files the store needs (Core's text files). */
export type Files = TextFiles;

export const DEFAULT_FOLDER = 'planner';
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const dayPath = (folder: string, date: string): string => {
  if (!DATE.test(date)) throw new RangeError(`bad date ${date}`);
  return `${folder.replace(/\/+$/, '')}/${date}.json`;
};

const isEmpty = (d: Day) => !d.hours.length && !d.quarters.length && !d.checkpoints.length && d.template === undefined && d.note === undefined;

/** Serialized form: stable key order, no `date` (the filename holds it). */
export function serializeDay(d: Day): string {
  const hours = d.hours.map(({ hour, category, label, done, node }) => ({ hour, category, label, ...(done ? { done } : {}), ...(node ? { node: { file: node.file, id: node.id } } : {}) }));
  const quarters = d.quarters.map(({ start_hour, category }) => ({ start_hour, category }));
  const checkpoints = d.checkpoints.map(({ start_hour, deliverable, done }) => ({ start_hour, deliverable, done }));
  return JSON.stringify({ version: 4, ...(d.template !== undefined ? { template: d.template } : {}), ...(d.note !== undefined ? { note: d.note } : {}), hours, quarters, checkpoints }, null, 2) + '\n';
}

/** What save() did: wrote the file, had nothing to write, or refused because the file changed since it was read. */
export type SaveResult = 'saved' | 'unchanged' | 'changed';

export class PlannerStore {
  /** Each day file's text as the screen last saw it: adopted after a load (remember) or written by us. null = no file. */
  private known = new Map<string, string | null>();
  /** Loads and saves run one at a time, in order, so a load sees our own earlier saves. */
  private tail: Promise<unknown> = Promise.resolve();

  constructor(private files: Files, private folder = DEFAULT_FOLDER) {}

  private queue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.tail.then(job);
    this.tail = run.catch(() => undefined);
    return run;
  }

  private async current(path: string): Promise<string | null> {
    return (await this.files.exists(path)) ? this.files.read(path) : null;
  }

  /**
   * Missing file → empty day. Unreadable JSON → empty day plus `corrupt`, so the caller won't overwrite it.
   * `text` is the file as read: pass it to remember() once the day is on screen.
   */
  load(date: string): Promise<{ day: Day; corrupt: boolean; text: string | null }> {
    return this.queue(async () => {
      const text = await this.current(dayPath(this.folder, date));
      if (text === null) return { day: emptyDay(date), corrupt: false, text };
      try {
        return { day: parseDay(JSON.parse(text), date), corrupt: false, text };
      } catch {
        return { day: emptyDay(date), corrupt: true, text };
      }
    });
  }

  /** The screen now shows the day loaded from `text`: later saves of that date are checked against it. */
  remember(date: string, text: string | null): void { this.known.set(dayPath(this.folder, date), text); }

  /**
   * Writes the day. An empty day with no file creates nothing. If the file is no longer what the screen's version
   * was based on (another device or app changed it meanwhile, e.g. Syncthing), nothing is written: 'changed'.
   * A date never remembered is written without a check.
   */
  save(day: Day): Promise<SaveResult> {
    const path = dayPath(this.folder, day.date);
    const text = serializeDay(day);
    // checked against what the screen's version was based on when it was saved, not when the save gets its turn
    const checked = this.known.has(path), base = this.known.get(path);
    if (checked) this.known.set(path, isEmpty(day) && base === null ? null : text);
    // (looked at and written in one turn: another program on this computer may save the same day)
    return this.queue(() => inTurn(this.files, path, async () => {
      const now = await this.current(path);
      if (checked && base !== now) return 'changed';
      if (!checked && !this.known.has(path)) this.known.set(path, now === null && isEmpty(day) ? null : text); // checked from now on
      if (now === null && isEmpty(day)) return 'unchanged';
      if (now === text) return 'unchanged';
      if (!(await this.files.exists(this.folder))) await this.files.mkdir(this.folder);
      await this.files.write(path, text);
      return 'saved';
    }));
  }
}
