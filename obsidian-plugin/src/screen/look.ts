// Hide Done and the Display filters (docs/design/top-bar-display.md, HD1): the options on in this tab, where they are kept, and
// what stays in sight. Part of the map screen (src/mapscreen.ts).
import { FLOATING_ID } from '../floating';
import { LookMemory } from '../space/lookmemory';
import { type LookOptions, lookOn } from '../space/hide';
import type { ScreenParts } from './parts';

/** Hide Done and the Display filters of this tab: set, kept for the file and with the tab, and what they hide. */
export class ScreenLook {
  constructor(private readonly s: Pick<ScreenParts, 'display' | 'host' | 'kept' | 'render' | 'shell' | 'where'>) {}

  /** The Display options each file was last given, on this device (space/lookmemory.ts). */
  private readonly kept = new LookMemory(this.s.kept);

  /** The options this tab's saved state gives the file it is about to load: they go before the file's kept ones. */
  private tabLook: LookOptions | null = null;

  /** What Hide Done and the filters of this tab have on. */
  get options(): LookOptions { return this.tabLook ?? this.s.display.options; }

  /** Sets Hide Done and the filters of this tab (the Display panel, the command), and keeps them for the file; the map is drawn again. */
  set(o: LookOptions): void {
    if (!this.s.display.set(o)) return;
    const path = this.s.shell.file()?.path;
    if (path !== undefined) this.kept.set(path, this.s.display.options);
    this.s.shell.tab?.lookChanged?.(this.s.display.options);
    if (this.s.host.doc) this.s.render();
  }

  /**
   * The options to keep in the tab's saved state; null to keep none. A tab with nothing on says so only when the file has
   * options kept (another tab of it turned them on), else it would take those on its next load.
   */
  saved(): LookOptions | null {
    if (this.tabLook) return this.tabLook;
    const o = this.s.display.options, path = this.s.shell.file()?.path;
    return lookOn(o) || (path !== undefined && lookOn(this.kept.get(path))) ? o : null;
  }

  /** The tab was saved with these options: they are on again. [now]: the file is already shown (else its load sets them). */
  restore(o: LookOptions, now: boolean): void {
    this.tabLook = now ? null : o;
    if (now && this.s.display.set(o) && this.s.host.doc) this.s.render();
  }

  /** File [path] is about to be shown: the options the tab's saved state gave it, else the ones kept for the file. */
  startFile(path: string): void {
    this.s.display.forget();
    this.s.display.set(this.tabLook ?? this.kept.get(path));
    this.tabLook = null;
  }

  /** The command "Hide Done": on or off; says how many it hid. */
  toggleHideDone(): void {
    const on = !this.s.display.options.hideDone;
    this.set({ ...this.s.display.options, hideDone: on });
    const n = this.s.display.result?.hidden.size ?? 0;
    this.s.shell.platform.notice(on ? `Hide Done: ${n} hidden` : 'Hide Done off');
  }

  /** How many Nodes Hide Done and the filters hide now (the corner's "N hidden"); 0 with nothing on. */
  get hiddenCount(): number { return lookOn(this.s.display.options) ? this.s.display.result?.hidden.size ?? 0 : 0; }

  /** The "✓ N" under Node [id] was clicked: what is hidden right there shows (until the options change). */
  showHidden(id: string): void {
    if (this.s.display.open(id) && this.s.host.doc) this.s.render();
  }

  /** What stays in sight whatever Hide Done and the filters say: the selection (rule 8) and the branch looked at alone. */
  keptInSight(): string[] {
    const focus = this.s.where.id;
    return focus === null || focus === FLOATING_ID ? this.s.host.selectedIds : [...this.s.host.selectedIds, focus];
  }
}
