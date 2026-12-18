// The path bar above the space (docs/design/path-bar.md, PB1): one row from the files above this one (reached through
// doors), through this file's central Node, then Floating when inside a floating object, then the Nodes down to what is
// looked at. This works out the steps, what the › after a step lists, where ↑ goes (one level only), and which steps a
// too long path folds into "…". Only calculates; mapview/branchtabs.ts draws it.

import { RawTopic, attached, detachedOf, findTopic } from '../xmind';
import { FLOATING_FOCUS, FLOATING_LABEL, chainTo, floatChain } from './focus';
import { fileLabel, labelOf } from '../outline/rows';
import { floatKind, floatingInOrder } from '../floating';
import { isPage } from '../page';

/** One step of the path: a file above, the central Node, Floating, or a Node. */
export interface PathStep {
  kind: 'file' | 'root' | 'floating' | 'node';
  /** Where a click goes (null: all, for the central Node); a file step has none (see [file]). */
  id: string | null;
  label: string;
  /** For a file above: its place in the way up (0: the top one). */
  file?: number;
  /** How many things the › after it lists (the screen sets it; 0: no › to press). */
  inside?: number;
  /** For the last step: how many others are at its level (what the phone's list of the level shows; the screen sets it). */
  beside?: number;
}

/** One line of the list after a step: where it goes, its words, and what is inside it or what it is. [current]: the step of the path goes through this one. */
export interface DropItem { id: string; label: string; detail: string; current?: boolean }

/** One heading of the phone's sheet and its lines; a choice runs [pick] with the line's id. */
export interface SheetSection { title: string; items: DropItem[]; pick(id: string): void }

/**
 * The steps of the path while [focusId] is looked at (null: all). [above]: the files above this one, the top first. With
 * no look and no file above there is no path. [label]: a Node's title as a few words. On a page the first step is the page
 * (its title; [pageName], the file's name, while it has none) and there is no Floating step: everything on it is floating.
 */
export function pathSteps(root: RawTopic, focusId: string | null, label: (title: string) => string, above: { label: string }[], pageName = ''): PathStep[] {
  const page = isPage(root);
  const files: PathStep[] = above.map((a, i) => ({ kind: 'file', id: null, label: a.label, file: i }));
  const here: PathStep = { kind: 'root', id: null, label: label(root.title ?? '') || (page ? label(pageName) : '') };
  const node = (t: RawTopic): PathStep => ({ kind: 'node', id: t.id, label: label(t.title ?? '') });
  const floating: PathStep = { kind: 'floating', id: FLOATING_FOCUS, label: FLOATING_LABEL };
  let rest: PathStep[] = [];
  if (focusId === FLOATING_FOCUS) rest = page ? [] : [here, floating];
  else if (focusId !== null) {
    const chain = chainTo(root, focusId);
    const up = chain ? null : floatChain(root, focusId);
    if (chain && chain.length > 1) rest = [here, ...chain.slice(1).map(node)];
    else if (up) rest = [here, ...(page ? [] : [floating]), ...up.map(node)];
  }
  if (rest.length === 0 && files.length > 0) rest = [here];
  return [...files, ...rest];
}

/** What a floating top-level object is called when it has no words. */
const KIND_WORD: Record<ReturnType<typeof floatKind>, string> = { node: 'Node', note: 'Note', board: 'Board', sprint: 'Sprint', picture: 'Picture' };

/**
 * What the › after [step] lists: after the central Node the main branches and Floating (when there are floating objects);
 * after Floating each floating object (a Node says how many it has inside, a note, board, picture its kind); after a Node
 * its children. A file above lists nothing (what is inside it is in the other file).
 */
export function dropItems(root: RawTopic, step: PathStep, label: (title: string) => string): DropItem[] {
  const words = (t: RawTopic, floating: boolean): string => label(labelOf(t, floating));
  const count = (t: RawTopic): string => (attached(t).length > 0 ? String(attached(t).length) : '');
  if (step.kind === 'file') return [];
  const onPage = (): DropItem[] => floatingInOrder(root).map((t) => {
    const kind = floatKind(t);
    const text = kind === 'picture' ? fileLabel(t) : words(t, true);
    return { id: t.id, label: text || KIND_WORD[kind], detail: kind === 'node' ? count(t) : KIND_WORD[kind] };
  });
  if (step.kind === 'root' && isPage(root)) return onPage();
  if (step.kind === 'root') {
    const out: DropItem[] = attached(root).map((t) => ({ id: t.id, label: words(t, false), detail: count(t) }));
    const n = detachedOf(root).length;
    if (n > 0) out.push({ id: FLOATING_FOCUS, label: FLOATING_LABEL, detail: String(n) });
    return out;
  }
  if (step.kind === 'floating') return onPage();
  const t = step.id === null ? null : findTopic(root, step.id);
  return t ? attached(t).map((c) => ({ id: c.id, label: words(c, false), detail: count(c) })) : [];
}

/** How many lines the › after [step] lists (dropItems without their words: the bar asks at every draw). */
export function insideCount(root: RawTopic, step: PathStep): number {
  if (step.kind === 'file') return 0;
  if (step.kind === 'root' && isPage(root)) return detachedOf(root).length;
  if (step.kind === 'root') return attached(root).length + (detachedOf(root).length > 0 ? 1 : 0);
  if (step.kind === 'floating') return detachedOf(root).length;
  const t = step.id === null ? null : findTopic(root, step.id);
  return t ? attached(t).length : 0;
}

/**
 * Where ↑ and Alt+↑ go from the look at [focusId]: one level only. `{ to }` is the look to show (null: all); `{ file }`
 * means the whole file is shown already, so the next step is the file above (through a door).
 */
export function levelUp(root: RawTopic, focusId: string | null): { to: string | null } | { file: true } {
  if (focusId === null) return { file: true };
  if (focusId === FLOATING_FOCUS) return { to: null };
  const chain = chainTo(root, focusId);
  if (chain && chain.length > 1) return { to: chain.length > 2 ? chain[chain.length - 2].id : null };
  const up = chain ? null : floatChain(root, focusId);
  if (up) return { to: up.length > 1 ? up[up.length - 2].id : isPage(root) ? null : FLOATING_FOCUS };
  return { to: null };
}

/**
 * The phone's long press on ↑ (docs/design/path-bar.md §4.9): every level above the last step, the nearest first, the files
 * at the end. An id is the step's place in [path]; a choice goes there as a tap on that step does.
 */
export function wayUp(path: PathStep[]): DropItem[] {
  const out: DropItem[] = [];
  for (let i = path.length - 2; i >= 0; i--) out.push({ id: String(i), label: path[i].label, detail: path[i].kind === 'file' ? 'File' : '' });
  return out;
}

/**
 * Who else is at the level of the last step of [path] (the phone's list: tap the last step): what the › before it lists,
 * the last step's own marked. The first step of a file, and a file above, have nobody next to them.
 */
export function sameLevel(root: RawTopic, path: PathStep[], label: (title: string) => string): DropItem[] {
  if (path.length < 2) return [];
  const here = path[path.length - 1], before = path[path.length - 2];
  if (before.kind === 'file' || here.kind === 'file') return [];
  return dropItems(root, before, label).map((x) => ({ ...x, current: x.id === here.id }));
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
