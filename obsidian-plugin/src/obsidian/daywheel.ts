// Obsidian's Daywheel tab: a thin wrapper that hosts the Obsidian-free Daywheel screen (src/planner/app.ts)
// and gives it Obsidian's files, Notice, icons and "tab came back to front". The time levels of the tab (the year to the
// day, src/daywheeltab.ts) read and write the Master map: what they need of Obsidian is here too.

import { ItemView, Menu, Notice, Platform, WorkspaceLeaf, setIcon } from 'obsidian';
import type { App } from 'obsidian';
import { DaywheelApp, PlannerHost } from '../planner/app';
import type { SharedDays } from '../planner/shareddays';
import type { DaywheelPlatform } from '../planner/platform';
import { DaywheelTabLevels, type DaywheelTabDeps } from '../daywheeltab';
import { BRANCH_COLOURS } from '../core/colours';
import { masterMapPath } from '../sprint/master';
import { plainDialogs } from '../ui/dialogs';
import { openFirst } from '../doorsheets';
import { later, restAWhile, sharedVaultIndex } from '../vault/linkfiles';
import type { MapStores } from '../store/registry';
import { fillMenu } from './platform';
import { ObsidianFiles } from './files';
import { obsidianVault } from './vault';
import { localStore } from './localstore';
import { openAt, typedHours } from './capture';
import type { ScreenShell } from '../screen/shell';

export const PLANNER_VIEW = 'day-planner-view';

/**
 * Every Daywheel that is open, the tab's and the ones in the Forma spaces: made here, so that they share the days and
 * the settings, and all follow when a setting changes.
 */
export class Daywheels {
  private readonly open = new Set<DaywheelApp>();

  constructor(private readonly host: PlannerHost, private readonly days: SharedDays) {}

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
    this.open.add(app);
    return app;
  }

  /** Redraw after a setting changed (templates, colours, the Sun/Night split). */
  redraw(): void { for (const d of this.open) d.redraw(); }

  /** Settings → Debug readout turned on or off. */
  syncDebug(): void { for (const d of this.open) d.syncDebug(); }
}

/** What the tab's time levels need of Obsidian, drawn in [root]. */
function tabDeps(app: App, stores: MapStores, root: HTMLElement): DaywheelTabDeps {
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
    master: () => masterMapPath(),
    exists: (path) => !!app.vault.getFileByPath(path),
    stores: { open: (path) => stores.openWhole(path), release: (store) => stores.release(store) },
    index: openFirst(sharedVaultIndex(app.vault, new ObsidianFiles(app.vault), obsidianVault(app), restAWhile), (path) => stores.sheetNow(path)),
    later,
    notice: (message) => { new Notice(message); },
    undoNotice,
    menu: (items, at) => { const m = new Menu(); fillMenu(m, items); m.showAtPosition(at, root.ownerDocument); },
    dialogs: plainDialogs(root.ownerDocument),
    open: (path, id) => void openAt(app, path, id),
    link: (href, from) => {
      if (/^https?:|^mailto:/i.test(href)) window.open(href);
      else void app.workspace.openLinkText(href, from, true);
    },
    kept: localStore(app),
    colours: BRANCH_COLOURS,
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

  async onOpen(): Promise<void> {
    const shown = new Set<() => void>();
    const show = () => { shown.forEach((f) => f()); void this.levels?.refresh(); };
    // back to this tab, or Obsidian back in front with this tab showing (a day file may have synced in meanwhile)
    this.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => { if (leaf === this.leaf) show(); }));
    this.registerDomEvent(activeDocument, 'visibilitychange', () => { if (activeDocument.visibilityState === 'visible' && this.containerEl.isShown()) show(); });
    const levels: DaywheelTabLevels = new DaywheelTabLevels(tabDeps(this.app, this.stores, this.contentEl), () => daywheel);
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
