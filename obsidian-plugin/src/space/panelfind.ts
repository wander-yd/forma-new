// What the boards and Sprint boxes need to know from the file alone, before they are built (docs/design/grey-boards.md,
// G2). A board or Sprint box whose size is kept on this device is not built until it is drawn, so what is drawn inside it
// (its cards) is not known from its page elements. These answers come from the file instead. This file only calculates.

import { type RawTopic, type TopicIndex, attached, detachedOf, isFolded } from '../xmind';
import { isNoteBox } from '../note';
import { sprintOf } from '../sprint/model';

/** Is any of [ids] Node [scope] itself or a Node under it (its attached branches, any depth)? [index]: xmind.ts indexTopics. */
export function holdsAny(index: TopicIndex, scope: string, ids: readonly string[]): boolean {
  for (const id of ids) {
    if (id === scope) return true;
    // Only attached children are inside a board; a floating Node of a Node in it is drawn on its own.
    for (let at = index.parents.get(id); at?.list === 'attached'; at = index.parents.get(at.parent.id)) {
      if (at.parent.id === scope) return true;
    }
  }
  return false;
}

/**
 * Could a Sprint box of Sprint [sprint] draw any of [ids] (a card, a subtask, a lane, its tasks)? A box draws the Nodes
 * pinned to its Sprint and what is under them, so: is any of [ids], or a Node above it, pinned there. This may say yes for
 * a Node the box does not draw (a Node under a card that the box does not list); never no for one it draws.
 */
export function sprintMayShow(index: TopicIndex, sprint: string, ids: readonly string[]): boolean {
  for (const id of ids) {
    for (let t = index.topics.get(id); t; t = index.parents.get(t.id)?.parent) if (sprintOf(t) === sprint) return true;
  }
  return false;
}

/**
 * The Nodes the layout (layout.ts layoutTree) asks a size of that [isPanel] says are panels, in the order it asks: the
 * central Node and its branches down to a folded Node or a panel (what is under a panel is drawn by it), then each floating
 * Node of the central Node that is not a note box, with its branches the same way. Several can then be built together and
 * measured in one layout of the page.
 */
export function panelsToMeasure(root: RawTopic, isPanel: (t: RawTopic) => boolean): RawTopic[] {
  const out: RawTopic[] = [];
  const walk = (t: RawTopic): void => {
    if (isPanel(t)) { out.push(t); return; }
    if (isFolded(t)) return;
    for (const c of attached(t)) walk(c);
  };
  walk(root);
  for (const f of detachedOf(root)) if (!isNoteBox(f, true)) walk(f);
  return out;
}

/** Is a Node under [t] (not [t] itself; floating ones too) a card of Sprint [sprint]? The card's path then shows [t]'s title. */
export function sprintBelow(t: RawTopic, sprint: string): boolean {
  const walk = (x: RawTopic): boolean => [...attached(x), ...detachedOf(x)].some((c) => sprintOf(c) === sprint || walk(c));
  return walk(t);
}
