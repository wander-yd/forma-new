// What the outline side panel asks of the map. Part of the map screen (src/mapscreen.ts).
import type { OutlineSource } from '../outline/panel';
import { FLOATING_ID } from '../floating';
import type { ScreenParts } from './parts';

/** What the outline side panel (src/outline/panel.ts) reads of this map, and the call when the map changed. */
export class ScreenOutline {
  constructor(private readonly s: Pick<ScreenParts, 'contentEl' | 'freeFrames' | 'host' | 'links' | 'shell' | 'where'>) {}

  private readonly watchers = new Set<() => void>();

  /** The map or the selection changed: the panel is told. */
  changed(): void {
    for (const f of [...this.watchers]) f();
  }

  /** The screen goes for good. */
  stop(): void {
    this.changed();
    this.watchers.clear();
  }

  /** What the outline panel reads of this space: the Nodes, the selected one, a way to go to one, and a call after the map changed. */
  get source(): OutlineSource {
    return {
      path: () => this.s.shell.file()?.path ?? null,
      root: () => this.s.host.doc?.sheets[0].rootTopic ?? null,
      homes: () => this.s.freeFrames.homes(),
      selected: () => this.s.host.selected,
      go: (id) => {
        if (!this.s.links.goTo(id)) this.s.shell.platform.notice('Forma: cannot find that');
        this.s.contentEl.focus({ preventScroll: true }); // Alt+← goes back from here
      },
      showFloating: () => {
        this.s.where.go(FLOATING_ID);
        this.s.contentEl.focus({ preventScroll: true });
      },
      watch: (f) => { this.watchers.add(f); return () => { this.watchers.delete(f); }; },
    };
  }
}
