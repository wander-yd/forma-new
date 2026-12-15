// What the note editor does with the pictures (and other attachment lines) in a note, as plain ProseMirror commands,
// so they are tested without a browser (pm.test.ts). An attachment is one block of its own (schema.ts embed).

import { EditorState, NodeSelection, TextSelection, Transaction } from 'prosemirror-state';
import { GapCursor } from 'prosemirror-gapcursor';
import { nodes } from './schema';

/**
 * The caret just after the attachment that ends at [end], to type on a line of its own. A blank line that is already
 * there takes it. Otherwise it is a gap cursor, even where the editor would not draw one by itself (text follows): the
 * note is not changed by the click, and the line is made when the first letter is typed, so a click that goes nowhere
 * leaves no blank line behind. (That line starts at depth 0; Tab indents it.)
 */
export function caretAfter(state: EditorState, end: number): Transaction {
  const next = state.doc.resolve(end).nodeAfter;
  if (next?.type === nodes.paragraph && next.content.size === 0) return state.tr.setSelection(TextSelection.create(state.doc, end + 1));
  return state.tr.setSelection(new GapCursor(state.doc.resolve(end)));
}

/** The smallest a picture can be dragged to, in px of the note. */
export const MIN_PICTURE = 16;

/**
 * The size a picture gets when its right edge ([corner] false) or bottom-right corner is dragged by [dx], [dy] (px of
 * the note, not of the screen). The shape stays: the width follows the pointer, the height comes from it. A corner
 * follows whichever way the pointer went further. Never smaller than MIN_PICTURE wide, never wider than [max].
 */
export function resizedPicture(start: { w: number; h: number }, d: { dx: number; dy: number }, max: number, corner: boolean): { w: number; h: number } {
  if (!(start.w > 0 && start.h > 0)) return start;
  const ratio = start.h / start.w;
  const fromY = d.dy / ratio;
  const dw = corner && Math.abs(fromY) > Math.abs(d.dx) ? fromY : d.dx;
  const w = Math.round(Math.min(Math.max(start.w + dw, MIN_PICTURE), Math.max(max, MIN_PICTURE)));
  return { w, h: Math.max(1, Math.round(w * ratio)) };
}

/** One top-level line of the note as it is drawn: where it sits in the document and on screen (px). [inline]: a picture, which sits in a row with its neighbours. */
export interface Slot {
  pos: number;
  end: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
  inline: boolean;
}

/**
 * Where a picture dropped at ([x], [y]) lands: a position between two lines. Over a picture the left half is before it
 * and the right half after it (pictures sit side by side); over text or in a gap, the upper half of the nearer line is
 * before it and the lower half after it. Beside a row of pictures it is after the last one. Above everything is the
 * start, below everything the end.
 */
export function dropSlot(blocks: readonly Slot[], x: number, y: number): number {
  if (blocks.length === 0) return 0;
  const first = blocks[0], last = blocks[blocks.length - 1];
  if (y < first.top) return first.pos;
  if (y > last.bottom) return last.end;
  // The line under the point, else the nearest by height; among a row's pictures, the nearest sideways.
  const dist = (b: Slot): number => (y < b.top ? b.top - y : y > b.bottom ? y - b.bottom : 0) * 1000 + (x < b.left ? b.left - x : x > b.right ? x - b.right : 0);
  let hit = blocks[0];
  for (const b of blocks) if (dist(b) < dist(hit)) hit = b;
  if (hit.inline) return x < (hit.left + hit.right) / 2 ? hit.pos : hit.end;
  return y < (hit.top + hit.bottom) / 2 ? hit.pos : hit.end;
}

/**
 * Moves the attachment that starts at [from] to the place [slot] (a position between lines, as dropSlot gives). Null when
 * there is no attachment there or it would stay where it is. The moved line stays selected. One transaction: one undo step.
 */
export function moveEmbed(state: EditorState, from: number, slot: number): Transaction | null {
  if (from < 0 || from >= state.doc.content.size) return null;
  const node = state.doc.nodeAt(from);
  if (!node || node.type !== nodes.embed) return null;
  const end = from + node.nodeSize;
  if (slot < 0 || slot > state.doc.content.size || (slot >= from && slot <= end)) return null;
  const tr = state.tr.delete(from, end);
  const at = slot > from ? slot - node.nodeSize : slot;
  tr.insert(at, node);
  return tr.setSelection(NodeSelection.create(tr.doc, at));
}
