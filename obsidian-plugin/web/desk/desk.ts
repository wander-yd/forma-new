// The window of Forma's own app (docs/design/standalone-app.md, step A2): the web version's page (web/shell.ts) with a
// list of every file on the left (filelist.ts), a tab for each open file (tabbar.ts), Quick switch, the outline, the
// commands and the keys Obsidian has for these. Each tab has a map screen of its own, hidden when another is in front, as
// Obsidian's tabs have. What this device keeps of the window is kept per folder. The plugin uses none of this.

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
import type { Place } from '../places';
import { type Pane, WEB_VERSION, WebApp, type WebAppOptions } from '../shell';
import { FileList, type KeptList } from './filelist';
import { DESK_KEYS, type DeskDo, deskKey, type DeskKey } from './keys';
import { TabBar } from './tabbar';
import { type KeptTabs, restoreTabs, type Tab, Tabs } from './tabs';
import { dirOf, isSystem, type Item, nameOf, opensHere } from './tree';

/** What this device keeps of the window, for one folder. */
interface Kept { tabs?: KeptTabs; files?: KeptList; list?: boolean; outline?: boolean }

/** A burst of changes reads the folder once (ms). */
const SCAN_AFTER = 300;

/** Commands of the plugin that need Obsidian, or a part the app does not have yet (tasks, Daywheel, capture: A4; renaming: A3). */
const NOT_HERE = new Set([
  'convert-to-forma', 'new-sprint', 'show-sprint', 'save-clipboard-formats', 'debug-note-sizes', 'debug-speed', 'rebuild-search-copies',
  'put-back-attachments', 'quick-capture', 'open-day-planner', 'open-tasks', 'try-drawing', 'name-file-after-root', 'open-outline',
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
  /** Tabs whose file is not in the folder any more: their screen is closed, and opened again if the file comes back. */
  private readonly gone = new Set<number>();
  /** The file asked for last in each screen: one that was given up is not to take the screen when it has loaded. */
  private readonly asked = new WeakMap<Pane, string>();
  private scanning: Promise<void> | null = null;
  private scanAgain = false;
  private scanTimer = 0;
  private stopTree: (() => void) | null = null;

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
    }, { text: `Trial ${WEB_VERSION}`, about: options.about ?? '' });
    this.outlineBox = this.stage.appendChild(this.doc.createElement('div'));
    this.outlineBox.className = 'fw-outline fw-chrome';
    this.outlineBox.hidden = true;
    this.panes.set(this.tabs.front.id, this.pane);
    this.showEmpty('Open a folder with Forma files in it.', this.pane);
    // Where nothing tells of changes (a network drive), coming back to the window reads the folder again.
    this.doc.defaultView?.addEventListener('focus', () => this.scanSoon());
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
    await this.scan();
    const kept = this.keptWindow().tabs;
    const tabs = await restoreTabs(kept, (path) => this.byPath.has(path), (path) => this.files!.exists(path));
    this.panes.clear();
    this.tabs = tabs;
    this.panes.set(tabs.front.id, this.pane);
    const last = kept ? undefined : await this.memory.get<string>('last:' + this.folderId);
    const path = tabs.front.path ?? (last !== undefined && this.byPath.has(last) ? last : null);
    if (path !== null) await this.openFile(path);
    else this.redraw();
  }

  private keptWindow(): Kept {
    try {
      const v: unknown = JSON.parse(this.kept.get('desk') ?? '{}');
      return v && typeof v === 'object' ? (v as Kept) : {};
    } catch { return {}; }
  }

  private keep(): void {
    if (!this.place) return;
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
        const { items, more } = await files.walk(this.fileList.system);
        if (files !== this.files) continue; // (another folder was picked meanwhile)
        this.byPath = new Map(items.map((i) => [i.path, i]));
        // Every space and note can be linked to and found by Quick switch, not only those of the folders looked at.
        vault.known(items.filter((i) => !i.dir && !isSystem(i.path)));
        this.fileList.setItems(items, more);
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
    if (pane.shown?.path === path) new RecentPlaces(this.kept).visit({ path });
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
    return {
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
    ];
  }

  private fileMenu(on: { path: string; dir: boolean }, picked: string[], at: MouseEvent): void {
    const files = this.files;
    if (!files) return;
    const items: MenuItem[] = [];
    const spaces = picked.filter((p) => !this.byPath.get(p)?.dir && opensHere(p) && !isSystem(p));
    if (picked.length > 1) {
      if (spaces.length > 0) {
        items.push({ title: `Open ${spaces.length} in new tabs`, icon: 'files', onClick: () => void (async () => { for (const p of spaces) await this.openFile(p, undefined, 'new'); })() });
      }
    } else if (on.dir) {
      items.push(...this.newItems(on.path));
    } else if (spaces.length === 1) {
      items.push({ title: 'Open', icon: 'file-text', onClick: () => void this.openFile(on.path) });
      items.push({ title: 'Open in new tab', icon: 'plus', onClick: () => void this.openFile(on.path, undefined, 'new') });
    } else if (!isSystem(on.path)) {
      items.push({ title: 'Open with default app', icon: 'external-link', onClick: () => void this.openOutside(on.path) });
    }
    if (picked.length === 1 && files.showInFolder) {
      items.push({ title: 'Show in folder', icon: 'folder-open', onClick: () => void files.showInFolder!(on.path).catch((e: Error) => this.notice(e.message)) });
    }
    if (items.length > 0) showMenu(this.doc, items, at);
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
      putBackMissing: () => {},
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
