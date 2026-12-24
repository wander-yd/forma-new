// Which Nodes of a map are drawn as a Gantt, and turning one into it and back (docs/design/planner-levels.md section 7, G1). As
// a board has (board/frame.ts), a Gantt has a source, the Node whose branch it lists, and a frame, the Node it is drawn for. In
// place (Turn into Gantt) both are one Node; a Gantt beside its branch (docs/design/add-view.md, V4) will be a floating Node that
// shows another one. Only calculates.
import { type RawTopic, attached, detachedOf } from '../xmind';
import { closeBoard, displayOf } from '../board/display';
import { canBeBoard } from '../board/model';
import { doorOf } from '../doorkey';
import { ganttOf, setGantt } from '../ganttkey';
import { isNoteAt } from '../note/model';
import { isPage } from '../page';

/** Can Node [t] show its branch as a Gantt? What can be a board, but no note box (it has no Nodes) and no page's title. */
export function canShowGantt(root: RawTopic, t: RawTopic | null): t is RawTopic {
  return canBeBoard(root, t) && !isNoteAt(root, t.id) && !(t === root && isPage(root));
}

/** Is Turn into Gantt offered for Node [t]? It has something to list: Nodes under it, or a file behind it. */
export function canTurnIntoGantt(root: RawTopic, t: RawTopic | null): t is RawTopic {
  return canShowGantt(root, t) && (attached(t).length > 0 || doorOf(t) !== null);
}

/**
 * The Gantts of the map under [root], by the id of their frame, each with the id of its source: each Node that the file
 * shows as one, except those in [hidden] (navigation closed them for now). A Node that two devices made a board and a
 * Gantt at the same time is a board.
 */
export function openGantts(root: RawTopic, hidden: ReadonlySet<string>): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (t: RawTopic): void => {
    if (ganttOf(t).open && !displayOf(t).open && !hidden.has(t.id) && canShowGantt(root, t)) out.set(t.id, t.id);
    for (const c of [...attached(t), ...detachedOf(t)]) walk(c);
  };
  walk(root);
  return out;
}

/** Shows Node [t] as a Gantt (a board there closes). Returns whether the file's data changed. */
export function openGantt(t: RawTopic): boolean {
  const closed = displayOf(t).open && closeBoard(t);
  return setGantt(t, { open: true }) || closed;
}
