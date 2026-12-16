// Look at one branch only, and fold or unfold a whole branch to a level (docs/design/outline-view.md, O1; XMind's "Show
// Branch Only"). The look is never written to the file: the screen keeps the chosen Node for its tab and lays out a pruned
// copy of the tree. Folds are the file's own (`branch: "folded"`). Only calculates.

import { RawTopic, attached, findTopic, isFolded } from '../xmind';

/** The Nodes from the central Node down to [id], through attached children only; null when [id] is not on a branch (a floating note, or not there). */
export function chainTo(root: RawTopic, id: string): RawTopic[] | null {
  if (root.id === id) return [root];
  for (const c of attached(root)) {
    const rest = chainTo(c, id);
    if (rest) return [root, ...rest];
  }
  return null;
}

/** Can Node [id] be looked at alone: anything on a branch except the central Node itself. */
export function canFocus(root: RawTopic, id: string): boolean {
  return id !== root.id && chainTo(root, id) !== null;
}

/**
 * The tree to lay out when only Node [id] is looked at: the central Node, the Nodes above [id] (each with only the one
 * way down), and everything under [id]. Floating notes, boards and pictures are left out. A copy: the Nodes under [id]
 * are the file's own objects, and nothing in the file changes. Folds on the chosen Node and above it are ignored (drawn open). Null when [id] cannot be looked at.
 */
export function focusView(root: RawTopic, id: string): RawTopic | null {
  const chain = chainTo(root, id);
  if (!chain || chain.length < 2) return null;
  // The Node chosen and the ones above it are drawn open whatever the file says, or the branch would show as one bare Node.
  const open = (t: RawTopic): RawTopic => {
    const { branch: _folded, ...rest } = t;
    return rest as RawTopic;
  };
  let cur = open(chain[chain.length - 1]);
  for (let i = chain.length - 2; i >= 0; i--) {
    const up = open(chain[i]);
    cur = { ...up, children: { ...up.children, attached: [cur], ...(i === 0 ? { detached: [] } : {}) } };
  }
  return cur;
}

/** Is Node [id] in sight while only [focusId]'s branch is shown: the Node, what is under it, or a Node above it on the way down. */
export function inFocus(root: RawTopic, focusId: string, id: string): boolean {
  const down = chainTo(root, focusId);
  const to = chainTo(root, id);
  return !!down && !!to && (to.some((x) => x.id === focusId) || down.some((x) => x.id === id));
}

/** The main branches: the Nodes right under the central Node. */
export function mainBranches(root: RawTopic): RawTopic[] {
  return attached(root);
}

/**
 * Fold the branch under [id] to [level] (1 = only its children show): the Nodes at that level that have children fold, the
 * ones above open, deeper ones keep their state (they are hidden anyway; opening one later shows them as they were). [id]
 * itself opens. [skip]: Nodes drawn as something of their own (a board), left as they are with what is under them. True
 * when anything changed (else no undo step).
 */
export function foldToLevel(root: RawTopic, id: string, level: number, skip: (t: RawTopic) => boolean = () => false): boolean {
  const start = findTopic(root, id);
  if (!start || attached(start).length === 0 || skip(start)) return false;
  let changed = false;
  const set = (t: RawTopic, folded: boolean): void => {
    if (isFolded(t) === folded) return;
    if (folded) t.branch = 'folded'; else delete t.branch;
    changed = true;
  };
  set(start, false);
  const walk = (t: RawTopic, depth: number): void => {
    for (const c of attached(t)) {
      if (skip(c)) continue;
      if (depth + 1 < level) { set(c, false); walk(c, depth + 1); }
      else if (depth + 1 === level && attached(c).length > 0) set(c, true);
    }
  };
  walk(start, 0);
  return changed;
}

/** Opens [id] and every Node under it. True when anything changed. */
export function unfoldAll(root: RawTopic, id: string, skip: (t: RawTopic) => boolean = () => false): boolean {
  const start = findTopic(root, id);
  if (!start || skip(start)) return false;
  let changed = false;
  const open = (t: RawTopic): void => {
    if (isFolded(t)) { delete t.branch; changed = true; }
    for (const c of attached(t)) if (!skip(c)) open(c);
  };
  open(start);
  return changed;
}

/** One tab or step of the path: the Node it goes to (null: all branches), its words, and whether it is the chosen one. */
export interface BarItem { id: string | null; label: string; active: boolean }
export interface FocusBar { tabs: BarItem[]; path: { id: string | null; label: string }[] }

/** Does the bar of main-branch tabs show: when there are branches to choose from, and always while one is chosen (the way back). */
export function barShown(root: RawTopic, focusId: string | null): boolean {
  return focusId !== null || mainBranches(root).length >= 2;
}

/**
 * The tabs (All, then each main branch; the one [focusId] is in is active) and the path to [focusId] (empty with no focus;
 * it starts at the central Node, which stands for all). [label]: a Node's title as a few words.
 */
export function focusBar(root: RawTopic, focusId: string | null, label: (title: string) => string): FocusBar {
  const chain = focusId === null ? null : chainTo(root, focusId);
  const main = chain && chain.length > 1 ? chain[1].id : null;
  const tabs: BarItem[] = [{ id: null, label: '', active: main === null }];
  for (const b of mainBranches(root)) tabs.push({ id: b.id, label: label(b.title ?? ''), active: b.id === main });
  const path = chain && chain.length > 1 ? chain.map((t, i) => ({ id: i === 0 ? null : t.id, label: label(t.title ?? '') })) : [];
  return { tabs, path };
}

/** The key the Node whose branch a tab shows alone is kept under in the tab's state (Obsidian saves that with the layout, as it does the tab's name). */
export const FOCUS_KEY = 'formaFocus';

/** The Node a saved tab state shows alone, or null (anything but a non-empty string). */
export function readFocus(state: unknown): string | null {
  if (!state || typeof state !== 'object') return null;
  const v = (state as Record<string, unknown>)[FOCUS_KEY];
  return typeof v === 'string' && v !== '' ? v : null;
}
