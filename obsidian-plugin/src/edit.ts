// Editing a map: add, delete, keyboard navigation and undo / redo.
//
// Pure functions on the raw content.json topics, ported from the Flutter
// app (lib/editor/commands.dart, editor_state.dart). Each edit returns the
// id the view should select (and, for adds, start editing).

import { Deflate, inflateSync, strFromU8, strToU8 } from 'fflate';
import { History as CoreHistory, MAX_STEPS } from './core/history';
import { pinColours } from './core/colours';
import { RawSheet, RawTopic, TopicIndex, MANY_IDS, attached, detachedOf, findTopic, indexTopics } from './xmind';

/** Random 32-hex id, the same shape Xmind uses. */
export function newId(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export interface ParentInfo {
  parent: RawTopic;
  index: number;
  /** Which child list holds it: attached, or detached (a floating topic). */
  list: 'attached' | 'detached';
}

/** The parent of [id], which child list holds it and the index there. */
export function parentOf(root: RawTopic, id: string): ParentInfo | null {
  for (const list of ['attached', 'detached'] as const) {
    const kids = list === 'attached' ? attached(root) : detachedOf(root);
    for (const [i, c] of kids.entries()) {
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

/**
 * Before a branch is added, moved or deleted, the colours its neighbours show are written into them (core/colours.ts), so
 * they keep their colour when the order changes. Only where the map colours by branch: the central Node's branches, the
 * floating Nodes, and the branches of a floating Node. [list] is the child list the change touches.
 */
export function pinBranchColours(root: RawTopic, parent: RawTopic, list: 'attached' | 'detached' = 'attached'): void {
  if (list === 'detached') { if (parent === root) pinColours(detachedOf(root)); return; }
  if (parent === root || detachedOf(root).includes(parent)) pinColours(attached(parent));
}

function newTopic(parent: RawTopic, root: RawTopic): RawTopic {
  return { id: newId(), title: parent === root ? 'Main Node' : 'Child Node' };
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
  // A floating topic has no siblings to sit between: add a child (Flutter does the same).
  if (at.list === 'detached') return addChild(root, id);
  pinBranchColours(root, at.parent);
  const t = newTopic(at.parent, root);
  insert(at.parent, before ? at.index : at.index + 1, t);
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
  const list = siblingsOf(at);
  list.splice(at.index, 1);
  // A deleted floating topic hands the selection to the root (as in Flutter).
  if (at.list === 'detached') return at.parent.id;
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
 */
export function moveTopic(root: RawTopic, id: string, parentId: string, slot: number): string | null {
  const t = findTopic(root, id);
  const parent = findTopic(root, parentId);
  const at = parentOf(root, id);
  if (!t || !parent || !at || contains(t, parentId)) return null;
  pinBranchColours(root, at.parent, at.list);
  pinBranchColours(root, parent);
  siblingsOf(at).splice(at.index, 1);
  delete t.position; // only floating topics have one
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
  const moving = ids.map((id) => {
    const at = (index ? placeIn(index, id) : parentOf(root, id))!;
    pinBranchColours(root, at.parent, at.list);
    const t = siblingsOf(at).splice(at.index, 1)[0];
    delete t.position; // only floating topics have one
    delete t.growSide;
    return t;
  });
  const parent = findTopic(root, parentId)!;
  // A childless floating topic grows its first child on the side it was dropped on.
  if (side && attached(parent).length === 0 && detachedOf(root).includes(parent)) parent.growSide = side < 0 ? 'left' : 'right';
  const start = Math.max(0, Math.min(slot, attached(parent).length));
  moving.forEach((t, i) => insert(parent, start + i, t));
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
  siblingsOf(at).splice(at.index, 1);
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
  if (id === root.id) {
    if (dir === 'right') return kids.length > 0 && sideOf(kids[0].id) > 0 ? kids[0].id : id;
    if (dir === 'left') {
      const last = kids[kids.length - 1];
      return last && sideOf(last.id) < 0 ? last.id : id;
    }
    return id;
  }
  const side = sideOf(id);
  const outward = side > 0 ? 'right' : 'left';
  if (dir === outward) return kids.length > 0 ? kids[0].id : id;
  if (dir === 'left' || dir === 'right') {
    // A floating topic is not drawn next to the root: stay.
    return at && at.list === 'attached' ? at.parent.id : id;
  }
  if (!at) return id;
  const sibs = siblingsOf(at);
  const bottomUp = side < 0 && at.parent.id === root.id;
  const step = (dir === 'up' ? -1 : 1) * (bottomUp ? -1 : 1);
  const s = sibs[at.index + step];
  // Root children: only move along the same side.
  if (!s || (at.parent.id === root.id && at.list === 'attached' && sideOf(s.id) !== side)) return id;
  return s.id;
}

/**
 * Undo / redo by whole-map snapshots (content.json as a string). Call
 * [record] before each change; maps are small, so this stays cheap and can
 * never miss a field. The lists of steps (limit, redo cleared on a new edit)
 * are Forma Core's (src/core/history.ts); undo and redo swap a step with
 * what is on screen.
 *
 * Every step is a whole map, so a hundred steps of a big map take tens of MB (docs/design/speed-review.md, Q3). The newest
 * few steps of each list stay plain text; when the app is idle the older ones are packed (deflate) a step at a time, and a
 * step is unpacked when it is undone or redone. Nothing else changes: the same steps, in the same order, the same text.
 */
interface Snapshot { json: string | null; packed: Uint8Array | null; selected: string | null }

export interface HistoryPacking {
  /** Runs [f] when the app has a moment to spare. Left out: nothing is packed (this file has no timers: FS14). */
  idle?: PackIdle;
  /** Steps nearest to now (in each of the undo and redo lists) that stay plain text. Default 5. */
  keep?: number;
  /** One idle call packs for about this many ms (at least one chunk of a step), then asks for the next; the browser's own time limit counts too. Default 8. */
  budgetMs?: number;
}

/** What the browser tells an idle call: how much time it may take. */
export interface IdleDeadline { didTimeout: boolean; timeRemaining(): number }

/** Runs a function when the app has a moment to spare (the shell gives one: src/ui/idle.ts). */
export type PackIdle = (f: (deadline?: IdleDeadline) => void) => void;

/** A step is packed this many bytes of its text at a time (about a millisecond each), so one big step never holds the page for long. */
const CHUNK = 64 * 1024;

/** A step being packed, a chunk at a time. */
interface Job { step: Snapshot; json: string; bytes: Uint8Array; pos: number; parts: Uint8Array[]; z: Deflate }

export class History {
  static readonly LIMIT = MAX_STEPS;
  static readonly KEEP = 5;
  private steps = new CoreHistory<Snapshot>({ limit: History.LIMIT });
  private readonly idle: PackIdle | undefined;
  private readonly keep: number;
  private readonly budgetMs: number;
  private asked = false;
  private job: Job | null = null;

  constructor(options: HistoryPacking = {}) {
    this.idle = options.idle;
    this.keep = options.keep ?? History.KEEP;
    this.budgetMs = options.budgetMs ?? 8;
  }

  record(sheets: RawSheet[], selected: string | null): void {
    this.steps.record({ json: JSON.stringify(sheets), packed: null, selected });
    this.ask();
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

  /** How the steps are kept now: packed ones, plain ones, and the room they take (bytes; plain text counted at two bytes a character, as the page keeps it). */
  size(): { packed: number; plain: number; bytes: number } {
    const out = { packed: 0, plain: 0, bytes: 0 };
    const { undo, redo } = this.steps.stacks;
    for (const list of [undo, redo]) {
      for (const s of list) {
        if (s.packed) { out.packed++; out.bytes += s.packed.length; } else { out.plain++; out.bytes += s.json!.length * 2; }
      }
    }
    return out;
  }

  /** Returns the sheets and selection to go back to, or null. */
  undo(current: RawSheet[], selected: string | null): { sheets: RawSheet[]; selected: string | null } | null {
    return this.swap(this.steps.undo(), current, selected);
  }

  redo(current: RawSheet[], selected: string | null): { sheets: RawSheet[]; selected: string | null } | null {
    return this.swap(this.steps.redo(), current, selected);
  }

  clear(): void {
    this.steps.clear();
    this.job = null;
  }

  /** The step now holds what was on screen; what it held is returned. */
  private swap(step: Snapshot | null, current: RawSheet[], selected: string | null): { sheets: RawSheet[]; selected: string | null } | null {
    if (!step) return null;
    const text = step.packed ? strFromU8(inflateSync(step.packed)) : step.json!;
    const out = { sheets: JSON.parse(text) as RawSheet[], selected: step.selected };
    step.json = JSON.stringify(current);
    step.packed = null;
    step.selected = selected;
    this.ask();
    return out;
  }

  /** The next plain step older than the newest [keep] of a list, or null. */
  private nextToPack(): Snapshot | null {
    const { undo, redo } = this.steps.stacks;
    for (const list of [undo, redo]) {
      for (let i = 0; i < list.length - this.keep; i++) if (!list[i].packed) return list[i];
    }
    return null;
  }

  private ask(): void {
    if (!this.idle || this.asked || !(this.job || this.nextToPack())) return;
    this.asked = true;
    this.idle((deadline) => {
      this.asked = false;
      const start = performance.now();
      // The browser says how long the page may be kept (when it is still idle); when it only calls because it waited too long, the budget alone.
      const room = deadline && !deadline.didTimeout ? Math.min(this.budgetMs, deadline.timeRemaining()) : this.budgetMs;
      do {
        if (!this.work()) return;
      } while (performance.now() - start < room);
      this.ask();
    });
  }

  private holds(step: Snapshot): boolean {
    const { undo, redo } = this.steps.stacks;
    return undo.includes(step) || redo.includes(step);
  }

  /** Packs one chunk of the next step to pack; false when there is nothing left to pack. */
  private work(): boolean {
    let j = this.job;
    // A step undone or redone while it was being packed holds other text now: start again with the next.
    if (j && (j.step.json !== j.json || !this.holds(j.step))) j = this.job = null; // (or it fell off the end of the list)
    if (!j) {
      const step = this.nextToPack();
      if (!step) return false;
      const parts: Uint8Array[] = [];
      const z = new Deflate({ level: 1 }, (chunk) => { parts.push(chunk); });
      j = this.job = { step, json: step.json!, bytes: strToU8(step.json!), pos: 0, parts, z };
    }
    const end = Math.min(j.bytes.length, j.pos + CHUNK);
    j.z.push(j.bytes.subarray(j.pos, end), end >= j.bytes.length);
    j.pos = end;
    if (end >= j.bytes.length) {
      const total = j.parts.reduce((n, p) => n + p.length, 0);
      const packed = new Uint8Array(total);
      let at = 0;
      for (const p of j.parts) { packed.set(p, at); at += p.length; }
      j.step.packed = packed;
      j.step.json = null;
      this.job = null;
    }
    return true;
  }
}
