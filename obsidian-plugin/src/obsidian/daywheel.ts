// Obsidian's Daywheel tab: a thin wrapper that hosts the Obsidian-free Daywheel screen (src/planner/app.ts)
// and gives it Obsidian's files, Notice, icons and "tab came back to front".

import { ItemView, Notice, Platform, WorkspaceLeaf, setIcon } from 'obsidian';
import { DaywheelApp, PlannerHost } from '../planner/app';
import type { SharedDays } from '../planner/shareddays';

export const PLANNER_VIEW = 'day-planner-view';

export class PlannerView extends ItemView {
  private daywheel: DaywheelApp | null = null;

  constructor(leaf: WorkspaceLeaf, private host: PlannerHost, private days: SharedDays) {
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
    this.daywheel = new DaywheelApp(this.contentEl, this.host, {
      days: this.days,
      notice: (message, ms) => { new Notice(message, ms); },
      icon: setIcon,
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

  /** Redraw after the template changed in settings. */
  redraw(): void { this.daywheel?.redraw(); }

  /** Settings → Debug readout turned on or off. */
  syncDebug(): void { this.daywheel?.syncDebug(); }
}
