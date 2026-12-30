// What the app's file list does with files (docs/design/standalone-app.md §13, A3b): Rename, Move to…, Copy to…, Delete, New folder, files dropped in, Undo.
// What goes where is worked out in src/moves/plan.ts, done with its links in src/moves/mover.ts (bin.ts: deleted, copier.ts: copied, bringer.ts: from outside) and said in
// src/moves/words.ts; here is what is asked of the person, and which files, maps and notes of this device it is about.
// One for each folder that is open: a go that is still running when another one is picked goes on in its own.

import { inTurn } from '../../src/core/files';
import type { LinkFormat } from '../../src/moves/links';
import { type BinHost, type DeletePlan, type Deleted, deleteFiles, planDelete, takeBack } from '../../src/moves/bin';
import { bringFiles } from '../../src/moves/bringer';
import { CameBack, bothWords } from '../../src/moves/cameback';
import { copyFiles } from '../../src/moves/copier';
import { type Ask, type Done, Mover, type Plan } from '../../src/moves/mover';
import { type Found, type Move, dirOf, mayNotGo, nameOf, nameProblem, planBring, planCopy, planMove, planRename, type Refused, spelled } from '../../src/moves/plan';
import { askDelete, askWords, backWords, broughtWords, copiedWords, deletedWords, doneWords, leftWords, placeName, stayedWords } from '../../src/moves/words';
import type { PageFile } from '../../src/pagetree';
import type { KeyValue } from '../../src/space/viewmemory';
import { PageMarks } from '../../src/store/pagemarks';
import type { MapStores } from '../../src/store/registry';
import { openDialog } from '../../src/ui/dialog';
import { openPicker } from '../../src/ui/picker';
import type { ShellFiles } from '../places';
import { type DropEntry, readDropped } from './dropped';
import { isSystem, type Item } from './tree';

/** Files with this window's way to move them. */
export type MovingFiles = ShellFiles & Required<Pick<ShellFiles, 'move' | 'toTrash' | 'putBack' | 'copy' | 'writeNew'>>;
export const canMove = (files: ShellFiles): files is MovingFiles => files.move !== undefined;

export interface FileWorkHost {
  readonly doc: Document;
  readonly files: MovingFiles;
  /** What this device keeps for the folder. */
  readonly kept: KeyValue;
  stores(): MapStores;
  /** Every Forma file with its place in the page list. */
  pages(): Promise<PageFile[]>;
  /** What is being typed in the window is handed in. */
  settle(): void;
  /** [m] is done: the tabs, the list and what is kept by path follow. */
  moved(m: Move): void;
  /** A file or folder went (deleted), or is there again (that taken back). */
  gone(g: Found): void;
  back(g: Found): Promise<void>;
  /** Is the file at [path] in a tab? */
  open(path: string): boolean;
  /** Does the list show this file? */
  shown(path: string): boolean;
  /** The list is read again. */
  rescan(): void;
  say(message: string, ms?: number, act?: { label: string; run: () => void }): void;
}

/** Folders files were moved to lately, newest first. */
const TARGETS = 'move-targets', TARGETS_KEPT = 5;
/** How long "Moved … · Undo" stays (ms). */
const UNDO_SHOWN = 10_000;
/** How long it stays that a file is at two places (ms): nobody may be looking when it is found. */
const BOTH_SHOWN = 60_000;
/** A go that takes longer than this says that it is under way (ms). */
const SLOW = 700;

export class FileWork {
  readonly mover: Mover;
  /** Files that sync brings back to where they were moved from. */
  readonly cameBack: CameBack;
  /** What was cut off is being done. */
  private resuming = false;
  /** Folders made for the last go, the innermost first: taken away again with it when nothing else is in them. */
  private made: string[] = [];

  /** What Undo does when the last thing was a delete or a copy. */
  private other: (() => Promise<void>) | null = null;
  /** What is asked of the person is about a new name, not a new place. */
  private renaming = false;

  constructor(private readonly host: FileWorkHost) {
    const { files, kept } = host;
    this.mover = new Mover({
      all: () => files.walk(true),
      read: (path) => files.read(path),
      readBytes: (path) => files.readBytes(path),
      exists: (path) => files.exists(path),
      rename: (from, to) => files.move(from, to),
      hold: (path, work) => inTurn(files, path, work),
      openAt: (path) => host.stores().openAt(path),
      settled: () => host.stores().settled(),
      moved: (m) => { this.cameBack.moved(m, this.resuming); host.moved(m); },
      undoable: () => host.stores().undoable(),
      followSteps: (path, change) => host.stores().followSteps(path, change),
      followMap: (path, moves, change) => host.stores().follow(path, moves, change),
      followNote: (path, change) => host.stores().followNote(path, change),
      rules: () => this.rules(),
      ask: (q) => this.ask(q),
      journal: { get: () => kept.get('moving') || null, set: (text) => kept.set('moving', text ?? '') },
      wait: (ms) => new Promise((ok) => { window.setTimeout(ok, ms); }),
      waits: (why) => this.say(`Forma: links could not be changed yet: ${why}`, 8000),
      followed: (done) => { const lines = leftWords({ ...done, left: [] }, true); if (lines.length > 0) host.say(lines.join(' '), 8000); },
    });
    this.cameBack = new CameBack({
      all: () => files.walk(true),
      readBytes: (path) => files.readBytes(path),
      open: (path) => host.open(path) || host.stores().openAt(path).length > 0,
      merge: async (from, into, change) => { const done = await host.stores().takeMoved(from, into, change); host.rescan(); return done; },
      format: async () => (await this.rules()).format,
      turn: (job) => this.mover.turn(job),
      stay: (both) => host.say(bothWords(both), BOTH_SHOWN),
      kept: { get: () => kept.get('moved') || null, set: (text) => kept.set('moved', text) },
      wait: (ms) => new Promise((ok) => { window.setTimeout(ok, ms); }),
      now: () => Date.now(),
    });
  }

  /** Obsidian's own settings for this folder, read each time: they can change while the app is open. */
  private async rules(): Promise<{ format: LinkFormat; updates: boolean | null }> {
    let v: { newLinkFormat?: unknown; alwaysUpdateLinks?: unknown };
    try { v = (JSON.parse(await this.host.files.read('.obsidian/app.json')) ?? {}) as typeof v; } catch { return { format: 'shortest', updates: null }; }
    const format = v.newLinkFormat === 'relative' || v.newLinkFormat === 'absolute' ? v.newLinkFormat : 'shortest';
    return { format, updates: v.alwaysUpdateLinks === true };
  }

  // ------------------------------------------------------------ what the list asks for

  /** [paths] go into the folder [into]; whether any did. */
  async move(paths: readonly string[], into: string): Promise<boolean> {
    if (paths.length === 0 || paths.every((p) => dirOf(p) === into)) return false;
    const now = this.mover.follower(); // (a page whose title was just typed gets another name before it moves)
    this.host.settle();
    let any = false;
    await this.told(async () => {
      let refused: Refused[] = [];
      const done = await this.go(async (items) => {
        const plan = planMove(paths.map(now), now(into), items, await this.host.pages());
        ({ refused } = plan);
        return plan.groups;
      }, () => refused);
      any = done !== null && done.moved.length > 0;
      if (any) this.keepTarget(into);
    });
    return any;
  }

  /** The file or folder [path] is called [typed]; words when it cannot be. */
  async rename(path: string, typed: string): Promise<string | null> {
    const now = this.mover.follower();
    this.host.settle();
    await this.host.stores().settled();
    const { items } = await this.host.files.walk(true);
    const group = planRename(now(path), typed, items);
    if (typeof group === 'string') return group;
    if (group.length > 0) void this.told(async () => {
      await this.go((found) => {
        const plan = planRename(now(path), typed, found);
        if (typeof plan === 'string') throw new Error(plan);
        return plan.length > 0 ? [plan] : [];
      }, () => [], true);
    });
    return null;
  }

  /** Takes the last go back. */
  async undo(): Promise<void> {
    const { other } = this;
    if (other) {
      this.other = null;
      this.host.settle();
      await this.told(other);
      return;
    }
    if (!this.mover.canUndo) { this.say('Nothing was moved or renamed that can be taken back.'); return; }
    this.host.settle();
    await this.told(async () => {
      const done = await this.mover.undo();
      if (!done) { this.say('A page got another name since then, so that cannot be taken back.'); return; }
      await this.unmake(this.made.splice(0));
      this.say(doneWords(done, true) || 'Nothing was taken back.');
      this.report(leftWords(done));
    });
  }

  private async unmake(folders: readonly string[]): Promise<void> {
    for (const dir of folders) await this.host.files.removeEmpty?.(dir).catch(() => false);
    if (folders.length > 0) this.host.rescan();
  }

  // ------------------------------------------------------------ deleting and copying

  /** What Obsidian says of deleting in this folder: where files go ('instead': for good, which is not done here), and whether one file is asked about. */
  private async deleting(): Promise<{ to: 'system' | 'trash' | 'instead'; asks: boolean }> {
    let v: { trashOption?: unknown; promptDelete?: unknown } = {};
    try { v = (JSON.parse(await this.host.files.read('.obsidian/app.json')) ?? {}) as typeof v; } catch { /* no vault: as Obsidian does when nothing is set */ }
    const to = v.trashOption === 'local' ? 'trash' : v.trashOption === 'none' ? 'instead' : this.host.files.recycle ? 'system' : 'trash';
    return { to, asks: v.promptDelete !== false };
  }

  private binHost(): BinHost {
    const { files } = this.host;
    return {
      recycle: async (path) => (await files.recycle?.(path)) ?? false,
      toTrash: (path) => files.toTrash(path),
      putBack: (kept, path) => files.putBack(kept, path),
      hold: (path, work) => this.mover.hold(path, work),
      exists: (path) => files.exists(path),
      gone: (g) => this.host.gone(g),
      back: (g) => { this.cameBack.own(g.path); return this.host.back(g); },
      places: (writes) => this.pageMarks([]).write(writes),
    };
  }

  /** The Forma files' places and copies (store/pagemarks.ts); what it says goes into [said]. */
  private pageMarks(said: string[]): PageMarks {
    const { files } = this.host, stores = this.host.stores();
    return new PageMarks({
      stores,
      made: {
        create: async (path, bytes) => { if (await files.exists(path)) throw new Error('it is there already'); await files.writeBytes(path, bytes); },
        discard: async (path) => { await files.toTrash(path); },
      },
      notice: (message) => { said.push(message.replace(/^Forma: /, '')); },
    });
  }

  /** Everything there is, or an error: what a folder holds has to be known before it goes. */
  private async everything(): Promise<readonly Item[]> {
    const { items, more } = await this.host.files.walk(true);
    if (more) throw new Error('There are too many files here to see what is in these');
    return items;
  }

  /** [paths] are deleted, once the person said so; whether any went. */
  async remove(paths: readonly string[]): Promise<boolean> {
    if (paths.length === 0) return false;
    const now = this.mover.follower();
    this.host.settle();
    let any = false;
    await this.told(async () => {
      const left: Refused[] = [];
      const done = await this.mover.turn(async (): Promise<Deleted | null> => {
        const { to, asks } = await this.deleting();
        const plan = planDelete(paths.map(now), await this.everything(), await this.host.pages(), (path) => this.host.shown(path));
        left.push(...plan.refused);
        if (plan.goes.length === 0) return null;
        if ((asks || plan.goes.length > 1 || plan.goes[0].dir) && !(await this.sureToDelete(plan, to))) return null;
        return deleteFiles(plan, to === 'system', this.binHost());
      });
      if (done) {
        left.push(...done.left);
        any = done.gone.length > 0;
        const back = done.gone.some((g) => g.kept !== null);
        if (any) {
          const later = this.mover.follower();
          this.mover.forget();
          this.made = [];
          this.other = back ? () => this.undelete(done, later) : null;
        }
        const words = deletedWords(done);
        if (words) this.say(words, UNDO_SHOWN, back ? { label: 'Undo', run: () => void this.undo() } : undefined);
      }
      this.report(stayedWords(left, 'was not deleted'));
    });
    return any;
  }

  private sureToDelete(plan: DeletePlan, to: 'system' | 'trash' | 'instead'): Promise<boolean> {
    this.quiet();
    const { title, lines } = askDelete(plan, to);
    return new Promise((resolve) => {
      let sure = false;
      this.dialog(title, lines, [{ label: 'Cancel' }, { label: 'Delete', main: true, run: () => { sure = true; } }], () => resolve(sure));
    });
  }

  /** ([later]: where a file is now. Asked once it is our turn: what was being typed may give a file its name just before.) */
  private async undelete(done: Deleted, later: (path: string) => string): Promise<void> {
    const { back, left } = await this.mover.turn(() => takeBack({ ...done, before: done.before.map((w) => ({ ...w, path: later(w.path) })) }, this.binHost()));
    this.say(backWords(back) || 'Nothing was taken back.');
    this.report(stayedWords(left, 'was not taken back'));
  }

  /** [paths] are copied into the folder [into]. */
  async copy(paths: readonly string[], into: string): Promise<boolean> {
    const now = this.mover.follower();
    this.host.settle();
    let made: Found[] = [];
    await this.told(async () => {
      const { files } = this.host, left: Refused[] = [];
      await this.mover.turn(async () => {
        const items = await this.everything(), pages = await this.host.pages(), plan = planCopy(paths.map(now), now(into), items, pages);
        left.push(...plan.refused);
        const done = await copyFiles(plan.groups, items, pages, (await this.rules()).format, {
          read: (path) => files.read(path),
          make: async (path, text) => { if (await files.exists(path)) throw new Error('there is already something at its new place'); await files.write(path, text); },
          copy: (from, to) => files.copy(from, to),
          mkdir: (path) => files.mkdir(path),
          pages: async (list, fresh, relink) => { const said: string[] = []; return (await this.pageMarks(said).copy({ files: [...list], top: null, others: [], fresh }, relink)) ? null : said.join(' ') || 'it could not be copied'; },
        });
        ({ made } = done);
        left.push(...done.left);
      });
      if (made.length > 0) {
        this.keepTarget(into);
        this.wasMade(made, copiedWords(made, into));
      }
      this.report(stayedWords(left, 'was not copied'));
    });
    return made.length > 0;
  }

  /** What was dropped from another program is written into the folder [into]. */
  async bring(entries: readonly DropEntry[], into: string): Promise<boolean> {
    const now = this.mover.follower();
    let made: Found[] = [];
    await this.told(async () => {
      const { files } = this.host, { all: dropped, left } = await readDropped(entries);
      const from = new Map(dropped.map((d) => [d.path, d.file]));
      await this.mover.turn(async () => {
        const items = await this.everything(), pages = await this.host.pages(), plan = planBring(dropped, now(into), items);
        left.push(...plan.refused);
        const done = await bringFiles(plan.groups, pages.flatMap((p) => (p.id ? [p.id] : [])), {
          read: async (path) => new Uint8Array(await from.get(path)!.arrayBuffer()),
          called: (path) => from.get(path)!.name,
          make: (path, bytes) => files.writeNew(path, bytes),
          mkdir: (path) => files.mkdir(path),
        });
        ({ made } = done);
        left.push(...done.left);
      });
      if (made.length > 0) this.wasMade(made, broughtWords(made, into));
      this.report(stayedWords(left, 'was not copied'));
    }, 'Copying the files…');
    return made.length > 0;
  }

  /** [made] are new in the folder; Undo takes them away again. */
  private wasMade(made: Found[], words: string): void {
    this.mover.forget();
    for (const m of made) this.cameBack.own(m.path);
    const later = this.mover.follower(); // (a copy whose title was changed since has another name)
    this.made = [];
    this.other = () => this.uncopy(made, later);
    this.say(words, UNDO_SHOWN, { label: 'Undo', run: () => void this.undo() });
  }

  /** The copies go again: into .trash, as something may have been written in them since. */
  private async uncopy(made: readonly Found[], later: (path: string) => string): Promise<void> {
    const plan: DeletePlan = { goes: [], refused: [], inside: 0, hidden: 0, subpages: 0, pages: [] };
    const { gone, left } = await this.mover.turn(() => deleteFiles({ ...plan, goes: made.map((m) => ({ ...m, path: later(m.path) })) }, false, this.binHost()));
    if (left.length === 0) await this.unmake(this.made.splice(0));
    this.say(gone.length > 0 ? `${gone.length === 1 ? 'The copy is' : 'The copies are'} in .trash` : 'Nothing was taken back.');
    this.report(stayedWords(left, 'was not taken back'));
  }

  /** The rest of what was cut off when the app was open last; the moves it was about. */
  async resume(): Promise<Move[]> {
    let moved: Move[] = [];
    if (!this.host.kept.get('moving')) return moved;
    await this.told(async () => {
      this.resuming = true;
      const done = await this.mover.resume().finally(() => { this.resuming = false; });
      if (!done) return;
      ({ moved } = done);
      if (moved.length > 0) this.say(`${doneWords(done)} (begun when Forma was open last)`, 8000);
      this.report(leftWords(done));
    });
    return moved;
  }

  private async go(plan: Plan, refused: () => readonly Refused[], renaming = false): Promise<Done | null> {
    this.renaming = renaming;
    this.made = [];
    const done = await this.mover.move(plan);
    if (done && done.moved.length > 0) this.other = null;
    if (done) {
      const words = doneWords(done);
      if (words) this.say(words, UNDO_SHOWN, this.mover.canUndo ? { label: 'Undo', run: () => void this.undo() } : undefined);
    }
    this.report(leftWords({ left: [...refused(), ...(done?.left ?? [])], failed: done?.failed ?? [], unchanged: 0, later: done?.later }));
    return done;
  }

  /** [work] with a word when it takes long and when it fails; the list is read again after it. */
  private async told(work: () => Promise<void>, slow = 'Looking at the links…'): Promise<void> {
    const wait = window.setTimeout(() => { this.host.say(slow, 60_000); this.looking = true; }, SLOW);
    this.quiet = () => { window.clearTimeout(wait); if (this.looking) this.say('', 0); };
    try {
      await work();
    } catch (e) {
      this.say(`Forma: ${(e as Error).message}`, 8000);
    } finally {
      this.quiet();
      this.host.rescan();
    }
  }

  /** "Looking at the links…", or what else takes long, is on the screen. */
  private looking = false;
  /** Takes that away, and lets it not come. */
  private quiet: () => void = () => {};

  private say(message: string, ms?: number, act?: { label: string; run: () => void }): void {
    this.looking = false;
    this.host.say(message, ms, act);
  }

  // ------------------------------------------------------------ what the person is asked and told

  private dialog(title: string, lines: readonly string[], buttons: readonly { label: string; main?: boolean; run?: () => void }[], closed?: () => void): void {
    const { doc } = this.host;
    const d = openDialog(doc, { className: 'fw-ask', onClose: closed });
    d.el.appendChild(doc.createElement('h3')).textContent = title;
    for (const line of lines) d.el.appendChild(doc.createElement('p')).textContent = line;
    const row = d.el.appendChild(doc.createElement('div'));
    row.className = 'fw-ask-row';
    for (const { label, main, run } of buttons) {
      const b = row.appendChild(doc.createElement('button'));
      b.type = 'button';
      b.textContent = label;
      if (main) b.className = 'mod-cta';
      b.addEventListener('click', () => { run?.(); d.close(); });
      if (main) b.focus();
    }
  }

  private ask(q: Ask): Promise<'links' | 'files' | null> {
    this.quiet();
    return new Promise((resolve) => {
      let answer: 'links' | 'files' | null = null;
      const pick = (label: string, a: typeof answer, main = false) => ({ label, main, run: () => { answer = a; } });
      const does = this.renaming ? 'Rename' : 'Move';
      this.dialog(this.renaming ? 'Before it is renamed' : 'Before the move', askWords(q, this.renaming), [
        { label: 'Cancel' },
        ...(q.links > 0 ? [pick(`${does}, leave the links`, 'files'), pick(`${does} and change the links`, 'links', true)] : [pick(does, 'links', true)]),
      ], () => resolve(answer));
    });
  }

  private report(lines: readonly string[]): void {
    if (lines.length === 0) return;
    const shown = lines.length > 12 ? [...lines.slice(0, 11), `And ${lines.length - 11} more.`] : lines;
    this.dialog('Not everything went as asked', shown, [{ label: 'OK', main: true }]);
  }

  // ------------------------------------------------------------ Move to…

  private targets(): string[] {
    try { const v: unknown = JSON.parse(this.host.kept.get(TARGETS) ?? '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; }
  }

  private keepTarget(dir: string): void {
    try { this.host.kept.set(TARGETS, JSON.stringify([dir, ...this.targets().filter((d) => d !== dir)].slice(0, TARGETS_KEPT))); } catch { /* not kept */ }
  }

  /** Asks for a folder and moves [paths] there, or a copy of them; [items]: what the list has. */
  moveTo(paths: readonly string[], items: readonly Item[], copy = false): void {
    const { doc } = this.host, now = this.mover.follower();
    interface Target { dir: string; make: boolean; recent: boolean }
    const inThem = (dir: string): boolean => paths.some((p) => dir === p || dir.startsWith(`${p}/`));
    const all = ['', ...items.filter((i) => i.dir && !isSystem(i.path) && mayNotGo(i.path, []) === null && !inThem(i.path)).map((i) => i.path).sort((a, b) => a.localeCompare(b))]
      .filter((dir) => copy || !paths.every((p) => dirOf(p) === dir));
    const recent = this.targets().filter((d) => all.includes(d));
    const row = (dir: string): Target => ({ dir, make: false, recent: recent.includes(dir) });
    openPicker<Target>(doc, {
      placeholder: `${copy ? 'Copy' : 'Move'} ${paths.length === 1 ? nameOf(paths[0]) : paths.length} to…`,
      className: 'forma-search fw-palette fw-move-to',
      suggest: (q) => {
        const typed = spelled(q.trim().split('/').map((p) => p.trim()).filter(Boolean).join('/'), items), low = typed.toLowerCase();
        if (low === '') return [...recent, ...all.filter((d) => !recent.includes(d))].map(row);
        const found = all.filter((d) => (d === '' ? placeName('') : d).toLowerCase().includes(low)).map(row);
        const free = !items.some((i) => i.path.toLowerCase() === low) && !inThem(typed) && typed.split('/').every((p) => nameProblem(p) === null);
        return free ? [...found, { dir: typed, make: true, recent: false }] : found;
      },
      empty: 'No such folder',
      render: (t, el) => {
        el.classList.add('forma-search-row');
        el.appendChild(doc.createElement('div')).textContent = t.make ? `New folder "${t.dir}"` : t.dir === '' ? placeName('').replace(/^t/, 'T') : t.dir;
        if (t.recent) { const hint = el.appendChild(doc.createElement('span')); hint.className = 'fw-hint'; hint.textContent = 'recent'; }
      },
      onPick: (t) => void (t.make ? this.intoNew(paths.map(now), t.dir, copy) : copy ? this.copy(paths.map(now), now(t.dir)) : this.move(paths.map(now), now(t.dir))),
    });
  }

  private async intoNew(paths: readonly string[], dir: string, copy: boolean): Promise<void> {
    const { files } = this.host;
    const made: string[] = [];
    try {
      for (let d = dir; d !== '' && !(await files.exists(d)); d = dirOf(d)) made.push(d);
      await files.mkdir(dir);
    } catch (e) {
      this.say(`Could not make the folder: ${(e as Error).message}`);
      return;
    }
    if (await (copy ? this.copy(paths, dir) : this.move(paths, dir))) this.made = made;
    else await this.unmake(made);
  }
}
