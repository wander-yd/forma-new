// Share… (docs/design/share-link.md §9.5): opens the Share window on the space, and what the corner of a shared space
// says. Part of the map screen (src/mapscreen.ts). It sends nothing: the window and the desk behind it do (src/sharing/).
import type { ScreenParts } from './parts';

export class ScreenSharing {
  constructor(private readonly s: Pick<ScreenParts, 'contentEl' | 'display' | 'host' | 'shell' | 'sprintBoxes'>) {}

  /** The space that is followed for its mark, and the way to end it. */
  private at: { path: string; end(): void } | null = null;

  /** Can the open file be shared: a .forma file, in an app that can (a look-only screen's cannot). */
  get can(): boolean { return !!this.s.shell.sharing && !!this.s.host.doc && this.s.shell.file()?.extension === 'forma'; }

  /** Opens the Share window. What is being typed is put in the space first: it goes along. */
  open(): void {
    const file = this.s.shell.file();
    if (!this.can || !file) return;
    this.s.host.finishEditing?.(true);
    this.s.shell.sharing!.open(file.path, {
      hidden: new Set(this.s.display.on ? this.s.display.result?.hidden : undefined),
      elsewhere: this.s.sprintBoxes.fromOtherFiles(),
    }, this.s.contentEl.ownerDocument);
  }

  /** "Shared", with how much friends have not seen; '' for a space that is not shared. */
  text(): string {
    const path = this.can ? this.s.shell.file()!.path : null, { sharing } = this.s.shell;
    if (this.at?.path !== path) {
      this.at?.end();
      this.at = path === null ? null : { path, end: sharing!.follow(path) };
    }
    const mark = path === null ? null : sharing!.markOf(path);
    return !mark ? '' : mark.changes ? `Shared · ${mark.changes} ${mark.changes === 1 ? 'change' : 'changes'} not sent` : 'Shared';
  }

  /** The file is not shown any more. */
  left(): void { this.at?.end(); this.at = null; }
}
