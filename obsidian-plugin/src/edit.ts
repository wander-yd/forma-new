// Editing a map: add, delete, keyboard navigation and undo / redo.
//
// Pure functions on the raw content.json topics, ported from the Flutter
// app (lib/editor/commands.dart, editor_state.dart). Each edit returns the
// id the view should select (and, for adds, start editing).

import { History as CoreHistory, MAX_STEPS } from './core/history';
import { pinColours } from './core/colours';
import { type ChildList, CHILD_LISTS, RawTopic, TopicIndex, MANY_IDS, attached, childrenIn, detachedOf, findTopic, indexTopics } from './xmind';
import { isFreeFrame } from './framekey';
import { isPage } from './page';
import { SIDE_KEY, homeSide, isBalanced, putOnSide } from './sides';
import { joinSpans, keepSpans, movingSpans, spansOf, takeOutSummary } from './spans';
import type { Kept } from './store/livesnap';

/** Random 32-hex id, the same shape Xmind uses. */
export function newId(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export interface ParentInfo {
  parent: RawTopic;
  index: number;
  /** Which child list holds it: attached, detached (a floating topic), or summary (the Node of a summary). */
  list: ChildList;
}

/** The parent of [id], which child list holds it and the index there. */
export function parentOf(root: RawTopic, id: string): ParentInfo | null {
  for (const list of CHILD_LISTS) {
    for (const [i, c] of childrenIn(root, list).entries()) {
      if (c.id === id) return { parent: root, index: i, list };
      const f = parentOf(c, id);
      if (f) return f;
    }
  }
  return null;
}

/** The array that holds the topic described by [at]. */
export function siblingsOf(at: ParentInfo): RawTopic[] {
  return at.parent.children![at.list] as RawTopic[];
}

/** Takes the topic described by [at] out of the map, to go or to be put elsewhere. The Node of a summary takes its bracket with it. */
export function takeOut(at: ParentInfo): RawTopic {
  const t = siblingsOf(at)[at.index];
  if (at.list === 'summary') takeOutSummary(at.parent, t);
  else siblingsOf(at).splice(at.index, 1);
  return t;
}

/**
 * Before a branch is added, moved or deleted, the colours its neighbours show are written into them (core/colours.ts), so
 * they keep their colour when the order changes. Only where the map colours by branch: the central Node's branches, the
 * floating Nodes (a free frame has no colour of its own), and the branches of a floating Node. [list] is the child list the change touches.
 */
export function pinBranchColours(root: RawTopic, parent: RawTopic, list: ChildList = 'attached'): void {
  if (list === 'summary') return; // (coloured as the Nodes it is about)
  if (list === 'detached') { if (parent === root) pinColours(detachedOf(root).filter((t) => !isFreeFrame(t))); return; }
  if (parent === root || detachedOf(root).includes(parent)) pinColours(attached(parent));
}

const NEW_MAIN = 'Main Node', NEW_CHILD = 'Child Node';

/** Is [title] what a Node just added is called until something is typed? */
export const isNewTitle = (title: string): boolean => title === NEW_MAIN || title === NEW_CHILD;

function newTopic(parent: RawTopic, root: RawTopic): RawTopic {
  return { id: newId(), title: parent === root ? NEW_MAIN : NEW_CHILD };
}

function insert(parent: RawTopic, index: number, t: RawTopic): void {
  parent.children ??= {};
  parent.children.attached ??= [];
  parent.children.attached.splice(index, 0, t);
  // Adding under a folded topic unfolds it, so the new topic is visible.
  if (parent.branch === 'folded') delete parent.branch;
}

/** Tab: new last child. Returns the new topic's id. */
export function addChild(root: RawTopic, parentId: string): string | null {
  const parent = findTopic(root, parentId);
  if (!parent) return null;
  pinBranchColours(root, parent);
  const t = newTopic(parent, root);
  insert(parent, attached(parent).length, t);
  return t.id;
}

/** Enter / Shift+Enter: new sibling after (or before). On the root it adds a child. */
export function addSibling(root: RawTopic, id: string, before = false): string | null {
  const at = parentOf(root, id);
  if (!at) return id === root.id ? addChild(root, id) : null;
  // A floating topic has no siblings to sit between: add a child (Flutter does the same). Nor has the Node of a summary.
  if (at.list !== 'attached') return addChild(root, id);
  pinBranchColours(root, at.parent);
  const t = newTopic(at.parent, root);
  // Next to a child kept on the other side of a floating Node (src/sides.ts): on that side too.
  const side = detachedOf(root).includes(at.parent) ? siblingsOf(at)[at.index][SIDE_KEY] : undefined;
  if (side !== undefined) t[SIDE_KEY] = side;
  keepSpans(at.parent);
  insert(at.parent, before ? at.index : at.index + 1, t);
  joinSpans(at.parent, id, [t.id]); // beside a Node in a frame: in the frame too
  return t.id;
}

/**
 * Delete: removes the topic and everything under it. The root cannot be
 * deleted. Returns what to select next: the next sibling, else the
 * previous one, else the parent (same as Flutter).
 */
export function deleteTopic(root: RawTopic, id: string): string | null {
  return deleteAt(root, parentOf(root, id));
}

function deleteAt(root: RawTopic, at: ParentInfo | null): string | null {
  if (!at) return null;
  pinBranchColours(root, at.parent, at.list);
  // The Node of a summary hands the selection to the first Node it was about.
  const first = at.list === 'summary' ? spansOf(at.parent).find((s) => s.topic === siblingsOf(at)[at.index])?.ids[0] : undefined;
  const list = siblingsOf(at);
  takeOut(at);
  if (at.list === 'summary') return first ?? at.parent.id;
  // A deleted floating topic hands the selection to the root (as in Flutter); on a page (src/page.ts) to nothing: its
  // title is no Node to go on from ('' changes the map and selects nothing).
  if (at.list === 'detached') return at.parent === root && isPage(root) ? '' : at.parent.id;
  const next = list[at.index] ?? list[at.index - 1] ?? at.parent;
  return next.id;
}

/** Fold / unfold (/ and Ctrl+/). Topics without children cannot fold. */
export function toggleFold(root: RawTopic, id: string, found?: RawTopic): string | null {
  const t = found ?? findTopic(root, id);
  if (!t || attached(t).length === 0) return null;
  if (t.branch === 'folded') delete t.branch;
  else t.branch = 'folded';
  return id;
}

/** True if [id] is [t] or anywhere below it. */
export function contains(t: RawTopic, id: string): boolean {
  return findTopic(t, id) !== null;
}

/**
 * Where [id] hangs now, from [index] (made before the first change of a many-Node operation) instead of a search of the
 * map. [gone] holds the ids taken out of the map by this operation: a Node under one of them is no longer in the map
 * (as parentOf would say), though the index still has it. The position in the list is looked up in the list itself, as
 * earlier changes have moved it.
 */
function placeIn(index: TopicIndex, id: string, gone?: ReadonlySet<string>): ParentInfo | null {
  const where = index.parents.get(id), t = index.topics.get(id);
  if (!where || !t) return null;
  if (gone && gone.size > 0) for (let p: RawTopic | undefined = where.parent; p; p = index.parents.get(p.id)?.parent) if (gone.has(p.id)) return null;
  const at = (where.parent.children?.[where.list] as RawTopic[] | undefined)?.indexOf(t) ?? -1;
  return at < 0 ? null : { parent: where.parent, index: at, list: where.list };
}

/**
 * Drag onto a topic or between siblings: [id] becomes a child of
 * [parentId], before the [slot]-th of its other children (slot = their
 * count means last). Works for floating topics too. Not allowed for the
 * root, or into the topic itself or its descendants. Returns [id].
 * (Boards and Sprint boxes move several one by one with this in one edit: their frames are put right after it, spans.ts.)
 */
export function moveTopic(root: RawTopic, id: string, parentId: string, slot: number): string | null {
  const t = findTopic(root, id);
  const parent = findTopic(root, parentId);
  const at = parentOf(root, id);
  if (!t || !parent || !at || contains(t, parentId)) return null;
  pinBranchColours(root, at.parent, at.list);
  pinBranchColours(root, parent);
  takeOut(at);
  delete t.position; // only floating topics have one
  delete t[SIDE_KEY]; // it lands on its new parent's own side
  const kids = attached(parent);
  insert(parent, Math.max(0, Math.min(slot, kids.length)), t);
  return id;
}

/**
 * Several dragged topics (map order, from selection.ts topLevel) become
 * children of [parentId] together, starting before its [slot]-th other
 * child and keeping their order. One undo step for the view. Null if the
 * drop is not allowed for any of them (into itself or its descendants).
 */
export function moveTopics(root: RawTopic, ids: string[], parentId: string, slot: number, side?: 1 | -1): string | null {
  if (ids.length === 0) return null;
  const index = ids.length > MANY_IDS ? indexTopics(root) : undefined;
  // A Node holds the target when it is the target or above it: the target's chain of parents, found once.
  const above = new Set<string>();
  if (index) for (let p: string | undefined = parentId; p !== undefined; p = index.parents.get(p)?.parent.id) above.add(p);
  for (const id of ids) {
    const t = index ? index.topics.get(id) : findTopic(root, id);
    if (!t || id === root.id || (index ? above.has(id) : contains(t, parentId))) return null;
  }
  // Take them all out first, so [slot] counts only the other children; then
  // put them in one after another.
  const dest = findTopic(root, parentId);
  if (dest) pinBranchColours(root, dest);
  const place = (id: string): ParentInfo => (index ? placeIn(index, id) : parentOf(root, id))!;
  // The Node of a summary that goes elsewhere is a plain one there. With all the Nodes it is about it goes along with them
  // as it is (spans.ts settleSpans), so it is not moved by itself. (First, so movingSpans does not know its bracket.)
  const alone = new Map<string, RawTopic>(), along = new Set<string>(), all = new Set(ids);
  for (const id of ids) {
    const at = place(id);
    if (at.list !== 'summary') continue;
    const about = spansOf(at.parent).find((s) => s.topic?.id === id)?.ids;
    if (about?.every((x) => all.has(x))) along.add(id); else alone.set(id, takeOut(at));
  }
  const spans = new Map(dest ? [[dest, movingSpans(dest)]] : []);
  const moving = ids.filter((id) => !along.has(id)).map((id) => {
    let t = alone.get(id);
    if (!t) {
      const at = place(id);
      pinBranchColours(root, at.parent, at.list);
      if (!spans.has(at.parent)) spans.set(at.parent, movingSpans(at.parent));
      t = takeOut(at);
    }
    delete t.position; // only floating topics have one
    delete t.growSide;
    delete t[SIDE_KEY];
    return t;
  });
  const parent = findTopic(root, parentId)!;
  // A childless floating topic grows its first child on the side it was dropped on.
  const floating = detachedOf(root).includes(parent);
  if (side && attached(parent).length === 0 && floating) parent.growSide = side < 0 ? 'left' : 'right';
  // Let go on the other side of a floating Node, by hand: they stay there (src/sides.ts). A balanced one splits by itself.
  else if (side && floating && !isBalanced(parent)) { const home = homeSide(root, parent); for (const t of moving) putOnSide(t, side, home); }
  const start = Math.max(0, Math.min(slot, attached(parent).length));
  moving.forEach((t, i) => insert(parent, start + i, t));
  const moved = new Set(ids);
  for (const done of spans.values()) done(moved);
  return ids[ids.length - 1];
}

/**
 * Several dragged topics become floating topics, each centred at its
 * [positions] entry (sheet coordinates). Returns the last id.
 */
export function floatTopics(root: RawTopic, ids: string[], positions: { x: number; y: number }[]): string | null {
  if (ids.length === 0 || ids.includes(root.id)) return null;
  const index = ids.length > MANY_IDS ? indexTopics(root) : undefined;
  ids.forEach((id, i) => floatTopic(root, id, positions[i], index));
  return ids[ids.length - 1];
}

/** Delete with several selected: each top-level one goes; then select as deleteTopic does for the last. */
export function deleteTopics(root: RawTopic, ids: string[]): string | null {
  let next: string | null = null;
  const index = ids.length > MANY_IDS ? indexTopics(root) : undefined;
  const gone = new Set<string>();
  for (const id of ids) {
    const at = index ? placeIn(index, id, gone) : parentOf(root, id);
    const r = deleteAt(root, at);
    if (at) gone.add(id);
    next = r ?? next;
  }
  if (next === '') return '';
  return next && findTopic(root, next) ? next : next === null ? null : root.id;
}

/**
 * Drag onto empty space: [id] becomes (or stays) a floating topic centred at
 * [pos] (sheet coordinates: the root's centre is 0,0). Returns [id].
 */
export function floatTopic(root: RawTopic, id: string, pos: { x: number; y: number }, index?: TopicIndex): string | null {
  const at = index ? placeIn(index, id) : parentOf(root, id);
  const t = index ? index.topics.get(id) : findTopic(root, id);
  if (!at || !t) return null;
  pinBranchColours(root, at.parent, at.list);
  pinBranchColours(root, root, 'detached');
  takeOut(at);
  t.position = { x: Math.round(pos.x), y: Math.round(pos.y) };
  root.children ??= {};
  const list = (root.children.detached as RawTopic[] | undefined) ?? [];
  // A floating topic keeps its place in the list; others go last.
  list.splice(at.list === 'detached' && at.parent === root ? at.index : list.length, 0, t);
  root.children.detached = list;
  index?.parents.set(id, { parent: root, list: 'detached' }); // it hangs from the central Node now
  return id;
}

/**
 * Dragging a topic's left or right border: sets customWidth (Xmind: the
 * whole box width) to [w], kept between [min] and 3000. [oldW] is the box
 * width before the drag; a floating topic's centre moves so the border on
 * the other side stays put. Returns [id].
 */
export function setWidth(
  root: RawTopic, id: string, w: number, oldW: number, edge: 'left' | 'right', min = 1,
): string | null {
  const t = findTopic(root, id);
  if (!t) return null;
  const nw = Math.round(Math.min(3000, Math.max(min, w)));
  const p = t.position as { x?: unknown; y?: unknown } | undefined;
  if (p && typeof p.x === 'number' && typeof p.y === 'number') {
    const shift = (nw - oldW) / 2;
    t.position = { x: Math.round(p.x + (edge === 'right' ? shift : -shift)), y: p.y };
  }
  t.customWidth = nw;
  return id;
}

/** Xmind's "reset width": back to the default wrap. Null if it had none. */
export function resetWidth(root: RawTopic, id: string): string | null {
  const t = findTopic(root, id);
  if (!t || t.customWidth === undefined) return null;
  delete t.customWidth;
  return id;
}

export type Direction = 'up' | 'down' | 'left' | 'right';

/** The Node of the innermost summary that Node [id], or one it is under, is part of on side [side]: what is next to it going outward. */
function summaryPast(root: RawTopic, id: string, side: 1 | -1, sideOf: (id: string) => 1 | -1): string | null {
  for (let at = parentOf(root, id), of = id; at; of = at.parent.id, at = parentOf(root, of)) {
    const round = spansOf(at.parent).filter((s) => s.topic && s.ids.includes(of) && sideOf(s.topic.id) === side).sort((a, b) => a.ids.length - b.ids.length)[0];
    if (round) return round.topic!.id;
    if (at.list !== 'attached') return null;
  }
  return null;
}

/**
 * Arrow keys (Xmind's navigation rules). For a branch growing right:
 * up / down = previous / next sibling, right = first child (if not
 * folded), left = parent. A branch growing left ([sideOf] gives -1) is the
 * mirror: left = first child, right = parent. The root's left half is
 * stacked bottom-up, so there up = next sibling and down = previous one.
 * On the root, right = first child and left = last child (the top one on
 * the left), when they are on that side.
 */
export function navigate(root: RawTopic, id: string, dir: Direction, sideOf: (id: string) => 1 | -1 = () => 1): string {
  const at = parentOf(root, id);
  const t = findTopic(root, id);
  if (!t) return root.id;
  const kids = t.branch !== 'folded' ? attached(t) : [];
  if (at?.list === 'summary') {
    // The Node of a summary: inward to the first Node it is about, outward to its first child; nothing is beside it.
    const about = spansOf(at.parent).find((s) => s.topic === t)?.ids ?? [];
    if (dir === 'up' || dir === 'down') return id;
    if ((dir === 'right') === (sideOf(id) > 0)) return kids[0]?.id ?? id;
    return about.find((x) => sideOf(x) === sideOf(id)) ?? at.parent.id;
  }
  // The central Node, and a balanced floating Node (src/sides.ts): the right side first, the left side bottom-up.
  const floatingTop = at?.list === 'detached' && at.parent === root;
  if (id === root.id || (floatingTop && isBalanced(t) && kids.length > 0)) {
    if (dir === 'right') return kids.length > 0 && sideOf(kids[0].id) > 0 ? kids[0].id : id;
    if (dir === 'left') {
      const last = kids[kids.length - 1];
      return last && sideOf(last.id) < 0 ? last.id : id;
    }
    return id;
  }
  // A floating Node by hand: each way goes to the first child on that side.
  if (floatingTop && (dir === 'left' || dir === 'right')) {
    const first = kids.find((k) => (sideOf(k.id) > 0) === (dir === 'right'));
    return first ? first.id : id;
  }
  const side = sideOf(id);
  const outward = side > 0 ? 'right' : 'left';
  if (dir === outward) return kids.length > 0 ? kids[0].id : summaryPast(root, id, side, sideOf) ?? id;
  if (dir === 'left' || dir === 'right') {
    // A floating topic is not drawn next to the root: stay.
    return at && at.list === 'attached' ? at.parent.id : id;
  }
  if (!at) return id;
  const sibs = siblingsOf(at);
  // Under the central Node or a floating Node, the children are on two sides: only move along the same side.
  const twoSided = at.list === 'attached' && (at.parent.id === root.id || detachedOf(root).includes(at.parent));
  const bottomUp = side < 0 && (at.parent.id === root.id ? true : twoSided && isBalanced(at.parent));
  const step = (dir === 'up' ? -1 : 1) * (bottomUp ? -1 : 1);
  // Skip the ones on the other side (by hand they are mixed in the children's order).
  let i = at.index + step;
  // (A free frame is no stop between two things on the space.)
  if (at.list === 'detached') while (isFreeFrame(sibs[i])) i += step;
  if (twoSided && at.parent.id !== root.id && !isBalanced(at.parent)) while (sibs[i] && sideOf(sibs[i].id) !== side) i += step;
  const s = sibs[i];
  if (!s || (twoSided && sideOf(s.id) !== side)) return id;
  return s.id;
}

/**
 * Undo / redo for a map. A step is the whole map as it was before an edit, as a frozen snapshot (src/store/snapshot.ts),
 * and what was selected then. A snapshot shares every part that did not change with the one before it, so a step is a
 * handful of objects whatever the size of the map, and it can never miss a field (docs/design/undo-save-shared.md, I7b).
 * (A file whose fuse went keeps its steps as the map's text instead: store/livesnap.ts.)
 * Call [record] with the snapshot from before each change. The lists of steps (limit, redo cleared on a new edit) are
 * Forma Core's (src/core/history.ts); undo and redo swap a step with what is on screen.
 */
interface Step { snap: Kept; selected: string | null; follows: number }

export class History {
  static readonly LIMIT = MAX_STEPS;
  private steps = new CoreHistory<Step>({ limit: History.LIMIT });

  /** [follows]: how many changes that follow moved files (MapStore.follow) the snapshot has. */
  record(snap: Kept, selected: string | null, follows = 0): void {
    this.steps.record({ snap, selected, follows });
  }

  get canUndo(): boolean {
    return this.steps.canUndo;
  }

  get canRedo(): boolean {
    return this.steps.canRedo;
  }

  /** How many steps can be taken back now (the speed report). */
  get undoCount(): number {
    return this.steps.undoCount;
  }

  /** The snapshot of every step kept, undo and redo (the speed report works out the room they take). */
  get snapshots(): Kept[] {
    const { undo, redo } = this.steps.stacks;
    return [...undo, ...redo].map((s) => s.snap);
  }

  /** The snapshot and selection to go back to, or null. [current]: the map as it is now, which the step holds from here on. */
  undo(current: Kept, selected: string | null, follows = 0): Step | null {
    return this.swap(this.steps.undo(), current, selected, follows);
  }

  redo(current: Kept, selected: string | null, follows = 0): Step | null {
    return this.swap(this.steps.redo(), current, selected, follows);
  }

  clear(): void {
    this.steps.clear();
  }

  /** The step now holds what was on screen; what it held is returned. */
  private swap(step: Step | null, current: Kept, selected: string | null, follows: number): Step | null {
    if (!step) return null;
    const out = { ...step };
    step.snap = current;
    step.selected = selected;
    step.follows = follows;
    return out;
  }
}
