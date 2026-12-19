// Look at one branch only, and fold or unfold a whole branch to a level (docs/design/outline-view.md, O1; XMind's "Show
// Branch Only"). The look is never written to the file: the screen keeps the chosen Node for its tab and lays out a pruned
// copy of the tree. Folds are the file's own (`branch: "folded"`). Only calculates.

import { RawTopic, attached, detachedOf, findTopic, isFolded } from '../xmind';
import { isPage } from '../page';
import { tabAreas } from '../areas';
import { soleCentre } from '../mapcentre';

/** The Nodes from the central Node down to [id], through attached children only; null when [id] is not on a branch (a floating note, or not there). */
export function chainTo(root: RawTopic, id: string): RawTopic[] | null {
  if (root.id === id) return [root];
  for (const c of attached(root)) {
    const rest = chainTo(c, id);
    if (rest) return [root, ...rest];
  }
  return null;
}

/**
 * The look at all the floating objects together (notes, boards, pictures, floating Nodes), kept as the Node id of a tab's
 * state. It is no Node's id (a Node id never starts with a slash), so nothing else can be mistaken for it.
 */
export const FLOATING_FOCUS = '/floating';

/** The one word for all the floating objects together: the last tab of the bar, and the branch word in a tab's title. */
export const FLOATING_LABEL = 'Floating';

/** The Nodes from a floating Node (the top of a detached tree) down to [id], through attached children only; null when [id] is not in a floating tree. The central Node is not in it. */
export function floatChain(root: RawTopic, id: string): RawTopic[] | null {
  for (const f of detachedOf(root)) {
    const c = chainTo(f, id);
    if (c) return c;
  }
  return null;
}

/** Can Node [id] be looked at alone: anything on a branch or in a floating tree except the central Node itself; or all the floating objects together, when there are any. */
export function canFocus(root: RawTopic, id: string): boolean {
  // A page has no Floating look: everything on it is floating (docs/design/page-space.md section 3, row 11).
  if (id === FLOATING_FOCUS) return !isPage(root) && detachedOf(root).length > 0;
  return id !== root.id && (chainTo(root, id) !== null || floatChain(root, id) !== null);
}

/**
 * Does the menu (and Ctrl+;) offer looking at Node [t] alone. A Node with children, as always; and a floating Node itself
 * (a note, a picture, a lone Node) even with none, since for it that is the way to see it with nothing else around.
 */
export function canFocusHere(root: RawTopic, t: RawTopic): boolean {
  if (!canFocus(root, t.id)) return false;
  return attached(t).length > 0 || detachedOf(root).some((f) => f.id === t.id);
}

/** The floating objects (top Nodes) to draw besides what the look shows: the ones made after the choice, [keep], so that making one is not made out of sight. */
function keptFloating(root: RawTopic, keep: ReadonlySet<string> | undefined, not?: string): RawTopic[] {
  return keep ? detachedOf(root).filter((f) => keep.has(f.id) && f.id !== not) : [];
}

/**
 * The tree to lay out when only Node [id] is looked at: the central Node, the Nodes above [id] (each with only the one
 * way down), and everything under [id]. For a Node in a floating tree: the central Node alone, and that floating Node's
 * way down to [id] (it stays where the file put it). For FLOATING_FOCUS: the central Node alone and every floating object.
 * Other floating notes, boards and pictures are left out, except those named in [keep] (made after the choice). A copy:
 * the Nodes under [id] are the file's own objects, and nothing in the file changes. Folds on the chosen Node and above it
 * are ignored (drawn open). Null when [id] cannot be looked at.
 */
export function focusView(root: RawTopic, id: string, keep?: ReadonlySet<string>): RawTopic | null {
  // The Node chosen and the ones above it are drawn open whatever the file says, or the branch would show as one bare Node.
  const open = (t: RawTopic): RawTopic => {
    const { branch: _folded, ...rest } = t;
    return rest as RawTopic;
  };
  if (id === FLOATING_FOCUS) {
    const all = detachedOf(root);
    return all.length === 0 ? null : { ...open(root), children: { ...root.children, attached: [], detached: all } };
  }
  const chain = chainTo(root, id);
  if (!chain) {
    const up = floatChain(root, id);
    if (!up) return null;
    let cur = open(up[up.length - 1]);
    for (let i = up.length - 2; i >= 0; i--) {
      const above = open(up[i]);
      cur = { ...above, children: { ...above.children, attached: [cur], detached: [] } };
    }
    return { ...open(root), children: { ...root.children, attached: [], detached: [cur, ...keptFloating(root, keep, up[0].id)] } };
  }
  if (chain.length < 2) return null;
  let cur = open(chain[chain.length - 1]);
  for (let i = chain.length - 2; i >= 0; i--) {
    const up = open(chain[i]);
    cur = { ...up, children: { ...up.children, attached: [cur], ...(i === 0 ? { detached: keptFloating(root, keep) } : {}) } };
  }
  return cur;
}

/**
 * Is Node [id] in sight while only [focusId] is shown: the Node, what is under it, a Node above it on the way down, and the
 * central Node (always drawn). A floating object named in [keep] (made after the choice) is in sight with what is under it.
 */
export function inFocus(root: RawTopic, focusId: string, id: string, keep?: ReadonlySet<string>): boolean {
  const top = floatChain(root, id)?.[0];
  if (focusId === FLOATING_FOCUS) return id === root.id || !!top;
  const down = chainTo(root, focusId) ?? floatChain(root, focusId);
  if (!down) return false;
  if (id === root.id) return true;
  if (top && keep?.has(top.id)) return true;
  const to = chainTo(root, id) ?? floatChain(root, id);
  return !!to && (to.some((x) => x.id === focusId) || down.some((x) => x.id === id));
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

/** One tab: the Node it goes to (null: all branches), its words, and whether it is the chosen one. */
export interface BarItem { id: string | null; label: string; active: boolean }
/** The row of tabs. The path under it is src/space/pathbar.ts (docs/design/path-bar.md). */
export interface FocusBar {
  tabs: BarItem[];
}

/** Does the bar of tabs show: when there is something to choose between (two or more main branches, or any floating object, which gets the Floating tab), and always while a look is chosen (the way back). */
export function barShown(root: RawTopic, focusId: string | null): boolean {
  // A page: its Nodes with branches are the tabs, so there is something to choose between from two of them.
  if (isPage(root)) return focusId !== null || tabAreas(root).length >= 2;
  return focusId !== null || mainBranches(root).length >= 2 || detachedOf(root).length > 0;
}

/**
 * The tabs (All, then each main branch, then Floating when the space has floating objects; the one [focusId] is in is
 * active). [label]: a Node's title as a few words. One floating Node looked at alone (F1) turns no tab on: Floating is
 * all of them together.
 */
export function focusBar(root: RawTopic, focusId: string | null, label: (title: string) => string): FocusBar {
  if (isPage(root)) {
    // No central Node, no Floating tab: All, then each Node on the page that has branches of its own, top first (or the
    // main branches of the page's one mind-map centre).
    // With one mind-map centre its main branches are the tabs: the one the look is in is chain[1] (the centre has no tab).
    const chain = focusId === null || focusId === FLOATING_FOCUS ? null : floatChain(root, focusId);
    const top = !chain ? null : chain[0] === soleCentre(root) ? chain[1]?.id ?? null : chain[0].id;
    return { tabs: [{ id: null, label: '', active: top === null }, ...tabAreas(root).map((b) => ({ id: b.id, label: label(b.title ?? ''), active: b.id === top }))] };
  }
  const chain = focusId === null ? null : chainTo(root, focusId);
  const main = chain && chain.length > 1 ? chain[1].id : null;
  // A floating Node (or all of them) is no main branch: no tab is the chosen one.
  const floating = focusId === null || chain ? null : focusId === FLOATING_FOCUS ? [] : floatChain(root, focusId);
  const tabs: BarItem[] = [{ id: null, label: '', active: main === null && floating === null }];
  for (const b of mainBranches(root)) tabs.push({ id: b.id, label: label(b.title ?? ''), active: b.id === main });
  if (detachedOf(root).length > 0) tabs.push({ id: FLOATING_FOCUS, label: FLOATING_LABEL, active: focusId === FLOATING_FOCUS });
  return { tabs };
}

/** The key the Node whose branch a tab shows alone is kept under in the tab's state (Obsidian saves that with the layout, as it does the tab's name). */
export const FOCUS_KEY = 'formaFocus';

/** The Node a saved tab state shows alone, or null (anything but a non-empty string). */
export function readFocus(state: unknown): string | null {
  if (!state || typeof state !== 'object') return null;
  const v = (state as Record<string, unknown>)[FOCUS_KEY];
  return typeof v === 'string' && v !== '' ? v : null;
}
