// Trial plugin: opens .xmind files in Obsidian (see src/view.ts), plus the Day Planner (src/planner/).

import { normalizePath, Notice, Plugin, TFile, TFolder } from 'obsidian';
import { MAP_EXTENSIONS, convertToForma, newForma } from './src/forma';
import { ObsidianFiles } from './src/obsidian/files';
import { CategoryStyle, setCategoryStyles } from './src/planner/colours';
import { VIEW_TYPE, XmindView } from './src/view';
import { MapStores } from './src/store/registry';
import { DeviceVersions } from './src/obsidian/versions';
import { viewsOf } from './src/core/leaves';
import { dumpClipboard } from './src/obsidian/clipboard-dump';
import { removeNoteStyles } from './src/note/css';
import { CaptureHost, quickCapture } from './src/obsidian/capture';
import { isMasterMap, masterMapPath, setMasterMap } from './src/sprint/master';
import { Split } from './src/planner/clock';
import { Mode, PlannerHost, PlannerPrefs } from './src/planner/app';
import { PLANNER_VIEW, PlannerView } from './src/obsidian/daywheel';
import { NEW_SPACE_LABEL } from './src/labels';
import { PlannerSettings, SettingsHost } from './src/planner/settings';
import { Category, EMPTY_TEMPLATE, NamedTemplate, Weekdays, Weeks, normalizeWeeks, parseTemplates } from './src/planner/model';

export default class FormaPlugin extends Plugin implements PlannerHost, SettingsHost, CaptureHost {
  /** The master map quick capture puts things in (vault path; '' = not picked yet). */
  captureMap = '';
  plannerMode: Mode = 'single';
  plannerSplit: Split = 'ampm';
  plannerRules = '';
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
  /** One document per map file, shared by every tab and window that shows it and by quick capture (docs/design/file-sync.md). */
  readonly stores = new MapStores(
    new ObsidianFiles(this.app.vault, this.app.fileManager),
    (_path, message) => { new Notice(`Forma: ${message}`, 10000); },
    // The vault's own id where Obsidian has one (two vaults can share a name), else its name.
    { versions: new DeviceVersions((this.app as unknown as { appId?: string }).appId ?? this.app.vault.getName()) },
  );

  private async store(patch: Record<string, unknown>): Promise<void> {
    await this.saveData({ ...((await this.loadData()) ?? {}), ...patch });
  }

  /** Save view settings: `patch` is copied onto the plugin and into data.json; split and rules redraw what shows them. */
  async savePlanner(patch: Partial<PlannerPrefs>): Promise<void> {
    Object.assign(this, patch);
    if ('plannerSplit' in patch) this.settingsTab?.refresh();
    await this.store(patch);
    if ('plannerSplit' in patch || 'plannerRules' in patch) this.redrawPlanners();
    if ('plannerDebug' in patch) for (const v of viewsOf(this.app.workspace.getLeavesOfType(PLANNER_VIEW), PlannerView)) v.syncDebug();
  }

  private redrawPlanners(): void {
    for (const v of viewsOf(this.app.workspace.getLeavesOfType(PLANNER_VIEW), PlannerView)) v.redraw();
  }

  /** Save templates and week plans (tidied: see normalizeWeeks); `folder` = the plan in use. */
  async savePlannerTemplates(ts: NamedTemplate[], weeks: Weeks = this.plannerWeeks, folder = this.plannerFolder): Promise<void> {
    const m = normalizeWeeks(ts, weeks, null);
    this.plannerTemplates = m.ts;
    this.plannerWeeks = m.weeks;
    this.plannerFolder = folder in m.weeks ? folder : Object.keys(m.weeks)[0];
    await this.store({ plannerTemplates: m.ts, plannerWeeks: m.weeks, plannerFolder: this.plannerFolder });
    this.redrawPlanners();
  }

  async savePlannerCategory(c: Category, style: CategoryStyle): Promise<void> {
    this.plannerCategories = { ...this.plannerCategories, [c]: style };
    setCategoryStyles(this.plannerCategories);
    await this.store({ plannerCategories: this.plannerCategories });
    this.redrawPlanners();
  }

  async saveCaptureMap(path: string): Promise<void> {
    this.captureMap = path;
    await this.store({ captureMap: path });
    this.settingsTab?.refresh();
  }

  /** Creates Untitled.forma (Untitled 1.forma, … if taken) in `folder`, or where new notes go, and opens it. */
  async newMindMap(folder?: TFolder): Promise<void> {
    const parent = folder ?? this.app.fileManager.getNewFileParent(this.app.workspace.getActiveFile()?.path ?? '');
    const base = parent.isRoot() ? '' : parent.path + '/';
    let path = normalizePath(`${base}Untitled.forma`);
    for (let i = 1; this.app.vault.getAbstractFileByPath(path); i++) path = normalizePath(`${base}Untitled ${i}.forma`);
    await new ObsidianFiles(this.app.vault).writeBytes(path, newForma());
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

  async onload(): Promise<void> {
    this.registerView(VIEW_TYPE, (leaf) => new XmindView(leaf, this.stores));
    // A map renamed or deleted in the vault: its open document follows (or stops saving, so the file is not made again).
    this.registerEvent(this.app.vault.on('rename', (file, old) => this.stores.rename(old, file.path)));
    this.registerEvent(this.app.vault.on('delete', (file) => this.stores.deleted(file.path)));
    // Changed outside Forma (Syncthing, another app) or by Forma itself: an open map looks at the file (FS7, FS8).
    this.registerEvent(this.app.vault.on('modify', (file) => this.stores.changedOutside(file.path)));
    this.registerEvent(this.app.vault.on('create', (file) => this.stores.changedOutside(file.path)));
    // the note styles the views added, in the main window and in any pop-out window (src/note/css.ts)
    this.register(() => { removeNoteStyles(activeDocument); this.app.workspace.iterateAllLeaves((l) => removeNoteStyles(l.view.containerEl.ownerDocument)); });
    this.registerExtensions(MAP_EXTENSIONS, VIEW_TYPE);
    this.addCommand({
      id: 'convert-to-forma', name: 'Convert this map to .forma',
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveViewOfType(XmindView)?.file;
        if (!file || file.extension !== 'xmind') return false;
        if (!checking) void this.convertMap(file);
        return true;
      },
    });
    setMasterMap(() => this.captureMap);
    this.addCommand({
      id: 'new-sprint', name: 'New Sprint',
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(XmindView);
        // On the master map; or while none is picked, so the notice can say where to pick it.
        if (!view?.hasFile || !(isMasterMap(view.file?.path) || masterMapPath() === '')) return false;
        if (!checking) view.askSprint(false);
        return true;
      },
    });
    this.addCommand({
      id: 'show-sprint', name: 'Show Sprint',
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(XmindView);
        // The box of the Sprint that runs, on the master map (docs/design/sprint-module.md).
        if (!view?.canShowSprint) return false;
        if (!checking) view.showSprint();
        return true;
      },
    });
    this.addCommand({ id: 'new-mind-map', name: NEW_SPACE_LABEL, callback: () => void this.newMindMap() });
    this.addCommand({
      id: 'save-clipboard-formats', name: 'Save clipboard formats to a note',
      callback: () => void dumpClipboard(this.app.vault).catch((e: Error) => new Notice(`Forma: could not read the clipboard: ${e.message}`)),
    });
    this.addCommand({
      id: 'paste-separate-notes', name: 'Paste as separate notes (split at 2+ blank lines)',
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(XmindView);
        if (!view) return false;
        if (!checking) void view.pasteSeparateNotes();
        return true;
      },
    });
    this.addCommand({
      id: 'debug-note-sizes', name: 'Debug: copy note size report',
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(XmindView);
        if (!view) return false;
        if (!checking) {
          const report = view.noteSizeReport();
          void navigator.clipboard.writeText(report).then(
            () => new Notice('Forma: note size report copied. Paste it into the chat.'),
            (e: Error) => new Notice(`Forma: could not copy the report: ${e.message}`));
        }
        return true;
      },
    });
    this.addCommand({
      id: 'move-to', name: 'Move selected to…',
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(XmindView);
        if (!view) return false;
        if (!checking) view.moveTo();
        return true;
      },
    });
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
      if (file instanceof TFolder) menu.addItem((item) => item.setTitle(NEW_SPACE_LABEL).setIcon('git-fork').onClick(() => void this.newMindMap(file)));
      else if (file instanceof TFile && file.extension === 'xmind') menu.addItem((item) => item.setTitle('Convert to .forma').setIcon('file-output').onClick(() => void this.convertMap(file)));
    }));

    // Day Planner (docs/architecture.md §10)
    const data = (await this.loadData()) ?? {};

    // Quick capture (src/obsidian/capture.ts)
    if (typeof data.captureMap === 'string') this.captureMap = data.captureMap;
    // After the vault index is ready: a link that starts Obsidian must not think the master map is missing.
    const capture = (text = ''): void => this.app.workspace.onLayoutReady(() => void quickCapture(this.app, this, text));
    this.addRibbonIcon('inbox', 'Forma: Quick capture', () => capture());
    this.addCommand({ id: 'quick-capture', name: 'Quick capture', callback: () => capture() });
    // obsidian://forma-capture (optionally &text=…), for a home-screen shortcut.
    this.registerObsidianProtocolHandler('forma-capture', (p) => capture(typeof p.text === 'string' ? p.text : ''));
    if (data.plannerMode === 'single' || data.plannerMode === 'dual') this.plannerMode = data.plannerMode;
    this.plannerNumbers = data.plannerNumbers === true;
    this.plannerDebug = data.plannerDebug === true;
    this.plannerTimeLabels = data.plannerTimeLabels === true;
    this.plannerSquare = data.plannerSquare === true;
    this.plannerQuarters = data.plannerQuarters === true;
    this.plannerActivities = data.plannerActivities !== false;
    if (data.plannerSplit === 'ampm' || data.plannerSplit === 'sunnight') this.plannerSplit = data.plannerSplit;
    this.plannerRules = typeof data.plannerRules === 'string' ? data.plannerRules : '';
    this.plannerTemplates = parseTemplates(data.plannerTemplates, data.plannerTemplate);
    const m = normalizeWeeks(this.plannerTemplates, data.plannerWeeks, data.plannerWeekdays);
    this.plannerTemplates = m.ts;
    this.plannerWeeks = m.weeks;
    this.plannerFolder = typeof data.plannerFolder === 'string' && data.plannerFolder in m.weeks ? data.plannerFolder : Object.keys(m.weeks)[0];
    if (data.plannerCategories && typeof data.plannerCategories === 'object') this.plannerCategories = data.plannerCategories;
    setCategoryStyles(this.plannerCategories);
    this.registerView(PLANNER_VIEW, (leaf) => new PlannerView(leaf, this));
    const open = async () => {
      const existing = this.app.workspace.getLeavesOfType(PLANNER_VIEW)[0];
      const leaf = existing ?? this.app.workspace.getLeaf('tab');
      if (!existing) await leaf.setViewState({ type: PLANNER_VIEW, active: true });
      await this.app.workspace.revealLeaf(leaf);
    };
    this.addRibbonIcon('clock', 'Open Daywheel', () => void open());
    this.addCommand({ id: 'open-day-planner', name: 'Open Daywheel', callback: () => void open() });
    this.addSettingTab(this.settingsTab = new PlannerSettings(this.app, this));
  }
}
