// The top bar's path and level row (docs/design/top-bar-display.md, TB1; before it docs/design/path-bar.md): the path starts
// at ⌂ (this file's whole page or map; the file's own path is Obsidian's, so no file above is a step) and goes down through
// the Nodes looked at; the level row lists what is inside the last step. This works out the steps, what the › after a step
// lists, the level row, where Alt+↑ goes (one level only), and which steps a too long path folds into "…". Only calculates;
// mapview/branchtabs.ts draws it.

import { RawTopic, attached, detachedOf, findTopic } from '../xmind';
import { chainTo, floatChain } from './focus';
import { fileLabel, labelOf } from '../outline/rows';
import { FLOATING_ID, FLOATING_LABEL, FloatKind, floatKind, floatingInOrder } from '../floating';
import { isFreeFrame } from '../framekey';
import { isPage } from '../page';

/** The first step: the whole file (a page, or a map with its central Node). */
export const HOME = '⌂';

/** One step of the path: ⌂ (the whole file), or a Node. */
export interface PathStep {
  kind: 'root' | 'node';
  /** Where a click goes (null: all, for ⌂). */
  id: string | null;
  label: string;
  /** How many things the › after it lists (the screen sets it; 0: no › to press). */
  inside?: number;
  /** For the last step: how many others are at its level (what its ▾ and the phone's list of the level show; the screen sets it). */
  beside?: number;
}

/** One line of the list after a step: where it goes, its words, and what is inside it or what it is. [current]: the step of the path goes through this one. [kind]: a floating object's kind (a level button shows a small mark for a note, board or Sprint). */
export interface DropItem { id: string; label: string; detail: string; current?: boolean; kind?: FloatKind }

/** One heading of the phone's sheet and its lines; a choice runs [pick] with the line's id. */
export interface SheetSection { title: string; items: DropItem[]; pick(id: string): void }

/**
 * The steps of the path while [focusId] is looked at (null: all): ⌂, then the Nodes down to what is looked at. No central
 * Node step (⌂ is the whole map) and no Floating step for a floating Node (it is at the level of the rest of the file); only the look at
 * all the floating objects together has one, so that a look which is on shows in the bar.
 * [label]: a Node's title as a few words.
 */
export function pathSteps(root: RawTopic, focusId: string | null, label: (title: string) => string): PathStep[] {
  const here: PathStep = { kind: 'root', id: null, label: HOME };
  const node = (t: RawTopic): PathStep => ({ kind: 'node', id: t.id, label: label(t.title ?? '') });
  if (focusId === null) return [here];
  // The look at all the floating objects (the outline's Floating group, or a tab saved by an older version): a step says a look is on, and ⌂ is the way back.
  if (focusId === FLOATING_ID) return [here, { kind: 'node', id: FLOATING_ID, label: FLOATING_LABEL }];
  const chain = chainTo(root, focusId);
  if (chain && chain.length > 1) return [here, ...chain.slice(1).map(node)];
  const up = chain ? null : floatChain(root, focusId);
  return up ? [here, ...up.map(node)] : [here];
}

/** What a floating top-level object is called when it has no words. */
const KIND_WORD: Record<ReturnType<typeof floatKind>, string> = { node: 'Node', note: 'Note', board: 'Board', sprint: 'Sprint', view: 'View', daywheel: 'Daywheel', frame: 'Boundary', picture: 'Picture' };

/**
 * What the › after [step] lists, and the level row under the last step: after ⌂ the whole file's top things (a map: the
 * central Node's main branches, then every floating object; a page: its objects top to bottom), a Node says how many it has
 * inside, a note, board, Sprint or picture its kind; after a Node its children. A free frame is not listed: there is no level in it to go to.
 */
export function dropItems(root: RawTopic, step: PathStep, label: (title: string) => string): DropItem[] {
  const words = (t: RawTopic, floating: boolean): string => label(labelOf(t, floating));
  const count = (t: RawTopic): string => (attached(t).length > 0 ? String(attached(t).length) : '');
  const floats = (): DropItem[] => floatingInOrder(root).filter((t) => !isFreeFrame(t)).map((t) => {
    const kind = floatKind(t);
    const text = kind === 'picture' ? fileLabel(t) : words(t, true);
    return { id: t.id, label: text || KIND_WORD[kind], detail: kind === 'node' ? count(t) : KIND_WORD[kind], kind };
  });
  if (step.kind === 'root') {
    const branches: DropItem[] = isPage(root) ? [] : attached(root).map((t) => ({ id: t.id, label: words(t, false), detail: count(t) }));
    return [...branches, ...floats()];
  }
  if (step.id === FLOATING_ID) return floats();
  const t = step.id === null ? null : findTopic(root, step.id);
  return t ? attached(t).map((c) => ({ id: c.id, label: words(c, false), detail: count(c) })) : [];
}

/** How many lines the › after [step] lists (dropItems without their words: the bar asks at every draw). */
export function insideCount(root: RawTopic, step: PathStep): number {
  const loose = detachedOf(root).filter((t) => !isFreeFrame(t)).length;
  if (step.kind === 'root') return (isPage(root) ? 0 : attached(root).length) + loose;
  if (step.id === FLOATING_ID) return loose;
  const t = step.id === null ? null : findTopic(root, step.id);
  return t ? attached(t).length : 0;
}

/** The level row: what is inside the last step of [path] (the buttons beside the path). Pictures and files are no buttons (they are in the › after ⌂). */
export function levelRow(root: RawTopic, path: PathStep[], label: (title: string) => string): DropItem[] {
  const last = path[path.length - 1];
  return last ? dropItems(root, last, label).filter((x) => x.kind !== 'picture') : [];
}

/** Does the bar show: when there is something inside the file, and always while a look is chosen (the way back). */
export function barShown(root: RawTopic, focusId: string | null): boolean {
  return focusId !== null || insideCount(root, { kind: 'root', id: null, label: HOME }) > 0;
}

/**
 * Where Alt+↑ goes from the look at [focusId]: one level only. `{ to }` is the look to show (null: all); `{ file: true }`
 * means the whole file is shown already, so the next step is the file above (through a door).
 */
export function levelUp(root: RawTopic, focusId: string | null): { to: string | null } | { file: true } {
  if (focusId === null) return { file: true };
  if (focusId === FLOATING_ID) return { to: null };
  const chain = chainTo(root, focusId);
  if (chain && chain.length > 1) return { to: chain.length > 2 ? chain[chain.length - 2].id : null };
  const up = chain ? null : floatChain(root, focusId);
  if (up) return { to: up.length > 1 ? up[up.length - 2].id : null };
  return { to: null };
}

/**
 * Who else is at the level of the last step of [path] (its ▾ on a desktop, the phone's list): what the › before it lists,
 * the last step's own marked. ⌂ has nobody next to it.
 */
export function sameLevel(root: RawTopic, path: PathStep[], label: (title: string) => string): DropItem[] {
  if (path.length < 2) return [];
  const here = path[path.length - 1], before = path[path.length - 2];
  return dropItems(root, before, label).map((x) => ({ ...x, current: x.id === here.id }));
}

/**
 * How many of the level row's buttons fit in [room] px beside "+N" ([plus] wide), [gap] px apart: all of them when they fit,
 * else the most that leave room for the "+N" that lists the rest. [widths]: each button's width.
 */
export function fitCount(widths: number[], gap: number, room: number, plus: number): number {
  const n = widths.length;
  let used = 0;
  let fits = 0;
  for (let k = 0; k < n; k++) {
    used += widths[k] + (k > 0 ? gap : 0);
    if (used + (k + 1 < n ? gap + plus : 0) <= room) fits = k + 1;
  }
  return used <= room ? n : fits;
}

/**
 * How many steps right after the first fold into "…" when the path is wider than [room]: the fewest that make it fit
 * ([widths]: each step with its ›; [dots]: the width of "…"). The first and the last step always stay.
 */
export function collapseCount(widths: number[], room: number, dots: number): number {
  const n = widths.length;
  const total = widths.reduce((a, b) => a + b, 0);
  if (n <= 2 || total <= room) return 0;
  let hidden = 0;
  for (let k = 1; k <= n - 2; k++) {
    hidden += widths[k];
    if (total - hidden + dots <= room) return k;
  }
  return n - 2;
}
