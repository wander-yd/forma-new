// Obsidian's thin shell around the map screen (src/mapscreen.ts, step S5 of the standalone plan): a FileView that hands
// the screen what Obsidian has (the vault, links, notices, icons, menus, the keymap scope, the active tab and theme
// events) and passes its life on (open, load a file, unload it, close). Everything else is the screen's.

import type { Priority } from './board/priority';
import { App, EventRef, FileView, ItemView, Menu, Modal, Notice, Platform, Scope, TFile, ViewStateResult, WorkspaceLeaf, apiVersion, loadMermaid, requestUrl, requireApiVersion, setIcon } from 'obsidian';
import { MAP_EXTENSIONS } from './forma';
import type { MapStores } from './store/registry';
import type { DeviceSizes } from './store/devicesizes';
import { restAWhile, sharedVaultIndex } from './vault/linkfiles';
import { ObsidianFiles } from './obsidian/files';
import { obsidianLinks, obsidianVault } from './obsidian/vault';
import { fillMenu, obsidianFetch } from './obsidian/platform';
import { type DiagramLoader, provideDiagrams } from './note/diagram';
import { draggedNotes } from './obsidian/dragged';
import { obsidianFileOut } from './obsidian/fileout';
import { MapScreen } from './mapscreen';
import type { ScreenShell } from './screen/shell';
import { TAB_NAME_KEY, cleanTabName, readTabName, tabTitle } from './space/tabname';
import { FOCUS_KEY, readFocus } from './space/focus';
import { TAB_VIEW_KEY, readTabView } from './space/viewmemory';
import { LOOK_KEY, readLook } from './space/display';
import type { FilterStore } from './tasks/filters';
import { localStore } from './obsidian/localstore';
import { keepFromMap } from './ui/pictureview';
import { RecentPlaces } from './search/recent';
import type { SearchEntry } from './search/entries';
import type { BranchItem } from './branchpick';
import type { MapCapture, Timed } from './capture';
import { OutlinePanel, type OutlineSource } from './outline/panel';
import { viewsOf } from './core/leaves';
import type { Daywheels } from './obsidian/daywheel';
import type { ShareDesk } from './sharing/desk';
import { openShareWindow } from './sharing/window';
import { openPitch } from './pitch/screen';
import type { PdfService } from './attach/pdfreads';
import { plainDialogs } from './ui/dialogs';
import { FormaKeys, isTypingPlace, registerViewKeys } from './obsidian/keys';
import { BOOK_VIEW, type BookSetup, handBook, openBeside, showBook } from './obsidian/booktab';
import { type BookSpot, parseSpot } from './books/spot';
import { type WordTab, showWord } from './obsidian/wordtab';
import { WORD_VIEW, isWord } from './obsidian/wordtypes';
import type { BookShelf } from './books/shelf';
import type { BookReader } from './books/reader';

export const VIEW_TYPE = 'xmind-trial-view';

/** Sharing, once for the whole plugin (main.ts), and the way to Forma's own page in Obsidian's settings. */
export interface SharingOf { desk: ShareDesk; openSettings(): void }

interface Pele { render(code: string, options: Record<string, unknown>): { svg: string }; parse?(code: string): unknown }

/**
 * Obsidian's own diagram drawer (note/diagram.ts). Since 1.15 Obsidian draws Mermaid with Pele (synchronous, SVG,
 * window.pele once loadMermaid() resolves); before that it had Mermaid itself, which draws another way, so there the
 * code shows with a line that says to update. Nothing is bundled into the plugin.
 */
const obsidianDiagrams: DiagramLoader = async () => {
  if (!requireApiVersion('1.15.0')) return 'old';
  await loadMermaid();
  const pele = (window as unknown as { pele?: Pele }).pele;
  if (!pele?.render) return 'old';
  return { render: (code, options) => pele.render(code, options), parse: pele.parse && ((code) => pele.parse!(code)), stamp: apiVersion };
};

/** The Forma tab that was used last: where words from a book go. */
let lastSpace: XmindView | null = null;

/** A note box of [words] on a Forma space: the one used last, else one in sight, which is brought to the front. */
async function toSpace(app: App, words: string): Promise<void> {
  const ws = app.workspace, leaves = ws.getLeavesOfType(VIEW_TYPE);
  const open = viewsOf(leaves, XmindView).filter((v) => v.screen.bars.takesWords);
  let view = open.find((v) => v === lastSpace) ?? open.find((v) => v.contentEl.clientWidth > 0) ?? open[0];
  // (Behind another tab it has no size to place a note box in; after a restart it is not even loaded until it shows.)
  const hidden = view ? (view.contentEl.clientWidth === 0 ? view.leaf : undefined) : leaves.find((l) => !(l.view instanceof XmindView));
  if (hidden) {
    await ws.revealLeaf(hidden);
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => window.setTimeout(r, 100));
      if (hidden.view instanceof XmindView && hidden.view.screen.bars.takesWords) { view = hidden.view; break; }
    }
  }
  if (view?.dropWords(words)) new Notice(`Forma: your highlights are on ${view.file!.basename}.`);
  else new Notice('Forma: open a Forma space that can be changed, then press "Put all on the space" again.');
}

export class XmindView extends FileView {
  /** The map itself, with no Obsidian in it. */
  readonly screen: MapScreen;
  /** The Word file read over the space now (a phone). */
  private word: { over: HTMLElement; tab: WordTab } | null = null;
  /** The name the user gave this tab ('' = automatic). Kept in the tab's state, never in the file. */
  private tabName = '';
  /** The Node whose branch this tab shows alone (null: all). Kept in the tab's state, never in the file. */
  private focus: string | null = null;

  /** [stores]: the plugin's one store per map file, so two tabs (or a pop-out window) of a file share one document. [pdfs]: its one for PDF pages; [books]: for the cards of books. */
  constructor(leaf: WorkspaceLeaf, stores: MapStores, sizes?: DeviceSizes, private readonly keys: FormaKeys | null = null, daywheels?: Daywheels, filters?: FilterStore, sharing?: SharingOf, pdfs?: PdfService, books?: BookShelf) {
    super(leaf);
    provideDiagrams(obsidianDiagrams);
    const files = new ObsidianFiles(this.app.vault);
    const vault = obsidianVault(this.app);
    // Android's back button goes to the window of Obsidian's that was opened last: one that is not seen takes it for the Pitch.
    const catchBack = Platform.isMobile ? (back: () => void) => {
      let over = false;
      const done = (then?: () => void): void => { if (!over) { over = true; then?.(); } };
      const window = new (class extends Modal { close(): void { super.close(); done(back); } })(this.app);
      window.containerEl.addClass('forma-pitch-catch');
      window.open();
      return () => done(() => window.close());
    } : undefined;
    // Obsidian offers a key to the scope put on last, and to nothing else: no hotkey, no other pane. It has one keymap for
    // all its windows, so the scope is there only while the Pitch's window has the keys: another one can be typed in.
    const holdKeys = (over: HTMLElement, press: (e: KeyboardEvent) => void): (() => void) => {
      const { keymap } = this.app, scope = new Scope(), win = over.ownerDocument.defaultView!;
      scope.register(null, null, (e) => { press(e); return false; });
      // (Preview is pitched from a dialog of Forma's: that one, and those under it, are not over the Pitch.)
      const page = win.document, under = new Set(over.closest('.forma-dialog') ? page.querySelectorAll('.modal-container.forma-dialog') : []);
      const dialog = (): boolean => Array.from(page.querySelectorAll('.modal-container:not(.forma-pitch-catch)')).some((m) => !under.has(m));
      let held = false;
      const drop = (): void => { closed.disconnect(); if (held) keymap.popScope(scope); held = false; };
      // Under a dialog of Obsidian's it stays where it is, and it is not put over one: the keys are the dialog's till it closes.
      const hold = (): void => {
        if (held) return;
        if (dialog()) { closed.observe(page.body, { childList: true }); return; }
        closed.disconnect();
        keymap.pushScope(scope);
        held = true;
      };
      const closed = new MutationObserver(() => { if (!dialog()) hold(); });
      const away = (): void => { if (!held || !dialog()) drop(); };
      win.addEventListener('focus', hold);
      win.addEventListener('blur', away);
      hold();
      return () => { win.removeEventListener('focus', hold); win.removeEventListener('blur', away); drop(); };
    };
    const shell: ScreenShell = {
      // Every tab and window of this vault uses the one index of the Forma files (links, who links here, search).
      index: sharedVaultIndex(this.app.vault, files, vault, restAWhile),
      platform: {
        files,
        vault,
        links: obsidianLinks(this.app, () => this.leaf),
        notice: (message, ms) => { new Notice(message, ms); },
        undoNotice: (message, undo) => {
          const frag = document.createDocumentFragment();
          frag.appendChild(document.createElement('span')).textContent = message;
          const b = frag.appendChild(document.createElement('button'));
          b.textContent = 'Undo';
          b.className = 'forma-notice-undo';
          const n = new Notice(frag, 8000);
          b.addEventListener('click', (e) => { e.stopPropagation(); n.hide(); undo(); });
        },
        icon: setIcon,
        fetchPage: obsidianFetch(requestUrl),
        isPhone: Platform.isMobile,
        out: obsidianFileOut(this.app, files, Platform.isMobile),
      },
      sizes,
      pdfs,
      sheets: true,
      books,
      // A book or a Word file opens beside the space (desktop). A phone hands a book to another app, the Reading app, and
      // reads a Word file full screen.
      readBook: (path, spot) => {
        if (isWord(path)) {
          if (Platform.isMobile) this.readWord(path);
          else void openBeside(this.app, path, WORD_VIEW);
        } else if (Platform.isMobile) void handBook(this.app, shell.platform.out!, path, shell.platform.notice);
        else void openBeside(this.app, path, BOOK_VIEW, spot);
      },
      // The page list's rename and delete: Obsidian's own (links follow a rename; a delete asks and trashes as the person set).
      fileOps: new ObsidianFiles(this.app.vault, this.app.fileManager),
      file: () => this.file,
      draggedNotes: () => draggedNotes((this.app as { dragManager?: unknown }).dragManager),
      menu: (items, at, hidden) => {
        const m = new Menu();
        fillMenu(m, items);
        if (hidden) m.onHide(hidden);
        if ('clientX' in at) m.showAtMouseEvent(at);
        else m.showAtPosition(at);
      },
      hours: daywheels?.hours(this.app, stores),
      filters,
      sharing: sharing && {
        open: (path, seen, doc) => openShareWindow({
          desk: sharing.desk, openSettings: sharing.openSettings, path, seen, doc, dialogs: plainDialogs(doc),
          platform: shell.platform, menu: (items, at, hidden) => shell.menu(items, at, hidden), onRestyle: (f) => shell.onRestyle(f), catchBack, holdKeys,
        }),
        follow: (path) => sharing.desk.follow(path),
        markOf: (path) => sharing.desk.markOf(path),
        watch: (f) => sharing.desk.watch(f),
      },
      pitch: (ask) => openPitch(ask, {
        over: this.contentEl, platform: shell.platform, index: shell.index, pdfs: shell.pdfs, sheets: shell.sheets, books: shell.books, daywheel: shell.daywheel, onRestyle: (f) => shell.onRestyle(f),
        catchBack,
        holdKeys: (press) => holdKeys(this.contentEl, press),
      }),
      // Not on an iPhone or iPad: Safari's engine draws and hits what scrolls or is positioned inside a map box in the wrong place
      // (WebKit bug 23113; seen in CI, smoke/daywheel-box.mjs). The box is a plain Node there, and the Daywheel tab is as ever.
      daywheel: Platform.isIosApp ? undefined : daywheels && ((root, o) => daywheels.make(root, { isActive: o.active, onShow: o.onShow, levels: o.levels, isMobile: false, inMap: true })),
      // Bottom offset clearing Obsidian mobile's nav bar (about 100px, no CSS variable).
      liftBottom: Platform.isMobile ? '100px' : '16px',
      // Obsidian also ends both when the view closes (registerEvent); offref twice is harmless.
      onRestyle: (f) => {
        const ws = (this.app as { workspace?: { on?: (name: 'css-change', f: () => void) => EventRef } }).workspace;
        if (!ws?.on) return () => {};
        const ref = ws.on('css-change', f);
        this.registerEvent(ref);
        return () => this.app.workspace.offref(ref);
      },
      // Where each file was last seen, and its Display options: kept on this device, not in the file.
      memory: localStore(this.app),
      // The places gone to, for Quick switch: on this device too.
      visited: (id, title) => { if (this.file) new RecentPlaces(localStore(this.app)).visit({ path: this.file.path, id, title }); },
      tab: {
        name: () => this.tabName,
        rename: (name) => {
          this.tabName = cleanTabName(name);
          this.titleChanged();
          this.app.workspace.requestSaveLayout();
        },
        changed: () => this.titleChanged(),
        moved: () => this.app.workspace.requestSaveLayout(),
        lookChanged: () => this.app.workspace.requestSaveLayout(),
        focusChanged: (id) => {
          this.focus = id;
          this.titleChanged();
          this.app.workspace.requestSaveLayout();
        },
      },
      ownKeys: () => this.keys?.listed() ?? { forma: [], obsidian: [] },
      // Back to this tab: the file may have synced in meanwhile (an Android phone may send no change event for it).
      onFront: (f) => {
        const ref = this.app.workspace.on('active-leaf-change', (leaf) => { if (leaf === this.leaf) f(); });
        this.registerEvent(ref);
        return () => this.app.workspace.offref(ref);
      },
    };
    this.screen = new MapScreen(this.contentEl, shell, stores);
  }

  getViewType(): string {
    return VIEW_TYPE;
  }

  /** The file's name and the main branch this tab is looking at, or the name the user gave the tab (space/tabname.ts). */
  getDisplayText(): string {
    return tabTitle(this.file?.basename ?? null, this.tabName, this.screen?.place.branchInView ?? null);
  }

  /** The tab's name (the tab header, the phone's tab switcher, a pop-out window's title) is read again. */
  private titleChanged(): void {
    (this.leaf as { updateHeader?: () => void }).updateHeader?.();
  }

  /** The name given to the tab is part of the tab's own state: it is saved with the layout and comes back after a restart. */
  getState(): Record<string, unknown> {
    const state = super.getState();
    const view = this.screen.place.view();
    const look = this.screen.look.saved();
    return { ...state, ...(view ? { [TAB_VIEW_KEY]: view } : {}), ...(this.tabName ? { [TAB_NAME_KEY]: this.tabName } : {}), ...(this.focus ? { [FOCUS_KEY]: this.focus } : {}), ...(look ? { [LOOK_KEY]: look } : {}) };
  }

  async setState(state: unknown, result: ViewStateResult): Promise<void> {
    // Where this tab was looking, for a file it is about to open (a restart, an update of the plugin, going back).
    const view = readTabView(state);
    if (view && view.path !== this.file?.path) this.screen.place.restore(view);
    // A state that names the tab sets it. One that does not (going back, a link opening the same file in this tab) keeps
    // the name while the file is the same; another file starts automatic.
    const named = readTabName(state);
    const file = (state as { file?: unknown } | null)?.file;
    if (named || (typeof file === 'string' && file !== this.file?.path)) this.tabName = named;
    // The same for the one branch a tab shows alone: a state that has it sets it, another file shows all branches.
    const alone = readFocus(state);
    if (alone || (typeof file === 'string' && file !== this.file?.path)) {
      this.focus = alone;
      this.screen.restoreFocus(alone, typeof file !== 'string' || file === this.file?.path);
    }
    // Hide Done and the filters: what the state has (nothing on, too) is set again; without them, as this device kept the file.
    if (state && typeof state === 'object' && LOOK_KEY in state) this.screen.look.restore(readLook(state), typeof file !== 'string' || file === this.file?.path);
    await super.setState(state, result);
    this.titleChanged();
  }

  /** The tab's menu (right-click on the tab, the ⋯ menu on a phone) offers the name. */
  onPaneMenu(menu: Menu, source: string): void {
    super.onPaneMenu(menu, source);
    menu.addItem((item) => item.setTitle('Name this tab…').setIcon('pencil').setSection('pane').onClick(() => this.screen.place.nameTab()));
  }

  canAcceptExtension(ext: string): boolean {
    return MAP_EXTENSIONS.includes(ext);
  }

  async onOpen(): Promise<void> {
    this.screen.open();
    this.register(() => this.screen.close());
    this.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => { if (leaf === this.leaf) lastSpace = this; }));
    if (this.app.workspace.getActiveViewOfType(XmindView) === this) lastSpace = this;
    // Obsidian's keymap takes some keys (Ctrl/Cmd+Enter, Tab, the editor's) before any page listener: a view Scope is
    // offered them first.
    this.scope = new Scope(this.app.scope);
    this.registerKeys(this.scope);
  }

  /** The screen's keys and the user's own (Settings ▸ Keys in Forma), again whenever those change. */
  private registerKeys(scope: Scope): void {
    const doc = (): Document => this.contentEl.ownerDocument; // a pop-out window has its own
    const register = (): (() => void) => registerViewKeys(scope, this.screen.keys, this.keys, {
      typing: () => isTypingPlace(doc().activeElement),
      blocked: () => !!doc().querySelector('.forma-dialog'),
    });
    let off = register();
    if (this.keys) this.register(this.keys.watch(() => { off(); off = register(); }));
  }

  async onLoadFile(file: TFile): Promise<void> {
    await this.screen.load(file);
  }

  async onUnloadFile(): Promise<void> {
    this.closeWord();
    this.screen.unload();
  }

  /** The Word file at [path] full screen over the space, with ✕ back to it (a phone). */
  private readWord(path: string): void {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return;
    this.closeWord();
    const over = this.contentEl.ownerDocument.createElement('div');
    over.className = 'fn-word-screen';
    keepFromMap(over);
    // Nothing pasted, copied, cut or dropped reaches the map, and Obsidian's side panels do not hear the fingers.
    for (const type of ['copy', 'cut', 'paste']) over.addEventListener(type, (e) => e.stopPropagation());
    for (const type of ['touchstart', 'touchmove']) over.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
    this.contentEl.append(over);
    const tab = showWord(over, this.app, new ObsidianFiles(this.app.vault), file, {
      phone: true, kept: localStore(this.app), notice: (message) => { new Notice(message); }, close: () => this.closeWord(),
    }, setIcon);
    this.word = { over, tab };
    tab.focus();
  }

  private closeWord(): void {
    const word = this.word;
    this.word = null;
    word?.tab.close();
    word?.over.remove();
  }

  /** Obsidian asks where in the file to look when it opens it from a link. */
  setEphemeralState(state: unknown): void {
    super.setEphemeralState?.(state);
    this.screen.lookAt((state as { subpath?: unknown } | null)?.subpath);
  }

  // ------------------------------------------------------------ what the commands and quick capture ask of the map

  get hasFile(): boolean { return this.screen.hasFile; }
  get canShowSprint(): boolean { return this.screen.canShowSprint; }
  askSprint(pin: boolean, here = false): void { this.screen.askSprint(pin, here); }
  showSprint(id?: string): void { this.screen.showSprint(id); }
  moveTo(): void { this.screen.filing.moveTo(); }
  openTags(): void { this.screen.filing.openTags(); }
  addNote(): void { this.screen.send({ do: 'add-note' }); }
  dropWords(words: string): boolean { return this.screen.bars.putWords(words); }
  addBoundary(): void { this.screen.boundaries.make(); }
  addSummary(): void { this.screen.boundaries.makeSummary(); }
  connectTo(): void { this.screen.connectors.start(); }
  connectSelected(): void { this.screen.connectors.startPair(); }
  // (Sent as the menu's Pick… is, so cards behind doors in a Sprint box take it too.)
  openWhen(): void { this.screen.send({ do: 'when-pick' }); }
  searchSpace(): void { this.screen.places.search(); }
  showKeys(): void { this.screen.send({ do: 'keys' }); }
  get canPitch(): boolean { return this.screen.pitch.can; }
  pitch(): void { this.screen.pitch.open(); }
  get canShare(): boolean { return this.screen.sharing.can; }
  share(): void { this.screen.sharing.open(); }
  quickHere(): { selected: string | null; entries: SearchEntry[] } | null { return this.screen.places.quickHere(); }
  goToPlace(id: string): void { this.screen.places.goTo(id); }
  recentre(): void { this.screen.fitting.recentre(); }
  get isPage(): boolean { return this.screen.pageTurn.isPage; }
  get canTurnIntoPage(): boolean { return this.screen.pageTurn.canTurnIntoPage; }
  get canTurnBack(): boolean { return this.screen.pageTurn.canTurnBack; }
  turnIntoPage(): void { this.screen.pageTurn.turnIntoPage(); }
  turnBack(): void { this.screen.pageTurn.turnBack(); }
  fitAll(): void { this.screen.fitting.all(); }
  fitSelection(): void { this.screen.fitting.selection(); }
  nameTab(): void { this.screen.place.nameTab(); }
  nameFileAfterRoot(): void { this.screen.nameFileAfterRoot(); }
  toggleTopBar(): void { this.screen.bars.toggleTopBar(); }
  toggleBranchTabs(): void { this.screen.bars.toggleBranchTabs(); }
  toggleHideDone(): void { this.screen.look.toggleHideDone(); }
  toggleMinimap(): void { this.screen.bars.toggleMinimap(); }
  pasteSeparateNotes(): Promise<void> { return this.screen.bars.pasteSeparateNotes(); }
  noteSizeReport(): string { return this.screen.reports.noteSizes(); }
  speedReport(): string { return this.screen.reports.speed(); }
  branchItems(): BranchItem[] | null { return this.screen.filing.branchItems(); }
  captureHere(text: string, branchId: string | null, tags: string[] = [], priority: Priority = 0, time?: Timed): { capture: MapCapture; path: string } | null { return this.screen.filing.captureHere(text, branchId, tags, priority, time); }
  uncaptureHere(c: MapCapture): boolean { return this.screen.filing.uncaptureHere(c); }
  showTopic(id: string): boolean { return this.screen.places.show(id); }
}

export const OUTLINE_VIEW = 'forma-outline-view';

/**
 * The Forma outline in a side panel (docs/design/outline-view.md, O2): it follows the active Forma tab and lists its Nodes;
 * a click goes there on the map. The panel itself is src/outline/panel.ts; this gives it the tab and Obsidian's storage.
 * (It lives here because this file is where Obsidian's view classes are allowed to be.)
 */
export class OutlineView extends ItemView {
  private panel: OutlinePanel | null = null;
  private bound: XmindView | null = null;

  getViewType(): string { return OUTLINE_VIEW; }
  getDisplayText(): string { return 'Forma outline'; }
  getIcon(): string { return 'list-tree'; }

  async onOpen(): Promise<void> {
    const app = this.app as { loadLocalStorage?: (key: string) => unknown; saveLocalStorage?: (key: string, data: unknown) => void };
    // Where each file's outline folds are kept: this device only (not in the file, not synced).
    this.panel = new OutlinePanel(this.contentEl, {
      get: (k) => { const v = app.loadLocalStorage ? app.loadLocalStorage(k) : window.localStorage.getItem(k); return typeof v === 'string' ? v : null; },
      set: (k, v) => { if (app.saveLocalStorage) app.saveLocalStorage(k, v); else window.localStorage.setItem(k, v); },
    });
    const ws = this.app.workspace;
    this.registerEvent(ws.on('active-leaf-change', (leaf) => { if (leaf?.view instanceof XmindView) this.bind(leaf.view); }));
    this.registerEvent(ws.on('layout-change', () => this.check()));
    ws.onLayoutReady(() => this.check());
    this.check();
  }

  async onClose(): Promise<void> {
    this.panel?.destroy();
    this.panel = null;
    this.bound = null;
  }

  /** The Forma tab to follow: the one last used, else any; kept while it is still open. */
  private check(): void {
    const ws = this.app.workspace;
    const maps = viewsOf(ws.getLeavesOfType(VIEW_TYPE), XmindView);
    if (this.bound && maps.includes(this.bound)) return;
    const recent = ws.getMostRecentLeaf(ws.rootSplit)?.view;
    this.bind(recent instanceof XmindView ? recent : maps[0] ?? null);
  }

  private bind(view: XmindView | null): void {
    if (view === this.bound || !this.panel) return;
    this.bound = view;
    this.panel.setSource(view ? this.sourceOf(view) : null);
  }

  /** The space of [view] for the panel; going to a Node also makes the map's tab the active one, so Alt+← and the map's keys work at once. */
  private sourceOf(view: XmindView): OutlineSource {
    const own = view.screen.outline.source;
    return {
      ...own,
      go: (id) => {
        this.app.workspace.setActiveLeaf(view.leaf, { focus: true });
        own.go(id);
      },
      showFloating: () => {
        this.app.workspace.setActiveLeaf(view.leaf, { focus: true });
        own.showFloating();
      },
    };
  }
}

/** An EPUB, read in a tab of its own (docs/design/read-books.md). The reader is src/books/reader.ts; this gives it the file. */
export class BookView extends FileView {
  private reader: BookReader | null = null;
  /** Counts the files this tab was given: what is still being read for an earlier one is dropped. */
  private loads = 0;
  /** A link's place that was asked for while the book was still being read. */
  private spot: BookSpot | null = null;

  constructor(leaf: WorkspaceLeaf, private readonly setup: BookSetup) {
    super(leaf);
  }

  getViewType(): string { return BOOK_VIEW; }
  getDisplayText(): string { return this.file?.basename ?? 'Book'; }
  getIcon(): string { return 'book-open'; }
  canAcceptExtension(ext: string): boolean { return ext === 'epub'; }

  async onOpen(): Promise<void> {
    // Back to the tab, or to the window: has the phone read on?
    this.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => {
      if (leaf !== this.leaf) {
        this.reader?.leaveTab();
        this.setup.own.progress.flush();
        this.setup.own.marks.flush();
        return;
      }
      this.reader?.focus();
      void this.reader?.check();
    }));
    this.registerDomEvent(this.contentEl.ownerDocument.defaultView!, 'focus', () => { void this.reader?.check(); });
    // (A note that is being typed when the window closes is kept on the device.)
    this.registerDomEvent(this.contentEl.ownerDocument.defaultView!, 'beforeunload', () => { this.reader?.leaveTab(); });
  }

  async onLoadFile(file: TFile): Promise<void> {
    const load = ++this.loads, gone = (): boolean => load !== this.loads;
    this.drop();
    const reader = await showBook(this.contentEl, this.app, new ObsidianFiles(this.app.vault), file, { ...this.setup, toSpace: (words) => void toSpace(this.app, words) }, setIcon, gone);
    if (gone()) { reader?.destroy(); return; }
    this.reader = reader;
    if (this.app.workspace.getActiveViewOfType(BookView) === this) reader?.focus();
    if (this.spot) reader?.openAt(this.spot);
    this.spot = null;
  }

  /** A link to words of the book: from a space (openBeside), or Obsidian's own for a link in a note. */
  setEphemeralState(state: unknown): void {
    super.setEphemeralState?.(state);
    const subpath = (state as { subpath?: unknown } | null)?.subpath;
    const spot = typeof subpath === 'string' ? parseSpot(subpath).spot : null;
    if (!spot) return;
    if (this.reader) this.reader.openAt(spot);
    else this.spot = spot;
  }

  async onUnloadFile(): Promise<void> {
    this.loads++;
    // (A place asked for in this book is nothing in the next one.)
    this.spot = null;
    this.drop();
  }

  private drop(): void {
    const read = this.reader !== null;
    if (read) this.setup.own.progress.flush();
    this.reader?.destroy();
    // (After: a note that was being typed is saved as the reader goes.)
    if (read) this.setup.own.marks.flush();
    this.reader = null;
    this.contentEl.empty();
  }
}

/** A Word file, read in a tab of its own (docs/design/read-books.md §4). The screen is src/word/viewer.ts. */
export class WordView extends FileView {
  private tab: WordTab | null = null;

  constructor(leaf: WorkspaceLeaf, private readonly setup: Omit<BookSetup, 'folder' | 'own'>) {
    super(leaf);
  }

  getViewType(): string { return WORD_VIEW; }
  getDisplayText(): string { return this.file?.basename ?? 'Word'; }
  getIcon(): string { return 'file-text'; }
  canAcceptExtension(ext: string): boolean { return ext === 'docx'; }

  async onOpen(): Promise<void> {
    this.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => { if (leaf === this.leaf) this.tab?.focus(); }));
  }

  async onLoadFile(file: TFile): Promise<void> {
    this.drop();
    this.tab = showWord(this.contentEl, this.app, new ObsidianFiles(this.app.vault), file, { ...this.setup, phone: Platform.isMobile }, setIcon);
    if (this.app.workspace.getActiveViewOfType(WordView) === this) this.tab.focus();
  }

  async onUnloadFile(): Promise<void> { this.drop(); }

  private drop(): void {
    this.tab?.close();
    this.tab = null;
    this.contentEl.empty();
  }
}
