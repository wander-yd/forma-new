// Is a Node a box? A box is a floating Node that is drawn as its own view of other things (today: the Sprint box, the
// view box of a branch, the Daywheel box and the free frame). Asked here and nowhere else, so that one line in [KINDS] makes
// every task calculation leave a new kind out (docs/design/add-view.md, V1). A new kind also gives itself a name among
// the floating objects (floatKind, floating.ts) and, as a drawn object, answers staysOut (space/objects/object.ts). Only
// calculates, and imports nothing of the boards, so the task rules can ask it without a cycle.
import type { RawTopic } from './xmind';
import { isSprintBox } from './sprintboxkey';
import { isDaywheelBox } from './daywheelboxkey';
import { isFreeFrame } from './framekey';
import { isViewFrame } from './viewkey';

/** One test for each kind of box, from the field that makes a Node that kind. (A view box with Nodes under it is drawn as a plain Node, and is one.) */
const KINDS: readonly ((t: RawTopic) => boolean)[] = [isSprintBox, isViewFrame, isDaywheelBox, isFreeFrame];

/**
 * Is [t] a box, of any kind? It is no task: not a card, not pinned, no status, priority or Reference, never a board, and
 * Nodes are not dropped into it. What a box of one kind alone does (its menu, its field) asks for that kind instead.
 */
export function isViewBox(t: RawTopic | null | undefined): boolean {
  return !!t && KINDS.some((is) => is(t));
}
