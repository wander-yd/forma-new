// Measuring text while it is being typed. The saved text drops a trailing Enter or space
// (setNoteText / noteText), but the box must grow as soon as they are typed, as in OneNote.

import { MeasureNote } from './layout';

/**
 * A MeasureNote that, for the note being typed (topic [id]), measures [typed]
 * (what is in the editor, trailing Enter and spaces included) instead, with [own]
 * (the editor shows the text plain, so it is measured plain).
 */
export function typedNoteMeasure(measure: MeasureNote, id: string, typed: string, own: MeasureNote = measure): MeasureNote {
  const full = typed.replace(/\r\n?/g, '\n');
  return (t, cw, nid, doc) => (nid === id ? own(full, cw, nid, doc) : measure(t, cw, nid, doc));
}
