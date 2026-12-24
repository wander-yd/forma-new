// Free pictures and note boxes (F2, docs/design/free-attachments.md): what the map shows and does when a picture goes
// into a note box or comes out. The line where a dragged picture would land, the note under the pointer, and the two
// right-click actions (Put into note box, Take out of note box). The rules for the text and the Nodes are in
// attach/intonote.ts; the drag itself is space/nodedrag.ts, asked through the note box (space/objects/notes.ts).

import { type Box, NOTE, centreFor } from '../layout';
import type { MeasureNote } from '../layout';
import { DRAG_COLOUR } from '../drop';
import { type Span, freeToNote, isPlain, noteToFree } from '../attach/intonote';
import { addPictures, titleForNote } from '../attach/free';
import { setNoteText } from '../note/model';
import { deleteTopics } from '../edit';
import { detachedOf, findTopic } from '../xmind';
import { docOf } from '../dockey';
import type { ViewHost } from '../viewhost';
import type { TakenPicture } from '../space/editing';
import { addTag } from '../tags';
import type { Viewport } from '../space/viewport';
import type { NotePictureSurface } from '../space/objects/notes';

const SVG = 'http://www.w3.org/2000/svg';
const tenth = (n: number): number => Math.round(n * 10) / 10;

/** What this asks of the view. */
export interface NotePicturesView {
  readonly host: ViewHost;
  readonly viewport: Pick<Viewport, 'toWorld'>;
  /** The boxes as drawn now. */
  boxes(): readonly Box[];
  /** What the map is drawn on: the line goes here, and a redraw takes it away. */
  world(): SVGGElement;
  /** Where the map's drawing is in the window. */
  viewRect(): { left: number; top: number };
  scale(): number;
  /** Where each block of a note's text is drawn, for text [text] in a box [width] px wide (mapview/noterender.ts lineSpans). */
  lineSpans(text: string, width: number, from?: string): Span[];
  /** A note measured as plain text: the size its position is the centre of. */
  plain: MeasureNote;
  /** The element the map is in: a picture dragged out of the note open for typing is let go on it. */
  readonly contentEl: HTMLElement;
  /** Is a picture of the open note being dragged (note/editor.ts pictureDrag)? */
  draggingPicture(): boolean;
  /** The picture comes out of the open note, which closes without writing (space/editing.ts takePictureOut). */
  takePictureOut(): TakenPicture | null;
}

export class NotePictures {
  private line: SVGLineElement | null = null;

  constructor(private readonly view: NotePicturesView) {
    // A picture dragged out of the note being typed in, let go on empty space, becomes a free picture there.
    const el = view.contentEl;
    el.addEventListener('dragover', (e) => {
      if (!view.draggingPicture() || !this.blank(e)) return;
      e.preventDefault(); // allow the drop
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    });
    el.addEventListener('drop', (e) => {
      if (!view.draggingPicture() || !this.blank(e)) return;
      e.preventDefault();
      e.stopPropagation();
      this.dropOut(this.worldAt(e.clientX, e.clientY));
    });
  }

  private worldAt(x: number, y: number): { x: number; y: number } {
    const r = this.view.viewRect();
    return this.view.viewport.toWorld({ x: x - r.left, y: y - r.top });
  }

  /** Is the drop at [e] on empty space: not on the note's own editor and not on any Node, note or board? */
  private blank(e: DragEvent): boolean {
    const target = e.target as Element | null;
    // The map's own drawing only (not a toolbar or a panel over it), and not the note's own editor.
    if (!target?.closest?.('svg') || target.closest('.fn-editor-wrap')) return false;
    const p = this.worldAt(e.clientX, e.clientY);
    return !this.view.boxes().some((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
  }

  /**
   * The picture taken out of the open note lands as a free picture with its top-left corner at [at]: the note's text
   * without it and the new picture are one undo step. A note left with nothing goes too.
   */
  dropOut(at: { x: number; y: number }): void {
    const out = this.view.takePictureOut();
    if (out) this.place(out, at);
  }

  /** A picture taken out of a note lands on the space: see dropOut; [out].tags go on the note box with it. */
  place(out: TakenPicture, at: { x: number; y: number }): void {
    const v = this.view;
    if (!v.host.doc) return;
    v.host.change(() => {
      const sheet = v.host.doc!.sheets[0], t = findTopic(sheet.rootTopic, out.id);
      if (!t) return null;
      for (const tag of out.tags ?? []) addTag(t, tag);
      // A box left with nothing goes. One that carries more (a tag, a status) stays, empty, and so does one that shows
      // an .md: the file is still there.
      if (out.text.trim() === '' && !docOf(t) && isPlain(t)) deleteTopics(sheet.rootTopic, [out.id]);
      else setNoteText(t, out.text);
      return addPictures(sheet, [v.host.movedText(out.line, docOf(t)?.file ?? null, null)], { x: tenth(at.x), y: tenth(at.y) })[0] ?? null;
    });
  }
  /** The surface the note box asks about, for the pictures dragged onto it. */
  get surface(): NotePictureSurface {
    const v = this.view;
    return {
      host: v.host,
      noteAt: (x, y) => {
        const r = v.viewRect();
        const p = v.viewport.toWorld({ x: x - r.left, y: y - r.top });
        const box = v.boxes().find((b) => !!b.noteLines && !b.panel && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
        return box ? { box, y: p.y - (box.y + NOTE.padY) } : null;
      },
      spans: (b) => v.lineSpans(b.noteText ?? '', Math.max(0, b.w - 2 * NOTE.padX), b.doc?.file),
      mark: (at) => this.mark(at),
    };
  }

  /** The blue line where the pictures would go; null takes it away. */
  private mark(at: { x: number; y: number; w: number } | null): void {
    if (!at) { this.line?.remove(); this.line = null; return; }
    const world = this.view.world();
    if (!this.line || !this.line.isConnected) {
      this.line = world.ownerDocument.createElementNS(SVG, 'line');
      this.line.setAttribute('stroke', DRAG_COLOUR);
      this.line.setAttribute('stroke-linecap', 'round');
      this.line.style.pointerEvents = 'none';
      world.appendChild(this.line);
    }
    this.line.setAttribute('stroke-width', `${2 / this.view.scale()}`);
    this.line.setAttribute('x1', `${at.x}`);
    this.line.setAttribute('x2', `${at.x + at.w}`);
    this.line.setAttribute('y1', `${at.y}`);
    this.line.setAttribute('y2', `${at.y}`);
  }

  /** Free picture [id] becomes a note box that holds only it, the picture staying where it is drawn. One undo step. */
  putIntoNote(id: string): boolean {
    const v = this.view, b = v.boxes().find((x) => x.id === id);
    if (!b || !v.host.doc) return false;
    let done = false;
    v.host.change(() => {
      const t = findTopic(v.host.doc!.sheets[0].rootTopic, id);
      // (A picture child of a Node is not a free picture: it has no corner to keep.)
      if (!t || !detachedOf(v.host.doc!.sheets[0].rootTopic).includes(t)) return null;
      // The note's text starts a pad in from its box: the box's corner is up and left of the picture by that much.
      const size = v.plain(titleForNote(t), undefined, id);
      const c = centreFor(size, { x: b.x - NOTE.padX, y: b.y - NOTE.padY });
      if (!freeToNote(t, { x: tenth(c.x), y: tenth(c.y) }, true)) return null;
      done = true;
      return id;
    }, false, true);
    return done;
  }

  /** Note box [id], when it is only one picture, becomes a free picture where that picture is drawn. One undo step. */
  takeOut(id: string): boolean {
    const v = this.view, b = v.boxes().find((x) => x.id === id);
    if (!b || !v.host.doc) return false;
    let done = false;
    v.host.change(() => {
      const t = findTopic(v.host.doc!.sheets[0].rootTopic, id);
      if (!t || !noteToFree(t, { x: tenth(b.x + NOTE.padX), y: tenth(b.y + NOTE.padY) })) return null;
      done = true;
      return id;
    }, false, true);
    return done;
  }
}
