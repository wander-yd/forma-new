// The note box as a space object (refactor R8): a floating Node whose text is a note. The layout measures it (layout.ts,
// the note's own path; it is no panel) and gives its box noteLines; this draws it with its look. Typing in it is
// space/editing.ts, its grip, links and the phone's note page are space/gestures.ts: those are the note's own input
// rules, read from the box (noteLines), not a choice between kinds.

import { type Box, NOTE } from '../../layout';
import type { Status } from '../../board/model';
import { NOTE_FLAG } from '../../note';
import type { ViewHost } from '../../viewhost';
import { type Span, dropPictures, gapAt, goesInNote } from '../../attach/intonote';
import { docOf } from '../../dockey';
import { detachedOf, findTopic } from '../../xmind';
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
  /** The mark of the .md it shows can be hit in a 44 px area (the one selected note on a phone). */
  docTouch?: boolean;
}

/** What drawing a note box asks of the view. */
export interface NoteBoxSurface {
  /** The note box's outline and text (mapview/notebox.ts drawNote). */
  drawNote(g: SVGGElement, rect: SVGRectElement, b: Box, look: NoteLook): void;
  /** Note [b]'s formatted text (mapview/noterender.ts). */
  content(b: Box): SVGElement;
  /**
   * What [content] gives for [b] now, as text (mapview/noterender.ts drawKey): the note box is kept on the page while it
   * and its look are the same (I2). Null: [content] would make another element. Absent: the note is drawn at every draw.
   */
  contentKey?(b: Box): string | null;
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
  /** A tap on something of a note box that shows an .md (EM3): opens the file, shows all of a long text or less of it, chooses another file. */
  docTap?(id: string, act: 'open' | 'more' | 'less' | 'choose' | 'props'): void;
}

/** Where free pictures would land in a note box: its id and the source line they take. */
export interface PictureDrop { note: string; line: number }

/** What taking free pictures asks of the view (F2, docs/design/free-attachments.md). */
export interface NotePictureSurface {
  /** The open document and its undo steps. */
  readonly host: Pick<ViewHost, 'doc' | 'change' | 'movedText'>;
  /** The note box under window point (x, y), and that point's height (px) below the top of its text; null over none. */
  noteAt(x: number, y: number): { box: Box; y: number } | null;
  /** Where each block of note [b] starts when it is drawn (px below the top of its text). */
  spans(b: Box): Span[];
  /** Shows the line where the pictures would go (map units: the note's left edge, its width and the height), or takes it away (null). */
  mark(at: { x: number; y: number; w: number } | null): void;
}

/** Is the text of note [b] there to draw? (Not while the .md it shows is missing or not read yet.) */
const shownText = (b: Box): boolean => !b.doc || b.doc.state === 'open';

export class NoteBoxes implements SpaceObject {
  readonly kind = 'note';
  readonly field = NOTE_FLAG;
  readonly placement = 'floating';

  constructor(private readonly s: NoteBoxSurface, private readonly pictures?: NotePictureSurface) {}

  draws(b: Box): boolean {
    return !!b.noteLines;
  }

  draw(g: SVGGElement, rect: SVGRectElement, b: Box, selected: boolean): void {
    const look = this.look(b, selected);
    this.s.drawNote(g, rect, b, { ...look, content: look.editing || !shownText(b) ? undefined : this.s.content(b) });
  }

  /** The mark and the row of a note box that shows an .md (mapview/notebox.ts draws them). */
  tapAt(target: EventTarget | null): (() => void) | null {
    const el = (target as Element | null)?.closest?.<SVGElement>('[data-forma="note-doc"]'), tap = this.s.docTap;
    const id = el?.dataset.id, act = el?.dataset.act as 'open' | 'more' | 'less' | 'choose' | 'props' | undefined;
    return tap && id && act ? () => tap(id, act) : null;
  }

  /** How note [b] looks now, all but its text. */
  private look(b: Box, selected: boolean): Omit<NoteLook, 'content'> {
    const s = this.s, ed = s.editing(), mobile = s.mobile();
    return {
      selected, hovered: s.hovered() === b.id, editing: b.id === ed,
      grip: s.gripShown(b), handle: mobile && selected && s.selectedIds().length === 1 && b.id !== ed && !s.pageTyping(),
      scale: s.scale(), mobile,
      progress: s.progress(b.id),
      marks: s.marks?.(b),
      ...(b.doc ? { docTouch: mobile && selected && s.selectedIds().length === 1 && !s.pageTyping() } : {}),
    };
  }

  /** What [draw] draws note [b] from: its look (the zoom only while it sizes a grip or a handle) and what its text is drawn from. */
  keyOf(b: Box, selected: boolean): string | null {
    const s = this.s;
    if (!s.contentKey) return null;
    const look = this.look(b, selected);
    const content = look.editing || !shownText(b) ? '' : s.contentKey(b);
    if (content === null) return null;
    return JSON.stringify([{ ...look, scale: look.grip || look.handle || look.docTouch ? look.scale : 0 }, content, ...(b.doc ? [b.doc, shownText(b) ? 0 : b.noteLines] : [])]);
  }

  // F2: free pictures let go on a note box become lines of its text, between two lines.

  /** Where free pictures [ids] would land at window point (x, y): a line shows between two lines of the note under it. */
  pictureDropAt(ids: string[], x: number, y: number): PictureDrop | null | undefined {
    const p = this.pictures;
    if (!p) return undefined;
    const hit = p.noteAt(x, y);
    if (!hit) { p.mark(null); return undefined; }
    // Over a note, pictures that show only part of themselves (cropped) cannot go in: they only move. (Elsewhere a cropped
    // picture is like any other: it may be let go on a Node.)
    const root = p.host.doc?.sheets[0].rootTopic;
    if (!root || !ids.every((id) => goesInNote(findTopic(root, id), detachedOf(root).some((x) => x.id === id)))) { p.mark(null); return null; }
    const b = hit.box;
    // A note being typed in takes its pictures through its editor, not from here.
    if (this.s.editing() === b.id || !shownText(b)) { p.mark(null); return null; }
    const height = b.doc?.textH ?? b.h - 2 * NOTE.padY;
    const gap = gapAt(p.spans(b), height, (b.noteText ?? '').split('\n').length, hit.y);
    p.mark({ x: b.x, y: b.y + NOTE.padY + gap.y, w: b.w });
    return { note: b.id, line: gap.line };
  }

  endDrop(): void {
    this.pictures?.mark(null);
  }

  /** Lets go of free pictures [ids] on the note: their lines go in, the picture Nodes go, one undo step; the note is selected. */
  pictureDropIn(ids: string[], to: PictureDrop): void {
    const p = this.pictures;
    this.pictures?.mark(null);
    if (!p?.host.doc) return;
    const root = p.host.doc.sheets[0].rootTopic, file = docOf(findTopic(root, to.note))?.file ?? null;
    p.host.change(() => dropPictures(root, to.note, ids, to.line, (l) => p.host.movedText(l, null, file)));
  }
}
