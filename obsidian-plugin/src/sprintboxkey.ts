// The one field that makes a floating Node a Sprint box (docs/design/sprint-module.md). Kept apart from box.ts, with
// no imports from the boards, so the task rules (board/model.ts, viewmenu.ts) can leave the box out without a cycle.
import type { RawTopic } from './xmind';

/** On a floating Node of the master map: this Node is drawn as the box of one Sprint. */
export const SPRINT_BOX_KEY = 'formaSprintBox';

/**
 * Is [t] a Sprint box? It is no task: not a card, not pinned, no status, priority or Reference, never a board, and
 * Nodes are not dropped into it. A damaged field (no Sprint id) still counts, so a hand-edited file never turns the
 * box into a task.
 */
export function isSprintBox(t: RawTopic | null | undefined): boolean {
  const v = t?.[SPRINT_BOX_KEY];
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
