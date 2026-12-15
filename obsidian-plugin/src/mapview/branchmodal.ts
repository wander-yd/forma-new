// The search box for picking a branch by typing (Move to…; later quick capture): Obsidian's own SuggestModal,
// which opens the keyboard on a phone. Each row shows the branch's title, with its whole path under it. What it
// lists, and in which order, is src/branchpick.ts.

import { SuggestModal } from 'obsidian';
import type { App } from 'obsidian';
import { BranchItem, rankBranches, rememberRecent } from '../branchpick';

/** Where the recent picks of map [file] are kept (per map, so other maps don't crowd them out). */
const recentKey = (file: string): string => `forma-recent-branches:${file}`;

/** Branches of map [file] picked lately on this device, newest first. */
export function recentBranches(file: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(recentKey(file)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberBranch(file: string, id: string): void {
  try {
    localStorage.setItem(recentKey(file), JSON.stringify(rememberRecent(recentBranches(file), id)));
  } catch {
    // Storage full or off: the list just doesn't learn this pick.
  }
}

export class BranchModal extends SuggestModal<BranchItem> {
  private recent: string[];

  /** [file]: the map's path, which keys its recent picks. */
  constructor(app: App, private file: string, private items: BranchItem[], private onPick: (item: BranchItem) => void, placeholder: string) {
    super(app);
    this.recent = recentBranches(file);
    this.setPlaceholder(placeholder);
  }

  getSuggestions(query: string): BranchItem[] {
    return rankBranches(this.items, query, this.recent);
  }

  renderSuggestion(item: BranchItem, el: HTMLElement): void {
    const title = el.appendChild(document.createElement('div'));
    title.textContent = item.title;
    const path = el.appendChild(document.createElement('small'));
    path.textContent = item.path;
    path.style.color = 'var(--text-muted)';
  }

  onChooseSuggestion(item: BranchItem): void {
    this.onPick(item);
    rememberBranch(this.file, item.id);
  }
}
