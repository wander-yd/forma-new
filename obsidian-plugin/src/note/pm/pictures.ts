// What the note editor does with the pictures (and other attachment lines) in a note, as plain ProseMirror commands,
// so they are tested without a browser (pm.test.ts). An attachment is one block of its own (schema.ts embed); among the
// words of a Node's title it is inline (inline_embed).

import { EditorState, NodeSelection, TextSelection, Transaction } from 'prosemirror-state';
import { GapCursor } from 'prosemirror-gapcursor';
import { nodes, schema } from './schema';
import { embedText, inlineNodes, titleInline, titleLine } from './convert';
import { parseEmbedLine } from '../syntax/embed';
import { readInline } from '../markdown';
import { isTitleFile } from '../titletext';
import { resizeRect } from '../../attach/resize';
import { type Size, storedSize } from '../../attach/imagesize';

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

/** Is [state]'s selection one attachment (a line of its own, or a file among a title's words)? Its place, else null. */
export function selectedFile(state: EditorState): number | null {
  const sel = state.selection;
  return sel instanceof NodeSelection && (sel.node.type === nodes.embed || sel.node.type === nodes.inline_embed) ? sel.from : null;
}

/**
 * After a paste: an attachment that was put in is not left selected, the caret goes on after it (so typing does not
 * replace it, and Enter is a new line or ends the title rather than show its link).
 */
export function pastAttachment(tr: Transaction): Transaction {
  const sel = tr.selection;
  if (!(sel instanceof NodeSelection)) return tr;
  if (sel.node.type === nodes.inline_embed) return tr.setSelection(TextSelection.create(tr.doc, sel.to));
  if (sel.node.type !== nodes.embed) return tr;
  return tr.setSelection(caretAfter(EditorState.create({ doc: tr.doc }), sel.to).selection);
}

/**
 * The attachment at [pos] rewritten as [value], what was typed in its link field. A ![[...]] stays an attachment; other
 * words take its place as words (in a title, any files among them are still shown); nothing takes it away. [next]: the
 * caret goes on after it. Null when there is no attachment there or nothing changes.
 */
export function writeSource(state: EditorState, pos: number, value: string, title: boolean, next: boolean): Transaction | null {
  const node = pos >= 0 && pos < state.doc.content.size ? state.doc.nodeAt(pos) : null;
  if (!node || (node.type !== nodes.embed && node.type !== nodes.inline_embed)) return null;
  const inline = node.type === nodes.inline_embed;
  const typed = value.trim();
  const after = (tr: Transaction, end: number): Transaction => {
    if (!next) return tr;
    if (inline) return tr.setSelection(TextSelection.create(tr.doc, end));
    // (A state of the new document alone: applying [tr] to [state] would run the editor's plugins.)
    return tr.setSelection(caretAfter(EditorState.create({ doc: tr.doc }), end).selection);
  };
  if (typed === embedText(node)) {
    if (!next) return null;
    return after(state.tr, pos + node.nodeSize).scrollIntoView();
  }
  const e = parseEmbedLine(typed);
  if (e && (!title || isTitleFile(e.target))) {
    const attrs = { ...node.attrs, target: e.target, alias: e.alias ?? null, width: e.width ?? null, height: e.height ?? null, crop: e.crop ?? null, ...(inline ? { raw: typed } : {}) };
    const tr = state.tr.setNodeMarkup(pos, undefined, attrs);
    return after(next ? tr : tr.setSelection(NodeSelection.create(tr.doc, pos)), pos + node.nodeSize).scrollIntoView();
  }
  const end = pos + node.nodeSize;
  if (inline) {
    const words = typed === '' ? [] : titleInline(typed).map((n) => n.mark(node.marks.reduce((set, m) => m.addToSet(set), n.marks)));
    const tr = state.tr.replaceWith(pos, end, words);
    return after(tr, tr.mapping.map(end)).scrollIntoView();
  }
  const line = typed === '' ? null : title ? titleLine(typed)
    : nodes.paragraph.create({ depth: node.attrs.depth as number, lid: node.attrs.lid as string | null }, inlineNodes(readInline(typed)));
  const only = state.doc.childCount === 1;
  const tr = line ? state.tr.replaceWith(pos, end, line) : only ? state.tr.replaceWith(pos, end, schema.node('paragraph')) : state.tr.delete(pos, end);
  // Words: the caret at their end. Taken away: where it was.
  const at = line ? pos + line.nodeSize - 1 : Math.min(pos, tr.doc.content.size);
  return tr.setSelection(line ? TextSelection.create(tr.doc, at) : TextSelection.near(tr.doc.resolve(at), -1)).scrollIntoView();
}

/**
 * The picture at [pos] back at the size a new one is stored at: its file's own shape ([natural]), at most 300 wide. A
 * file that says no size of its own (some SVG) loses the size in its line. Null when there is no picture there or
 * nothing changes. The picture stays selected.
 */
export function resetPictureSize(state: EditorState, pos: number, natural: Size | null): Transaction | null {
  const node = pos >= 0 && pos < state.doc.content.size ? state.doc.nodeAt(pos) : null;
  if (!node || node.type !== nodes.embed) return null;
  const size = storedSize(natural);
  const width = size?.w ?? null, height = size?.h ?? null;
  if (node.attrs.width === width && node.attrs.height === height) return null;
  const tr = state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, width, height });
  return tr.setSelection(NodeSelection.create(tr.doc, pos));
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
  const { w, h } = resizeRect({ x: 0, y: 0, ...start }, corner ? 'se' : 'e', d.dx, d.dy, MIN_PICTURE, Math.max(max, MIN_PICTURE));
  return { w, h };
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
