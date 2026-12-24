// The days as every open Daywheel sees them: the tab and each Daywheel box in a Forma space show and edit one shared
// copy of a day, so an edit in one is in the others at once and none of them saves over another (docs/design/
// planner-levels.md section 8, point 1). One per app: it owns the only PlannerStore (store.ts) and the undo steps.
// A Daywheel shows a day joined with the next one (model.ts joinDays: a Night ring runs past midnight), so one edit can
// change two days.

import { addDays } from '../core/days';
import type { TextFiles } from '../core/files';
import { Day, emptyDay, joinDays, splitDays } from './model';
import { type Also, History, changedDays } from './history';
import { PlannerStore, serializeDay } from './store';

/** How the files of an edit went; all empty = saved (or nothing to save). */
export interface EditResult {
  /** Dates changed on another device since they were read: not written over; the new version is shown everywhere. */
  clashed: string[];
  /** Dates whose file cannot be read: never written. */
  unreadable: string[];
  /** Why a file could not be written. */
  failed: string[];
}

/** Told which dates have new content, and who changed them (the `by` of edit / travel; undefined = read from the file). */
export type DaysWatcher = (dates: string[], by: unknown) => void;

interface Held { day: Day; corrupt: boolean; /** Edits so far: a read that began before the last one is out of date. */ edits: number }

export class SharedDays {
  private readonly store: PlannerStore;
  private readonly held = new Map<string, Held>();
  /** Undo / redo per date shown, kept while the app is open. */
  private readonly histories = new Map<string, History>();
  private readonly watchers = new Set<DaysWatcher>();

  constructor(files: TextFiles) { this.store = new PlannerStore(files); }

  /** Calls [f] after each change of any day. Returns a stop function. */
  watch(f: DaysWatcher): () => void {
    this.watchers.add(f);
    return () => { this.watchers.delete(f); };
  }

  private tell(dates: string[], by?: unknown): void {
    if (dates.length) for (const f of [...this.watchers]) f(dates, by);
  }

  private one(date: string): Held {
    let h = this.held.get(date);
    if (!h) this.held.set(date, (h = { day: emptyDay(date), corrupt: false, edits: 0 }));
    return h;
  }

  /** The day [date] joined with the next one, as it is now (empty until read). */
  joined(date: string): Day { return joinDays(this.one(date).day, this.one(addDays(date, 1)).day); }

  /** The file of [date] could not be read: it is shown empty and never overwritten. */
  corrupt(date: string): boolean { return this.held.get(date)?.corrupt ?? false; }

  /** Reads [date] and the next day from their files; whoever shows a day that is different now is told. */
  async read(date: string): Promise<void> { await this.readDays([date, addDays(date, 1)]); }

  private async readDays(dates: string[]): Promise<void> {
    const before = dates.map((date) => this.one(date).edits);
    const read = await Promise.all(dates.map((date) => this.store.load(date)));
    // All at once from here: a day that is held new while a Daywheel still shows the old one would be saved over by its next edit.
    this.tell(dates.filter((date, i) => {
      const h = this.one(date), { day, corrupt, text } = read[i];
      // Edited while it was read: the edit's own save checks the file against what the edit was made on.
      if (h.edits !== before[i]) return false;
      this.store.remember(date, text);
      if (h.corrupt === corrupt && serializeDay(h.day) === serializeDay(day)) return false;
      h.day = day;
      h.corrupt = corrupt;
      return true;
    }));
  }

  /**
   * [day] (from joined(date), edited) is the day now: everyone is told at once, then what changed is saved. One undo step;
   * [also] goes back and forth with it.
   */
  async edit(date: string, day: Day, by?: unknown, also?: Also): Promise<EditResult> {
    const before = this.split(date), after = splitDays(day, addDays(date, 1));
    this.historyOf(date).record({ before, after, ...(also ? { also } : {}) });
    return this.put(date, before, after, by);
  }

  canUndo(date: string): boolean { return this.histories.get(date)?.can('undo', this.split(date)) ?? false; }
  canRedo(date: string): boolean { return this.histories.get(date)?.can('redo', this.split(date)) ?? false; }

  /** Undo or redo one step made on [date]; null when there is none (or a day it changed was changed elsewhere since). */
  async travel(date: string, dir: 'undo' | 'redo', by?: unknown): Promise<EditResult | null> {
    const now = this.split(date);
    const h = this.histories.get(date);
    if (!h?.can(dir, now)) return null;
    const also = h.also(dir), to = h.travel(dir, now);
    if (!to) return null;
    also?.[dir]();
    return this.put(date, now, to, by);
  }

  private split(date: string): [Day, Day] { return splitDays(this.joined(date), addDays(date, 1)); }

  private historyOf(date: string): History {
    let h = this.histories.get(date);
    if (!h) this.histories.set(date, (h = new History()));
    return h;
  }

  private async put(date: string, before: [Day, Day], after: [Day, Day], by: unknown): Promise<EditResult> {
    const out: EditResult = { clashed: [], unreadable: [], failed: [] };
    const changed = changedDays(before, after).map((i) => after[i]);
    for (const day of changed) {
      const h = this.one(day.date);
      h.day = day;
      h.edits++;
    }
    // Every save is asked for before anyone hears of the edit: an edit they make in answer is saved after this one.
    const saves = changed.map(async (day) => {
      if (this.corrupt(day.date)) { out.unreadable.push(day.date); return; }
      try {
        if ((await this.store.save(day)) === 'changed') out.clashed.push(day.date);
      } catch (e) {
        out.failed.push((e as Error).message);
      }
    });
    // (A step with only an [Also] changes no day: the Daywheels still hear of it, for their ↶ ↷.)
    this.tell(changed.length ? changed.map((d) => d.date) : [date], by);
    await Promise.all(saves);
    if (out.clashed.length) {
      this.histories.delete(date); // its steps no longer match the file
      await this.readDays(out.clashed);
    }
    return out;
  }
}
