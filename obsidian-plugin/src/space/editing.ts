// Typing on the map: the text box over a Node's title, the note editor over a note on a desktop (note/editor.ts), and
// the note a double tap made that nothing was typed in yet. A phone types a note in its note page instead
// (mapview/notepage.ts, P2): the page lends its editor here ([pageTyping]) and hands the text back ([typed]). One edit
// is open at a time; it starts and ends here. Moved out of view.ts (refactor R7c, docs/design/code-architecture.md).
//
// This asks the view for what it needs through [EditingSurface]: the document and its undo steps (ViewHost), where the
// map is (the viewport, read only), the drawing, and what the note editor needs from the vault. It never moves the map
// and has no timer of its own: it asks for a reveal with its reason (space/viewport.ts decides whether the map moves).
// The cards of a board have their own editors (mapview/localboards.ts); they lend this the open one
// ([lend]) so its keys reach it.

import { ownText } from '../note/pasted';
import { Box, MeasureNote, NOTE, NOTE_MARK, centreFor, endRoom, positionOf, textLeft, whenRoom } from '../layout';
import { EDITOR_WRAP_SLACK } from '../notelook';
import { noteText, setNoteText } from '../note';
import { deleteTopics, newId } from '../edit';
import { addLine } from '../connectors';
import { addNodeAt, addNoteAt } from '../newnote';
import { textareaCaretRect } from './caret';
import { NoteEditor } from '../note/editor';
import { newFlowchart } from '../note/diagram';
import type { PicturesOf } from '../attach/shown';
import { docOf } from '../dockey';
import { titleFile } from '../store/fold';
import type { LinkSource } from '../note/linkindex';
import { RawTopic, attached, findTopic } from '../xmind';
import { hasFileKey } from '../filekey';
import { pageHint } from '../page';
import { childPicture } from '../attach/free';
import { canTakeOutAs } from '../attach/intonote';
import { baseName } from '../attach/embed';
import type { Crop } from '../attach/crop';
import { hasFiles } from '../note/titlehtml';
import type { PendingNote, ViewHost } from '../viewhost';
import { font } from './font';
import { TAG } from '../tagrow';
import { addTag, tagsOf } from '../tags';
import { tagRows } from '../tagpick';
import { type Picked } from '../viewmenu';
import { takesPriority, takesTags } from '../takes';
import { takesWhen } from '../whenmarks';
import type { When } from '../when';
import type { Priority } from '../board/priority';
import { TitleLinks, TitleTokens } from './titletokens';
import { openLinkDialog } from '../note/linkdialog';
import { ensureNoteStyles } from '../note/css';
import { wikiOf } from '../note/wikilink';
import { holdsPicture, linkOfPicked, linkablePicked, linkedText, pickWholeForLink, toggleMark } from '../note/titlemarks';
import { titleLinkSelection } from '../note/pm/commands';
import type { RevealReason, Viewport } from './viewport';

/** The Node or note being typed in and its text so far: the map is laid out with it, live (Xmind's editing preview). */
export interface EditPreview {
  id: string;
  text: string;
  /** A note (all its text, in the note editor), not a Node's title. */
  note?: boolean;
  /** A Node's title that holds a table, typed in the note editor (desktop): the Node stays a table Node while it is open. */
  table?: boolean;
  /** A Node's title typed in the note editor (desktop, A2): measured from the editor (space/measure.ts). */
  title?: boolean;
  /** Such a title of a Node made from a note: its sized pictures and tables widen the Node, as they widen a note box. */
  asNote?: true;
  /** A note's (or a floating Node's) top-left corner when the edit began: it stays there while it grows right and down. */
  anchor?: { x: number; y: number };
  /** A time taken from the words typed (TD3; only set once one was): the map shows its label at once. */
  when?: When;
  /** The Node's tags with the ones picked while typing "#word" (only set once one was picked): the map shows them at once. */
  tags?: string[];
  /** The priority picked while typing "!1" (only set once one was picked). */
  priority?: Priority;
}

/** A picture that leaves a note: the note's text without it and the line that goes onto the space. */
export interface TakenPicture { id: string; text: string; line: string; tags?: string[] }

/** Between a note box and the picture taken out to its right (map units). */
const TAKEN_GAP = 20;


/** The part of the note editor a key from Obsidian's keymap needs (the cards of a board lend theirs). */
type OpenEditor = Pick<NoteEditor, 'linkBoxOpen' | 'key' | 'insertLines' | 'saveFiles' | 'view' | 'dom' | 'text' | 'removeEmbed' | 'embedLine' | 'tokens' | 'lineId' | 'linkable' | 'pictureAt' | 'pasteContent' | 'openLinkBox' | 'tableBar' | 'watch' | 'focus' | 'titleMode' | 'command' | 'settle' | 'caretRect' | 'typeFirstStep' | 'openDiagramCode'>;

/** What typing on the map asks of the view. */
export interface EditingSurface {
  /** The open document, its selection and undo steps, and the close action of the open edit (viewhost.ts). */
  readonly host: ViewHost;
  /** Where the map is on screen. Read only here: an editor sits over its Node. */
  readonly viewport: Pick<Viewport, 'tx' | 'ty' | 'scale' | 'toWorld'>;
  /** The view's element: the editors go in it, and it takes the keys back when one closes. */
  readonly container: HTMLElement;
  /**
   * The page a text box is made in: the app's own (main window's), also for a view in a pop-out window. An element
   * made there is a text box to every `instanceof HTMLTextAreaElement` in the map's code, wherever it is shown.
   */
  readonly page: Document;
  /** The map's drawing (a click on a note becomes a place in its text). */
  svg(): SVGSVGElement;
  /** A phone or tablet: a note is typed in its note page there, not on the map. */
  mobile(): boolean;
  /** A phone: opens note [id] in its page (if it is not open) and starts typing there. */
  typeInPage(id: string): void;
  /** Px at the top of the view that the format bar covers (0 when it is not there): the editors' own bars keep below it. */
  topInset(): number;
  /** Draws a Lucide icon into an element (the small bar beside selected words uses the top bar's icons). */
  icon?(el: HTMLElement, name: string): void;
  /** The tags of the other Forma files, for the list that "#" opens in a title. */
  otherTags(): Promise<string[]>;
  /** The map whose top box is [id] has its place in the file now: the session's shift that held a board's corner goes (space/pins.ts). */
  unpin(id: string): void;
  /** The boxes as drawn now. */
  boxes(): readonly Box[];
  /** The map laid out from [root] as it is saved (no text being typed). */
  layout(root: RawTopic): Box[];
  /** A note's size as plain text (an empty new note's first size). */
  plainNote: MeasureNote;
  /** Draws the map and its chrome again. */
  render(): void;
  /** The note being typed in still measures the size it is drawn at: nothing on the map moves (space/render.ts). */
  typedKeepsSize(): boolean;
  updateChrome(): void;
  /** Asks the viewport to show the caret in a moment, and says why ([reason], see RevealReason). */
  revealSoon(reason: RevealReason): void;
  cancelReveal(): void;
  /** Is the phone's soft keyboard up (the typing bar knows)? */
  keyboardOpen(): boolean;
  /** A link in the note being typed in was followed; [from]: that note. */
  openLink(href: string, newTab: boolean | undefined, from: string | undefined): void;
  /** The open file's path, none for a file not saved yet. */
  ownFile(): string | null;
  /** Where a link can lead to (the Ctrl+K box). */
  readonly links: LinkSource;
  /** Files pasted while typing, saved as attachments: their lines, as the text of the file [from] has them (left out: the open one). */
  pastePictures(files: File[], from?: string): Promise<string[]>;
  notice?(message: string): void;
  /** The pictures notes show. */
  readonly pictures: PicturesOf;
  /** A picture full screen, over the whole view (ui/pictureview.ts). */
  showPicture(src: string, alt: string, crop?: Crop): void;
  /** Where PDF lines show their pages: called when one is drawn in an editor, so that its picture is put on it. */
  readonly pdfShown?: () => void;
  /** A diagram's drawing full screen, in the same viewer. */
  showDiagram(svg: Element, at?: { id: string; nth: number; code: string }): void;
  /** A note box that is only one picture becomes that picture, where it is drawn (mapview/notepictures.ts). */
  takeOutNote(id: string): void;
  /**
   * The picture line [out] taken out of note [out].id lands as a free picture with its corner at [at]; [out].text is the
   * note without it, and [out].tags the ones picked while typing. One undo step.
   */
  placePicture(out: TakenPicture, at: { x: number; y: number }): void;
  /** Right-click on block [index] of note [id] while it is typed in: the menu at [at] (px of the page). */
  lineMenu(id: string, index: number, at: { x: number; y: number }): void;
  /** The line ids of the file's note boxes other than [id]. */
  otherLineIds(id: string): Set<string>;
}

export class Editing {
  /** A note just made by a double tap, or a Node made by New Node, and not typed in yet. */
  private pendingNote: PendingNote | null = null;
  /** The open editor's element, if any (moved with the map when the keyboard opens): a text box, or the note editor's. */
  private editingInput: HTMLElement | null = null;
  /** The note editor while a note is edited on desktop (note/editor.ts), or the one a board's card lent. */
  private richEditor: OpenEditor | null = null;
  /** Editor kept focused between topics when adding from the typing bar (no keyboard flash). */
  private handoffInput: HTMLTextAreaElement | null = null;
  /** Seen a hardware key (KeyboardEvent.code set); new editors then skip the soft keyboard. */
  private hardwareKeyboard = false;
  /** Inserts a line break in the open title editor (Ctrl/Cmd+Enter via Obsidian's keymap). */
  private editorNewline: (() => void) | null = null;
  /** Tab / Shift+Tab in the open editor (null when no box is open). */
  private editorIndent: ((back: boolean) => void) | null = null;
  /** The topic being edited and the text typed so far (laid out live, Xmind's editing preview). */
  private editingPreview: EditPreview | null = null;
  /** Puts the title editor over its topic's text; set while editing. */
  private placeEditor: (() => void) | null = null;
  /** The note typed in in the phone's note page, while it is. */
  private pageNote: string | null = null;
  /** A picture of the open note picked up with the mouse (F2): where it is in the note, and its line. */
  private pictureDragged: { pos: number; line: string } | null = null;
  /** The link box of the title in the text box (A3), while it is open. */
  private titleLinkBox: HTMLElement | null = null;

  constructor(private readonly view: EditingSurface) {}

  // ------------------------------------------------------------ what the view reads

  /** The Node or note being typed in and its text so far, null when nothing is. */
  get preview(): Readonly<EditPreview> | null { return this.editingPreview; }
  /** The open editor's element (a text box, or the note editor's), null when none is open on the map. */
  get input(): HTMLElement | null { return this.editingInput; }
  /** The title being typed in the text box (a phone, a picture Node), null when none is (or the note editor is open). */
  get titleBox(): HTMLTextAreaElement | null {
    const input = this.editingInput;
    return input && isTextBox(input) && !this.richEditor ? input : null;
  }
  /** The open note editor: the map's own, or the one of a board's card. */
  get editor(): OpenEditor | null { return this.richEditor; }

  /** A board's card opened ([editor]) or closed (null) its own note editor: the keys of Obsidian's keymap go to it. */
  lend(editor: OpenEditor | null): void {
    this.richEditor = editor;
    this.view.updateChrome(); // the bar at the top follows the editor that has the keys
  }

  /** Is a picture of the open note being dragged (it may be let go on empty space)? */
  get draggingPicture(): boolean { return this.pictureDragged !== null && this.richEditor !== null && this.pendingNote?.id !== this.editingPreview?.id; }

  /**
   * The picture being dragged was let go outside the note (F2): it comes out of the note, and the edit ends without
   * writing, so that the caller writes the note's text and the free picture as one undo step. Returns the note's id,
   * its text without the picture, and the picture's line; null when nothing was being dragged.
   */
  takePictureOut(): TakenPicture | null {
    const d = this.pictureDragged, ed = this.richEditor, id = this.editingPreview?.id;
    this.pictureDragged = null;
    // A note just made and not typed in yet has no undo step of its own: it stays as it is.
    if (!d || !ed || !id || this.pendingNote?.id === id || !ed.removeEmbed(d.pos)) return null;
    const text = ed.text, tags = ed.tokens?.picks.tags.slice();
    this.view.host.finishEditing?.(false);
    return { id, text, line: d.line, ...(tags?.length ? { tags } : {}) };
  }

  /**
   * The Take out button of the picture at [pos] of note box [id]: the picture goes onto the space to the right of the
   * box. A box that is only this picture goes, and the picture stays where it is (Take out of note box).
   */
  private takeOutOfNote(id: string, pos: number): void {
    const ed = this.richEditor, host = this.view.host;
    const b = this.view.boxes().find((x) => x.id === id);
    const root = host.doc?.sheets[0].rootTopic, t = root ? findTopic(root, id) : null;
    const line = ed?.embedLine(pos);
    if (!ed || !b || !t || !line || this.editingPreview?.id !== id) return;
    const tags = ed.tokens?.picks.tags.slice();
    // (A tag picked just now is on the box as soon as it is written: such a box stays.)
    if (!tags?.length && canTakeOutAs(t, ed.text)) {
      host.finishEditing?.(true);
      this.view.takeOutNote(id);
      return;
    }
    // A note just made: what it holds is written first, so there is a note to take the picture out of.
    if (this.pendingNote?.id === id) this.typed(id, ed.text, '', true, { x: b.x, y: b.y });
    if (!ed.removeEmbed(pos)) return;
    const text = ed.text;
    host.finishEditing?.(false);
    this.view.placePicture({ id, text, line, ...(tags?.length ? { tags } : {}) }, { x: b.x + b.w + TAKEN_GAP, y: b.y + NOTE.padY });
  }

  /** The map moved or was drawn again: the open editor stays over its Node. */
  place(): void { this.placeEditor?.(); }

  /** A key with a code was pressed on the map: a hardware keyboard is in use (see the Enter rule in [start]). */
  hardwareKey(): void { this.hardwareKeyboard = true; }
  /** A finger on the text: the soft keyboard is wanted again. */
  softKey(): void { this.hardwareKeyboard = false; }
  /** Is a hardware keyboard in use (new editors then skip the soft keyboard)? */
  get hardware(): boolean { return this.hardwareKeyboard; }

  /**
   * The phone's note page began typing in note [id] with [editor] ([end] closes it, keeping the text or not), or
   * ended (null). Obsidian's keys go to that editor, and whatever needs the map first ends it as any edit.
   */
  pageTyping(typing: { id: string; editor: OpenEditor; end: (save: boolean) => void } | null): void {
    this.richEditor = typing?.editor ?? null;
    this.pageNote = typing?.id ?? null;
    this.view.host.finishEditing = typing?.end ?? null;
  }

  /**
   * Where the caret of the open editor is, in px of the view: what a reveal keeps on screen while typing. Null when
   * no editor is open.
   */
  caret(): { x: number; y: number; w: number; h: number } | null {
    const input = this.editingInput;
    if (this.richEditor) {
      // A note can be taller than the viewport. Revealing its entire box would
      // centre it after each pause in typing and push the first line off screen.
      const caret = this.richEditor.caretRect();
      const cr = this.view.container.getBoundingClientRect();
      return { x: caret.left - cr.left, y: caret.top - cr.top, w: caret.width, h: caret.height };
    }
    if (input) {
      // On-screen size: the editor may be scaled down with a transform (start).
      const ir = isTextBox(input) ? textareaCaretRect(input, this.view.container) : input.getBoundingClientRect();
      const cr = this.view.container.getBoundingClientRect();
      return { x: ir.left - cr.left, y: ir.top - cr.top, w: ir.width, h: ir.height };
    }
    return null;
  }

  /** The note editor typing in note [id] (on the map, or in the phone's note page), null when that note is not being typed in. */
  editorFor(id: string): OpenEditor | null {
    const typing = this.editingPreview?.id ?? this.pageNote;
    return this.richEditor && typing === id ? this.richEditor : null;
  }

  /**
   * Text pasted for the note [id] goes in at the caret when that note is open in the note editor. Not into a Node's title
   * being typed (A2): files dropped on a Node are placed as they always were (beside it), as with the text box.
   */
  insert(id: string, text: string): boolean {
    const typing = this.editingPreview?.id ?? this.pageNote; // on the map, or in the phone's note page
    if (!this.richEditor || typing !== id || this.richEditor.titleMode) return false;
    this.richEditor.insertLines(text);
    return true;
  }

  // ------------------------------------------------------------ keys Obsidian's keymap hands over
  // Each returns true when the key is not used here (Obsidian then goes on with it), false when it was.

  /** Ctrl/Cmd+Enter: a line break in the open editor. */
  enterKey(e: KeyboardEvent): boolean {
    if (this.richEditor?.linkBoxOpen) return true; // the link box's own Enter
    // The editor runs a key once, whoever passes it on; a key it has no use for goes on to Obsidian.
    if (this.richEditor) return !this.richEditor.key(e);
    if (!this.editorNewline) return true; // not typing: leave it to Obsidian
    this.editorNewline();
    return false;
  }

  /** Tab / Shift+Tab ([back]) while a box is open indent its text. */
  tabKey(e: KeyboardEvent, back: boolean): boolean {
    if (this.richEditor?.linkBoxOpen) return true;
    if (this.richEditor) return !this.richEditor.key(e);
    if (!this.editorIndent) return true; // not typing: leave it to Obsidian
    this.editorIndent(back);
    return false;
  }

  /** One of the note editor's own keys (pm/commands.ts). */
  editorKey(e: KeyboardEvent): boolean {
    // Not typing in a note, or typing in its link box: leave the key alone.
    if (!this.richEditor || this.richEditor.linkBoxOpen) return true;
    return !this.richEditor.key(e);
  }

  // ------------------------------------------------------------ starting and ending an edit

  // ------------------------------------------------------------ links and marks in a title (A3)

  /**
   * Add link… on Node [box]: its title opens for typing with the link box. A title of one line is picked whole, so its
   * words become the link; in any other the link goes in at the end. Desktop: the note editor's own box (Ctrl+K); a
   * phone (and a picture Node): the same box over the text box.
   */
  addLink(box: Box): void {
    this.start(box);
    if (this.editingPreview?.id !== box.id) return;
    const ed = this.richEditor;
    if (ed?.titleMode) {
      titleLinkSelection(ed.view.state, (tr) => ed.view.dispatch(tr));
      ed.openLinkBox();
      return;
    }
    const input = this.titleBox;
    if (!input) return;
    const v = input.value;
    // As titleLinkSelection: only a line of words is picked whole (a picture written in it would become the link's words).
    if (pickWholeForLink(v)) input.setSelectionRange(0, v.length);
    else input.setSelectionRange(v.length, v.length);
    this.linkTitle();
  }

  /** The typing bar's B or I for the title in the text box: ** or * around the picked words, or off them when they have it. */
  markTitle(mark: 'bold' | 'italic'): void {
    if (this.richEditor?.titleMode) { this.richEditor.command(mark === 'bold' ? 'Mod-b' : 'Mod-i'); return; }
    const input = this.titleBox;
    if (!input) return;
    const e = toggleMark(input.value, input.selectionStart, input.selectionEnd, mark);
    this.replaceInTitle(input, e.from, e.to, e.insert);
    input.setSelectionRange(e.selFrom, e.selTo);
  }

  /**
   * The typing bar's 🔗 for the title in the text box: the link box (the note editor's, linkdialog.ts; it fills the screen
   * on a phone) with the picked words; OK writes them as a link at their place. The title stays open.
   */
  linkTitle(): void {
    if (this.richEditor?.titleMode) { this.richEditor.openLinkBox(); return; }
    const input = this.titleBox;
    if (!input || this.titleLinkBox) return;
    // Spaces at the edges of the picked words stay outside the link.
    const raw = input.value.slice(input.selectionStart, input.selectionEnd);
    let from = input.selectionStart + (raw.length - raw.trimStart().length);
    const to = Math.max(from, input.selectionEnd - (raw.length - raw.trimEnd().length));
    // A picture among the picked words is never made a link's words, nor are words that cut through signs (half of
    // **milk**): the link goes in after them instead.
    if (holdsPicture(input.value.slice(from, to)) || !linkablePicked(input.value, from, to)) from = to;
    const picked = input.value.slice(from, to);
    const now = linkOfPicked(picked);
    const links = this.view.links, parent = this.view.container;
    const wiki = wikiOf(now.href);
    const r = input.getBoundingClientRect(), pr = parent.getBoundingClientRect();
    ensureNoteStyles(input.ownerDocument); // the box's look (also on a map with no note drawn yet)
    const dialog = openLinkDialog({
      doc: input.ownerDocument, parent,
      at: { left: r.left - pr.left, top: r.bottom - pr.top + 4 },
      full: this.view.mobile(),
      text: now.text,
      href: now.href,
      label: wiki === null ? null : links.label(wiki),
      search: (q) => links.search(q),
      done: (made) => {
        if (made?.claim) links.claim?.(made.claim);
        this.closeTitleLink();
        if (this.editingInput !== input) return;
        input.focus({ preventScroll: true });
        if (!made) { input.setSelectionRange(from, to); return; }
        const text = linkedText(picked, made.text, made.href);
        this.replaceInTitle(input, from, to, text);
        input.setSelectionRange(from + text.length, from + text.length);
      },
      left: (to) => {
        if (this.titleLinkBox !== dialog.box) return; // closed already
        this.closeTitleLink();
        // The focus went somewhere else than the title: the title ends, as a blur of the text box ends it.
        if (to !== input && this.editingInput === input) this.view.host.finishEditing?.(true);
      },
    });
    this.titleLinkBox = dialog.box;
    dialog.focus();
    // A link to a place of another file shows its name once that file has been read.
    if (wiki !== null && links.ready) {
      void links.ready(wiki).then(() => {
        const name = links.label(wiki);
        if (name && this.titleLinkBox === dialog.box) dialog.setLabel(name);
      });
    }
  }

  /** Is the link box of the title in the text box open? */
  get titleLinkOpen(): boolean { return this.titleLinkBox !== null; }

  private closeTitleLink(): void {
    const box = this.titleLinkBox;
    this.titleLinkBox = null;
    box?.remove();
  }

  /**
   * Puts [text] in place of [from, to) of the title's text box as typing does, so the text box's own undo (Ctrl+Z) can
   * take it back; where the page cannot, the text is set and the change is told as typing would tell it.
   */
  private replaceInTitle(input: HTMLTextAreaElement, from: number, to: number, text: string): void {
    input.focus({ preventScroll: true });
    input.setSelectionRange(from, to);
    const doc = input.ownerDocument;
    // (insertText is the only way to change a text box that its own undo keeps.)
    const before = input.value;
    const typed = typeof doc.execCommand === 'function' && text !== '' && doc.execCommand('insertText', false, text);
    if (typed && input.value !== before) return; // (whatever listened to the typing may have changed it further)
    input.setRangeText(text, from, to, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /** A title is typed where the typing bar's B, I and link work on it: the text box, or a phone's note editor. */
  get titleTyped(): boolean {
    return this.titleBox !== null || this.richEditor?.titleMode === true;
  }

  /** Typing bar: keep the title being typed, then [add] the next topic (it opens in the same text box). */
  handOver(add: () => void): void {
    // Keep the same focused text box for the new topic, so the keyboard
    // stays up (Xmind does not flash it either).
    this.handoffInput = this.editingInput && isTextBox(this.editingInput) ? this.editingInput : null;
    this.view.host.finishEditing?.(true);
    add();
    if (this.handoffInput) {
      // Nothing was added (e.g. no selection): close it properly.
      this.handoffInput.remove();
      this.handoffInput = null;
      this.view.container.focus({ preventScroll: true });
    }
  }

  /**
   * A double tap on empty space at [p] (map-view coordinates): an empty floating note whose text starts there,
   * open for typing. Nothing is recorded until something is typed: an empty note goes away without a trace, and one
   * with text is a single undo step that makes the note (see finish in start). [from]: a line comes to it from this thing,
   * in the same step, and goes with it.
   */
  newNoteAt(p: { x: number; y: number }, from?: string): void { this.newNote(p, '', from); }

  /**
   * New Node on empty space at [p] (map-view coordinates): an empty floating Node centred there, open for typing. As with
   * a new note, nothing is recorded until something is typed: an empty one goes away, one with words is one undo step.
   */
  newNodeAt(p: { x: number; y: number }): void {
    const host = this.view.host;
    if (!host.doc || host.viewOnly) return;
    host.finishEditing?.(true);
    this.view.cancelReveal();
    host.bus.emit('change');
    const centre = this.view.viewport.toWorld(p);
    this.openPending(host.beginNewNote((sheet) => addNodeAt(sheet, centre)));
  }

  /** New flowchart: the same with a flowchart of one step in it, whose words are typed at once. It stays as it is made. */
  newFlowchartAt(p: { x: number; y: number }): void {
    if (this.newNote(p, newFlowchart())) this.richEditor?.typeFirstStep();
  }

  /** The same for a finger, which changes it full screen (mapview/flowscreen.ts): the note is made, as one undo step, and not opened. Its id. */
  makeFlowchartAt(p: { x: number; y: number }): string | null {
    const pending = this.addNewNote(p, newFlowchart());
    if (pending) this.view.host.commitNewNote(pending);
    return pending?.id ?? null;
  }

  /** A new note with [text] in it at [p], open for typing. */
  private newNote(p: { x: number; y: number }, text: string, from?: string): boolean {
    return this.openPending(this.addNewNote(p, text, from));
  }

  /** Opens the note or Node just made ([pending]) for typing; false when there is none, or it cannot be shown. */
  private openPending(pending: PendingNote | null): boolean {
    if (!pending) return false;
    this.pendingNote = pending;
    this.view.render();
    const box = this.view.boxes().find((b) => b.id === pending.id);
    if (box) this.start(box);
    else this.discardPendingNote();
    return !!box;
  }

  /** Puts a new note with [text] into the sheet at [p]; not in history until it is committed. */
  private addNewNote(p: { x: number; y: number }, text: string, from?: string): PendingNote | null {
    const host = this.view.host;
    if (!host.doc || host.viewOnly) return null;
    host.finishEditing?.(true);
    this.view.cancelReveal();
    host.bus.emit('change');
    // The text starts just under the finger (the caret where it tapped, as in OneNote), so the finger is inside the
    // new editor: a phone's mouse events after the tap then land on it and do not take the focus away.
    const k = this.view.viewport.scale, slack = 4;
    const corner = this.view.viewport.toWorld({ x: p.x - (NOTE.padX * k + slack), y: p.y - (NOTE.padY * k + slack) });
    // (the host keeps the map from before the note: the undo step, if the note is typed in)
    const pending = host.beginNewNote((sheet) => {
      const id = addNoteAt(sheet, corner, this.view.plainNote('', undefined));
      const t = text === '' ? null : findTopic(sheet.rootTopic, id);
      if (t) {
        setNoteText(t, text);
        const b = this.view.layout(sheet.rootTopic).find((x) => x.id === id);
        if (b) t.position = centreFor(b, corner);
      }
      if (from !== undefined) addLine(sheet, from, id, newId());
      return id;
    });
    return pending;
  }

  /** Takes a new note or Node that was never typed in out of the sheet, leaving no undo step. */
  private discardPendingNote(): void {
    const host = this.view.host;
    const pending = this.pendingNote;
    this.pendingNote = null;
    if (!pending || !host.doc) return;
    host.dropNewNote(pending);
    this.view.render();
    this.view.updateChrome(); // the dark menu was drawn for the note that is gone
  }

  /**
   * The title typed in Node [id] that New Node just made: it is made with it, as one undo step. Nothing typed, or Escape
   * ([save] false), and it goes away without a trace.
   */
  private typedNewNode(pending: PendingNote, text: string, save: boolean, picked?: Picked, place?: (t: RawTopic) => void): void {
    // As for a note: a Node whose only words were picked as tags keeps them as typed, not a blank Node with chips.
    if (save && picked && picked.tags.length > 0 && text.trim() === '') { text = picked.tags.map((name) => `#${name}`).join(' '); picked = undefined; }
    if (!save || (text.trim() === '' && !picked)) { this.discardPendingNote(); return; }
    this.pendingNote = null;
    this.view.host.commitNewNode(pending, text, picked, place);
  }

  /**
   * What was typed in note [id] (it opened with [initial]) is written as one undo step: a note made by a double tap is
   * made with it ([corner]: where it was made), a note left empty goes away (OneNote; not one that shows an .md: the file
   * is empty then), an unchanged one stays.
   * [save] false drops the typing (and a new note with it). The note editor on the map ends here, and so does the
   * phone's note page.
   */
  typed(id: string, text: string, initial: string, save: boolean, corner: { x: number; y: number } | null, picked?: Picked): void {
    const host = this.view.host;
    // A note whose only words were picked as tags would be empty and go away with them: its words stay as typed instead.
    if (save && picked && text.trim() === '') { text = picked.tags.map((name) => `#${name}`).join(' '); picked = undefined; }
    const pending = this.pendingNote?.id === id ? this.pendingNote : null;
    if (pending && host.doc) {
      if (!save || text.trim() === '' || !corner) this.discardPendingNote();
      else this.commitPendingNote(pending, text, corner, picked);
    } else if (save && text.trim() === '' && host.doc && !docOf(findTopic(host.doc.sheets[0].rootTopic, id))) {
      const root = host.doc.sheets[0].rootTopic;
      host.change(() => deleteTopics(root, [id]), false, true);
    } else if (save && (text !== initial || picked)) host.setNoteBody(id, text, picked);
    else this.view.render();
  }

  /**
   * What was typed in the note of Node [id] (NP4: in the hover window, or the phone's page; it opened with [initial]) is
   * written as one undo step. Only the note changes: a note typed empty takes the note away and never deletes the Node.
   */
  nodeNoteTyped(id: string, text: string, initial: string, save: boolean): void {
    if (save && text !== initial) this.view.host.setNodeNote(id, text);
    else this.view.render();
  }

  /** The first text of a note made by a double tap: one undo step back to before the note existed. */
  private commitPendingNote(pending: PendingNote, text: string, corner: { x: number; y: number }, picked?: Picked): void {
    this.pendingNote = null;
    const root = this.view.host.doc!.sheets[0].rootTopic;
    const t = findTopic(root, pending.id);
    if (!t) { this.view.render(); return; }
    setNoteText(t, text);
    if (picked) for (const name of picked.tags) addTag(t, name); // a note box takes tags, no priority
    const b = this.view.layout(root).find((x) => x.id === pending.id);
    if (b) t.position = centreFor(b, corner);
    this.view.host.commitNewNote(pending);
  }

  /** Opens [box] for typing. [at]: where the note was clicked (map-view coordinates), so the caret starts there. */
  start(box: Box, at?: { x: number; y: number }): void {
    const host = this.view.host, container = this.view.container, viewport = this.view.viewport;
    if (host.viewOnly || box.panel || (box.doc && box.doc.state !== 'open')) return; // (an .md that is not there has nothing to type in)
    if (host.finishEditing) host.finishEditing(true); // one title editor at a time
    // A note edits all its text (title, then body) in the note editor, formatted: on a desktop over the note, on a
    // phone in its note page (P2). The text box below is for titles only.
    if (box.noteLines) {
      const noteTopic = host.doc ? findTopic(host.doc.sheets[0].rootTopic, box.id) : null;
      if (this.view.mobile()) this.view.typeInPage(box.id);
      else this.startNoteEditor(box, noteTopic ? noteText(noteTopic) : box.title, at);
      return;
    }
    // A Node whose title holds a table is typed in the note editor too (desktop), so its cells are edited as in a note
    // (Tab, rows and columns, colours); the text goes back into the title. A phone keeps the plain text box.
    // A Node drawn as the note box it was made from (a list, a heading) is typed as that note was.
    if ((box.tableTitle || box.rich?.asNote) && !this.view.mobile()) {
      this.startNoteEditor(box, box.title, at, box.tableTitle ? 'table' : 'asNote');
      return;
    }
    const topicRoot = host.doc?.sheets[0].rootTopic;
    const topic = topicRoot ? findTopic(topicRoot, box.id) : null;
    const home = topicRoot ? titleFile(topicRoot, box.id) : null; // the .md the title is in: its links and pictures are as seen from there
    // Every other Node title is typed in the note editor too on a desktop (design node-title-editing.md, A2): bold,
    // highlight, links, both format bars, formatted paste. A picture Node keeps the text box (its title is its picture
    // line), and so does a phone (the typing bar hands one text box from Node to Node).
    // A title that shows pictures or files is typed there on a phone too, so they stay shown while it is typed
    // (refactor step 5): the text box could only show their ![[...]].
    // A page's title keeps the text box too: it is the file's name, plain words (docs/design/page-space.md).
    const files = !box.tableTitle && hasFiles(box.title);
    const textBox = !files && (this.view.mobile() || !!(topic && (hasFileKey(topic) || childPicture(topic) !== null)));
    if (!box.page && !this.handoffInput && !textBox) {
      this.startNoteEditor(box, box.title, at, 'title');
      return;
    }
    const initial = box.title;
    const f = font(box.depth);
    const doc = this.view.page;
    // Reuse the editor handed over by the typing bar, else make a new one.
    const reused = this.handoffInput;
    this.handoffInput = null;
    const input = reused ?? doc.createElement('textarea');
    const listeners = new AbortController();
    input.value = initial;
    // An empty page title shows the file's name in grey, as the drawn title does.
    input.placeholder = box.page ? pageHint(host.ownPath) : '';
    this.editingPreview = { id: box.id, text: initial };
    Object.assign(input.style, {
      position: 'absolute',
      boxSizing: 'border-box',
      margin: '0',
      fontWeight: `${f.weight}`,
      fontFamily: 'sans-serif',
      lineHeight: '1.3',
      tabSize: '4',
      color: box.depth === 0 ? '#fff' : 'var(--forma-text-normal)',
      outline: 'none',
      boxShadow: 'none',
      overflow: 'hidden',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
      zIndex: '10',
      resize: 'none',
    } as Partial<CSSStyleDeclaration>);
    // Xmind: the editor sits exactly over the topic's text, with no border,
    // background or padding, and the topic's own text is hidden (the view's render).
    // Android will not draw text under 14px, so the editor is laid out k
    // times larger and scaled back down with a transform: it always matches
    // the topic, at any zoom.
    const place = (): void => {
      const b = this.view.boxes().find((x) => x.id === box.id);
      if (!b) return;
      const sc = viewport.scale;
      const k = Math.max(1, 14 / (f.size * sc));
      Object.assign(input.style, {
        left: `${viewport.tx + textLeft(b, f.padX) * sc}px`,
        top: `${viewport.ty + (b.y + f.padY) * sc}px`,
        // A hair of slack so the browser wraps where wrap.ts did, not sooner. More than a pixel
        // let a word that wrap.ts had pushed down jump back up when a note was clicked.
        // (With a time label the box holds it, and the marks after it: the text stops before them, so it never runs under the label.)
        width: `${((b.w - 2 * f.padX - (b.num?.w ?? 0) - (b.when ? whenRoom(b) + (b.noteMark ? NOTE_MARK.reserve : 0) + endRoom(b) : 0)) * sc + EDITOR_WRAP_SLACK) * k}px`,
        // The chips of its tags sit under the text: the editor stops above them.
        height: `${(b.page ? b.page.textH : b.h - 2 * f.padY - (b.tags ? TAG.above + TAG.h : 0)) * sc * k}px`,
        padding: '0',
        fontSize: `${f.size * sc * k}px`,
        background: 'none',
        border: 'none',
        borderRadius: '0',
        transformOrigin: '0 0',
        transform: k > 1 ? `scale(${1 / k})` : '',
      } as Partial<CSSStyleDeclaration>);
    };
    // Each change re-lays out the map with the typed text, then re-places the editor.
    let tokens: TitleTokens | null = null;
    let linking: TitleLinks | null = null;
    const update = (): void => {
      if (this.editingPreview?.id !== box.id) return;
      this.editingPreview.text = input.value;
      // What was picked from "#word" and "!1" shows at once, and is written with the title when it closes.
      const picks = tokens?.picks;
      if (picks && picks.tags.length > 0) this.editingPreview.tags = [...tagsOf(topic!), ...picks.tags];
      else delete this.editingPreview.tags;
      if (picks?.priority !== undefined) this.editingPreview.priority = picks.priority;
      else delete this.editingPreview.priority;
      if (picks?.time) this.editingPreview.when = picks.time.when;
      else delete this.editingPreview.when;
      this.view.render(); // ends with the view's applyTransform, which calls place
    };
    const insertNewline = (): void => {
      if (box.page) { finish(true); return; } // a page's title takes no line break (see Enter below)
      input.setRangeText('\n', input.selectionStart, input.selectionEnd, 'end');
      update();
      this.view.revealSoon('caret');
    };
    // A title has nothing to indent, but Tab must not leave the box (and picks what the list offers).
    const indent = (back: boolean): void => {
      if (back) return;
      if (linking?.open) linking.pickCurrent(); else tokens?.pickCurrent();
    };
    input.addEventListener('input', () => {
      update();
      this.view.revealSoon('caret'); // Keep the caret visible as the text grows.
    }, { signal: listeners.signal });
    // A screenshot or picture copied from another app: saved as an attachment, its embed line goes in at the caret
    // (replacing what is selected), where the map draws it among the words of the title. Words on the clipboard win
    // (Word and web pages carry a picture of what they copied). Without this the browser pastes nothing of a picture.
    input.addEventListener('paste', (e) => {
      // A Forma copy with pictures: its plain text has the words only, the text as written rides in the HTML.
      const written = ownText(e.clipboardData?.getData('text/html'));
      if (written !== null) {
        e.preventDefault();
        input.setRangeText(written, input.selectionStart, input.selectionEnd, 'end');
        update();
        this.view.revealSoon('caret');
        return;
      }
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.size > 0 && f.type.startsWith('image/'));
      if (files.length === 0 || (e.clipboardData?.getData('text/plain') ?? '').trim() !== '') return;
      e.preventDefault();
      // Where the picture goes is the selection at the paste, unless the words changed while the file was saved.
      const typed = input.value, from = input.selectionStart, to = input.selectionEnd;
      void this.view.pastePictures(files, home ?? undefined).then((lines) => {
        if (lines.length === 0 || this.editingInput !== input) return; // the title was closed while the file was saved
        const same = input.value === typed;
        input.setRangeText(lines.join('\n'), same ? from : input.selectionStart, same ? to : input.selectionEnd, 'end');
        update();
        this.view.revealSoon('caret');
      }).catch(() => undefined); // saving reports its own failures (linesFor's notice)
    }, { signal: listeners.signal });
    // Hardware keyboard in use: open without the soft keyboard (Xmind does
    // not pop it up either). A finger tap on the box brings it back.
    input.inputMode = this.view.mobile() && this.hardwareKeyboard ? 'none' : '';
    input.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      this.hardwareKeyboard = false;
      input.inputMode = '';
    }, { signal: listeners.signal });
    if (!reused) container.appendChild(input);
    // "#word", "!1" (docs/design/typing-tags-priority.md, I2) and a time's words (todoist-style.md, TD3) in the title: not
    // in a title that can take none of them.
    const can = topicRoot && topic && !box.page ? { tag: takesTags(topicRoot, topic), priority: takesPriority(topicRoot, topic) } : null;
    const timed = !!(topicRoot && topic && !box.page && takesWhen(topicRoot, topic));
    if (can && (can.tag || can.priority || timed)) {
      tokens = new TitleTokens(input, {
        parent: container,
        can,
        ...(timed ? { time: (line: string, caret: number) => host.offerTime(line, caret) } : {}),
        rows: (query, others) => tagRows(host.doc!.sheets[0].rootTopic, [topic!], others, query),
        others: () => this.view.otherTags(),
        has: (name) => tagsOf(topic!).some((x) => x.toLowerCase() === name.toLowerCase()),
        changed: () => { update(); this.view.revealSoon('caret'); },
        caret: () => this.caret(),
        above: this.view.mobile(),
      }, listeners.signal);
    }
    // "[[" lists the places to link to. Not in a page's title: it is the file's name.
    const links = home === null ? this.view.links : this.view.links.of?.(home) ?? this.view.links;
    if (!box.page && links) {
      linking = new TitleLinks(input, {
        parent: container,
        source: () => links,
        self: box.id,
        changed: () => { update(); this.view.revealSoon('caret'); },
        caret: () => this.caret(),
        above: this.view.mobile(),
      }, listeners.signal);
    }
    const placeAll = tokens || linking ? () => { place(); tokens?.place(); linking?.place(); } : place;
    this.placeEditor = placeAll;
    update();
    // preventScroll: otherwise the browser scrolls the whole view to the
    // box and every button slides off-screen.
    input.focus({ preventScroll: true });
    input.select();

    let done = false;
    const finish = (save: boolean): void => {
      if (done) return;
      done = true;
      this.view.cancelReveal();
      listeners.abort();
      this.closeTitleLink();
      if (host.finishEditing === finish) host.finishEditing = null; // a card editor may own it by now
      this.editingInput = null;
      this.editorNewline = null;
      this.editorIndent = null;
      if (this.editingPreview?.id === box.id) this.editingPreview = null;
      if (this.placeEditor === place || this.placeEditor === placeAll) this.placeEditor = null;
      // A page's title is one line: words pasted on several lines are joined.
      const text = box.page ? input.value.replace(/\s*\n\s*/g, ' ') : input.value;
      const picked = tokens?.picked();
      tokens?.destroy();
      linking?.destroy();
      if (this.handoffInput !== input) {
        input.remove();
        // Give the keys back to the map (Tab / Enter after typing a title).
        container.focus({ preventScroll: true });
      }
      this.view.updateChrome();
      const made = this.pendingNote?.id === box.id ? this.pendingNote : null;
      if (made) this.typedNewNode(made, text, save, picked);
      else if (save && (text !== box.title || picked)) host.setTitle(box.id, text, picked);
      else this.view.render(); // show the topic's own text again
    };
    // Enter, as in Xmind (the XMind research notes (not published)): hardware Enter finishes,
    // soft-keyboard Enter inserts a line break. Enter itself cannot tell
    // them apart (the phone's Gboard sends code "Enter" like a hardware
    // key), so use what came before: other soft keys have code "" while
    // hardware keys carry a code. Ctrl/Cmd+Enter arrives through the view
    // Scope (enterKey); Shift+Enter also inserts a line break.
    input.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (linking?.key(e) || tokens?.key(e)) { e.stopPropagation(); return; } // a list, or a pick takes it back
      if (e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation(); // before other plugins' Tab hotkeys
        indent(e.shiftKey);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const hardware = !this.view.mobile() || this.hardwareKeyboard || !this.view.keyboardOpen();
        // A page's title is one line (a file's name): Enter always ends it, the phone's too.
        if (box.page) finish(true);
        else if (e.ctrlKey || e.metaKey || e.shiftKey || !hardware) insertNewline();
        else finish(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      } else if (e.code && e.key !== 'Backspace') {
        this.hardwareKeyboard = true; // see the Enter rule above
      }
    }, { signal: listeners.signal });
    input.addEventListener('blur', (e) => {
      // Into the title's own link box (A3): the title stays open.
      const to = e.relatedTarget as globalThis.Node | null;
      if (this.titleLinkBox && to && this.titleLinkBox.contains(to)) return;
      finish(true);
    }, { signal: listeners.signal });
    // A title with cards or pictures shrinks to its text here, so the mouse press the browser makes of the tap that
    // opened it can land beside the text box; it must not take the focus from it. The next real press may.
    const opening = new AbortController();
    listeners.signal.addEventListener('abort', () => opening.abort());
    container.addEventListener('mousedown', (e) => { if (e.target !== input) e.preventDefault(); }, { capture: true, signal: opening.signal });
    container.addEventListener('pointerdown', () => opening.abort(), { capture: true, signal: opening.signal });
    host.finishEditing = finish;
    this.editingInput = input;
    this.editorNewline = insertNewline;
    this.editorIndent = indent;
    this.view.updateChrome();
    this.view.revealSoon('editor');
  }

  /**
   * A note in the note editor (note/editor.ts): over the note, at the zoom, looking just like it. The map lays the
   * note out with the text being typed, so it grows live; closing saves it as one undo step, as the text box does.
   */
  private startNoteEditor(box: Box, initial: string, at?: { x: number; y: number }, mode: 'note' | 'table' | 'title' | 'asNote' = 'note'): void {
    // [mode]: a note box's text, a Node's title that is a table (A1), a Node made from a note (typed as a note, drawn as
    // the Node), or any other Node's title (A2). [look]: it has the Node's own type, padding and tags.
    const asTitle = mode !== 'note', title = mode === 'title', look = title || mode === 'asNote';
    const host = this.view.host, container = this.view.container, viewport = this.view.viewport;
    const doc = container.ownerDocument;
    const mobile = this.view.mobile();
    let done = false;
    // "#waiting" typed in the note tags the whole note box (docs/design/typing-tags-priority.md, I3); no priority there.
    // A Node's table title takes none: words typed in a table cell never start a pick.
    const first = host.doc?.sheets[0].rootTopic, firstTopic = first ? findTopic(first, box.id) : null;
    // The .md that the words are in (the note box's own, or the one the Node's title is in): links and pictures are as seen from there.
    const home = box.doc?.file ?? (mode !== 'note' && first ? titleFile(first, box.id) : null);
    // Looked up again at each use: the file may be replaced while the note is typed in (an undo, a sync).
    const now = () => { const root = host.doc?.sheets[0].rootTopic; return root ? { root, topic: findTopic(root, box.id) } : null; };
    // A Node's title takes what the text box offered: tags and a priority, where the Node takes them.
    const can = !first || !firstTopic || mode === 'table' ? null
      : look ? { tag: takesTags(first, firstTopic), priority: takesPriority(first, firstTopic) }
      : takesTags(first, firstTopic) ? { tag: true, priority: false } : null;
    // A time's words, in a Node's title only (a note box has no time).
    const timed = look && !!(first && firstTopic && takesWhen(first, firstTopic));
    const tokens = can && (can.tag || can.priority || timed) ? {
      parent: container,
      can,
      ...(timed ? { time: (line: string, caret: number, plain?: readonly { from: number; to: number }[]) => host.offerTime(line, caret, plain) } : {}),
      rows: (query: string, others: string[]) => { const c = now(); return c?.topic ? tagRows(c.root, [c.topic], others, query) : []; },
      others: () => this.view.otherTags(),
      has: (name: string) => { const t = now()?.topic; return !!t && tagsOf(t).some((x) => x.toLowerCase() === name.toLowerCase()); },
      changed: () => { showPicks(); this.view.render(); },
      above: this.view.mobile(),
    } : undefined;
    // What was picked shows at once, as the chips at the note's foot, and is written with the text when it closes.
    const showPicks = (): void => {
      const p = editor.tokens?.picks;
      if (this.editingPreview?.id !== box.id) return;
      const t = now()?.topic;
      if (p && p.tags.length > 0 && t) this.editingPreview.tags = [...tagsOf(t), ...p.tags];
      else delete this.editingPreview.tags;
      if (p?.priority !== undefined) this.editingPreview.priority = p.priority;
      else delete this.editingPreview.priority;
      if (p?.time) this.editingPreview.when = p.time.when;
      else delete this.editingPreview.when;
    };
    // [asTitle]: a Node's table title; closing writes the title (not a note), and only when something was changed, so
    // a table written another way is not rewritten by looking at it.
    let touched = false;
    const editor = new NoteEditor(doc, initial, {
      tokens,
      changed: (text, moveCaret) => {
        if (this.editingPreview?.id !== box.id) return;
        showPicks();
        touched = true;
        this.editingPreview.text = text;
        // A key that leaves the note its size moves nothing on the map: only the editor shows it (a redraw of a big map, with
        // note boxes and Sprint boxes in it, took most of each key). The editor stays where it is: place() keeps its bars there.
        // What a redraw would also have refreshed does not change with the letters: the top bar follows the editor itself
        // (watch), the outline, minimap and branch tabs read the saved file and the layout, and the phone's note page is not
        // in use (a phone types notes there). A note something else shows as it is typed is drawn again (typedKeepsSize).
        if (mode === 'note' && this.view.typedKeepsSize()) place();
        else this.view.render(); // ends with the view's applyTransform, which calls place
        // A size drag does not move the caret: the view stays where the user put it (R2).
        this.view.revealSoon(moveCaret ? 'caret' : 'resize');
      },
      openLink: (href, newTab) => this.view.openLink(href, newTab, this.editingPreview?.id),
      ownFile: () => home ?? this.view.ownFile(),
      links: home === null ? this.view.links : this.view.links.of?.(home) ?? this.view.links,
      suggest: { parent: container, above: this.view.mobile(), self: box.id },
      // The line with an attachment's link is in the editor: the note box or Node is laid out around it, its corner kept.
      resized: () => {
        if (this.editingPreview?.id !== box.id) return;
        // A letter typed in the line that leaves the note its size moves nothing on the map (as for the note's own text).
        if (mode === 'note' && this.view.typedKeepsSize()) { place(); return; }
        this.view.render();
        this.view.revealSoon('resize');
      },
      left: () => finish(true),
      // A note keeps what was typed; a Node's plain title drops it, as the text box did (a table keeps it, A1).
      escape: () => finish(!title),
      // A title ends with Enter, as in XMind; Shift+Enter and Ctrl+Enter start a new line. So does Enter on a phone's
      // soft keyboard, as in its text box.
      ...(title ? { titleEnter: () => {
        if (mobile && !this.hardwareKeyboard && this.view.keyboardOpen()) return false;
        finish(true);
        return true;
      } } : {}),
      // A phone's title (one with files): its link box fills the screen, and a selected file has a button for its link.
      ...(title && mobile ? { touch: { linkScreen: () => container } } : {}),
      // A screenshot pasted while typing: saved as an attachment, its line goes in at the caret.
      pastePictures: (files) => this.view.pastePictures(files, home ?? undefined),
      pdfShown: this.view.pdfShown,
      notice: (m) => this.view.notice?.(m),
      // A picture dragged out of a Node's table title is not taken out: the drop writes a note box's text (notepictures.ts).
      ...(asTitle ? {} : { pictureDrag: (d: { pos: number; line: string } | null) => { this.pictureDragged = d; } }),
      // The buttons over a selected picture: a note box's, on a desktop (design picture-tools.md).
      ...(asTitle || mobile ? {} : { pictureTools: {
        fullScreen: (target: string, crop?: Crop) => {
          const url = (home === null ? this.view.pictures : this.view.pictures.of(home)).url(target);
          if (!url) return;
          finish(true); // the viewer has the keys: nothing is typed under it
          this.view.showPicture(url, baseName(target), crop);
        },
        copy: (target: string, crop?: Crop) => host.send({ do: 'copy-picture', target, ...(crop ? { crop } : {}), ...(home === null ? {} : { from: home }) }),
        takeOut: (pos: number) => this.takeOutOfNote(box.id, pos),
        open: (target: string) => this.view.openLink(target, true, this.editingPreview?.id),
      } }),
      showDiagram: (svg, at) => {
        finish(true); // the viewer has the keys: nothing is typed under it
        this.view.showDiagram(svg, at && box.noteLines ? { id: box.id, ...at } : undefined); // (a title's chart is only looked at)
      },
      // Line links belong to notes: a Node's title has none.
      ...(asTitle ? {} : { lineMenu: (index: number, at: { x: number; y: number }) => this.view.lineMenu(box.id, index, at), otherLineIds: () => this.view.otherLineIds(box.id) }),
    }, home === null ? this.view.pictures : this.view.pictures.of(home));
    const wrap = editor.dom;
    wrap.dataset.pdfOwner = box.id;
    // The central Node's table sits on its dark fill: the editor gets the same white page as the drawn table (render.ts).
    if (mode === 'table') wrap.classList.toggle('fn-central-table', box.depth === 0);
    // A title looks like the Node's own words: its size, weight and colour (white on the central Node's fill).
    const f = font(box.depth);
    if (look) {
      wrap.classList.add('fn-title-editor');
      wrap.style.setProperty('--fn-title-size', `${f.size}px`);
      wrap.style.setProperty('--fn-title-weight', `${f.weight}`);
      wrap.style.setProperty('--fn-title-color', box.depth === 0 ? '#fff' : 'var(--forma-text-normal)');
    }
    this.richEditor = editor;
    // A floating Node keeps its top-left corner while its title grows (as a note box does); a Node on a branch is placed
    // by the branch, and one with no stored place (an older file) by its index, as before. The corner follows a move made
    // meanwhile from outside (a reload from disk): it is where it was, moved as far as the stored centre was moved since.
    const storedAt = (): { x: number; y: number } | undefined => {
      const r = host.doc?.sheets[0].rootTopic;
      const t = r ? findTopic(r, box.id) : null;
      return (t && positionOf(t)) ?? undefined;
    };
    const startAt = look && box.floating ? storedAt() : undefined;
    const corner = (): { x: number; y: number } => {
      const now = storedAt();
      return startAt && now ? { x: box.x + now.x - startAt.x, y: box.y + now.y - startAt.y } : { x: box.x, y: box.y };
    };
    const titlePreview = (): EditPreview => {
      const p: EditPreview = { id: box.id, text: initial, title: true, ...(mode === 'asNote' ? { asNote: true as const } : {}) };
      if (startAt) Object.defineProperty(p, 'anchor', { get: corner, enumerable: true }); // read at each draw
      return p;
    };
    this.editingPreview = mode === 'table' ? { id: box.id, text: initial, table: true }
      : look ? titlePreview()
      : { id: box.id, text: initial, note: true, anchor: { x: box.x, y: box.y } };
    const place = (): void => {
      const b = this.view.boxes().find((x) => x.id === box.id);
      if (!b) return;
      const sc = viewport.scale;
      const inset = this.view.topInset();
      if (!title) editor.tableBar.place(container, viewport.tx + b.x * sc, viewport.ty + b.y * sc, inset); // a title has no tables of its own
      editor.selectionBar.place(container, inset, this.view.icon ? (el, name) => this.view.icon!(el, name) : undefined);
      editor.placeLists();
      // The note's (or the Node's) own size and font, scaled to the zoom: the same layout as the one drawn on the map.
      const padX = look ? f.padX : NOTE.padX, padY = look ? f.padY : NOTE.padY;
      Object.assign(wrap.style, {
        left: `${viewport.tx + textLeft(b, padX) * sc}px`,
        top: `${viewport.ty + (b.y + padY) * sc}px`,
        // A Node with a note keeps the page icon's room free (layout.ts sizedTopic), as its drawn title does.
        width: `${Math.max(0, b.w - 2 * padX - (b.num?.w ?? 0) - (look ? whenRoom(b) : 0) - (look && b.noteMark ? NOTE_MARK.reserve : 0) - (look ? endRoom(b) : 0))}px`,
        transform: `scale(${sc})`,
      } as Partial<CSSStyleDeclaration>);
      // Last: the buttons of a selected picture go where the picture now is.
      editor.placePictureTools(container, inset, this.view.icon ? (el, name) => this.view.icon!(el, name) : undefined);
    };
    container.appendChild(wrap);
    this.placeEditor = place;
    // The mouse press a phone makes of the tap that opened a title must not take the focus from it (as for the text box).
    const opening = new AbortController();
    if (mobile && title) {
      container.addEventListener('mousedown', (e) => { if (!wrap.contains(e.target as globalThis.Node)) e.preventDefault(); }, { capture: true, signal: opening.signal });
      container.addEventListener('pointerdown', () => opening.abort(), { capture: true, signal: opening.signal });
      // Which keyboard is typing (see the Enter rule in [start]).
      wrap.addEventListener('keydown', (e) => { if (e.code && !['Enter', 'Escape', 'Tab', 'Backspace'].includes(e.key)) this.hardwareKeyboard = true; }, true);
      // With a hardware keyboard it opens without the soft one, as the text box does; a finger on the text brings it back.
      if (this.hardwareKeyboard) editor.view.dom.inputMode = 'none';
      wrap.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'touch') return;
        this.hardwareKeyboard = false;
        editor.view.dom.inputMode = '';
      }, true);
    }
    this.view.render();
    // The caret goes where the note was clicked (OneNote), else at the end.
    const svgRect = this.view.svg().getBoundingClientRect();
    editor.focus(at ? { clientX: svgRect.left + at.x, clientY: svgRect.top + at.y } : undefined);
    // A title opens with its words selected, as the text box did (typing replaces "Main Node").
    if (title) editor.selectAll();

    const finish = (save: boolean): void => {
      if (done) return;
      done = true;
      this.view.cancelReveal();
      opening.abort();
      editor.settle();
      const text = editor.text;
      // A floating Node's new centre keeps the top-left corner it had: the Node is laid out as it will be drawn after
      // saving (new title and tags, measured from the drawing, not the editor), so the corner does not move a hair.
      const at = startAt ? corner() : null;
      const keepCorner = at ? (t: RawTopic): void => {
        const b = this.view.layout(host.doc!.sheets[0].rootTopic).find((x) => x.id === t.id);
        const was = positionOf(t);
        if (!b || !was) return;
        const now = centreFor(b, at);
        // Left of the central Node a floating Node's branches grow left: its centre crossing over to the other side must
        // not flip them, so the side it had is kept (the same field a drop sets).
        if (t.growSide === undefined && attached(t).length > 0 && (was.x < 0) !== (now.x < 0)) t.growSide = was.x < 0 ? 'left' : 'right';
        t.position = now;
        this.view.unpin(t.id); // the corner was taken as drawn, with that shift in it: it must not be added again
      } : undefined;
      const picked = editor.tokens?.picked();
      if (host.finishEditing === finish) host.finishEditing = null; // a card editor may own it by now
      this.editingInput = null;
      this.editorNewline = null;
      this.editorIndent = null;
      if (this.richEditor === editor) this.richEditor = null; // not a card's
      if (this.editingPreview?.id === box.id) this.editingPreview = null;
      if (this.placeEditor === place) this.placeEditor = null;
      const hadFocus = wrap.contains(doc.activeElement);
      editor.destroy();
      // Give the keys back to the map; not when the focus went somewhere else on purpose.
      if (hadFocus || doc.activeElement === doc.body) container.focus({ preventScroll: true });
      this.view.updateChrome();
      const made = title && this.pendingNote?.id === box.id ? this.pendingNote : null;
      if (!asTitle) this.typed(box.id, text, initial, save, { x: box.x, y: box.y }, picked);
      else if (made) this.typedNewNode(made, text, save, picked, keepCorner);
      else if (title && save && (text !== initial || picked)) host.setTitle(box.id, text, picked, keepCorner);
      else if (!title && save && ((touched && text !== initial && text.trim() !== '') || picked)) host.setTitle(box.id, text.trim() === '' ? initial : text, picked, keepCorner); // clearing the table (or the note) keeps the old title (conservative)
      else this.view.render(); // show the Node's own title again
    };
    host.finishEditing = finish;
    this.editingInput = wrap;
    this.editorNewline = () => editor.command(title ? 'Mod-Enter' : 'Enter');
    this.editorIndent = (back) => editor.command(back ? 'Shift-Tab' : 'Tab');
    this.view.updateChrome();
    this.view.revealSoon('editor');
  }
}

/** Is [el] a plain text box (a title's), not the note editor's element? */
function isTextBox(el: HTMLElement): el is HTMLTextAreaElement {
  return el.tagName === 'TEXTAREA';
}
