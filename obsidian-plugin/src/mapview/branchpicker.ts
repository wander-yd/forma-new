// The search box for picking a branch by typing (Move to…; later quick capture): a plain-page search box (ui/picker.ts),
// which opens the keyboard on a phone. Each row shows the branch's title, with its whole path under it. What it
// lists, and in which order, is src/branchpick.ts.

import { openPicker } from '../ui/picker';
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

/** Opens the search box in [doc] (the page of the map it belongs to); picking a row calls [onPick] and remembers it. */
export function openBranchPicker(doc: Document, file: string, items: BranchItem[], onPick: (item: BranchItem) => void, placeholder: string): void {
  const recent = recentBranches(file);
  openPicker<BranchItem>(doc, {
    placeholder,
    suggest: (query) => rankBranches(items, query, recent),
    render(item, el) {
      const title = el.appendChild(doc.createElement('div'));
      title.textContent = item.title;
      const path = el.appendChild(doc.createElement('small'));
      path.textContent = item.path;
      path.style.color = 'var(--text-muted)';
    },
    onPick(item) {
      onPick(item);
      rememberBranch(file, item.id);
    },
  });
}
