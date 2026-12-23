// Is a Node a box? A box is a floating Node that is drawn as its own view of other things (today: the Sprint box; later
// the Daywheel box, the Add view boxes and the free frame). Asked here and nowhere else, so that a new kind of box is
// added in this file only and every calculation leaves it out (docs/design/add-view.md, V1). Only calculates, and
// imports nothing of the boards, so the task rules can ask it without a cycle.
import type { RawTopic } from './xmind';
import { isSprintBox } from './sprintboxkey';

/** One test for each kind of box, from the field that makes a Node that kind. */
const KINDS: readonly ((t: RawTopic) => boolean)[] = [isSprintBox];

/**
 * Is [t] a box, of any kind? It is no task: not a card, not pinned, no status, priority or Reference, never a board, and
 * Nodes are not dropped into it. What a box of one kind alone does (its menu, its field) asks for that kind instead.
 */
export function isViewBox(t: RawTopic | null | undefined): boolean {
  return !!t && KINDS.some((is) => is(t));
}
