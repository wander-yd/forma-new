// Which Nodes of a map take a time, and the time labels they wear (docs/design/planner-levels.md §3, rule 4, step A2): the
// words of each Node's time, and whether it runs outside the time of the Node above (the label is then red; nothing is
// refused). The time itself is src/when.ts. Only calculates.

import { type RawTopic, type TopicIndex, attached, detachedOf } from './xmind';
import { type Span, type When, daysOf, holds, whenLabel, whenOf } from './when';
import { isReference } from './board/model';
import { takesStatus } from './viewmenu';
import { isNoteBox } from './note/model';
import { isViewBox } from './viewbox';
import { hasFileKey } from './filekey';
import { childPicture } from './attach/free';

/**
 * Can Node [t] be given a time? What takes a status takes one (not the central Node, a note box, a Sprint box, a picture
 * or file Node, or anything Reference), but no Node that is only a picture.
 */
export function takesWhen(root: RawTopic, t: RawTopic | null, index?: TopicIndex): t is RawTopic {
  return takesStatus(root, t, index) && childPicture(t) === null;
}

/** A time label: [text] ("Aug W2"), [late] when its days are not all inside those of the nearest timed Node above. */
export interface TimeMark { text: string; late: boolean }

/**
 * The label of every Node under [root] that takes a time and has one, floating ones too, on day [today]. [time]: the time of a
 * Node, when it is not the one it has now (a bar of a Gantt that is being dragged).
 */
export function timeMarks(root: RawTopic, today: string, time: (t: RawTopic) => When | null = whenOf): Map<string, TimeMark> {
  const out = new Map<string, TimeMark>();
  // One walk (takesWhen asks the way up again for every Node): the same rule, with Reference handed down.
  const walk = (t: RawTopic, above: Span | null, floating: boolean): void => {
    if (isReference(t)) return;
    let outer = above;
    const when = t === root || isNoteBox(t, floating) || isViewBox(t) || hasFileKey(t) || childPicture(t) !== null ? null : time(t);
    if (when) {
      const days = daysOf(when);
      out.set(t.id, { text: whenLabel(when, today), late: above !== null && !holds(above, days) });
      outer = days;
    }
    for (const c of attached(t)) walk(c, outer, false);
    for (const f of detachedOf(t)) walk(f, outer, t === root);
  };
  walk(root, null, false);
  return out;
}
