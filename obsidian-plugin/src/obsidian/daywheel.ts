// Obsidian's Daywheel tab: a thin wrapper that hosts the Obsidian-free Daywheel screen (src/planner/app.ts)
// and gives it Obsidian's files, Notice, icons and "tab came back to front". The time levels of the tab (the year to the
// day, src/daywheeltab.ts) read and write the Master map: what they need of Obsidian is here too. And the Tasks tab, which
// shares its day and its hours (src/taskstab.ts). And, until Draw is there, the Try drawing tab (src/drawtry.ts).

import { ItemView, Menu, Notice, Platform, WorkspaceLeaf, setIcon } from 'obsidian';
import type { App } from 'obsidian';
import { DaywheelApp, PlannerHost } from '../planner/app';
import type { SharedDays } from '../planner/shareddays';
import type { FilterStore } from '../tasks/filters';
import type { DaywheelPlatform } from '../planner/platform';
import { DaywheelTabLevels, type DaywheelTabDeps } from '../daywheeltab';
import { BRANCH_COLOURS } from '../core/colours';
import { masterMapPath } from '../sprint/master';
import { plainDialogs } from '../ui/dialogs';
import { openFirst } from '../doorsheets';
import { later, restAWhile, sharedVaultIndex } from '../vault/linkfiles';
import type { MapStores } from '../store/registry';
import type { MapStore } from '../store/mapstore';
import type { FormaIndex } from '../note/linkindex';
import type { MenuItem, MenuPoint } from '../core/platform';
import { type Split, planNow } from '../planner/clock';
import { dayOf } from '../core/days';
import { vaultNames } from '../tags';
import { TasksTab } from '../taskstab';
import { DrawTry } from '../drawtry';
import { fillMenu } from './platform';
import { ObsidianFiles } from './files';
import { obsidianLinks, obsidianVault } from './vault';
import { localStore } from './localstore';
import type { When } from '../when';
import { openAt, typedHours } from './capture';
import type { ScreenShell } from '../screen/shell';

export const PLANNER_VIEW = 'day-planner-view';
export const TASKS_VIEW = 'forma-tasks-view';
export const DRAW_TRY_VIEW = 'forma-try-drawing';

/**
 * Every Daywheel that is open, the tab's and the ones in the Forma spaces: made here, so that they share the days and
 * the settings, and all follow when a setting changes.
 */
export class Daywheels {
  private readonly open = new Map<DaywheelApp, HTMLElement>();

  /** [opened]: one was opened (it is on the page a moment later). */
  constructor(private readonly host: PlannerHost, private readonly days: SharedDays, private readonly opened: () => void = () => {}) {}

  /** Is one of them on a page that is looked at? */
  get inSight(): boolean {
    return [...this.open.values()].some((root) => root.isConnected && root.getClientRects().length > 0 && root.ownerDocument.visibilityState === 'visible');
  }

  /** Where a time typed in a title or card of a space puts its hour (TD3). */
  hours(app: App, stores: MapStores): NonNullable<ScreenShell['hours']> {
    return typedHours(app, stores, this.days, () => this.host.plannerSplit);
  }

  /** A Daywheel in [root]; [o]: what only the place it stands in knows. */
  make(root: HTMLElement, o: Pick<DaywheelPlatform, 'isActive' | 'onShow' | 'isMobile' | 'inMap' | 'levels'>): DaywheelApp {
    const app: DaywheelApp = new DaywheelApp(root, this.host, {
      days: this.days,
      notice: (message, ms) => { new Notice(message, ms); },
      icon: setIcon,
      closed: () => { this.open.delete(app); },
      ...o,
    });
    this.open.set(app, root);
    this.opened();
    return app;
  }

  /** Redraw after a setting changed (templates, colours, the Sun/Night split). */
  redraw(): void { for (const d of this.open.keys()) d.redraw(); }

  /** Settings → Debug readout turned on or off. */
  syncDebug(): void { for (const d of this.open.keys()) d.syncDebug(); }
}

/** What a tab that reads and writes maps without showing one needs of Obsidian, drawn in [root]. */
function tabDeps(app: App, stores: MapStores, root: HTMLElement) {
  const undoNotice = (message: string, undo: () => void): void => {
    const frag = document.createDocumentFragment();
    frag.appendChild(document.createElement('span')).textContent = message;
    const b = frag.appendChild(document.createElement('button'));
    b.textContent = 'Undo';
    b.className = 'forma-notice-undo';
    const n = new Notice(frag, 8000);
    b.addEventListener('click', (e) => { e.stopPropagation(); n.hide(); undo(); });
  };
  return {
    root,
    phone: Platform.isMobile,
    stores: { open: (path: string) => stores.openWhole(path), release: (store: MapStore) => stores.release(store) },
    notice: (message: string) => { new Notice(message); },
    undoNotice,
    menu: (items: MenuItem[], at: MenuPoint) => { const m = new Menu(); fillMenu(m, items); m.showAtPosition(at, root.ownerDocument); },
    dialogs: plainDialogs(root.ownerDocument),
    open: (path: string, id: string) => void openAt(app, path, id),
    link: (href: string, from: string) => {
      if (/^https?:|^mailto:/i.test(href)) window.open(href);
      else void app.workspace.openLinkText(href, from, true);
    },
    colours: BRANCH_COLOURS,
  };
}

const indexOf = (app: App): FormaIndex => sharedVaultIndex(app.vault, new ObsidianFiles(app.vault), obsidianVault(app), restAWhile);

/** What the time levels of the Daywheel tab need of Obsidian. */
function levelDeps(app: App, stores: MapStores, root: HTMLElement): DaywheelTabDeps {
  return {
    ...tabDeps(app, stores, root),
    master: () => masterMapPath(),
    exists: (path) => !!app.vault.getFileByPath(path),
    index: openFirst(indexOf(app), (path) => stores.sheetNow(path)),
    later,
    kept: localStore(app),
  };
}

export class PlannerView extends ItemView {
  private daywheel: DaywheelApp | null = null;
  private levels: DaywheelTabLevels | null = null;

  constructor(leaf: WorkspaceLeaf, private daywheels: Daywheels, private readonly stores: MapStores) {
    super(leaf);
  }

  getViewType(): string { return PLANNER_VIEW; }
  getDisplayText(): string { return 'Daywheel'; }
  getIcon(): string { return 'clock'; }

  /** The master map is another file now (no event of the vault says so). */
  masterMoved(): void { void this.levels?.refresh(); }

  async onOpen(): Promise<void> {
    const shown = new Set<() => void>();
    const show = () => { shown.forEach((f) => f()); void this.levels?.refresh(); };
    // back to this tab, or Obsidian back in front with this tab showing (a day file may have synced in meanwhile)
    this.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => { if (leaf === this.leaf) show(); }));
    this.registerDomEvent(activeDocument, 'visibilitychange', () => { if (activeDocument.visibilityState === 'visible' && this.containerEl.isShown()) show(); });
    const levels: DaywheelTabLevels = new DaywheelTabLevels(levelDeps(this.app, this.stores, this.contentEl), () => daywheel);
    const daywheel: DaywheelApp = this.daywheels.make(this.contentEl, {
      isMobile: Platform.isMobile,
      // (On a year to a week the day is out of sight: Ctrl+Z is not for it then.)
      isActive: () => this.app.workspace.getActiveViewOfType(PlannerView) === this && !levels.away,
      onShow: (f) => { shown.add(f); return () => { shown.delete(f); }; },
      levels: levels.levels,
    });
    this.levels = levels;
    this.daywheel = daywheel;
    // A file behind a door may have changed (the Master map's own changes come from its document).
    const changed = (): void => void this.levels?.refresh();
    this.registerEvent(this.app.vault.on('modify', changed));
    this.registerEvent(this.app.vault.on('create', changed));
    this.registerEvent(this.app.vault.on('delete', changed));
    this.registerEvent(this.app.vault.on('rename', changed));
    const opened = daywheel.open();
    void levels.start();
    await opened;
  }

  async onClose(): Promise<void> {
    this.levels?.close();
    this.levels = null;
    this.daywheel?.close();
    this.daywheel = null;
  }
}

/** The Tasks tab: the tasks of every Forma file (docs/design/todoist-style.md, TD4). */
export class TasksView extends ItemView {
  private tab: TasksTab | null = null;

  /** [split]: the Daywheel's (with ☀ / ☾ its day begins at 06:00); [capture]: opens quick capture. */
  constructor(leaf: WorkspaceLeaf, private readonly stores: MapStores, private readonly days: SharedDays, private readonly filters: FilterStore, private readonly split: () => Split, private readonly capture: (when?: When) => void) {
    super(leaf);
  }

  getViewType(): string { return TASKS_VIEW; }
  getDisplayText(): string { return 'Tasks'; }
  getIcon(): string { return 'list-checks'; }

  /** The tab for the window it is in now: its presses, styles and dialogs are of that window. */
  private make(): void {
    const { app, stores } = this, index = indexOf(app);
    this.tab?.close();
    this.contentEl.empty();
    this.tab = new TasksTab({
      ...tabDeps(app, stores, this.contentEl),
      index,
      days: this.days,
      filters: this.filters,
      now: () => ({ today: dayOf(planNow(this.split(), new Date()).day), start: this.split() === 'sunnight' ? 6 : 0 }),
      tags: () => {
        const vault = vaultNames(obsidianLinks(app, () => null).tags());
        return index.searchEntries().then((files) => [...files.flatMap((f) => f.entries.flatMap((e) => e.tags)), ...vault], () => vault);
      },
      capture: this.capture,
      kept: localStore(app),
    });
  }

  async onOpen(): Promise<void> {
    const { app } = this;
    this.make();
    // Moved to a window of its own, or back.
    this.register(this.contentEl.onWindowMigrated(() => { this.make(); void this.tab?.shown(); }));
    // Out of sight it reads nothing (a map typed in would be read at every save); once back it reads what changed.
    let inSight = true;
    const look = (): void => {
      const now = this.containerEl.isShown();
      if (now && !inSight) void this.tab?.shown();
      if (!now && inSight) this.tab?.left();
      inSight = now;
    };
    this.registerEvent(app.workspace.on('active-leaf-change', look));
    this.registerEvent(app.workspace.on('layout-change', look));
    this.registerDomEvent(activeDocument, 'visibilitychange', () => { if (activeDocument.visibilityState === 'visible' && this.containerEl.isShown()) void this.tab?.shown(); });
    const changed = (): void => { if (this.containerEl.isShown()) this.tab?.changed(); };
    this.registerEvent(app.vault.on('modify', changed));
    this.registerEvent(app.vault.on('create', changed));
    this.registerEvent(app.vault.on('delete', changed));
    this.registerEvent(app.vault.on('rename', changed));
    this.registerInterval(window.setInterval(() => this.tab?.look(), 30000));
    // (Obsidian opens the tabs it had before it knows its files.)
    app.workspace.onLayoutReady(() => void this.tab?.shown());
  }

  async onClose(): Promise<void> {
    this.tab?.close();
    this.tab = null;
  }
}

/** The sheet to feel the pen's delay on (docs/design/drawing.md, D1). */
export class DrawTryView extends ItemView {
  private page: DrawTry | null = null;

  getViewType(): string { return DRAW_TRY_VIEW; }
  getDisplayText(): string { return 'Try drawing'; }
  getIcon(): string { return 'pencil'; }

  /** The page for the window it is in now: its canvases and presses are of that window. */
  private make(): void {
    this.page?.close();
    this.page = new DrawTry({
      root: this.contentEl,
      phone: Platform.isMobile,
      // (The clipboard of the window the tab is in: another one's refuses.)
      copyText: (text) => (this.contentEl.ownerDocument.defaultView ?? window).navigator.clipboard.writeText(text),
      notice: (message) => { new Notice(message); },
      done: () => this.leaf.detach(),
    });
  }

  async onOpen(): Promise<void> {
    this.make();
    this.register(this.contentEl.onWindowMigrated(() => this.make()));
    const shown = (): void => { if (this.containerEl.isShown()) this.page?.shown(); };
    this.registerEvent(this.app.workspace.on('active-leaf-change', shown));
    this.registerEvent(this.app.workspace.on('layout-change', shown));
  }

  async onClose(): Promise<void> {
    this.page?.close();
    this.page = null;
  }
}
