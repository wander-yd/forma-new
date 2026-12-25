// Changes made from the master map's Sprint box to cards that live in files behind doors (docs/design/master-behind-
// doors.md §5, §6, LV4c). The change runs on a copy of the joined read; doorpatch.ts cuts it into each file's part. The
// master map's part is one undo step of the master map, as any change there. Each other file's part is made in that
// file's one document (its MapStore, shared with a tab that shows it: what is typed there goes in first), as one undo
// step of that file, and waited for until it is saved. Undo belongs to one file (owner, 2026-12-19): a change in another
// file is taken back with Undo on its notice, only while what it changed is still as it left it; Ctrl+Z on the master map
// does not reach into the other file: the first Ctrl+Z after such a change only shows the notice again (owner chose A).
// No page, no Obsidian.

import { plainTitle } from './note/words';
import type { RawSheet, XmindDoc } from './xmind';
import { findTopic } from './xmind';
import { type Joined, keepDoorStatus } from './joined';
import { comparable } from './spans';
import { type GoneLine, linesGone, putLinesBack } from './connectors';
import { type NodeChange, type Step, applySteps, canApply, diffNodes, splitChanges, thaw, undoSteps } from './doorpatch';
import { settleTasks } from './board/model';
import { isNoteAt } from './note/model';
import { fileLabel } from './door';
import type { MapStore } from './store/mapstore';
import { reading } from './store/livesnap';
import { type EndInput, type EndResult, endSprint } from './sprint/end';
import { SPRINTS_KEY } from './sprint/model';

/** What writing to the files behind doors needs from the plugin. */
export interface DoorWriteDeps {
  /** The one document of each map file (store/registry.ts MapStores), shared with the tabs that show it. */
  stores: { open(path: string): Promise<MapStore>; release(store: MapStore): void };
  /**
   * The master map's own view: its part of a change is one of its undo steps (viewhost.ts change). null where no view shows
   * the master map (the Daywheel tab, src/daywheeltab.ts): it is then written as any other file, through its one
   * document, and Undo on the notice takes it back. End Sprint needs a view.
   */
  host: { readonly doc: XmindDoc | null; readonly revision: number; readonly selected: string | null; change(edit: () => string | null, editAfter?: boolean, keepSelection?: boolean): boolean } | null;
  notice(message: string): void;
  /** A notice with an Undo button that runs [undo]. */
  undoNotice(message: string, undo: () => void): void;
  /** File [path] was written: its sheet as it is now (the joined read takes it at once). */
  wrote(path: string, sheet: RawSheet): void;
  /**
   * Puts [after], the sheet of file [path] just changed from [before], right about the .md files it shows (docsettle.ts):
   * a card that went into one or out of it has its links written for where it is. Left out where no Node changes its place.
   */
  settle?(before: RawSheet, after: RawSheet, path: string): void;
  /** Today, YYYY-MM-DD. */
  day(): string;
  /** The master map's undo starts again from here (End Sprint touched other files: no undo step, owner 2026-12-19). */
  restartUndo(): void;
}

/** What asking for End Sprint across files answers: refused with nothing changed, or started (the promise: whether it was done). */
export type EndAcross = { error: 'notcurrent' | 'next' | 'files' } | { run: Promise<boolean> };

/** A change made in another file: what to take back there. */
interface Written { path: string; changes: NodeChange[]; /** The lines that went with their ends. */ lines: GoneLine[] }

/** Takes the change [w] of a file back in [doc]: all of it, or nothing (false). */
function takeBack(doc: XmindDoc, w: Pick<Written, 'changes' | 'lines'>): boolean {
  if (!applySteps(doc.sheets[0].rootTopic, undoSteps(w.changes))) return false;
  putLinesBack(doc.sheets[0], w.lines);
  return true;
}

/** A file other than the master map that a change writes to: its steps, and its open document. */
interface Other { path: string; steps: Step[]; store: MapStore }

interface Last {
  message: string;
  files: Written[];
  /** The master map's revision once the change was made: a Ctrl+Z on it meets this change only while it is the same. */
  revision: number;
  /** The Ctrl+Z on the master map has shown the notice once. */
  keyed: boolean;
}

const quote = (t: string | undefined): string => `"${plainTitle(t ?? '').split('\n')[0].trim() || 'Untitled'}"`;

/** The change that makes [steps] in a file. */
const stepping = (steps: Step[]) => (sheet: RawSheet): boolean => applySteps(sheet.rootTopic, steps);

export class DoorWrites {
  private last: Last | null = null;
  /** One write (or Undo) at a time, in the order asked. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly d: DoorWriteDeps) {}

  /** What file [path] has now is what the joined read shows; not while an .md of it cannot be read (its cards would go: the vault's change is waited for). */
  private wrote(path: string, store: MapStore): void { if (!store.saver.partial) this.d.wrote(path, store.doc.sheets[0]); }

  /**
   * Runs [edit] on a copy of the joined read [j] and writes what changed to the files the Nodes live in. [what] says what
   * was done ('"Dr J" → Done'); the notice adds where. Resolves to whether anything was written. [j] may be asked for
   * when the write runs, so a write asked for while another waits is made on the read as that one left it.
   */
  write(j: Joined | (() => Joined | null), edit: (sheet: RawSheet) => unknown, what: string | (() => string)): Promise<boolean> {
    const run = this.queue.then(() => {
      const now = typeof j === 'function' ? j() : j;
      if (now) return this.writeNow(now, edit, what);
      // The doors it was asked through are gone meanwhile (removed, or their file lost): nothing is written from an old read.
      this.d.notice('Forma: the map changed meanwhile; nothing was changed. Try again.');
      return false;
    });
    this.queue = run.catch(() => {});
    return run;
  }

  /**
   * Runs [edit] on each of the files [paths] as it is now, with no joined read (the Tasks tab lists the Nodes of all
   * files, src/taskstab.ts): it says whether it changed anything ('same': there was nothing to change, which needs no
   * words). One undo step in each file. A file that cannot be written
   * is named and the others go on; one notice says [what] was done and where, and its Undo takes it back in all of
   * them. Resolves to the files written.
   */
  each(paths: readonly string[], edit: (sheet: RawSheet, path: string) => boolean | 'same', what: () => string): Promise<string[]> {
    const run = this.queue.then(() => this.eachNow(paths, edit, what));
    this.queue = run.catch(() => {});
    return run;
  }

  private async eachNow(paths: readonly string[], edit: (sheet: RawSheet, path: string) => boolean | 'same', what: () => string): Promise<string[]> {
    const written: Written[] = [], not: string[] = [];
    for (const path of paths) {
      const name = fileLabel(path);
      let store: MapStore;
      try { store = await this.d.stores.open(path); } catch { not.push(`${name} cannot be opened`); continue; }
      try {
        if (store.readOnly) { not.push(`${name} is a read-only copy`); continue; }
        store.settle(null); // what a tab of it is typing goes in first
        let did: boolean | 'same' = false;
        const make = (): Promise<Written | null | 'failed'> => this.inFile(path, store, (sheet) => (did = edit(sheet, path)) === true);
        let w = await make();
        if (w === null) { store.check(); await store.idle(); w = await make(); } // (as lookAt)
        if (w === 'failed') continue; // (told)
        if (w) { written.push(w); continue; }
        if ((did as boolean | 'same') !== 'same') not.push(store.saver.partial ? `${name} cannot be read whole just now` : `${name} changed since it was read`);
      } finally {
        this.d.stores.release(store);
      }
    }
    if (written.length > 0) {
      this.last = { message: `${what()} (in ${written.map((w) => fileLabel(w.path)).join(', ')})${not.length ? `. Not changed: ${not.join('; ')}.` : ''}`, files: written, revision: this.d.host?.revision ?? 0, keyed: false };
      this.tell(this.last);
    } else if (not.length > 0) this.d.notice(`Forma: ${not.join('; ')}; nothing was changed. Try again.`);
    return written.map((w) => w.path);
  }

  /** Waits for the writes asked for so far (tests, smoke). */
  idle(): Promise<void> { return this.queue.then(() => {}); }

  /**
   * Ctrl+Z on the master map: true when the last change was made in another file and nothing changed in the master map
   * since; then this Ctrl+Z only shows its notice again (with Undo), once. The next Ctrl+Z is the master map's own.
   */
  undoKey(): boolean {
    const l = this.last;
    if (!l || l.keyed || !this.d.host || l.revision !== this.d.host.revision) return false;
    l.keyed = true;
    this.tell(l);
    return true;
  }

  private async writeNow(j: Joined, edit: (sheet: RawSheet) => unknown, what: string | (() => string)): Promise<boolean> {
    const before = thaw(j.sheet), after = thaw(j.sheet);
    edit(after);
    // A door's status by hand is its own status too (LV4e part 2).
    keepDoorStatus(before.rootTopic, after.rootTopic, j, this.d.day());
    const changes = diffNodes(before.rootTopic, after.rootTopic);
    if (changes.length === 0) return false;
    const split = splitChanges(changes, j);
    const master = j.files[0];
    if ('cross' in split) {
      const id = split.cross[0];
      const t = findTopic(after.rootTopic, id) ?? findTopic(before.rootTopic, id);
      const files = [...new Set(changes.map((c) => j.home.get(c.id)).filter((p): p is string => !!p).map(fileLabel))];
      const home = j.home.get(id);
      this.d.notice(split.why === 'place'
        ? `Forma: ${quote(t?.title)} cannot be put there from here; change it in ${home ? fileLabel(home) : 'its file'}.`
        : `Forma: ${quote(t?.title)} cannot go from one file to another here${files.length > 1 ? ` (${files.join(', ')})` : ''}. Nodes move between files only with Move to its own file or Bring back.`);
      return false;
    }
    // Every file is looked at first: when one of them is not as it was read (or cannot be written), nothing is written anywhere.
    const others: Other[] = [];
    try {
      if (!(await this.lookAt(split.files, master, others))) return false;
      const h = this.d.host;
      const own = h ? split.files.get(master) : undefined;
      if (h && own && (!h.doc || !canApply(h.doc.sheets[0].rootTopic, own))) { this.d.notice('Forma: the map changed meanwhile; nothing was changed. Try again.'); return false; }
      if (h && own) h.change(() => (applySteps(h.doc!.sheets[0].rootTopic, own) ? h.selected ?? '' : null), false, true);
      const written: Written[] = [];
      for (const o of others) {
        const w = await this.inFile(o.path, o.store, stepping(o.steps));
        if (w && w !== 'failed') written.push(w);
      }
      if (written.length === 0) return !!own;
      // ([what] may be told by [edit]: it is asked for after it ran.)
      this.last = { message: `${typeof what === 'function' ? what() : what} (in ${written.map((w) => fileLabel(w.path)).join(', ')})`, files: written, revision: this.d.host?.revision ?? 0, keyed: false };
      this.tell(this.last);
      return true;
    } finally {
      for (const o of others) this.d.stores.release(o.store);
    }
  }

  /**
   * Makes [change] in map file [path] (its open [store]) as one undo step there and waits for the save; what it changed,
   * or null (told why; 'failed' when the save did not reach the file). A save that fails takes the change back in that
   * file (the other files keep theirs).
   */
  private async inFile(path: string, store: MapStore, change: (sheet: RawSheet) => boolean): Promise<Written | null | 'failed'> {
    const name = fileLabel(path);
    const prev = store.snapshot();
    const failed = store.saver.failures;
    const ok = store.edit((doc) => {
      const root = doc.sheets[0].rootTopic;
      if (!change(doc.sheets[0])) return false;
      this.d.settle?.(reading(prev)[0], doc.sheets[0], path);
      // As every change of a map does (viewhost.ts apply): a Node that lost its child tasks keeps the status it showed.
      settleTasks(reading(prev)[0].rootTopic, root, this.d.day(), (id) => isNoteAt(root, id));
      return true;
    });
    if (!ok) return null; // the same as the file has already
    // (The first edit of a file from XMind gives all its frames ids: that is no part of this change.)
    const changes = diffNodes(comparable(thaw(reading(prev)[0])).rootTopic, reading(store.snapshot())[0].rootTopic);
    const lines = linesGone(reading(prev)[0], reading(store.snapshot())[0]);
    await store.idle();
    if (store.saver.failures > failed) {
      // Not on disk: taken back here too, so the file and what the map shows agree.
      store.edit((doc) => takeBack(doc, { changes, lines }));
      this.d.notice(`Forma: could not save ${name}; nothing was changed there.`);
      return 'failed';
    }
    this.wrote(path, store);
    return { path, changes, lines };
  }

  /**
   * Opens each file of [files] but the master map's ([master]) into [others] and checks it can take its steps now: not
   * read-only, what a tab of it types goes in first, the steps still fit. False (told why) when one does not; the stores
   * opened stay in [others] for the caller to release.
   */
  private async lookAt(files: ReadonlyMap<string, Step[]>, master: string, others: Other[]): Promise<boolean> {
    for (const [path, steps] of files) {
      if (path === master && this.d.host) continue;
      const name = fileLabel(path);
      let store: MapStore;
      try { store = await this.d.stores.open(path); } catch { this.d.notice(`Forma: cannot open ${name}; nothing was changed.`); return false; }
      others.push({ path, steps, store });
      if (store.readOnly) { this.d.notice(`Forma: ${name} is a read-only copy; nothing was changed.`); return false; }
      store.settle(null); // what a tab of it is typing goes in first
      const fits = (): boolean => canApply(store.doc.sheets[0].rootTopic, steps);
      // (Changed on disk a moment ago: a tab that has it open may not have taken that yet. Looked at once more.)
      if (!fits()) { store.check(); await store.idle(); }
      if (!fits()) {
        if (store.saver.partial) { this.d.notice(`Forma: ${name} cannot be read whole just now; nothing was changed. Try again in a moment.`); return false; }
        this.wrote(path, store); // what it has now is what "Try again" is made on
        this.d.notice(`Forma: ${name} changed since it was read; nothing was changed. Try again.`);
        return false;
      }
    }
    return true;
  }

  /**
   * End Sprint [id] (src/sprint/end.ts) on a copy of the joined read [j]: the Sprint's record and a Sprint made for the
   * next one are the master map's; each card that is not done goes where [input] says in the file it lives in. Nothing is
   * written when anything cannot be (a file changed since it was read, read-only, a save that fails: the files already
   * written are put back). The files behind doors are written first and the master map last. Touching another file is
   * no undo step (owner, 2026-12-19, design §4.3): the undo of every file written starts again, and the notice says so;
   * a change in the master map alone is one undo step of it as any change there.
   */
  endSprint(j: Joined, id: string, input: EndInput, day: string = this.d.day()): EndAcross {
    const before = thaw(j.sheet), after = thaw(j.sheet);
    const result: EndResult = endSprint(after, id, input, day);
    if ('error' in result) return result;
    keepDoorStatus(before.rootTopic, after.rootTopic, j, day);
    const changes = diffNodes(before.rootTopic, after.rootTopic);
    const split = splitChanges(changes, j);
    if ('cross' in split) return { error: 'files' };
    const list = JSON.stringify(before[SPRINTS_KEY] ?? null);
    const run = this.queue.then(() => this.endNow(j, split.files, list, JSON.parse(JSON.stringify(after[SPRINTS_KEY] ?? [])) as unknown[], result.ended.name));
    this.queue = run.catch(() => {});
    return { run };
  }

  private async endNow(j: Joined, files: ReadonlyMap<string, Step[]>, list: string, sprints: unknown[], name: string): Promise<boolean> {
    const master = j.files[0];
    const h = this.d.host;
    if (!h) return false;
    const own = files.get(master);
    const others: Other[] = [];
    const written: Written[] = [];
    // A file written already is put back as it was (what each change took back is exactly what it made). The files that could not be put back.
    const putBack = async (): Promise<string[]> => {
      const stuck: string[] = [];
      for (const w of written) {
        const o = others.find((x) => x.path === w.path);
        if (!o) continue;
        const failed = o.store.saver.failures;
        const back = !o.store.readOnly && o.store.edit((doc) => takeBack(doc, w));
        await o.store.idle();
        if (!back || o.store.saver.failures > failed) stuck.push(fileLabel(o.path));
        this.wrote(o.path, o.store);
      }
      return stuck;
    };
    const stuckNote = (stuck: string[]): string => (stuck.length ? ` ${stuck.join(', ')} could not be put back: its cards are still in the next Sprint.` : ' Nothing was changed.');
    try {
      if (!(await this.lookAt(files, master, others))) return false;
      const sheet = h.doc?.sheets[0];
      if (!sheet || JSON.stringify(sheet[SPRINTS_KEY] ?? null) !== list || (own && !canApply(sheet.rootTopic, own))) {
        this.d.notice('Forma: the map changed meanwhile; the Sprint was not ended. Try again.');
        return false;
      }
      for (const o of others) {
        const w = await this.inFile(o.path, o.store, stepping(o.steps));
        if (w === 'failed') { const stuck = await putBack(); this.d.notice(`Forma: the Sprint was not ended: ${fileLabel(o.path)} could not be saved.${stuckNote(stuck)}`); return false; }
        if (w) written.push(w);
      }
      const made = h.change(() => {
        const s = h.doc!.sheets[0];
        if (own && !applySteps(s.rootTopic, own)) return null;
        s[SPRINTS_KEY] = sprints;
        return '';
      }, false, true);
      if (!made) { const stuck = await putBack(); this.d.notice(`Forma: the map changed meanwhile; the Sprint was not ended.${stuck.length ? stuckNote(stuck) : ' Try again.'}`); return false; }
      this.last = null;
      if (written.length > 0) {
        // What was written in other files and here is one Sprint ending: no Ctrl+Z reaches into only a part of it.
        for (const o of others) o.store.restartUndo();
        this.d.restartUndo();
        this.d.notice(`Forma: ${name} ended; cards in ${written.map((w) => fileLabel(w.path)).join(', ')} moved too. Ctrl+Z cannot take this back.`);
      }
      return true;
    } finally {
      for (const o of others) this.d.stores.release(o.store);
    }
  }

  /** The notice of change [l], with Undo. */
  private tell(l: Last): void {
    this.d.undoNotice(`Forma: ${l.message}`, () => { void this.undo(l); });
  }

  /** Undo on the notice of change [l]: in each file, only while what it changed is as it left it. */
  private undo(l: Last): Promise<void> {
    const run = this.queue.then(async () => {
      if (this.last === l) this.last = null;
      for (const w of l.files) {
        const name = fileLabel(w.path);
        let store: MapStore;
        try { store = await this.d.stores.open(w.path); } catch { this.d.notice(`Forma: cannot open ${name}; nothing was undone there.`); continue; }
        try {
          if (store.readOnly) { this.d.notice(`Forma: ${name} is a read-only copy; nothing was undone there.`); continue; }
          store.settle(null); // what a tab of it is typing goes in first, and counts as a change since
          const failed = store.saver.failures;
          const steps = undoSteps(w.changes);
          if (!canApply(store.doc.sheets[0].rootTopic, steps)) { store.check(); await store.idle(); } // (as lookAt)
          if (!canApply(store.doc.sheets[0].rootTopic, steps) && store.saver.partial) {
            this.d.undoNotice(`Forma: ${name} cannot be read whole just now; nothing was undone there. Try again in a moment.`, () => { void this.undo({ ...l, files: [w] }); });
            continue;
          }
          if (!store.edit((doc) => takeBack(doc, w))) {
            this.d.notice(`Forma: ${name} changed since; nothing was undone there.`);
            continue;
          }
          await store.idle();
          if (store.saver.failures > failed) this.d.notice(`Forma: could not save ${name}.`);
          this.wrote(w.path, store);
        } finally {
          this.d.stores.release(store);
        }
      }
    });
    this.queue = run.catch(() => {});
    return run;
  }
}
