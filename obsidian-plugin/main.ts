// Trial plugin: opens .xmind files in Obsidian (see src/view.ts), plus the Day Planner (src/planner/).

import { loadPdfJs, normalizePath, Notice, Platform, Plugin, TFile, TFolder, requestUrl, type WorkspaceLeaf } from 'obsidian';
import { PdfPages } from './src/attach/pdfpages';
import { PdfPageMemory } from './src/attach/pdfmemory';
import { PdfReads, type FormaApi, type PdfService } from './src/attach/pdfreads';
import { obsidianPdf } from './src/obsidian/pdf';
import { parsePad, setPagePad, type PagePad } from './src/space/pagepad';
import { LookMemory } from './src/space/lookmemory';
import { localStore } from './src/obsidian/localstore';
import { MAP_EXTENSIONS, convertToForma, newForma, newFormaPage } from './src/forma';
import { ObsidianFiles } from './src/obsidian/files';
import { CategoryStyle, setCategoryStyles } from './src/planner/colours';
import { BookView, OUTLINE_VIEW, OutlineView, VIEW_TYPE, WordView, XmindView } from './src/view';
import { WORD_VIEW } from './src/obsidian/wordtypes';
import { BOOK_VIEW, bookShelf, ownBookProgress } from './src/obsidian/booktab';
import { PLACE_KEY } from './src/books/follow';
import { MapStores } from './src/store/registry';
import { DeviceVersions } from './src/obsidian/versions';
import { DeviceSizeStore, pageClock } from './src/obsidian/devicesizes';
import { DeviceSizes } from './src/store/devicesizes';
import { DrawnFrame } from './src/obsidian/framegate';
import { dumpClipboard } from './src/obsidian/clipboard-dump';
import { removeNoteStyles } from './src/note/css';
import { CaptureHost, quickCapture } from './src/obsidian/capture';
import { setMasterMap } from './src/sprint/master';
import { Split } from './src/planner/clock';
import { Mode, PlannerHost, PlannerPrefs } from './src/planner/app';
import type { When } from './src/when';
import { DRAW_TRY_VIEW, Daywheels, DrawTryView, PLANNER_VIEW, PlannerView, TASKS_VIEW, TasksView } from './src/obsidian/daywheel';
import { SharedDays } from './src/planner/shareddays';
import { FilterStore } from './src/tasks/filters';
import { NEW_MIND_MAP_LABEL, NEW_SPACE_LABEL } from './src/labels';
import { PlannerSettings, SettingsHost } from './src/planner/settings';
import { COMMIT_PHRASE, Category, EMPTY_TEMPLATE, NamedTemplate, Weekdays, Weeks, normalizeWeeks } from './src/planner/model';
import { formaCommands } from './src/commands';
import { registerCommands } from './src/obsidian/commands';
import { FormaKeys } from './src/obsidian/keys';
import { obsidianKeys } from './src/obsidian/keysettings';
import type { SavedKeys } from './src/formakeys';
import { MasterMap, pickMaster } from './src/mastermap';
import { MovedTabs } from './src/obsidian/movedtabs';
import { MOVE_WINDOW_MS, OutsideMoves } from './src/store/outsidemoves';
import { followCapture, parsePrefs } from './src/prefs';
import { setLinkTitles } from './src/linktitle';
import { setDoorsIntoPage } from './src/door';
import { oldRootTitle, rootTitle } from './src/store/rootname';
import { SearchCopies } from './src/search/copies';
import { obsidianCopyHost } from './src/obsidian/searchcopy';
import { NavigatorLink, type NavigatorApi } from './src/obsidian/navigator';
import { PageMarks } from './src/store/pagemarks';
import { restAWhile, sharedVaultIndex } from './src/vault/linkfiles';
import { viewsOf } from './src/core/leaves';
import type { FormaIndex } from './src/note/linkindex';
import { obsidianLinks, obsidianVault } from './src/obsidian/vault';
import { shareWire } from './src/obsidian/sharewire';
import { ShareDesk } from './src/sharing/desk';
import { CalendarSource } from './src/calendar/source';
import { CalendarShelf, calendarAsk, calendarSecrets, newId } from './src/obsidian/calendar';
import { CopyMaker } from './src/sharing/make';
import { sharedPicture } from './src/share/pictures';
import type { MapStore } from './src/store/mapstore';
import { PutBack } from './src/attach/putback';
import { RecentPlaces } from './src/search/recent';
import { quickSwitch } from './src/obsidian/quickswitch';
import { obsidianPutBackHost } from './src/obsidian/putback';

const PAD_KEY = 'forma-page-pad';
const BOOKS_KEY = 'forma-books-folder';
const later = (ms: number): Promise<void> => new Promise((done) => { window.setTimeout(done, ms); });

export default class FormaPlugin extends Plugin implements PlannerHost, SettingsHost, CaptureHost {
  /** The master map quick capture puts things in (vault path; '' = not picked yet). */
  captureMap = '';
  /** The id of its central Node ('' = not known yet). */
  captureMapId = '';
  /** A Forma file is renamed after its central Node (docs/design/file-name-follows-root.md, FN13). */
  fileFollowsRoot = true;
  /** Every .forma save also writes a read-only Markdown outline for Obsidian's search (src/search/copies.ts). */
  searchCopy = false;
  /** A pasted web address takes the page's title (src/linktitle.ts). */
  linkTitles = true;
  /** A trial: a door to a page selects its first Node (src/door.ts). */
  doorsIntoPage = false;
  /** Keys in Forma as saved: a command's own key, or null when cleared (src/formakeys.ts). */
  formaKeys: SavedKeys = {};
  /** Those keys at work: every Forma tab registers them, the settings change them. */
  readonly keys = new FormaKeys(Platform.isMacOS, async (saved) => {
    this.formaKeys = saved;
    await this.store({ formaKeys: saved });
  });
  plannerMode: Mode = 'single';
  plannerSplit: Split = 'ampm';
  plannerRules = '';
  plannerPhrase = COMMIT_PHRASE;
  plannerSquare = false; // ring until the ○/□ button picks the square
  plannerQuarters = false; // Hours view until the View panel picks Quarters
  plannerActivities = true; // activities shown until the Aa button hides them
  plannerNumbers = false; // hour numbers hidden until the # button turns them on
  plannerDebug = false; // Settings → Debug readout
  plannerTimeLabels = false; // ••• View panel → Time labels (off: rail with stops only)
  private settingsTab?: PlannerSettings;
  plannerTemplates: NamedTemplate[] = [{ id: 'default', name: 'Default', quarters: [...EMPTY_TEMPLATE] }];
  /** Weekdays per week plan (folder name; '' = no folder). */
  /** Week plans in order, each with its weekdays; templates with no folder are Ungrouped. */
  plannerWeeks: Weeks = { 'My week': Array(7).fill('default') };
  plannerFolder = 'My week';
  get plannerWeekdays(): Weekdays { return this.plannerWeeks[this.plannerFolder] ?? Object.values(this.plannerWeeks)[0]; }
  plannerCategories: Partial<Record<Category, CategoryStyle>> = {};
  /** Every Daywheel that is open (tabs, and boxes in a Forma space), with the one shared copy of the days they show. */
  /** The one copy of the days: the Daywheels and quick capture's typed hour. */
  readonly days = new SharedDays(new ObsidianFiles(this.app.vault));
  /** The saved filters of the Tasks tab, which the search box of a space adds to. */
  readonly filters = new FilterStore(new ObsidianFiles(this.app.vault));
  private readonly daywheels = new Daywheels(this, this.days, () => { window.setTimeout(this.readCalendars, 500); });
  /** The calendars of Google Calendar on this device (docs/design/google-calendar.md): without one nobody is asked. */
  readonly calendars = new CalendarSource({
    secrets: calendarSecrets(this.app, localStore(this.app)),
    shelf: new CalendarShelf((this.app as unknown as { appId?: string }).appId ?? this.app.vault.getName()),
    ask: calendarAsk(requestUrl, later),
    now: () => Date.now(),
    rest: () => later(0),
    newId,
  });
  /** While a Daywheel is looked at, the calendars whose time has come are read (every 15 minutes). */
  private readonly readCalendars = (): void => { if (this.daywheels.inSight) void this.calendars.refresh().catch(() => {}); };
  private readonly copies = new SearchCopies(obsidianCopyHost(
    this.app, new ObsidianFiles(this.app.vault, this.app.fileManager),
    () => this.searchCopy, (message) => { new Notice(`Forma: ${message}`, 10000); },
  ));

  /** Attachments a space shows that were deleted: say so, and put them back from .trash (src/attach/putback.ts). */
  private readonly putBack = new PutBack(obsidianPutBackHost(this.app, (message, button) => {
    if (!button) { new Notice(`Forma: ${message}`, 15000); return; }
    // Stays until it is pressed (a press anywhere on a notice closes it).
    new Notice(createFragment((f) => {
      f.createSpan({ text: `Forma: ${message} ` });
      f.createEl('button', { text: button.label, cls: 'forma-putback' }).addEventListener('click', button.run);
    }), 0);
  }));

  /** Box sizes kept on this device (never in a file): a first open measures fewer of them (docs/design/grey-boards.md, G1). */
  readonly deviceSizes = new DeviceSizes(new DeviceSizeStore((this.app as unknown as { appId?: string }).appId ?? this.app.vault.getName()), pageClock);

  /** One document per map file, shared by every tab and window that shows it and by quick capture (docs/design/file-sync.md). */
  readonly stores = new MapStores(
    new ObsidianFiles(this.app.vault, this.app.fileManager),
    (_path, message) => { new Notice(`Forma: ${message}`, 10000); },
    // The vault's own id where Obsidian has one (two vaults can share a name), else its name.
    {
      versions: new DeviceVersions((this.app as unknown as { appId?: string }).appId ?? this.app.vault.getName()),
      rootTitle,
      oldRootTitle,
      follow: () => this.fileFollowsRoot,
      frame: new DrawnFrame(), // a save is compressed and written after the edit was drawn (Q2); flushed below
      wait: later, // before an .md write that did not land is tried again
    },
  );

  /** Forma's items in Notebook Navigator's own menus, when that plugin is there (docs/design/page-tree.md, PT7). */
  private readonly navigator = new NavigatorLink({
    api: () => (this.app as unknown as { plugins?: { plugins?: Record<string, { api?: NavigatorApi } | undefined> } }).plugins?.plugins?.['notebook-navigator']?.api,
    files: () => this.index().pageFiles(),
    write: (writes) => new PageMarks({
      stores: { open: (path) => this.stores.openWhole(path), release: (store) => this.stores.release(store) },
      files: new ObsidianFiles(this.app.vault, this.app.fileManager),
      settled: () => this.stores.settled(),
      notice: (message) => { new Notice(message); },
    }).write(writes),
    newMap: (folder, centre) => { const f = this.app.vault.getAbstractFileByPath(folder.path); if (f instanceof TFolder) void this.newMindMap(f, centre); },
    notice: (message) => { new Notice(message); },
  });

  /** Shared spaces (docs/design/share-link.md): nothing is asked or sent before a press in the Share window or in Settings. */
  readonly sharing = new ShareDesk({
    kept: localStore(this.app),
    maker: new CopyMaker({
      stores: { openWhole: (path) => this.stores.openWhole(path), release: (store) => this.stores.release(store as MapStore) },
      files: new ObsidianFiles(this.app.vault),
      vault: obsidianVault(this.app),
      links: obsidianLinks(this.app, () => null),
      index: { fileOf: (file, id, here) => this.index().fileOf(file, id, here) },
    }),
    readBytes: (path) => new ObsidianFiles(this.app.vault).readBytes(path),
    picture: sharedPicture,
    exists: (path) => this.app.vault.getAbstractFileByPath(path) !== null,
    wire: (address) => shareWire(address, requestUrl, later),
    version: this.manifest.version,
    wait: later,
  });

  /** The pages of PDFs as pictures: one for the whole plugin, as its limits are the device's (docs/design/read-pdf.md). */
  private readonly pdfPages = new PdfPages({
    source: obsidianPdf(loadPdfJs, () => activeDocument.baseURI),
    read: (path) => new ObsidianFiles(this.app.vault).readBytes(path),
    phone: Platform.isMobile,
  });
  /** Which PDFs were read here, and how far: kept on this device. */
  private readonly pdfReads = new PdfReads(localStore(this.app), (ms, f) => {
    const t = window.setTimeout(f, ms);
    return () => window.clearTimeout(t);
  });
  private readonly pdfs: PdfService = { pages: this.pdfPages, read: (path, page, pages) => this.pdfReads.read(path, page, pages) };
  /** For other plugins (Reading Log): read only. */
  readonly api: FormaApi = this.pdfReads.api();

  /** The folder the phone syncs books with: a path of this computer, so it is kept here and not in data.json. */
  get booksFolder(): string { return localStore(this.app).get(BOOKS_KEY) ?? ''; }
  saveBooksFolder(folder: string): void { localStore(this.app).set(BOOKS_KEY, folder); this.booksTyped = Date.now(); this.books.refresh(); }
  /** When the Books folder was last changed: every letter typed is a change. */
  private booksTyped = 0;

  private readonly bookSetup = { kept: localStore(this.app), folder: () => this.booksFolder, folderNew: () => Date.now() - this.booksTyped < 60_000, notice: (message: string) => { new Notice(message); } };
  /** How far books are read on this computer, and what is marked in them, for the other devices. */
  private readonly bookProgress = ownBookProgress(this.app, this.bookSetup);
  /** What the cards of books say and show (books/shelf.ts). */
  private readonly books = bookShelf(this.app, new ObsidianFiles(this.app.vault), { ...this.bookSetup, own: this.bookProgress }, Platform.isMobile);

  private async store(patch: Record<string, unknown>): Promise<void> {
    await this.saveData({ ...((await this.loadData()) ?? {}), ...patch });
  }

  /** Save view settings: `patch` is copied onto the plugin and into data.json, and what shows them is drawn again. */
  async savePlanner(patch: Partial<PlannerPrefs>): Promise<void> {
    Object.assign(this, patch);
    if ('plannerSplit' in patch) this.settingsTab?.refresh();
    await this.store(patch);
    this.daywheels.redraw(); // every one that is open: a tab and a box may stand side by side
    if ('plannerDebug' in patch) this.daywheels.syncDebug();
  }

  /** Save templates and week plans (tidied: see normalizeWeeks); `folder` = the plan in use. */
  async savePlannerTemplates(ts: NamedTemplate[], weeks: Weeks = this.plannerWeeks, folder = this.plannerFolder): Promise<void> {
    const m = normalizeWeeks(ts, weeks, null);
    this.plannerTemplates = m.ts;
    this.plannerWeeks = m.weeks;
    this.plannerFolder = folder in m.weeks ? folder : Object.keys(m.weeks)[0];
    await this.store({ plannerTemplates: m.ts, plannerWeeks: m.weeks, plannerFolder: this.plannerFolder });
    this.daywheels.redraw();
  }

  async savePlannerCategory(c: Category, style: CategoryStyle): Promise<void> {
    this.plannerCategories = { ...this.plannerCategories, [c]: style };
    setCategoryStyles(this.plannerCategories);
    await this.store({ plannerCategories: this.plannerCategories });
    this.daywheels.redraw();
  }

  async saveCaptureMap(path: string): Promise<void> {
    await this.keepCaptureMap(path, '');
    await this.findCaptureMap(); // (its central Node's id)
  }
  private async keepCaptureMap(path: string, id: string): Promise<void> {
    this.captureMap = path;
    this.captureMapId = id;
    await this.store({ captureMap: path, captureMapId: id });
    this.settingsTab?.refresh();
    for (const v of viewsOf(this.app.workspace.getLeavesOfType(PLANNER_VIEW), PlannerView)) v.masterMoved();
  }
  private readonly master = new MasterMap({
    now: () => ({ path: this.captureMap, id: this.captureMapId }),
    keep: (path, id) => this.keepCaptureMap(path, id),
    exists: (path) => this.app.vault.getFileByPath(path) !== null,
    idOf: async (path) => (await this.index().peekOf(path))?.id ?? null,
    find: async (id) => { await this.index().readAll(); return pickMaster(this.withRoot(id)); },
    tell: (message) => { new Notice(`Forma: ${message}`, 10000); },
  });
  async findCaptureMap(): Promise<void> { await this.master.check().catch(() => {}); }

  /** The maps whose central Node is [id], as last read. */
  private withRoot(id: string): string[] { return this.index().knownFiles().filter((f) => f.peek?.id === id).map((f) => f.path); }

  /** The one index of the vault's Forma files. */
  private index(): FormaIndex { return sharedVaultIndex(this.app.vault, new ObsidianFiles(this.app.vault), obsidianVault(this.app), restAWhile); }

  async saveFileFollowsRoot(on: boolean): Promise<void> {
    this.fileFollowsRoot = on;
    await this.store({ fileFollowsRoot: on });
  }

  async saveLinkTitles(on: boolean): Promise<void> {
    this.linkTitles = on;
    await this.store({ linkTitles: on });
  }

  async saveDoorsIntoPage(on: boolean): Promise<void> {
    this.doorsIntoPage = on;
    await this.store({ doorsIntoPage: on });
  }

  /** Extra space past a page's last item: kept on this device (Obsidian's per-vault local storage), not in data.json or a file. */
  get pagePad(): PagePad {
    const app = this.app as { loadLocalStorage?: (key: string) => unknown };
    try { return parsePad(app.loadLocalStorage ? app.loadLocalStorage(PAD_KEY) : window.localStorage.getItem(PAD_KEY)); } catch { return parsePad(null); } // storage blocked: the default
  }
  savePagePad(pad: PagePad): void {
    const app = this.app as { saveLocalStorage?: (key: string, data: unknown) => void };
    if (app.saveLocalStorage) app.saveLocalStorage(PAD_KEY, pad); else window.localStorage.setItem(PAD_KEY, pad);
    setPagePad(pad);
  }

  async saveSearchCopy(on: boolean): Promise<void> {
    this.searchCopy = on;
    await this.store({ searchCopy: on });
    if (on) this.rebuildSearchCopies();
  }

  /** Writes every search copy again (and clears copies of files that are gone), and says how many changed. */
  rebuildSearchCopies(): void {
    if (!this.searchCopy) { new Notice('Forma: search copies are off. Turn them on in Forma\'s settings first.'); return; }
    void this.copies.rebuild(true).then(
      ({ written, removed }) => { new Notice(`Forma: ${written} search ${written === 1 ? 'copy' : 'copies'} written, ${removed} removed.`); },
      (e: Error) => { new Notice(`Forma: could not write the search copies: ${e.message}`, 10000); });
  }

  /**
   * Creates Untitled.forma (Untitled 1.forma, … if taken) in `folder`, or where new notes go, and opens it: a page (a new
   * Forma space, docs/design/page-space.md), or with [centre] a mind map with a central Node (NEW_MIND_MAP_LABEL).
   */
  async newMindMap(folder?: TFolder, centre = false): Promise<void> {
    const parent = folder ?? this.app.fileManager.getNewFileParent(this.app.workspace.getActiveFile()?.path ?? '');
    const base = parent.isRoot() ? '' : parent.path + '/';
    let path = normalizePath(`${base}Untitled.forma`);
    for (let i = 1; this.app.vault.getAbstractFileByPath(path); i++) path = normalizePath(`${base}Untitled ${i}.forma`);
    await new ObsidianFiles(this.app.vault).writeBytes(path, centre ? newForma() : newFormaPage());
    const file = this.app.vault.getFileByPath(path);
    if (file) await this.app.workspace.getLeaf('tab').openFile(file);
  }

  /** Copies a .xmind map to a .forma file beside it (the .xmind stays as it is) and opens the copy. */
  async convertMap(file: TFile): Promise<void> {
    try {
      const path = await convertToForma(new ObsidianFiles(this.app.vault), file.path);
      new Notice(`Forma: saved ${path}. The original ${file.name} is unchanged.`);
      const copy = this.app.vault.getFileByPath(path);
      if (copy) await this.app.workspace.getLeaf('tab').openFile(copy);
    } catch (e) {
      new Notice(`Forma: could not convert ${file.name}: ${(e as Error).message}`);
    }
  }

  /** Writes the saves that wait for the next frame now: the app goes to the background, a window loses focus or closes, Forma quits. */
  private readonly flushSaves = (): void => { this.stores.flush(); this.deviceSizes.flush(); this.bookProgress.progress.flush(); this.bookProgress.marks.flush(); };

  onunload(): void { this.navigator.stop(); this.flushSaves(); void this.bookProgress.progress.close(); void this.bookProgress.marks.close(); }

  async onload(): Promise<void> {
    setPagePad(this.pagePad);
    const looks = new LookMemory(localStore(this.app)); // each file's Display options, kept on this device
    const pdfAt = new PdfPageMemory(localStore(this.app)); // and the page each PDF on it was left at
    const recent = new RecentPlaces(localStore(this.app)); // the places gone to, for Quick switch: on this device
    // A save waits for the screen to be drawn (Q2); whenever the page may be taken away, what waits is written at once.
    const flushOn = (win: Window): void => {
      this.registerDomEvent(win, 'pagehide', this.flushSaves);
      this.registerDomEvent(win, 'beforeunload', this.flushSaves);
      this.registerDomEvent(win, 'blur', this.flushSaves);
      this.registerDomEvent(win.document, 'visibilitychange', () => { if (win.document.visibilityState === 'hidden') this.flushSaves(); else this.readCalendars(); });
    };
    flushOn(window);
    this.registerEvent(this.app.workspace.on('window-open', (_w, win) => flushOn(win)));
    this.registerEvent(this.app.workspace.on('window-close', this.flushSaves));
    // Quitting waits for what is written (Obsidian waits for the tasks it is given).
    this.registerEvent(this.app.workspace.on('quit', (tasks) => { this.flushSaves(); tasks.add(() => this.stores.settled()); tasks.add(() => this.bookProgress.progress.settled()); tasks.add(() => this.bookProgress.marks.settled()); }));
    this.registerView(VIEW_TYPE, (leaf) => new XmindView(leaf, this.stores, this.deviceSizes, this.keys, this.daywheels, this.filters, {
      desk: this.sharing,
      openSettings: () => {
        const { setting } = this.app as unknown as { setting?: { open(): void; openTabById(id: string): void } };
        setting?.open();
        setting?.openTabById(this.manifest.id);
      },
    }, this.pdfs, this.books));
    this.register(() => { this.pdfPages.close(); this.pdfReads.close(); this.books.close(); });
    // Books (docs/design/read-books.md). The view is known everywhere, so a tab a layout brings back is not lost; .epub is
    // taken on a computer only, and only when no other plugin has it: asked once every plugin is loaded, as a plugin that
    // asks for a taken extension fails.
    const kept = localStore(this.app);
    // (A page turned: the book's card on a space says so at once.)
    const turned = { get: (key: string) => kept.get(key), set: (key: string, value: string) => { kept.set(key, value); if (key.startsWith(PLACE_KEY)) this.books.turned(key.slice(PLACE_KEY.length)); } };
    this.registerView(BOOK_VIEW, (leaf) => new BookView(leaf, { ...this.bookSetup, kept: turned, own: this.bookProgress }));
    // Word files (read only): the same, and .docx is taken on a phone too, where the tab is the whole screen.
    this.registerView(WORD_VIEW, (leaf) => new WordView(leaf, { kept, notice: (message) => { new Notice(message); } }));
    this.app.workspace.onLayoutReady(() => {
      try { this.registerExtensions(['docx'], WORD_VIEW); } catch { /* another plugin opens them from the file list */ }
    });
    if (!Platform.isMobile) {
      this.app.workspace.onLayoutReady(() => {
        this.bookProgress.marks.start();
        try { this.registerExtensions(['epub'], BOOK_VIEW); } catch { /* another plugin opens them from the file list */ }
      });
    }
    this.registerView(OUTLINE_VIEW, (leaf) => new OutlineView(leaf));
    // A map renamed or deleted in the vault: its open document follows (or stops saving, so the file is not made again).
    const renamed = (from: string, to: string, folder = false): void => {
      looks.renamed(from, to);
      pdfAt.renamed(from, to);
      this.pdfReads.renamed(from, to);
      recent.renamed(from, to);
      this.sharing.renamed(from, to);
      this.copies.renamed(from, to, folder);
      // The master map (or a folder holding it) renamed, by hand or by Forma: quick capture keeps finding it (FN15).
      const capture = followCapture(this.captureMap, from, to);
      if (capture !== this.captureMap) void this.keepCaptureMap(capture, this.captureMapId);
    };
    const forget = (path: string): void => {
      looks.deleted(path);
      pdfAt.deleted(path);
      this.pdfReads.deleted(path);
      recent.deleted(path);
    };
    // Moved by another program, of which the vault only says that a file went and one came (A3).
    const tabs = new MovedTabs(this.app, VIEW_TYPE);
    const moves = new OutsideMoves({
      knownId: (path) => this.stores.rootIdOf(path) ?? this.index().rootNow(path) ?? (path === this.captureMap && this.captureMapId !== '' ? this.captureMapId : null),
      readId: async (path) => (await this.index().peekOf(path))?.id ?? null,
      withId: (id) => this.withRoot(id),
      exists: (path) => this.app.vault.getFileByPath(path) !== null,
      moved: (from, to) => {
        this.stores.movedOutside(from, to);
        renamed(from, to);
        void tabs.moved(from, to);
      },
      back: (path) => { this.stores.notMoved(path); tabs.forget(path); },
      gone: (path) => { this.stores.notMoved(path); tabs.forget(path); forget(path); },
      wait: later,
      now: () => Date.now(),
    });
    this.registerEvent(this.app.vault.on('rename', (file, old) => {
      this.stores.rename(old, file.path);
      moves.renamed(old, file.path);
      renamed(old, file.path, file instanceof TFolder);
    }));
    this.registerEvent(this.app.vault.on('delete', (file) => {
      const maybeMoved = file instanceof TFile && moves.deleted(file.path);
      if (maybeMoved) tabs.left(file.path);
      // (A folder: the maps in it may have been moved with it, and take along what is kept for them.)
      else if (file instanceof TFolder) { const { path } = file; void later(MOVE_WINDOW_MS).then(() => { if (!this.app.vault.getAbstractFileByPath(path)) forget(path); }); }
      else forget(file.path);
      this.stores.deleted(file.path, maybeMoved);
      this.sharing.changed(file.path);
      this.copies.deleted(file.path, file instanceof TFolder);
      if (file instanceof TFile) this.putBack.deleted(file.path, { size: file.stat.size, mtime: file.stat.mtime });
    }));
    // Opening a space: what it shows may have been deleted while Forma was not running.
    this.registerEvent(this.app.workspace.on('file-open', (file) => {
      if (!file || !MAP_EXTENSIONS.includes(file.extension)) return;
      recent.visit({ path: file.path });
      this.app.workspace.onLayoutReady(() => void this.putBack.opened(file.path));
    }));
    // Changed outside Forma (Syncthing, another app) or by Forma itself: an open map looks at the file (FS7, FS8).
    this.registerEvent(this.app.vault.on('modify', (file) => { moves.modified(file.path); this.stores.changedOutside(file.path); this.copies.changed(file.path); this.sharing.changed(file.path); }));
    this.registerEvent(this.app.vault.on('create', (file) => { this.stores.changedOutside(file.path); if (this.app.workspace.layoutReady) moves.created(file.path); this.copies.changed(file.path); this.sharing.changed(file.path); }));
    // the note styles the views added, in the main window and in any pop-out window (src/note/css.ts)
    this.register(() => { removeNoteStyles(activeDocument); this.app.workspace.iterateAllLeaves((l) => removeNoteStyles(l.view.containerEl.ownerDocument)); });
    this.registerExtensions(MAP_EXTENSIONS, VIEW_TYPE);
    setMasterMap(() => this.captureMap);
    setLinkTitles(() => this.linkTitles);
    setDoorsIntoPage(() => this.doorsIntoPage);
    // After the vault index is ready: a link that starts Obsidian must not think the master map is missing.
    const capture = (text = '', when?: When): void => this.app.workspace.onLayoutReady(() => void quickCapture(this.app, this, text, when));
    // The tab there is one of: the one that is open, else a new one.
    const openTab = async (type: string): Promise<void> => {
      const existing = this.app.workspace.getLeavesOfType(type)[0];
      const leaf = existing ?? this.app.workspace.getLeaf('tab');
      if (!existing) await leaf.setViewState({ type, active: true });
      await this.app.workspace.revealLeaf(leaf);
    };
    const openDaywheel = (): Promise<void> => openTab(PLANNER_VIEW);
    const openTasks = (): Promise<void> => openTab(TASKS_VIEW);
    // The Forma outline lives in the right sidebar (a phone has no sidebar to put it in).
    const openOutline = async (): Promise<void> => {
      const ws = this.app.workspace;
      let leaf: WorkspaceLeaf | null = ws.getLeavesOfType(OUTLINE_VIEW)[0] ?? null;
      if (!leaf) {
        leaf = ws.getRightLeaf(false);
        if (!leaf) { new Notice('Forma: there is no right sidebar to put the outline in.'); return; }
        await leaf.setViewState({ type: OUTLINE_VIEW, active: true });
      }
      await ws.revealLeaf(leaf);
    };
    const openSwitch = (): void => {
      const ws = this.app.workspace;
      // With a side panel focused (the outline), the space is the one last used in the middle.
      const last = ws.getMostRecentLeaf(ws.rootSplit)?.view;
      quickSwitch(
        this.app, activeDocument, recent,
        this.index(),
        ws.getActiveViewOfType(XmindView) ?? (last instanceof XmindView ? last : null),
      );
    };
    // The commands are one list (src/commands.ts); this only registers them.
    const commands = formaCommands({
      activeMap: () => this.app.workspace.getActiveViewOfType(XmindView),
      newMap: () => this.newMindMap(),
      newCentreMap: () => this.newMindMap(undefined, true),
      convertMap: async (path) => { const f = this.app.vault.getFileByPath(path); if (f) await this.convertMap(f); },
      dumpClipboard: () => dumpClipboard(this.app.vault),
      copyText: (text) => navigator.clipboard.writeText(text),
      notify: (message) => { new Notice(message); },
      quickCapture: () => capture(),
      quickSwitch: openSwitch,
      putBackMissing: (path) => void this.putBack.opened(path, true),
      openDaywheel,
      openTasks,
      tryDrawing: () => openTab(DRAW_TRY_VIEW),
      rebuildSearchCopies: () => this.rebuildSearchCopies(),
      canOpenOutline: () => !Platform.isPhone,
      openOutline,
    });
    registerCommands((c) => this.addCommand(c), commands);
    this.keys.others = () => obsidianKeys(this.app, this.manifest.id);
    this.keys.use(commands);
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
      if (file instanceof TFolder) {
        menu.addItem((item) => item.setTitle(NEW_SPACE_LABEL).setIcon('file-plus').onClick(() => void this.newMindMap(file)));
        menu.addItem((item) => item.setTitle(NEW_MIND_MAP_LABEL).setIcon('git-fork').onClick(() => void this.newMindMap(file, true)));
      }
      else if (file instanceof TFile && file.extension === 'xmind') menu.addItem((item) => item.setTitle('Convert to .forma').setIcon('file-output').onClick(() => void this.convertMap(file)));
    }));

    // Notebook Navigator's menus (it can be installed or turned on after Forma started: look again now and then).
    const nav = (): void => this.navigator.check();
    this.app.workspace.onLayoutReady(nav);
    this.registerEvent(this.app.workspace.on('layout-change', nav));
    this.registerInterval(window.setInterval(nav, 10000));

    // Saved settings: one list of fields (src/prefs.ts)
    Object.assign(this, parsePrefs(await this.loadData()));
    setCategoryStyles(this.plannerCategories);
    this.keys.load(this.formaKeys);

    // The search copies follow from the moment the vault is known; the ones a sync left out of date while Obsidian was closed are made again then.
    this.app.workspace.onLayoutReady(() => {
      void this.findCaptureMap(); // moved while Obsidian was closed
      this.copies.start();
      if (this.searchCopy) this.copies.catchUp();
    });

    // Quick capture (src/obsidian/capture.ts), Day Planner (docs/architecture.md §10)
    this.addRibbonIcon('inbox', 'Forma: Quick capture', () => capture());
    this.addRibbonIcon('file-search', 'Forma: Quick switch', openSwitch); // (a phone has no key for it: its menu has this)
    // obsidian://forma-capture (optionally &text=…), for a home-screen shortcut.
    this.registerObsidianProtocolHandler('forma-capture', (p) => capture(typeof p.text === 'string' ? p.text : ''));
    this.registerView(PLANNER_VIEW, (leaf) => new PlannerView(leaf, this.daywheels, this.stores));
    this.registerView(DRAW_TRY_VIEW, (leaf) => new DrawTryView(leaf));
    this.registerView(TASKS_VIEW, (leaf) => new TasksView(leaf, this.stores, this.days, this.filters, () => this.plannerSplit, (when) => capture('', when)));
    this.registerInterval(window.setInterval(this.readCalendars, 60_000));
    this.registerEvent(this.app.workspace.on('active-leaf-change', this.readCalendars));
    this.addRibbonIcon('clock', 'Open Daywheel', () => void openDaywheel());
    this.addRibbonIcon('list-checks', 'Open Tasks', () => void openTasks());
    this.addSettingTab(this.settingsTab = new PlannerSettings(this.app, this));
  }
}
