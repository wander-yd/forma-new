// What the app's file list does with files (docs/design/standalone-app.md §13, A3b): Rename, Move to…, New folder, Undo.
// What goes where is worked out in src/moves/plan.ts, done with its links in src/moves/mover.ts and said in
// src/moves/words.ts; here is what is asked of the person, and which files, maps and notes of this device it is about.
// One for each folder that is open: a go that is still running when another one is picked goes on in its own.

import { inTurn } from '../../src/core/files';
import type { LinkFormat } from '../../src/moves/links';
import { type Ask, type Done, Mover, type Plan } from '../../src/moves/mover';
import { type Move, dirOf, mayNotGo, nameOf, nameProblem, planMove, planRename, type Refused, spelled } from '../../src/moves/plan';
import { askWords, doneWords, leftWords, placeName } from '../../src/moves/words';
import type { PageFile } from '../../src/pagetree';
import type { KeyValue } from '../../src/space/viewmemory';
import type { MapStores } from '../../src/store/registry';
import { openDialog } from '../../src/ui/dialog';
import { openPicker } from '../../src/ui/picker';
import type { ShellFiles } from '../places';
import { isSystem, type Item } from './tree';

/** Files with this window's way to move them. */
export type MovingFiles = ShellFiles & Required<Pick<ShellFiles, 'move'>>;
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
  /** The list is read again. */
  rescan(): void;
  say(message: string, ms?: number, act?: { label: string; run: () => void }): void;
}

/** Folders files were moved to lately, newest first. */
const TARGETS = 'move-targets', TARGETS_KEPT = 5;
/** How long "Moved … · Undo" stays (ms). */
const UNDO_SHOWN = 10_000;
/** A go that takes longer than this says that it is under way (ms). */
const SLOW = 700;

export class FileWork {
  readonly mover: Mover;
  /** Folders made for the last go, the innermost first: taken away again with it when nothing else is in them. */
  private made: string[] = [];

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
      moved: (m) => host.moved(m),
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

  /** The rest of what was cut off when the app was open last; the moves it was about. */
  async resume(): Promise<Move[]> {
    let moved: Move[] = [];
    if (!this.host.kept.get('moving')) return moved;
    await this.told(async () => {
      const done = await this.mover.resume();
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
    if (done) {
      const words = doneWords(done);
      if (words) this.say(words, UNDO_SHOWN, this.mover.canUndo ? { label: 'Undo', run: () => void this.undo() } : undefined);
    }
    this.report(leftWords({ left: [...refused(), ...(done?.left ?? [])], failed: done?.failed ?? [], unchanged: 0, later: done?.later }));
    return done;
  }

  /** [work] with a word when it takes long and when it fails; the list is read again after it. */
  private async told(work: () => Promise<void>): Promise<void> {
    const wait = window.setTimeout(() => { this.host.say('Looking at the links…', 60_000); this.looking = true; }, SLOW);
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

  /** "Looking at the links…" is on the screen. */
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

  /** Asks for a folder and moves [paths] there; [items]: what the list has. */
  moveTo(paths: readonly string[], items: readonly Item[]): void {
    const { doc } = this.host, now = this.mover.follower();
    interface Target { dir: string; make: boolean; recent: boolean }
    const inThem = (dir: string): boolean => paths.some((p) => dir === p || dir.startsWith(`${p}/`));
    const all = ['', ...items.filter((i) => i.dir && !isSystem(i.path) && mayNotGo(i.path, []) === null && !inThem(i.path)).map((i) => i.path).sort((a, b) => a.localeCompare(b))]
      .filter((dir) => !paths.every((p) => dirOf(p) === dir));
    const recent = this.targets().filter((d) => all.includes(d));
    const row = (dir: string): Target => ({ dir, make: false, recent: recent.includes(dir) });
    openPicker<Target>(doc, {
      placeholder: paths.length === 1 ? `Move ${nameOf(paths[0])} to…` : `Move ${paths.length} to…`,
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
      onPick: (t) => void (t.make ? this.intoNew(paths.map(now), t.dir) : this.move(paths.map(now), now(t.dir))),
    });
  }

  private async intoNew(paths: readonly string[], dir: string): Promise<void> {
    const { files } = this.host;
    const made: string[] = [];
    try {
      for (let d = dir; d !== '' && !(await files.exists(d)); d = dirOf(d)) made.push(d);
      await files.mkdir(dir);
    } catch (e) {
      this.say(`Could not make the folder: ${(e as Error).message}`);
      return;
    }
    if (await this.move(paths, dir)) this.made = made;
    else await this.unmake(made);
  }
}
