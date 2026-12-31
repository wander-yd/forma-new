// A phone's note page (mapview/notepage.ts) as the map screen uses it: what the page asks of the map, opening it, and where the
// view goes back to when it closes (docs/design/phone-notes.md). Part of the map screen (src/mapscreen.ts).
import { type RawTopic, findTopic } from '../xmind';
import { type Box, NOTE, hasNote } from '../layout';
import { noteOf } from '../note';
import { plainTitle } from '../note/words';
import { copyLineLinkItem } from '../viewmenu';
import { takesTags } from '../takes';
import { NotePage, bottomBarRoom } from '../mapview/notepage';
import { FlowScreen } from '../mapview/flowscreen';
import { flowOf, flowchartsReady } from '../note/diagram';
import { later } from '../vault/linkfiles';
import { fingerUsed } from '../mapview/ui';
import { readingOrder, toggleTask } from '../note/page';
import type { Pan } from '../space/viewport';
import type { Editing } from '../space/editing';
import { tagRows } from '../tagpick';
import { tagsOf } from '../tags';
import type { ScreenParts } from './parts';

/** The note page over the map: opening it, typing in it, and keeping it on the note the map shows. */
export class ScreenNotePages {
  constructor(private readonly s: Pick<ScreenParts, 'backlinks' | 'bars' | 'boxes' | 'cancelReveal' | 'contentEl' | 'editing' | 'filing' | 'host' | 'linkFiles' | 'links' | 'menus' | 'noteFiles' | 'otherLineIds' | 'pdfNotes' | 'pictures' | 'playCard' | 'render' | 'revealSoon' | 'shell' | 'viewport'>) {}

  /** A note box opened as a sheet from the bottom of the view (phones, mapview/notepage.ts). */
  page = this.make();

  /** A flowchart changed by tapping, over all of the view (a finger, mapview/flowscreen.ts). */
  flow = new FlowScreen(this.flowHost());

  /** The note page was open when the shell was last told (pageChanged). */
  private wasOpen = false;

  /** Where the view was when a card of a Sprint box opened its note's page: the view goes back there when the page closes (M5). */
  private sprintReturn: Pan | null = null;

  /** The Node whose page was opened to write its first note (Add note): it has none until something is typed. */
  private writing: string | null = null;

  /** Is [b] a note box with words to read (not one whose .md is missing or not read yet)? */
  private reads(b: Box): boolean { return !!b.noteLines && (!b.doc || b.doc.state === 'open'); }

  private noteBox(id: string): Box | undefined { return this.s.boxes.find((b) => b.id === id && this.reads(b)); }

  /** A Node (or a card) that holds a note, for the page opened from its icon or menu (NP3). */
  private holder(id: string): RawTopic | null {
    const root = this.s.host.doc?.sheets[0].rootTopic;
    const t = root && !this.noteBox(id) ? findTopic(root, id) : null;
    return t && (hasNote(t) || id === this.writing) ? t : null;
  }

  private textOf(id: string): string | null {
    if (!this.s.host.doc) return null;
    const t = this.noteBox(id)?.noteText ?? null;
    if (t !== null) return t;
    const held = this.holder(id);
    return held ? noteOf(held) : null;
  }

  private flowHost(): ConstructorParameters<typeof FlowScreen>[0] {
    const s = this.s;
    return {
      get contentEl() { return s.contentEl; }, // (asked later: the screen is made before the view's element is)
      text: (id) => this.textOf(id),
      // As typed text is written: a note box left empty goes away; a Node's note goes, not the Node.
      write: (id, text, before) => {
        if (this.holder(id)) this.s.editing.nodeNoteTyped(id, text, before, true);
        else this.s.editing.typed(id, text, before, true, null);
      },
      undo: () => this.s.host.undo(),
      openCode: (id, nth) => {
        const box = this.noteBox(id);
        // A phone types in the note's page; a tablet on the map, as for any note.
        if (box && !this.s.shell.platform.isPhone) {
          this.s.editing.start(box);
          this.s.editing.editorFor(id)?.openDiagramCode(nth);
        } else {
          this.typeIn(id);
          this.page.openCode(nth);
        }
      },
      notice: (message) => { this.s.shell.platform.notice(message); },
      icon: (el, name) => this.s.shell.platform.icon(el, name),
      room: () => bottomBarRoom(this.s.contentEl),
      changed: (open) => { s.shell.pageChanged?.(open, 'flow'); },
    };
  }

  /** A finger asked for diagram [nth] of note [id] full screen: a flowchart is changed there. False: it is only looked at. */
  showDiagram(id: string, nth: number, code: string): boolean {
    if (this.s.host.viewOnly || !flowOf(code)) return false;
    this.s.host.finishEditing?.(true); // what is typed is in the note before the screen reads it
    this.flow.open(id, nth);
    return this.flow.isOpen;
  }

  /** New flowchart asked for at [at] of the space: made once the drawer is ready (without it there would be only code to
   * look at), and said when it does not come soon. */
  askFlowchartAt(at: { x: number; y: number }): void {
    const doc = this.s.host.doc;
    void flowchartsReady(later(5000)).then((can) => {
      if (!can) this.s.shell.platform.notice(can === null ? 'Diagrams have not loaded yet. Try again' : 'Update Obsidian to make a flowchart');
      else if (this.s.host.doc === doc) this.newFlowchartAt(this.s.viewport.toScreen(at));
    });
  }

  /** New flowchart at [p] of the view: typed in the note with a mouse; for a finger made, and shown full screen, its first words typed. */
  newFlowchartAt(p: { x: number; y: number }): void {
    if (!fingerUsed(this.s.shell.platform)) { this.s.editing.newFlowchartAt(p); return; }
    const id = this.s.editing.makeFlowchartAt(p);
    if (!id) return;
    this.s.host.selected = id;
    this.s.render();
    this.flow.open(id, 0, true);
  }

  /** Is something over the map: the note page, or a flowchart? */
  get isOpen(): boolean { return this.page.isOpen || this.flow.isOpen; }

  /** The one on top closes (a phone's Back). */
  closeTop(): void {
    if (this.flow.isOpen) this.flow.close(); else this.page.close();
  }

  private make(): NotePage {
    const note = (id: string): Box | undefined => this.noteBox(id);
    const fileOf = (id: string | null): string | null => this.s.noteFiles.fileOf(id);
    const holder = (id: string): RawTopic | null => this.holder(id);
    const editing = (): Editing => this.s.editing;
    const host = (): ScreenParts['host'] => this.s.host;
    return new NotePage({
      contentEl: this.s.contentEl,
      pictures: (id) => (fileOf(id) === null ? this.s.pictures : this.s.pictures.of(fileOf(id))),
      filePath: (id) => fileOf(id) ?? this.s.shell.file()?.path ?? null,
      text: (id) => this.textOf(id),
      openDiagram: (id, nth, code) => this.showDiagram(id, nth, code),
      title: (id) => (note(id)?.title ?? plainTitle(holder(id)?.title ?? '')).split('\n')[0].trim(),
      nodeTitle: (id) => { const t = holder(id); return t ? plainTitle(t.title ?? '').trim() : null; },
      order: () => readingOrder(this.s.boxes.filter((b) => this.reads(b))),
      show: (id) => {
        this.s.host.selected = id;
        this.s.render();
        this.s.revealSoon('navigate');
      },
      get viewOnly() { return host().viewOnly; }, // (asked later: the page is made before the host is)
      playCard: (card, play) => this.s.playCard(card, play),
      lineMenu: (id, index, at, on) => {
        const root = this.s.host.doc?.sheets[0].rootTopic;
        const item = root ? copyLineLinkItem(root, id, index) : null;
        const items = [...(on ? this.s.pdfNotes.items(id, on) : []), ...(item ? [item] : [])];
        if (items.length > 0) this.s.menus.show(items, at);
      },
      pdfShown: this.s.shell.pdfs ? () => this.s.pdfNotes.soon() : undefined, // (the page is made before the PDF pages are)
      openPdf: (el) => this.s.pdfNotes.openPage(el),
      otherLineIds: (id) => this.s.otherLineIds(id),
      linked: (id) => this.s.backlinks.map().get(id) ?? [],
      openLinked: (b) => { this.page.close(); this.s.backlinks.open(b); },
      toggleTask: (id, n) => {
        const next = toggleTask(note(id)?.noteText ?? '', n);
        if (next !== null) this.s.host.setNoteBody(id, next); // one undo step; the redraw updates the page
      },
      openLink: (href, id) => this.s.links.open(href, false, id, true),
      write: (id, text) => { if (holder(id)) this.s.host.setNodeNote(id, text); else this.s.host.setNoteBody(id, text); },
      copyPicture: (id, target, crop) => { const from = fileOf(id); this.s.host.send({ do: 'copy-picture', target, ...(crop ? { crop } : {}), ...(from === null ? {} : { from }) }); },
      icon: (el, name) => this.s.shell.platform.icon(el, name),
      // As styleNote draws it (mapview/noterender.ts): 300 px in a note as wide as its text, else the box's own width.
      pictureRoom: (id) => { const w = note(id)?.customWidth; return w === undefined ? 300 : w - 2 * NOTE.padX; },
      links: (id) => { const file = fileOf(id); return file === null ? this.s.linkFiles : this.s.linkFiles.of(file); }, // (asked when typing starts: the page is made before the view's link files are)
      ownFile: (id) => fileOf(id) ?? this.s.shell.file()?.path ?? null,
      // A screenshot pasted while typing: saved as an attachment, its line goes in at the caret.
      pastePictures: (files, id) => this.s.bars.attachTool?.pastedLines(files, fileOf(id) ?? undefined) ?? Promise.resolve([]),
      notice: (message) => { this.s.shell.platform.notice(message); },
      get hardwareKeyboard() { return editing().hardware; },
      set hardwareKeyboard(on: boolean) { if (on) editing().hardwareKey(); else editing().softKey(); },
      // Typing in the page (P2): Obsidian's keys (Enter, Tab, Ctrl+B ...) go to its editor, and whatever needs the
      // map first (undo, another file, a closing view) ends it as any edit (space/editing.ts).
      typing: (id, editor, end) => {
        this.s.editing.pageTyping(editor && end ? { id, editor, end } : null);
        if (editor) this.s.render(); // no width handle on the note while it is typed in
        else this.s.bars.update(); // the redraw comes with the text (typed)
      },
      typed: (id, text, initial, save, picked) => {
        const box = note(id);
        if (!box && holder(id)) { this.s.editing.nodeNoteTyped(id, text, initial, save); return; } // a Node's note (NP4)
        this.s.editing.typed(id, text, initial, save, box ? { x: box.x, y: box.y } : null, picked);
      },
      // "#waiting" typed in the page tags the whole note box (a note takes tags, no priority). Not in a Node's note (NP4): its
      // tags are the Node's, set in its own place.
      tokens: (id) => {
        const first = this.s.host.doc?.sheets[0].rootTopic;
        if (!note(id) || !first || !takesTags(first, findTopic(first, id))) return undefined;
        // Looked up again at each use: the file may be replaced while the page is typed in (an undo, a sync).
        const now = () => { const root = this.s.host.doc?.sheets[0].rootTopic; return root ? { root, t: findTopic(root, id) } : null; };
        return {
          can: { tag: true, priority: false },
          rows: (query, others) => { const c = now(); return c?.t ? tagRows(c.root, [c.t], others, query) : []; },
          others: () => this.s.filing.otherTags(),
          has: (name) => { const t = now()?.t; return !!t && tagsOf(t).some((x) => x.toLowerCase() === name.toLowerCase()); },
        };
      },
      layoutChanged: () => {
        if (this.page.isOpen !== this.wasOpen) { this.wasOpen = this.page.isOpen; this.s.shell.pageChanged?.(this.wasOpen); }
        if (!this.page.isOpen) this.writing = null;
        if (!this.page.isOpen && this.sprintReturn) {
          const back = this.sprintReturn;
          this.sprintReturn = null;
          this.s.cancelReveal();
          this.s.viewport.jumpTo(back);
          this.s.render();
        }
        this.s.bars.update();
        if (this.page.isOpen && !this.page.isTyping) this.s.revealSoon('navigate');
      },
    });
  }

  /** A phone types in a note in its page (P2): opened on it if it is not showing it already, then typing. */
  typeIn(id: string): void {
    if (this.page.id !== id) this.open(id);
    this.page.startTyping();
    this.s.cancelReveal(); // opening the page asked to bring the note up above a half sheet: the page now covers the view
  }

  /** Add note: the page of Node [id], with no note yet, typed in at once. */
  write(id: string): void {
    this.page.close(); // (an earlier Add note's page: closing it forgets which Node was being written)
    this.writing = id;
    this.typeIn(id);
    if (this.page.id !== id) this.writing = null;
  }

  /** Opens note [id] as a page: selected, and brought up above the sheet. */
  open(id: string): void {
    this.s.host.finishEditing?.(true);
    this.s.host.selected = id;
    this.s.render();
    if (this.s.boxes.some((b) => b.id === id && b.noteLines && !this.reads(b))) return; // (its .md is not there)
    this.page.open(id);
  }

  /** Opens note [id] of a Sprint box's card as a page: closing it goes back to where the view was (M5). */
  openFromSprint(id: string): void {
    const pan = this.s.viewport.pan; // the page brings the note into view; closing it comes back to the list
    this.open(id);
    if (this.page.isOpen) this.sprintReturn = pan;
  }

  /** Closing the page does not bring the view back any more. */
  forgetReturn(): void { this.sprintReturn = null; }

  /** The view goes elsewhere (Show Sprint, another file): the page closes and nothing brings the view back. */
  leave(): void {
    this.forgetReturn();
    this.flow.close();
    this.page.close();
  }

  /** The page follows the file (a tick, an undo, a note deleted) and the selection (a link, another note tapped). */
  sync(): void {
    this.flow.sync();
    const page = this.page;
    if (!page.isOpen) return;
    const sel = this.s.host.selected;
    if (sel && sel !== page.id && this.s.boxes.some((b) => b.id === sel && this.reads(b))) page.showNote(sel);
    else page.sync();
  }

  /** A phone shows the note in its page, scrolled to block [index] with a flash (a link to a line). A desktop has the map. */
  showLine(id: string, index: number): void {
    if (!this.s.shell.platform.isPhone) return;
    this.page.open(id);
    this.page.showLine(index);
  }
}
