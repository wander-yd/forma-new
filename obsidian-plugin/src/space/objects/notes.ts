// The note box as a space object (refactor R8): a floating Node whose text is a note. The layout measures it (layout.ts,
// the note's own path; it is no panel) and gives its box noteLines; this draws it with its look. Typing in it is
// space/editing.ts, its grip, links and the phone's note page are space/gestures.ts: those are the note's own input
// rules, read from the box (noteLines), not a choice between kinds.

import type { Box } from '../../layout';
import type { Status } from '../../board/model';
import { NOTE_FLAG } from '../../note';
import type { SpaceObject } from './object';

/** How a note box is drawn (mapview/notebox.ts NoteDraw). */
export interface NoteLook {
  selected: boolean;
  hovered: boolean;
  /** Its editor is open: the text is the editor's, so none is drawn. */
  editing: boolean;
  /** Its text drawn with its formatting. */
  content?: SVGElement;
  grip: boolean;
  /** The round width handle (a selected note on a phone). */
  handle: boolean;
  scale: number;
  mobile: boolean;
  /** The note was a board (Kanban 6b): its Progress then. */
  progress?: { done: number; total: number } | null;
  /** The note was a board (Kanban 6c): a status mark by each card line. */
  marks?: { y: number; h: number; status: Status }[];
}

/** What drawing a note box asks of the view. */
export interface NoteBoxSurface {
  /** The note box's outline and text (mapview/notebox.ts drawNote). */
  drawNote(g: SVGGElement, rect: SVGRectElement, b: Box, look: NoteLook): void;
  /** Note [b]'s formatted text (mapview/noterender.ts). */
  content(b: Box): SVGElement;
  /** The note being typed in now, if any. */
  editing(): string | undefined;
  /** The selected Nodes. */
  selectedIds(): string[];
  hovered(): string | null;
  gripShown(b: Box): boolean;
  mobile(): boolean;
  /** The map's zoom. */
  scale(): number;
  /** The phone's note page is open and typed in. */
  pageTyping(): boolean;
  progress(id: string): { done: number; total: number } | null;
  /** The status marks by the lines of note [b] when it was a board (Kanban 6c); none for any other note. */
  marks?(b: Box): { y: number; h: number; status: Status }[];
}

export class NoteBoxes implements SpaceObject {
  readonly kind = 'note';
  readonly field = NOTE_FLAG;
  readonly placement = 'floating';

  constructor(private readonly s: NoteBoxSurface) {}

  draws(b: Box): boolean {
    return !!b.noteLines;
  }

  draw(g: SVGGElement, rect: SVGRectElement, b: Box, selected: boolean): void {
    const s = this.s, ed = s.editing(), mobile = s.mobile();
    s.drawNote(g, rect, b, {
      selected, hovered: s.hovered() === b.id, editing: b.id === ed,
      content: b.id === ed ? undefined : s.content(b),
      grip: s.gripShown(b), handle: mobile && selected && s.selectedIds().length === 1 && b.id !== ed && !s.pageTyping(),
      scale: s.scale(), mobile,
      progress: s.progress(b.id),
      marks: s.marks?.(b),
    });
  }
}
