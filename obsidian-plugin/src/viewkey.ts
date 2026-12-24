// The one field that makes a floating Node a view box: a second look at a branch, beside it (docs/design/add-view.md, V3).
// Kept apart from board/branchview.ts, with no imports from the boards, so viewbox.ts (which the task rules ask) can count it
// without a cycle.
import type { RawTopic } from './xmind';

/** On a floating Node: { of, as, width?, height?, display? }, the Node whose branch it shows and how. */
export const VIEW_KEY = 'formaView';

/**
 * Is [t] a view box? It is no task and never a board of its own. A damaged field (no Node named) still counts, so a
 * hand-edited file never turns the box into a task.
 */
export function isBranchView(t: RawTopic | null | undefined): boolean {
  const v = t?.[VIEW_KEY];
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Is view box [t] drawn as one? Not while Nodes hang under it: a Forma that does not know the field shows the box as an
 * empty Node, where one can be added. Then it is drawn as that Node with its branch, so nothing is hidden behind the box.
 */
export function isViewFrame(t: RawTopic | null | undefined): boolean {
  return isBranchView(t) && !(Array.isArray(t!.children?.attached) && t!.children.attached.length > 0);
}

/**
 * The Node [from] is [to] from now on (the central Node gets another id when a map is turned into a page or back, or is
 * brought back into another map): the view boxes among [floating] that show it follow.
 */
export function followNode(floating: readonly RawTopic[], from: string, to: string): void {
  for (const t of floating) {
    if (!isBranchView(t)) continue;
    const v = t[VIEW_KEY] as Record<string, unknown>;
    if (v.of === from && (v.file === undefined || v.file === null)) t[VIEW_KEY] = { ...v, of: to };
  }
}
