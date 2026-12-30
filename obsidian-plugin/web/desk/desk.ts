// The window of Forma's own app (docs/design/standalone-app.md, step A2): the web version's page (web/shell.ts) with a
// list of every file on the left (filelist.ts), a tab for each open file (tabbar.ts), Quick switch, the outline, the
// commands and the keys Obsidian has for these. Each tab has a map screen of its own, hidden when another is in front, as
// Obsidian's tabs have. What this device keeps of the window is kept per folder. The plugin uses none of this.
// Files are renamed and moved in the list (A3b, filework.ts); one that another program moved is followed too
// (src/store/outsidemoves.ts), so that a tab never writes a file at its old place.

import { formaCommands, type CommandHost, type MapTarget } from '../../src/commands';
import { keyText } from '../../src/formakeys';
import type { MapScreen } from '../../src/mapscreen';
import type { MenuItem } from '../../src/core/platform';
import { NEW_MIND_MAP_LABEL, NEW_SPACE_LABEL } from '../../src/labels';
import { OutlinePanel, type OutlineSource } from '../../src/outline/panel';
import type { ScreenShell } from '../../src/screen/shell';
import { RecentPlaces } from '../../src/search/recent';
import { cleanTabName, tabTitle } from '../../src/space/tabname';
import { openPicker } from '../../src/ui/picker';
import { openQuickSwitch } from '../../src/ui/quickswitch';
import { restAWhile, sharedVaultIndex } from '../../src/vault/linkfiles';
import { showMenu } from '../menu';
import { PutBack } from '../../src/attach/putback';
import { SheetMemory } from '../../src/attach/sheetmemory';
import { PdfPageMemory } from '../../src/attach/pdfmemory';
import type { VaultEvent } from '../../src/core/platform';
import { readMap } from '../../src/forma';
import { type Move, movedBy } from '../../src/moves/plan';
import type { MapStores } from '../../src/store/registry';
import { LookMemory } from '../../src/space/lookmemory';
import { OutsideMoves } from '../../src/store/outsidemoves';
import { ViewMemory } from '../../src/space/viewmemory';
import { DELETE } from '../../src/menuitems';
import { movedPath } from '../../src/store/saves';
import type { FormaIndex } from '../../src/note/linkindex';
import type { Place, ShellFiles } from '../places';
import { keptFor, type Pane, WEB_VERSION, WebApp, type WebAppOptions } from '../shell';
import type { WebVault } from '../vault';
import { FileList, type KeptList } from './filelist';
import { canMove as movable, FileWork } from './filework';
import { hasFiles } from './dropped';
import { DESK_KEYS, type DeskDo, deskKey, type DeskKey } from './keys';
import { deskPutBackHost } from './putback';
import { TabBar } from './tabbar';
import { type KeptTabs, restoreTabs, type Tab, Tabs } from './tabs';
import { dirOf, extOf, isSystem, type Item, nameOf, opensHere } from './tree';

/** What this device keeps of the window, for one folder. */
interface Kept { tabs?: KeptTabs; files?: KeptList; list?: boolean; outline?: boolean }

/** A burst of changes reads the folder once (ms). */
const SCAN_AFTER = 300;

/** Commands of the plugin that need Obsidian, or a part the app does not have yet (tasks, Daywheel, capture: A4). */
const NOT_HERE = new Set([
  'convert-to-forma', 'new-sprint', 'show-sprint', 'save-clipboard-formats', 'debug-note-sizes', 'debug-speed', 'rebuild-search-copies',
  'quick-capture', 'open-day-planner', 'open-tasks', 'try-drawing', 'open-outline',
]);

interface Command { name: string; key: string; run(): void }

export class DeskApp extends WebApp {
  private tabs = new Tabs();
  private readonly panes = new Map<number, Pane>();
  private readonly tabBar: TabBar;
  private readonly fileList: FileList;
  private readonly outlineBox: HTMLElement;
  private outline: OutlinePanel | null = null;
  private readonly sources = new WeakMap<MapScreen, OutlineSource>();
  private listOpen = true;
  private outlineOpen = false;
  /** What is in the folder, by path, as read last. */
  private byPath = new Map<string, Item>();
  /** There is more in it than was read. */
  private partly = false;
  /** Tabs whose file is not in the folder any more: their screen is closed, and opened again if the file comes back. */
  private readonly gone = new Set<number>();
  /** The file asked for last in each screen: one that was given up is not to take the screen when it has loaded. */
  private readonly asked = new WeakMap<Pane, string>();
  private scanning: Promise<void> | null = null;
  private scanAgain = false;
  private scanTimer = 0;
  private stopTree: (() => void) | null = null;
  /** Renames and moves; null: no folder, or one whose files cannot be moved from here. */
  private work: FileWork | null = null;
  /** Pictures and files that spaces show and that are gone, put back from .trash; null: as [work]. */
  private putBack: PutBack | null = null;
  /** Files that another program moved; null: no folder. */
  private outsideMoves: OutsideMoves | null = null;
  /** How many moves were made here: what was read of the folder before one is not what it has after it. */
  private moves = 0;

  constructor(root: HTMLElement, options: WebAppOptions = {}) {
    super(root, { ...options, phone: false });
    root.classList.add('fw-desk', 'fw-list-open');
    this.tabBar = new TabBar(this.bar, {
      show: (id) => void this.show(this.tabs.byId(id)),
      close: (id) => this.closeTab(id),
      add: () => this.addTab(),
      menu: (id, at) => this.tabMenu(id, at),
      toggleList: () => this.toggleList(),
      toggleOutline: () => this.toggleOutline(),
    });
    const canMove = (): boolean => this.work !== null;
    this.fileList = new FileList(this.aside, this.list, {
      open: (path, how) => void this.openFile(path, undefined, how),
      menu: (on, picked, at) => this.fileMenu(on, picked, at),
      quickSwitch: () => this.quickSwitch(),
      newMenu: (at) => showMenu(this.doc, this.newItems(), at),
      chooseFolder: () => void this.chooseFolder(),
      leave: () => this.pane.el.focus({ preventScroll: true }),
      timings: () => this.showTimings(),
      keep: () => this.keep(),
      rescan: () => void this.scan(),
      get canMove() { return canMove(); },
      rename: (path, typed) => this.work?.rename(path, typed) ?? Promise.resolve(null),
      move: (paths, into) => void this.work?.move(paths, into),
      remove: (paths) => void this.work?.remove(paths),
      bring: (entries, into) => void this.work?.bring(entries, into),
      undo: () => void this.work?.undo(),
      say: (message) => this.notice(message),
    }, { text: `Trial ${WEB_VERSION}`, about: options.about ?? '' });
    this.outlineBox = this.stage.appendChild(this.doc.createElement('div'));
    this.outlineBox.className = 'fw-outline fw-chrome';
    this.outlineBox.hidden = true;
    this.panes.set(this.tabs.front.id, this.pane);
    this.showEmpty('Open a folder with Forma files in it.', this.pane);
    // Where nothing tells of changes (a network drive), coming back to the window reads the folder again.
    this.doc.defaultView?.addEventListener('focus', () => this.scanSoon());
    // A file let go where nothing takes it is not opened over the app.
    for (const type of ['dragover', 'drop'] as const) {
      this.doc.addEventListener(type, (e) => { if (!e.defaultPrevented && hasFiles(e.dataTransfer)) { e.preventDefault(); e.dataTransfer!.dropEffect = 'none'; } });
    }
    this.redraw();
  }

  // ------------------------------------------------------------ the folder

  override async chooseFolder(): Promise<void> {
    const before = this.place;
    await super.chooseFolder();
    if (this.place !== before) await this.reopen();
  }

  protected override async useFolder(place: Place): Promise<void> {
    await this.settled(); // (every tab's words are in their files before the folder is left)
    this.stopTree?.();
    this.stopTree = null;
    this.dropTabs();
    await super.useFolder(place);
    const kept = this.keptWindow();
    this.fileList.restore(kept.files);
    this.listOpen = kept.list !== false;
    this.outlineOpen = kept.outline === true;
    this.root.classList.toggle('fw-list-open', this.listOpen);
    this.fileList.setItems(null);
    this.showEmpty('Pick a file in the list, or press Ctrl+O.', this.pane);
    void place.watch('', (paths = 'all') => void this.treeChanged(paths)).then((stop) => {
      if (this.place === place) this.stopTree = stop; else stop?.();
    }, () => {});
    this.redraw();
    this.syncOutline();
  }

  protected override taken(place: Place, files: ShellFiles, vault: WebVault): void {
    const { id } = place, index = (): FormaIndex => sharedVaultIndex(vault, files, vault, restAWhile);
    const here = (): boolean => this.files === files;
    const wait = (ms: number): Promise<void> => new Promise((ok) => { window.setTimeout(ok, ms); });
    this.outsideMoves = new OutsideMoves({
      knownId: (path) => this.stores?.rootIdOf(path) ?? index().rootNow(path),
      readId: async (path) => readMap(await files.readBytes(path)).sheets[0]?.rootTopic?.id ?? null, // (the index may have read it half written)
      withId: (root) => index().knownFiles().filter((f) => f.peek?.id === root).map((f) => f.path),
      exists: (path) => this.byPath.has(path),
      moved: (from, to) => {
        if (!here()) return;
        this.stores?.movedOutside(from, to);
        this.work?.cameBack.movedOn(from, to);
        this.followed(from, to);
        const tab = this.tabs.of(to);
        if (tab && this.gone.delete(tab.id) && tab === this.tabs.front) void this.openFile(to);
      },
      back: (path) => { if (here()) this.stores?.notMoved(path); },
      gone: (path) => { if (here()) { this.stores?.notMoved(path); this.forget(path); } },
      wait,
      now: () => Date.now(),
    });
    this.work?.cameBack.close();
    if (!movable(files)) { this.work = null; this.putBack = null; return; }
    let kept: MapStores | null = null; // (the maps of this folder, also when another one is open by now; made just after this)
    const stores = (): MapStores => (here() ? kept = this.stores! : kept!);
    this.work = new FileWork({
      doc: this.doc,
      files,
      kept: keptFor(() => id),
      stores,
      pages: () => index().pageFiles(),
      settle: () => { if (here()) this.settleScreens(); },
      moved: (m) => this.movedHere(m, stores(), vault, here()),
      gone: (g) => this.goneHere(g, stores(), vault, here()),
      back: (g) => this.backHere(g, files, vault, stores()),
      open: (path) => here() && this.tabs.of(path) !== null,
      shown: (path) => this.fileList.shows(path),
      rescan: () => { if (here()) void this.scan(); },
      say: (message, ms, act) => { if (here()) this.notice(message, ms, act); },
    });
    const { mover } = this.work;
    files.rename = (from, to) => mover.renamed(from, to); // (a page's file is called as its title says)
    this.putBack = new PutBack(deskPutBackHost({
      files,
      items: () => this.byPath,
      attachmentPath: (name, from) => vault.attachmentPath(name, from),
      restored: async (path) => { this.work?.cameBack.own(path); await vault.came(path).catch(() => {}); if (here()) await this.scan(); },
      tell: (message, button) => { if (here()) this.notice(`Forma: ${message}`, button ? 60_000 : 15_000, button ?? undefined); },
      later: (job, ms) => { window.setTimeout(job, ms); },
    }));
  }

  /** The app itself moved [m]. */
  private movedHere(m: Move, stores: MapStores, vault: WebVault, here: boolean): void {
    stores.rename(m.from, m.to);
    if (here) {
      this.moves++;
      this.outsideMoves?.renamed(m.from, m.to);
      const there = [...this.byPath.values()].map((i) => ({ ...i, path: movedPath(i.path, m.from, m.to) ?? i.path }));
      this.byPath = new Map(there.map((i) => [i.path, i]));
      this.fileList.moved(m.from, m.to);
      this.followed(m.from, m.to);
      this.scanSoon();
    }
    vault.moved(m.from, m.to); // (last: the screens are told by it)
  }

  /** The app itself deleted [path]: its tabs are closed, and it is not taken for a file that another program moved. */
  private goneHere({ path }: { path: string }, stores: MapStores, vault: WebVault, here: boolean): void {
    const under = (p: string): boolean => movedPath(p, path, path) !== null;
    const files = [...this.byPath.values()].filter((i) => !i.dir && under(i.path)).map((i) => i.path);
    stores.deleted(path);
    if (here) {
      this.moves++;
      for (const tab of [...this.tabs.all]) if (tab.path !== null && under(tab.path)) this.closeTab(tab.id);
      this.byPath = new Map([...this.byPath].filter(([p]) => !under(p)));
      this.fileList.setItems([...this.byPath.values()]);
      this.scanSoon();
    }
    this.deleting = true;
    try { for (const p of files.length > 0 ? files : [path]) vault.dropped(p); } finally { this.deleting = false; }
  }

  /** Files that go are deleted by the app itself just now. */
  private deleting = false;

  /** What was deleted is there again: a space that shows a note or a picture of it has that again. */
  private async backHere({ path, dir }: { path: string; dir: boolean }, files: ShellFiles, vault: WebVault, stores: MapStores): Promise<void> {
    const { items } = dir ? await files.walk(false).catch(() => ({ items: [] as Item[] })) : { items: [{ path, dir }] };
    const there = items.filter((i) => movedPath(i.path, path, path) !== null);
    for (const f of dir ? there.filter((i) => i.dir).map((i) => i.path) : [dirOf(path)]) await vault.refresh(f).catch(() => {});
    // (The list may have been read in between, and then the vault knows them already and says nothing.)
    for (const i of there) if (!i.dir && extOf(i.path) === 'md') stores.changedOutside(i.path);
  }

  /** The file or folder [from] is [to] now: its tabs, and what this device keeps for it, go along. */
  private followed(from: string, to: string): void {
    // (A tab that waits for a file that went from the very place this one has now.)
    for (const tab of [...this.tabs.all]) {
      const now = tab.path === null ? null : movedPath(tab.path, from, to), other = now === null || now === tab.path ? null : this.tabs.of(now);
      if (other) this.closeTab(other.id);
    }
    if (this.tabs.moved(from, to)) {
      for (const pane of this.panes.values()) {
        const now = pane.shown ? movedPath(pane.shown.path, from, to) : null;
        if (now === null) continue;
        pane.shown = { path: now, name: nameOf(now), extension: extOf(nameOf(now)) };
        this.asked.set(pane, now);
      }
      const front = this.pane.shown;
      if (front) { this.listing = dirOf(front.path); void this.memory.set('last:' + this.folderId, front.path); }
    }
    for (const kept of [new LookMemory(this.kept), new RecentPlaces(this.kept), new PdfPageMemory(this.kept), new SheetMemory(this.kept)]) kept.renamed(from, to);
    new ViewMemory(this.kept).renamed(from, to);
    this.redraw();
    this.keep();
  }

  /** The file [path] is gone for good. */
  private forget(path: string): void {
    for (const kept of [new LookMemory(this.kept), new RecentPlaces(this.kept), new PdfPageMemory(this.kept), new SheetMemory(this.kept)]) kept.deleted(path);
  }

  protected override outside(event: VaultEvent, path: string): void {
    if (event !== 'delete') { this.outsideMoves?.modified(path); super.outside(event, path); return; }
    const was = this.byPath.get(path);
    this.byPath.delete(path); // (the list may be read only after this)
    if (was && !this.deleting) { this.putBack?.deleted(path, was); this.scanSoon(); }
    const maybe = this.deleting ? false : this.outsideMoves?.deleted(path) ?? false;
    this.stores?.deleted(path, maybe);
    if (!maybe) this.forget(path);
  }

  /** What was being typed, and moves with their links, are done. */
  override async settled(): Promise<void> {
    await super.settled();
    await this.work?.mover.idle();
  }

  /** Every tab goes, for another folder: one empty tab is left. */
  private dropTabs(): void {
    for (const pane of this.panes.values()) {
      this.closeScreen(pane);
      if (pane !== this.pane) pane.el.remove();
    }
    this.tabs = new Tabs();
    this.panes.clear();
    this.gone.clear();
    this.pane.el.hidden = false;
    this.panes.set(this.tabs.front.id, this.pane);
    this.byPath = new Map();
    this.fileList.setItems(undefined);
    this.outline?.setSource(null);
  }

  /** The tabs of last time (the first time: the file the trial app had open). */
  protected override async reopen(): Promise<void> {
    // (What was cut off when the app was open last is done first: the tabs are kept with the names from before, and until
    // they are back nothing is kept over them.)
    this.reopening = true;
    let kept: KeptTabs | undefined;
    try {
      await this.scan();
      kept = await this.resumed(this.keptWindow().tabs);
    } finally { this.reopening = false; }
    const tabs = await restoreTabs(kept, (path) => this.byPath.has(path), (path) => this.files!.exists(path));
    this.panes.clear();
    this.tabs = tabs;
    this.panes.set(tabs.front.id, this.pane);
    const last = kept ? undefined : await this.memory.get<string>('last:' + this.folderId);
    const path = tabs.front.path ?? (last !== undefined && this.byPath.has(last) ? last : null);
    if (path !== null) await this.openFile(path);
    else this.redraw();
  }

  /** Does the rest of a move that was cut off; [kept] with the files where they are now. */
  private async resumed(kept: KeptTabs | undefined): Promise<KeptTabs | undefined> {
    if (!this.work) return kept;
    const moved = await this.work.resume();
    if (!kept || !Array.isArray(kept.tabs)) return kept;
    return { ...kept, tabs: kept.tabs.map((t) => (typeof t?.path === 'string' ? { ...t, path: movedBy(t.path, moved) } : t)) };
  }

  private keptWindow(): Kept {
    try {
      const v: unknown = JSON.parse(this.kept.get('desk') ?? '{}');
      return v && typeof v === 'object' ? (v as Kept) : {};
    } catch { return {}; }
  }

  /** The tabs of last time are not back yet. */
  private reopening = false;

  private keep(): void {
    if (!this.place || this.reopening) return;
    const kept: Kept = { tabs: this.tabs.kept(), files: this.fileList.kept(), list: this.listOpen, outline: this.outlineOpen };
    try { this.kept.set('desk', JSON.stringify(kept)); } catch { /* full or denied: not kept */ }
  }

  // ------------------------------------------------------------ reading the folder

  private scanSoon(): void {
    const win = this.doc.defaultView ?? window;
    win.clearTimeout(this.scanTimer);
    this.scanTimer = win.setTimeout(() => void this.scan(), SCAN_AFTER);
  }

  /** Reads what is in the folder, for the list; one read at a time, and once more when asked meanwhile. */
  private scan(): Promise<void> {
    if (this.scanning) { this.scanAgain = true; return this.scanning; }
    const read = async (): Promise<void> => {
      do {
        this.scanAgain = false;
        const files = this.files, vault = this.vault;
        if (!files || !vault) return;
        const { moves } = this;
        const { items, more } = await files.walk(this.fileList.system);
        if (files !== this.files) continue; // (another folder was picked meanwhile)
        if (moves !== this.moves) { this.scanAgain = true; continue; } // (what was read is from before a move)
        const before = this.byPath;
        this.byPath = new Map(items.map((i) => [i.path, i]));
        this.partly = more;
        // Every space and note can be linked to and found by Quick switch, not only those of the folders looked at.
        vault.known(items.filter((i) => !i.dir && !isSystem(i.path)));
        this.fileList.setItems(items, more);
        if (before.size > 0 && !more) {
          for (const i of before.values()) if (!i.dir && !this.byPath.has(i.path) && !isSystem(i.path)) { vault.dropped(i.path); this.putBack?.deleted(i.path, i); }
          for (const i of items) if (!i.dir && !before.has(i.path) && !isSystem(i.path)) this.outsideMoves?.created(i.path); // (one deleted to .trash did not move)
          await this.outsideMoves?.idle(); // (one that another program only moved: its tab goes on at once)
        }
        if (!more) this.work?.cameBack.look(items);
        await this.checkTabs();
      } while (this.scanAgain);
    };
    this.scanning = read()
      .catch((e: Error) => { this.fileList.setItems([...this.byPath.values()]); this.notice(`Could not look in the folder: ${e.message}`); })
      .finally(() => { this.scanning = null; });
    return this.scanning;
  }

  /** The system told of changes at [paths]: the folder is read again when something came or went (not for a save). */
  private async treeChanged(paths: string[] | 'all'): Promise<void> {
    if (paths === 'all') { this.scanSoon(); return; }
    for (const path of paths) {
      if (!this.fileList.system && isSystem(path)) continue; // (a save's own temporary file, Syncthing's folder)
      if (!this.byPath.has(path) || !(await this.files?.exists(path).catch(() => true))) { this.scanSoon(); return; }
    }
  }

  /** A tab whose file went says so instead of showing it (a save would make the old file again); one that came back is opened. */
  private async checkTabs(): Promise<void> {
    for (const tab of [...this.tabs.all]) {
      const path = tab.path, pane = this.panes.get(tab.id);
      if (path === null) continue;
      const there = this.byPath.has(path) || (await this.files!.exists(path).catch(() => true));
      if (tab.path !== path || this.tabs.byId(tab.id) !== tab) continue;
      if (!there) {
        if (!pane || this.gone.has(tab.id)) continue;
        this.gone.add(tab.id);
        this.vault?.dropped(path);
        this.stores?.deleted(path);
        this.closeScreen(pane);
        pane.el.classList.remove('fw-has-map');
        this.showEmpty(`${nameOf(path)} is no longer in the folder. It was moved, renamed or deleted.`, pane);
        this.redraw();
        this.syncOutline();
      } else if (this.gone.delete(tab.id) && tab === this.tabs.front) await this.openFile(path);
    }
  }

  // ------------------------------------------------------------ files and tabs

  /** Opens [path]: a space in the tab that has it, else in the tab in front or a new one ([how]); any other file outside. */
  override async openFile(path: string, anchor?: string, how: 'here' | 'new' = 'here'): Promise<void> {
    if (!this.vault) return;
    if (isSystem(path)) { this.notice(`${nameOf(path)} is a system file: it is only listed.`); return; }
    if (!opensHere(path)) { await this.openOutside(path); return; }
    const tab = this.tabs.open(path, how);
    this.gone.delete(tab.id);
    this.bring(tab);
    const pane = this.pane;
    const before = this.asked.get(pane);
    this.asked.set(pane, path);
    if (pane.shown?.path === path && pane.screen) {
      if (before !== path) pane.openSeq++; // (another file was on its way here: it is not wanted any more)
      if (anchor) pane.screen.lookAt(`#^${anchor}`);
      this.arrived();
      return;
    }
    this.redraw(); // (the tab says the name at once)
    await super.openFile(path, anchor);
    if (pane.shown?.path === path) {
      new RecentPlaces(this.kept).visit({ path });
      // What it shows may have been deleted while the app was not open. (Asked once the whole folder is known.)
      const { putBack } = this;
      void (this.scanning ?? Promise.resolve()).then(() => { if (putBack === this.putBack && this.byPath.size > 0 && !this.partly) void putBack?.opened(path); });
    }
    if (!this.byPath.has(path)) this.scanSoon(); // (a space just made)
    this.arrived();
  }

  protected override follow(path: string, anchor?: string, newTab?: boolean): Promise<void> {
    return this.openFile(path, anchor, newTab ? 'new' : 'here');
  }

  protected override elsewhere(): (path: string) => void {
    return (path) => void this.openFile(path);
  }

  /** A file that is not a Forma space: the computer's own program for it, else its place in the file manager. */
  private async openOutside(path: string): Promise<void> {
    const files = this.files;
    if (!files?.openOutside) { this.notice(`${nameOf(path)} cannot be opened here.`); return; }
    try {
      await files.openOutside(path);
    } catch {
      try {
        if (!files.showInFolder) throw new Error('no file manager');
        await files.showInFolder(path);
        this.notice(`${nameOf(path)} is not opened from here; it is shown in its folder.`);
      } catch { this.notice(`${nameOf(path)} cannot be opened here.`); }
    }
  }

  private paneOf(tab: Tab): Pane {
    let pane = this.panes.get(tab.id);
    if (!pane) {
      pane = this.newPane();
      pane.el.hidden = true;
      this.panes.set(tab.id, pane);
      this.showEmpty('Pick a file in the list, or press Ctrl+O.', pane);
    }
    return pane;
  }

  /** The screen of [tab] is the one that shows. */
  private bring(tab: Tab): void {
    const next = this.paneOf(tab);
    if (next !== this.pane) {
      this.pane.screen?.settle(); // (what was being typed there is saved)
      this.pane.el.hidden = true;
      this.pane = next;
    }
    next.el.hidden = false;
  }

  private async show(tab: Tab | null): Promise<void> {
    if (!tab) return;
    this.tabs.show(tab.id);
    this.bring(tab);
    if (tab.path !== null && this.pane.shown?.path !== tab.path && !this.gone.has(tab.id)) await this.openFile(tab.path);
    else this.arrived();
  }

  /** The tab in front is another one, or shows another file. */
  private arrived(): void {
    const pane = this.pane;
    if (pane.shown) this.listing = dirOf(pane.shown.path);
    this.redraw();
    this.syncOutline();
    this.keep();
    this.fireFront(); // the screen looks whether its file changed meanwhile
    void this.poll();
    const on = this.doc.activeElement;
    if (!on || on === this.doc.body || (this.stage.contains(on) && !this.aside.contains(on) && !this.outlineBox.contains(on) && !pane.el.contains(on))) pane.el.focus({ preventScroll: true });
  }

  private addTab(): void {
    if (!this.place) return;
    void this.show(this.tabs.add());
  }

  private closeTab(id: number): void {
    const pane = this.panes.get(id);
    if (!this.tabs.byId(id)) return;
    pane?.screen?.settle();
    this.tabs.close(id);
    this.gone.delete(id);
    this.panes.delete(id);
    void this.show(this.tabs.front);
    if (pane) {
      this.closeScreen(pane);
      pane.el.remove();
      if (pane === this.pane) this.pane = this.paneOf(this.tabs.front);
    }
    this.syncOutline();
    this.keep();
  }

  private titleOf(tab: Tab): string {
    if (tab.path === null) return 'New tab';
    const pane = this.panes.get(tab.id);
    const branch = pane?.shown && pane.screen ? pane.screen.place.branchInView : null;
    return tabTitle(nameOf(tab.path).replace(/\.(forma|xmind)$/i, ''), tab.name, branch);
  }

  private redraw(): void {
    const front = this.tabs.front;
    this.tabBar.render(this.tabs.all.map((t) => ({ id: t.id, title: this.titleOf(t), tip: t.path ?? '', front: t === front })), this.listOpen, this.outlineOpen);
    this.fileList.setCurrent(front.path);
  }

  protected override showTitle(_path: string): void {
    this.redraw();
  }

  protected override beforeLoad(pane: Pane, _path: string): void {
    pane.screen!.restoreFocus(this.tabOfPane(pane)?.focus ?? null, false); // (the branch this tab showed alone)
  }

  private tabOfPane(pane: Pane): Tab | null {
    for (const [id, p] of this.panes) if (p === pane) return this.tabs.byId(id);
    return null;
  }

  protected override shellFor(pane: Pane): Partial<ScreenShell> {
    const changed = (set: (tab: Tab) => void): void => {
      const tab = this.tabOfPane(pane);
      if (!tab) return;
      set(tab);
      this.redraw();
      this.keep();
    };
    const { files } = this;
    return {
      ...(files?.rename ? { fileOps: { rename: files.rename, ...(this.work ? { remove: (path: string) => this.work!.remove([path]) } : {}), folders: () => [...this.byPath.values()].filter((i) => i.dir).map((i) => i.path) } } : {}),
      visited: (id, title) => { if (pane.shown) new RecentPlaces(this.kept).visit({ path: pane.shown.path, id, title }); },
      tab: {
        name: () => this.tabOfPane(pane)?.name ?? '',
        rename: (name) => changed((tab) => { tab.name = cleanTabName(name); }),
        changed: () => this.redraw(),
        focusChanged: (id) => changed((tab) => { tab.focus = id; }),
      },
    };
  }

  protected override settleScreens(): void {
    for (const pane of this.panes.values()) pane.screen?.settle();
  }

  // ------------------------------------------------------------ the columns beside the map

  /** (The web version hides its list over the map when a file is picked; the window's stays.) */
  protected override setList(_open: boolean): void {}

  /** The list is drawn from what the folder read found, not read again here. */
  protected override async renderList(): Promise<void> {
    this.fileList?.draw();
  }

  private toggleList(): void {
    this.listOpen = !this.listOpen;
    this.root.classList.toggle('fw-list-open', this.listOpen);
    this.redraw();
    this.keep();
  }

  private toggleOutline(): void {
    this.outlineOpen = !this.outlineOpen;
    this.syncOutline();
    this.redraw();
    this.keep();
  }

  /** The outline, when it is open, is of the space in front. */
  private syncOutline(): void {
    this.outlineBox.hidden = !this.outlineOpen;
    if (!this.outlineOpen) { this.outline?.setSource(null); return; }
    this.outline ??= new OutlinePanel(this.outlineBox, this.kept);
    const screen = this.pane.shown ? this.pane.screen : null;
    let source: OutlineSource | null = null;
    if (screen) {
      source = this.sources.get(screen) ?? screen.outline.source;
      this.sources.set(screen, source);
    }
    this.outline.setSource(source);
  }

  // ------------------------------------------------------------ menus

  private newItems(folder?: string): MenuItem[] {
    const here = folder === undefined ? '' : ' here';
    return [
      { title: `${NEW_SPACE_LABEL}${here}`, icon: 'plus', onClick: () => void this.newSpace(false, folder) },
      { title: `${NEW_MIND_MAP_LABEL}${here}`, icon: 'git-fork', onClick: () => void this.newSpace(true, folder) },
      ...(this.work ? [{ title: `New folder${here}`, icon: 'folder-plus', onClick: () => void this.newFolder(folder ?? '') }] : []),
    ];
  }

  /** A folder is made, and its name is typed in the list. */
  private async newFolder(into: string): Promise<void> {
    const { files } = this;
    if (!files) return;
    let path = into === '' ? 'New folder' : `${into}/New folder`;
    const first = path;
    try {
      for (let i = 1; await files.exists(path); i++) path = `${first} ${i}`;
      await files.mkdir(path);
    } catch (e) {
      this.notice(`Could not make the folder: ${(e as Error).message}`);
      return;
    }
    if (!this.listOpen) this.toggleList();
    this.fileList.rename(path);
    await this.scan();
  }

  private fileMenu(on: { path: string; dir: boolean }, picked: string[], at: MouseEvent): void {
    const files = this.files;
    if (!files) return;
    const now = this.work?.mover.follower() ?? ((p: string) => p); // (a title that was still typed gives its file another name meanwhile)
    const items: MenuItem[] = [];
    const spaces = picked.filter((p) => !this.byPath.get(p)?.dir && opensHere(p) && !isSystem(p));
    if (picked.length > 1) {
      if (spaces.length > 0) {
        items.push({ title: `Open ${spaces.length} in new tabs`, icon: 'files', onClick: () => void (async () => { for (const p of spaces) await this.openFile(now(p), undefined, 'new'); })() });
      }
    } else if (on.dir) {
      items.push(...this.newItems(on.path));
    } else if (spaces.length === 1) {
      items.push({ title: 'Open', icon: 'file-text', onClick: () => void this.openFile(now(on.path)) });
      items.push({ title: 'Open in new tab', icon: 'plus', onClick: () => void this.openFile(now(on.path), undefined, 'new') });
    } else if (!isSystem(on.path)) {
      items.push({ title: 'Open with default app', icon: 'external-link', onClick: () => void this.openOutside(on.path) });
    }
    const goes = this.work ? picked.filter((p) => !isSystem(p)) : [];
    const act = (does: () => void) => (): void => { this.fileList.takeKeys(); does(); }; // (a dialog gives the keys back to where they were)
    if (goes.length > 0) {
      if (items.length > 0) items.push({ separator: true });
      if (picked.length === 1) items.push({ title: 'Rename', icon: 'pencil', hint: 'F2', onClick: () => this.fileList.rename(now(on.path)) });
      items.push({ title: goes.length === 1 ? 'Move to…' : `Move ${goes.length} to…`, icon: 'folder-input', onClick: act(() => this.work?.moveTo(goes.map(now), [...this.byPath.values()])) });
      if (files.toClipboard) items.push({ title: goes.length > 1 ? `Copy ${goes.length}` : on.dir ? 'Copy folder' : 'Copy file', icon: 'files', onClick: () => void this.copyOut(goes.map(now)) });
      items.push({ title: 'Copy to…', icon: 'copy', onClick: act(() => this.work?.moveTo(goes.map(now), [...this.byPath.values()], true)) });
      items.push({ title: goes.length === 1 ? DELETE.title : `Delete ${goes.length}`, icon: DELETE.icon, hint: 'Delete', onClick: act(() => void this.work?.remove(goes.map(now))) });
    }
    if (picked.length === 1 && files.showInFolder) {
      items.push({ title: 'Show in folder', icon: 'folder-open', onClick: () => void files.showInFolder!(now(on.path)).catch((e: Error) => this.notice(e.message)) });
    }
    if (items.length > 0) showMenu(this.doc, items, at);
  }

  /** [paths] go on the computer's clipboard, to be pasted in another program. */
  private async copyOut(paths: string[]): Promise<void> {
    const files = this.files!, now = this.work!.mover.follower(); // (a title that was still typed gives its file another name)
    try {
      this.settleScreens(); // (what is being typed goes along)
      await this.stores?.settled();
      await this.work?.mover.idle();
      await files.toClipboard!(paths.map(now));
      this.notice(`Copied ${paths.length === 1 ? nameOf(now(paths[0])) : `${paths.length} files and folders`}. Paste it in another program.`);
    } catch (e) { this.notice(`Could not copy: ${(e as Error).message}`); }
  }

  private tabMenu(id: number, at: MouseEvent): void {
    const tab = this.tabs.byId(id);
    if (!tab) return;
    showMenu(this.doc, [
      { title: 'Close tab', icon: 'x', hint: 'Mod+W', onClick: () => this.closeTab(id) },
      { title: 'Close other tabs', disabled: this.tabs.all.length < 2, onClick: () => { for (const t of [...this.tabs.all]) if (t.id !== id) this.closeTab(t.id); } },
      { title: 'Name this tab…', icon: 'pencil', disabled: tab.path === null, onClick: () => void this.show(tab).then(() => { if (this.tabs.front === tab) this.pane.screen?.place.nameTab(); }) },
      { separator: true },
      { title: 'New tab', icon: 'plus', hint: 'Mod+T', onClick: () => this.addTab() },
    ], at);
  }

  // ------------------------------------------------------------ Quick switch, the commands, the keys

  private quickSwitch(): void {
    const vault = this.vault, files = this.files;
    if (!vault || !files || this.doc.querySelector('.forma-quick')) return;
    const pane = this.pane, path = pane.shown?.path ?? null;
    const open = path !== null && pane.screen ? pane.screen.places.quickHere() : null;
    openQuickSwitch(this.doc, {
      now: {
        files: [...this.byPath.values()].filter((i) => !i.dir && !isSystem(i.path)).map((i) => i.path),
        spaces: path !== null && open ? [{ path, entries: open.entries }] : [],
        recent: new RecentPlaces(this.kept).list(),
        here: path === null ? null : { path, id: open?.selected ?? null },
      },
      others: () => sharedVaultIndex(vault, files, vault, restAWhile).searchEntries(path !== null && open ? path : undefined),
      onGo: (to) => {
        // A place of the space in front: there, keeping the way back.
        if (to.path === path && to.id !== undefined && this.pane === pane && pane.shown?.path === path) pane.screen?.places.goTo(to.id);
        else void this.openFile(to.path, to.id);
      },
    });
  }

  /** The map in front as the commands see it (src/commands.ts). */
  private mapTarget(): MapTarget | null {
    const screen = this.pane.shown ? this.pane.screen : null;
    const shown = this.pane.shown;
    if (!screen || !shown) return null;
    return {
      file: shown,
      get hasFile() { return screen.hasFile; },
      get canShowSprint() { return screen.canShowSprint; },
      askSprint: (fromBox) => screen.askSprint(fromBox),
      showSprint: () => screen.showSprint(),
      pasteSeparateNotes: () => screen.bars.pasteSeparateNotes(),
      noteSizeReport: () => screen.reports.noteSizes(),
      speedReport: () => screen.reports.speed(),
      moveTo: () => screen.filing.moveTo(),
      openTags: () => screen.filing.openTags(),
      addNote: () => screen.send({ do: 'add-note' }),
      addBoundary: () => screen.boundaries.make(),
      addSummary: () => screen.boundaries.makeSummary(),
      connectTo: () => screen.connectors.start(),
      connectSelected: () => screen.connectors.startPair(),
      openWhen: () => screen.send({ do: 'when-pick' }),
      searchSpace: () => screen.places.search(),
      showKeys: () => screen.send({ do: 'keys' }),
      get canPitch() { return screen.pitch.can; },
      pitch: () => screen.pitch.open(),
      get canShare() { return screen.sharing.can; },
      share: () => screen.sharing.open(),
      recentre: () => screen.fitting.recentre(),
      get isPage() { return screen.pageTurn.isPage; },
      get canTurnIntoPage() { return screen.pageTurn.canTurnIntoPage; },
      get canTurnBack() { return screen.pageTurn.canTurnBack; },
      turnIntoPage: () => screen.pageTurn.turnIntoPage(),
      turnBack: () => screen.pageTurn.turnBack(),
      fitAll: () => screen.fitting.all(),
      fitSelection: () => screen.fitting.selection(),
      nameFileAfterRoot: () => screen.nameFileAfterRoot(),
      nameTab: () => screen.place.nameTab(),
      toggleTopBar: () => screen.bars.toggleTopBar(),
      toggleBranchTabs: () => screen.bars.toggleBranchTabs(),
      toggleMinimap: () => screen.bars.toggleMinimap(),
      toggleHideDone: () => screen.look.toggleHideDone(),
    };
  }

  /** Every command that applies now: the plugin's own list, and the window's. */
  private commands(): Command[] {
    const none = async (): Promise<void> => {};
    const host: CommandHost = {
      activeMap: () => this.mapTarget(),
      newMap: () => this.newSpace(false),
      newCentreMap: () => this.newSpace(true),
      convertMap: none,
      dumpClipboard: none,
      copyText: (text) => navigator.clipboard.writeText(text),
      notify: (message) => this.notice(message),
      quickCapture: () => {},
      quickSwitch: () => this.quickSwitch(),
      putBackMissing: (path) => void (this.scanning ?? Promise.resolve()).then(() => (this.partly ? this.notice('There are too many files in this folder to tell which are missing.') : this.putBack?.opened(path, true))),
      openDaywheel: none,
      openTasks: none,
      tryDrawing: none,
      rebuildSearchCopies: () => {},
      canOpenOutline: () => false,
      openOutline: none,
    };
    const mac = /Mac/.test(navigator.platform);
    const keyOf = (does: DeskDo): string => keyText(DESK_KEYS.find((k) => k.do === does)!.combo, mac);
    const own: [string, string, () => void][] = [
      ['New tab', keyOf('new-tab'), () => this.addTab()],
      ['Close tab', keyOf('close-tab'), () => this.closeTab(this.tabs.front.id)],
      ['Next tab', keyOf('next-tab'), () => this.turn(1)],
      ['Previous tab', keyOf('prev-tab'), () => this.turn(-1)],
      ['Show / hide file list', '', () => this.toggleList()],
      ['Show / hide outline', '', () => this.toggleOutline()],
      ['Open folder…', '', () => void this.chooseFolder()],
      ['Timing', '', () => this.showTimings()],
    ];
    const keys: Record<string, DeskDo> = { 'quick-switch': 'switch', 'new-mind-map': 'new-space' };
    return [
      ...formaCommands(host).filter((c) => !NOT_HERE.has(c.id) && (c.available?.() ?? true))
        .map((c): Command => ({ name: c.name, key: keys[c.id] ? keyOf(keys[c.id]) : '', run: () => c.run() })),
      ...own.map(([name, key, run]): Command => ({ name, key, run })),
    ];
  }

  private palette(): void {
    if (!this.place) return;
    const all = this.commands();
    openPicker<Command>(this.doc, {
      placeholder: 'Type a command',
      className: 'forma-search fw-palette',
      suggest: (q) => {
        const words = q.toLowerCase().split(/\s+/).filter(Boolean);
        return all.filter((c) => words.every((w) => c.name.toLowerCase().includes(w)));
      },
      empty: 'No such command',
      render: (c, el) => {
        el.classList.add('forma-search-row');
        el.appendChild(this.doc.createElement('div')).textContent = c.name;
        if (c.key) {
          const key = el.appendChild(this.doc.createElement('span'));
          key.className = 'fw-hint';
          key.textContent = c.key;
        }
      },
      onPick: (c) => c.run(),
    });
  }

  private turn(by: 1 | -1): void {
    this.tabs.turn(by);
    void this.show(this.tabs.front);
  }

  private run(key: DeskKey): void {
    switch (key.do) {
      case 'switch': this.quickSwitch(); break;
      case 'palette': this.palette(); break;
      case 'new-space': void this.newSpace(false); break;
      case 'new-tab': this.addTab(); break;
      case 'close-tab': this.closeTab(this.tabs.front.id); break;
      case 'next-tab': this.turn(1); break;
      case 'prev-tab': this.turn(-1); break;
      case 'tab': this.tabs.nth(key.n); void this.show(this.tabs.front); break;
    }
  }

  protected override onKey(e: KeyboardEvent): void {
    const typing = !!(e.target as Element | null)?.closest?.('input, textarea, [contenteditable]:not([contenteditable="false"])');
    const key = e.isComposing || this.doc.querySelector('.forma-dialog') ? null : deskKey(e, typing);
    // (On a line of a space's page list Ctrl+N is a new page: src/mapview/pagelist.ts.)
    if (key && !(key.do === 'new-space' && (e.target as Element | null)?.closest?.('[class*="fn-pgl"]'))) {
      e.preventDefault();
      e.stopPropagation();
      // (A key held down does not make tab after tab.)
      if (!e.repeat || key.do === 'next-tab' || key.do === 'prev-tab') this.run(key);
      return;
    }
    super.onKey(e);
  }
}
