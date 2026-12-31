// A new note made by double-clicking (or double-tapping) empty space, like Xmind's floating topic and OneNote's
// note box, and the floating Node that "New Node" makes there. Plain functions: the view decides when, and keeps the undo step (see Editing.newNoteAt in space/editing.ts).

import { RawSheet, RawTopic } from './xmind';
import { newId, parentOf } from './edit';
import { setNoteText } from './note';

/** Two taps on empty space this close in time (ms) make a double tap. */
export const DOUBLE_TAP_MS = 350;
/** …and this close together (px): a finger or a hand never lands on exactly the same spot. */
export const DOUBLE_TAP_SLOP = 30;

export interface BlankTap { x: number; y: number; t: number }

/** Is [next], a tap on empty space, the second half of a double tap that began with [prev]? */
export function isDoubleBlankTap(prev: BlankTap | null, next: BlankTap): boolean {
  if (!prev) return false;
  const dt = next.t - prev.t;
  return dt >= 0 && dt < DOUBLE_TAP_MS && Math.hypot(next.x - prev.x, next.y - prev.y) <= DOUBLE_TAP_SLOP;
}

/**
 * Adds an empty floating note whose top-left corner is [corner] (sheet coordinates), [size] being how big an empty
 * note is drawn (positions are centres). Returns its id.
 */
export function addNoteAt(sheet: RawSheet, corner: { x: number; y: number }, size: { w: number; h: number }): string {
  const t: RawTopic = { id: newId(), title: '' };
  setNoteText(t, ''); // marks it as a note
  t.position = { x: Math.round((corner.x + size.w / 2) * 10) / 10, y: Math.round((corner.y + size.h / 2) * 10) / 10 };
  floatOn(sheet, t);
  return t.id;
}

function floatOn(sheet: RawSheet, t: RawTopic): void {
  const root = sheet.rootTopic;
  root.children ??= {};
  const list = (root.children.detached as RawTopic[] | undefined) ?? [];
  list.push(t);
  root.children.detached = list;
}

/** Adds an empty floating Node (no note) whose centre is [centre] (sheet coordinates). Returns its id. */
export function addNodeAt(sheet: RawSheet, centre: { x: number; y: number }): string {
  const t: RawTopic = { id: newId(), title: '' };
  t.position = { x: Math.round(centre.x * 10) / 10, y: Math.round(centre.y * 10) / 10 };
  floatOn(sheet, t);
  return t.id;
}

/** Takes note or floating Node [id] out of the sheet again, as if it had never been made. Unknown ids are ignored. */
export function removeNote(sheet: RawSheet, id: string): void {
  const at = parentOf(sheet.rootTopic, id);
  if (!at) return;
  const kids = at.parent.children!;
  (kids[at.list] as RawTopic[]).splice(at.index, 1);
  if (at.list === 'detached' && (kids.detached as RawTopic[]).length === 0) delete kids.detached; // adding it may have made the list
}
