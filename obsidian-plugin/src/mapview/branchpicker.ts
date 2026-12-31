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

/**
 * Opens the picker for map [file]; [onPick] runs with the chosen branch. [placeholder] is the hint in the empty search
 * box. [top]: the id that stays above what was picked lately.
 */
export function pickBranch(dialogs: Dialogs, file: string, items: BranchItem[], onPick: (item: BranchItem) => void, placeholder: string, top?: string): Promise<void> {
  const recent = [...(top === undefined ? [] : [top]), ...recentBranches(file)];
  return dialogs.open({
    build(el, close) {
      const input = el.appendChild(el.ownerDocument.createElement('input'));
      input.type = 'text';
      input.placeholder = placeholder;
      input.style.width = '100%';
      const list = el.appendChild(el.ownerDocument.createElement('div'));
      list.style.maxHeight = '50vh';
      list.style.overflowY = 'auto';
      let shown: BranchItem[] = [];
      let at = 0;
      const choose = (item: BranchItem | undefined): void => { if (item) { close(); onPick(item); rememberBranch(file, item.id); } };
      const draw = (): void => {
        list.textContent = '';
        shown = rankBranches(items, input.value, recent);
        at = Math.min(at, Math.max(0, shown.length - 1));
        shown.forEach((item, i) => {
          const row = list.appendChild(el.ownerDocument.createElement('div'));
          row.style.padding = '8px 4px';
          row.style.minHeight = '44px';
          row.style.cursor = 'pointer';
          if (i === at) row.style.background = 'var(--forma-background-modifier-hover)';
          const title = row.appendChild(el.ownerDocument.createElement('div'));
          title.textContent = item.title;
          const path = row.appendChild(el.ownerDocument.createElement('small'));
          path.textContent = item.path;
          path.style.color = 'var(--forma-text-muted)';
          row.addEventListener('click', () => choose(item));
        });
      };
      input.addEventListener('input', () => { at = 0; draw(); });
      input.addEventListener('keydown', (e) => {
        if (e.isComposing || e.keyCode === 229) return; // an IME confirming its text is not a pick
        if (e.key === 'Enter') choose(shown[at]);
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          at = Math.max(0, Math.min(shown.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
          draw();
        }
      });
      draw();
      el.ownerDocument.defaultView?.setTimeout(() => input.focus(), 0);
    },
  });
}
