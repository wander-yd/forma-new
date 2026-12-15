// The search box for picking a branch by typing (Move to…; later quick capture): plain DOM inside the platform's
// dialog (core/platform.ts), which opens the keyboard on a phone. Each row shows the branch's title, with its whole path under it. What it
// lists, and in which order, is src/branchpick.ts.

import type { Dialogs } from '../core/platform';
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

/** Opens the picker for map [file]; [onPick] runs with the chosen branch. [placeholder] is the hint in the empty search box. */
export function pickBranch(dialogs: Dialogs, file: string, items: BranchItem[], onPick: (item: BranchItem) => void, placeholder: string): Promise<void> {
  const recent = recentBranches(file);
  return dialogs.open({
    build(el, close) {
      const input = el.appendChild(document.createElement('input'));
      input.type = 'text';
      input.placeholder = placeholder;
      input.style.width = '100%';
      const list = el.appendChild(document.createElement('div'));
      list.style.maxHeight = '50vh';
      list.style.overflowY = 'auto';
      const draw = (): void => {
        list.textContent = '';
        for (const item of rankBranches(items, input.value, recent)) {
          const row = list.appendChild(document.createElement('div'));
          row.style.padding = '8px 4px';
          row.style.minHeight = '44px';
          row.style.cursor = 'pointer';
          const title = row.appendChild(document.createElement('div'));
          title.textContent = item.title;
          const path = row.appendChild(document.createElement('small'));
          path.textContent = item.path;
          path.style.color = 'var(--text-muted)';
          row.addEventListener('click', () => { close(); onPick(item); rememberBranch(file, item.id); });
        }
      };
      input.addEventListener('input', draw);
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const first = rankBranches(items, input.value, recent)[0];
        if (first) { close(); onPick(first); rememberBranch(file, first.id); }
      });
      draw();
      setTimeout(() => input.focus(), 0);
    },
  });
}
