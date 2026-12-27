// The tabs of a map that another program moved: Obsidian closes them when the file goes, so they are opened again at the
// new place, as they were (their name, the branch and place they showed).

import type { App, WorkspaceLeaf } from 'obsidian';
import { TAB_VIEW_KEY, readTabView } from '../space/viewmemory';

/** A file found this soon was moved in one go: its tab is in front again if it was. Later, he may be typing elsewhere. */
const AT_ONCE_MS = 3000;

interface Tab { leaf: WorkspaceLeaf; state: ReturnType<WorkspaceLeaf['getViewState']>; active: boolean; at: number }

const fileOf = (leaf: WorkspaceLeaf): string | null => {
  const file = (leaf.getViewState().state as { file?: unknown } | undefined)?.file;
  return typeof file === 'string' ? file : null;
};

export class MovedTabs {
  private readonly tabs = new Map<string, Tab[]>();

  constructor(private readonly app: App, private readonly type: string, private readonly now: () => number = () => Date.now()) {}

  /** [path] went, and may be found again: its tabs are remembered. Called before Obsidian closes them. */
  left(path: string): void {
    // (A tab not shown yet since the start is a placeholder: only its state tells its file.)
    const tabs = this.app.workspace.getLeavesOfType(this.type).filter((l) => fileOf(l) === path);
    if (tabs.length === 0) return;
    const active = this.app.workspace.getMostRecentLeaf();
    this.tabs.set(path, tabs.map((leaf) => ({ leaf, state: leaf.getViewState(), active: leaf === active, at: this.now() })));
  }

  /** It was not moved. */
  forget(path: string): void { this.tabs.delete(path); }

  /** The file is [to] now. */
  async moved(from: string, to: string): Promise<void> {
    const tabs = this.tabs.get(from) ?? [];
    this.tabs.delete(from);
    const { workspace } = this.app;
    for (const { leaf, state, active, at } of tabs) {
      const open = new Set<WorkspaceLeaf>();
      workspace.iterateAllLeaves((l) => { open.add(l); });
      const view = readTabView(state.state); // where it looked, which counts only for the file it names
      const next = { ...state, state: { ...(state.state ?? {}), file: to, ...(view?.path === from ? { [TAB_VIEW_KEY]: { ...view, path: to } } : {}) }, active: active && this.now() - at < AT_ONCE_MS };
      const type = leaf.getViewState().type;
      if (!open.has(leaf)) await workspace.getLeaf('tab').setViewState(next);
      // Still there: empty, or with the file that went. Used for something else since, it is left alone.
      else if (type === 'empty' || (type === this.type && (fileOf(leaf) ?? from) === from)) await leaf.setViewState(next);
    }
  }
}
