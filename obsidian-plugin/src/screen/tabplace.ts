// Where the tab is looking (space/viewmemory.ts) and the main branch in its title (space/tabname.ts). Part of the map screen
// (src/mapscreen.ts).
import { plainTitle } from '../note/words';
import type { Pan } from '../space/viewport';
import { ViewMemory, type TabView } from '../space/viewmemory';
import { TAB_NAME_MAX, branchInView, branchLabel, cleanTabName } from '../space/tabname';
import { askTabName } from '../ui/nametab';
import type { ScreenParts } from './parts';

/** Where this tab looks: kept for its file on this device and in the tab's state, and the branch in view for the tab's title. */
export class ScreenPlace {
  constructor(private readonly s: Pick<ScreenParts, 'boxes' | 'contentEl' | 'dialogs' | 'host' | 'kept' | 'mapSpace' | 'shell' | 'viewport' | 'where'>) {}

  /** Where each file was last seen on screen, on this device (space/viewmemory.ts). */
  private readonly seen = new ViewMemory(this.s.kept);

  /** Where this tab's saved state says it looked, until its file is drawn there; and where it looked when its file closed. */
  private tabPan: TabView | null = null;

  private leftView: TabView | null = null;

  /** The file whose position is kept as the view moves: the one shown, once it has loaded. */
  path: string | null = null;

  private timer = 0;
  private branch: string | null = null;
  private branchTimer = 0;

  /** The window this screen is in (a pop-out window has its own timers). */
  private get win(): Window { return this.s.contentEl.ownerDocument.defaultView ?? window; }

  /** The view moved (or was drawn): the place the tab's state gave is used up once the map is there, the title and the kept place follow. */
  moved(): void {
    if (this.tabPan && this.tabPan.path === this.path && this.s.viewport.fitted) this.tabPan = null; // used
    this.readBranchSoon();
    this.keepSoon();
  }

  /** Where the file shown opens: this tab's own place first, else where the file was last seen; null when nothing is known (it is fitted). */
  remembered(): Pan | null {
    return this.tabPan && this.tabPan.path === this.path ? this.tabPan : this.s.where.id !== null || this.path === null ? null : this.s.where.back ?? this.seen.get(this.path);
  }

  /** The file is not shown any more: where it was looked at is kept, and the tab's title loses its branch. */
  leftFile(): void {
    this.keep();
    this.leftView = this.view();
    this.path = null;
    this.stopBranch();
    this.branchTimer = 0;
    if (this.branch !== null) { this.branch = null; this.s.shell.tab?.changed(); }
  }

  /** The branch is not read any more in a moment. */
  stopBranch(): void {
    if (this.branchTimer) this.win.clearTimeout(this.branchTimer);
  }

  /** Keeps where the view is for the file shown, if the user put it there (a fit of the whole map is not kept: the next open fits again). */
  keep(): void {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = 0;
    if (this.path !== null && this.s.where.id === null && this.s.host.doc && this.s.viewport.fitted && this.s.viewport.touched) this.seen.set(this.path, this.s.viewport.pan);
  }

  /** A moving view is kept at most twice a second, and for good when the file or the screen closes. */
  private keepSoon(): void {
    if (this.timer || !this.s.viewport.touched) return;
    this.timer = window.setTimeout(() => { this.keep(); this.s.shell.tab?.moved?.(); }, 500);
  }

  /** Where the tab's state says it looked, before its file is shown. */
  restore(view: TabView): void { this.tabPan = view; }

  /** Where the tab looks, to keep in its state; null when it has shown nothing and was told nothing. */
  view(): TabView | null {
    // (The path the file has now: it may have been renamed since it was loaded.)
    if (this.path !== null && this.s.viewport.fitted) return { path: this.s.shell.file()?.path ?? this.path, ...this.s.viewport.pan };
    const kept = this.tabPan ?? this.leftView;
    return kept && kept.path === this.s.shell.file()?.path ? kept : null;
  }

  /** The main branch this screen is looking at, as a few words for the tab's title (space/tabname.ts); null when none. */
  get branchInView(): string | null { return this.branch; }

  /** Reads the branch in view now, and tells the tab when it is not the one it shows. */
  readBranch(): void {
    if (this.branchTimer) this.win.clearTimeout(this.branchTimer);
    this.branchTimer = 0;
    const size = this.s.mapSpace();
    const b = this.s.host.doc && size.w > 0 && size.h > 0 ? branchInView(this.s.boxes, this.s.viewport.visible(size)) : null;
    const label = this.s.where.tabWord(b ? branchLabel(plainTitle(b.title)) || null : null);
    if (label === this.branch) return;
    this.branch = label;
    this.s.shell.tab?.changed();
  }

  /** The tab's title follows the view only after it has stopped moving: a drag or a wheel never makes the title jump. */
  readBranchSoon(): void {
    if (!this.s.shell.tab) return;
    if (this.branchTimer) this.win.clearTimeout(this.branchTimer);
    this.branchTimer = this.win.setTimeout(() => this.readBranch(), 400);
  }

  /** The command "Name this tab…": asks for a name that stays with this tab; empty goes back to the automatic one. */
  nameTab(): void {
    const tab = this.s.shell.tab;
    if (!tab) return;
    askTabName(this.s.dialogs, tab.name(), TAB_NAME_MAX, (typed) => tab.rename(cleanTabName(typed)));
  }
}
