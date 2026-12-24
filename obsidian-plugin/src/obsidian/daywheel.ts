// Obsidian's Daywheel tab: a thin wrapper that hosts the Obsidian-free Daywheel screen (src/planner/app.ts)
// and gives it Obsidian's files, Notice, icons and "tab came back to front".

import { ItemView, Notice, Platform, WorkspaceLeaf, setIcon } from 'obsidian';
import { DaywheelApp, PlannerHost } from '../planner/app';
import type { SharedDays } from '../planner/shareddays';
import type { DaywheelPlatform } from '../planner/platform';

export const PLANNER_VIEW = 'day-planner-view';

/**
 * Every Daywheel that is open, the tab's and the ones in the Forma spaces: made here, so that they share the days and
 * the settings, and all follow when a setting changes.
 */
export class Daywheels {
  private readonly open = new Set<DaywheelApp>();

  constructor(private readonly host: PlannerHost, private readonly days: SharedDays) {}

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

export class PlannerView extends ItemView {
  private daywheel: DaywheelApp | null = null;

  constructor(leaf: WorkspaceLeaf, private daywheels: Daywheels) {
    super(leaf);
  }

  getViewType(): string { return PLANNER_VIEW; }
  getDisplayText(): string { return 'Daywheel'; }
  getIcon(): string { return 'clock'; }

  async onOpen(): Promise<void> {
    const shown = new Set<() => void>();
    const show = () => shown.forEach((f) => f());
    // back to this tab, or Obsidian back in front with this tab showing (a day file may have synced in meanwhile)
    this.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => { if (leaf === this.leaf) show(); }));
    this.registerDomEvent(activeDocument, 'visibilitychange', () => { if (activeDocument.visibilityState === 'visible' && this.containerEl.isShown()) show(); });
    this.daywheel = this.daywheels.make(this.contentEl, {
      isMobile: Platform.isMobile,
      isActive: () => this.app.workspace.getActiveViewOfType(PlannerView) === this,
      onShow: (f) => { shown.add(f); return () => { shown.delete(f); }; },
    });
    await this.daywheel.open();
  }

  async onClose(): Promise<void> {
    this.daywheel?.close();
    this.daywheel = null;
  }
}
