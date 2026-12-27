// The tabs of a map that another program moved: Obsidian closes them when the file goes, so they are opened again at the
// new place, as they were (their name, the branch and place they showed).

import type { App, WorkspaceLeaf } from 'obsidian';

interface Tab { leaf: WorkspaceLeaf; state: ReturnType<WorkspaceLeaf['getViewState']>; active: boolean }

const fileOf = (leaf: WorkspaceLeaf): string | null => {
  const file = (leaf.getViewState().state as { file?: unknown } | undefined)?.file;
  return typeof file === 'string' ? file : null;
};

export class MovedTabs {
  private readonly tabs = new Map<string, Tab[]>();

  constructor(private readonly app: App, private readonly type: string) {}

  /** [path] went, and may be found again: its tabs are remembered. Called before Obsidian closes them. */
  left(path: string): void {
    // (A tab not shown yet since the start is a placeholder: only its state tells its file.)
    const tabs = this.app.workspace.getLeavesOfType(this.type).filter((l) => fileOf(l) === path);
    if (tabs.length === 0) return;
    const active = this.app.workspace.getMostRecentLeaf();
    this.tabs.set(path, tabs.map((leaf) => ({ leaf, state: leaf.getViewState(), active: leaf === active })));
  }

  /** It was not moved. */
  forget(path: string): void { this.tabs.delete(path); }

  /** The file is [to] now. */
  async moved(from: string, to: string): Promise<void> {
    const tabs = this.tabs.get(from) ?? [];
    this.tabs.delete(from);
    const { workspace } = this.app;
    for (const { leaf, state, active } of tabs) {
      const open = new Set<WorkspaceLeaf>();
      workspace.iterateAllLeaves((l) => { open.add(l); });
      const next = { ...state, state: { ...(state.state ?? {}), file: to }, active };
      if (!open.has(leaf)) await workspace.getLeaf('tab').setViewState(next);
      // Still there: empty, or with the file that went. Used for something else since, it is left alone.
      else if (leaf.getViewState().type === 'empty' || fileOf(leaf) === from || fileOf(leaf) === null) await leaf.setViewState(next);
    }
  }
}
