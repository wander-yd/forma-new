// The note page on a phone (P1, docs/design/phone-notes.md): a note box opens as a sheet from the bottom of the view,
// a bit more than half of it, with the map still showing above. Pulled up (or a tap on the handle) it covers the view;
// pulled down it closes. It shows the note at 16 px and as wide as the screen: a tick box ticks, a link follows,
// a picture opens full screen, a video or audio card plays in the page.
//
// A tap on the text types there (P2): the page becomes the whole view and the note opens in the same editor as the
// desktop's (note/editor.ts), so no hidden marker ever shows; a row of format buttons sits right above the keyboard
// (note/format-bar.ts). ✓ goes back to reading at the size it was; ✓, ←, ✕, Escape, another note, or the app going
// to the background keep what was typed (the view writes it: one undo step for the whole edit).
//
// What is shown is the note's own HTML (note/html.ts, the same as on the map). This file draws it and handles the
// presses; which note, and what a tick, a link or the typed text does to the file, is the view's (NotePageHost).
// The numbers (sizes, where a pull ends, the order of notes) are in note/page.ts.

import { playKind } from '../attach/card';
import { diagramCodeAt, diagramNumber } from '../note/diagram';
import { noteTree, pictureKey } from '../note/html';
import { toDom } from '../note/htree';
import { cardOnError, mediaPlayer, fillVideos, pictureBoxOf } from '../attach/draw';
import { type Crop, NO_CROP, cropFromData, isCropped } from '../attach/crop';
import { pictureSize } from '../attach/size';
import { storedSize } from '../attach/imagesize';
import type { Pictures } from '../attach/shown';
import { ensureNoteStyles } from '../note/css';
import { PAGE, PageMode, neighbours, pageLabel, pictureAt, setPicture, sheetHeight, snapAfterDrag, taskCount, unsizedWhole } from '../note/page';
import { readMarkdown } from '../note/markdown';
import { DEPTH_PX } from '../note/htree';
import type { Embed } from '../note/syntax/embed';
import { barRoom } from '../planner/keyboard';
import { PictureViewer } from '../ui/pictureview';
import { CropScreen } from '../ui/cropscreen';
import { COPY, resetSizeItem } from '../menuitems';
import type { IconFn } from '../core/platform';
import { pickFiles } from '../ui/pick-files';
import { NoteEditor } from '../note/editor';
import { pickChips } from '../note/pickchips';
import type { NoteTokenSurface } from '../note/pm/tokens';
import type { Picked } from '../viewmenu';
import { FormatBar } from '../note/format-bar';
import { inCell, insertTable } from '../note/pm/table-tools';
import type { Backlink } from '../note/backlinks';
import type { LinkSource } from '../note/linkindex';
import { backlinkList } from '../ui/backlinklist';

/** What the page needs of the view. */
export interface NotePageHost {
  /** A look-only screen (sharing, S2): the page is read; nothing is typed in it and its pictures are only shown and copied. */
  readonly viewOnly?: boolean;
  readonly contentEl: HTMLElement;
  /** [play] plays the video or audio file of [card]; on a look-only screen the file is got first. */
  playCard(card: HTMLElement, play: () => void): void;
  /** The attachments of the vault, as seen from the file the words of note [id] are in. */
  pictures(id: string | null): Pictures;
  /** The file the words of note [id] are in: an .md that its box shows, else the open map. */
  filePath(id: string): string | null;
  /** The note's text, or null when there is no such note (deleted, or another file). */
  text(id: string): string | null;
  /** The note's first line, for the ‹ and › buttons. */
  title(id: string): string;
  /** The note boxes in reading order (readingOrder in note/page.ts). */
  order(): string[];
  /** The page shows the note of a Node, not a note box (NP3): [id]'s title is the heading above the note; typing writes the note only (NP4). */
  nodeTitle?(id: string): string | null;
  /** Another note was asked for (‹ ›): select it and bring it into view above the sheet. */
  show(id: string): void;
  /** Tick box number [n] of note [id] turned over (one undo step). */
  toggleTask(id: string, n: number): void;
  openLink(href: string, id: string): void;
  /** Note [id] (a note box's or a Node's) is [text] now (a picture of it was cropped or sized): one undo step. */
  write(id: string, text: string): void;
  /** Puts the picture [target] names in note [id] on the clipboard, cut as [crop] says. */
  copyPicture(id: string, target: string, crop?: Crop): void;
  /** The width (px) the map draws a picture with no size in its line at, at most, in note box [id] (not indented). */
  pictureRoom(id: string): number;
  /** Diagram [nth] of note [id], whose code is [code], was asked for full screen. True: the map screen shows it (a flowchart, to change); false: the page does. */
  openDiagram?(id: string, nth: number, code: string): boolean;
  /** Draws the icon of Lucide name [name] into [el] (the buttons under a full-screen picture). */
  icon?: IconFn;
  /** A finger was held on block [index] of note [id] (reading): the view's menu for it opens at [at] (Copy link to line). */
  lineMenu(id: string, index: number, at: { x: number; y: number }, on?: HTMLElement): void;
  /** Where PDF lines show their pages: the page's text was drawn with some (their pictures are put on them). */
  readonly pdfShown?: () => void;
  /** The page [el] of a PDF was tapped: full screen. */
  openPdf?(el: HTMLElement): void;
  /** The line ids of the file's note boxes other than [id]. */
  otherLineIds(id: string): Set<string>;
  /** Who links to note [id] (note/backlinks.ts): listed at the bottom of its page. */
  linked(id: string): Backlink[];
  /** A place that links here was picked in that list. */
  openLinked(b: Backlink): void;
  /** Where a link typed in the page can lead (the link box's search). */
  links?(id: string): LinkSource | undefined;
  /** The open file's path (a link copied with Copy link, pasted into this file, drops the file's name). */
  ownFile(id: string): string | null;
  /** Files pasted while typing: saved as attachments; their lines go in at the caret. */
  pastePictures?(files: File[], id: string): Promise<string[]>;
  /** A short message for the person (a toast). */
  notice(message: string): void;
  /** A real keyboard is in use (the soft keyboard is not opened for typing); a finger on the text turns it off. */
  hardwareKeyboard: boolean;
  /**
   * Typing began in the page ([editor], and [end] to finish it, keeping the text or not) or ended (both null). The
   * view sends its keys to the editor and ends the typing when something else needs the map.
   */
  typing(id: string, editor: NoteEditor | null, end: ((save: boolean) => void) | null): void;
  /**
   * What was typed in note [id] (it opened with [initial]): the view writes it as one undo step. [save] false: the
   * typing was dropped. An empty note goes away, as on the desktop.
   */
  typed(id: string, text: string, initial: string, save: boolean, picked?: Picked): void;
  /** What "#waiting" typed in note [id]'s page can do (the note's tags to offer); undefined when it takes none. */
  tokens?(id: string): Pick<NoteTokenSurface, 'can' | 'rows' | 'others' | 'has'> | undefined;
  /** The sheet's size changed, or it opened or closed: the map above may need to move. */
  layoutChanged(): void;
}

/** The picture of the page that is full screen: its note, the block it is, and its file. */
interface PictureAt { id: string; index: number; target: string; src: string; alt: string }

/** What was picked from "#tag" typed in [editor] (none when nothing was). */
function picksOf(editor: NoteEditor): Picked | undefined {
  const p = editor.tokens;
  return p?.any ? { tags: [...p.picks.tags], priority: p.picks.priority } : undefined;
}

const STYLE_ID = 'forma-note-page-styles';
const PAGE_CSS = `
.fn-page { position: absolute; left: 0; right: 0; bottom: 0; z-index: 30; display: flex; flex-direction: column; box-sizing: border-box; overflow: hidden; background: var(--forma-background-primary); color: var(--forma-text-normal); border-radius: 16px 16px 0 0; box-shadow: 0 -2px 14px rgba(0,0,0,0.3); }
.fn-page.fn-full { border-radius: 0; }
.fn-page-top { flex: none; padding: 6px 6px 0 12px; touch-action: none; user-select: none; -webkit-user-select: none; }
.fn-page-grab { width: 40px; height: 5px; border-radius: 3px; margin: 2px auto 0; background: var(--forma-text-faint); }
.fn-page-bar { display: flex; align-items: center; gap: 2px; min-height: 44px; }
.fn-page-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; color: var(--forma-text-muted); }
.fn-page-btn { flex: none; min-width: 44px; height: 44px; padding: 0 8px; background: transparent; box-shadow: none; border: none; font-size: 16px; color: var(--forma-text-normal); }
.fn-page-body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 4px 16px var(--fn-room, 64px); touch-action: pan-y; }
.fn-page.fn-full .fn-page-body { padding-bottom: 12px; }
.fn-page-heading { margin: 0 0 8px; padding-bottom: 6px; border-bottom: 1px solid var(--forma-background-modifier-border); font-size: 18px; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
.fn-page-body .fn-note { font-size: 16px; line-height: 1.5; white-space: pre-wrap; }
.fn-page-body .fn-tw { max-width: 100%; overflow-x: auto; touch-action: pan-x pan-y; }
.fn-page-body .fn-img { max-width: 100%; height: auto; display: block; }
/* A size in the line holds on the map (the box grows to it); the page is only as wide as the phone, so there the picture is
   shown no wider than the page, its shape kept. The line is not touched. */
.fn-page-body .fn-note .fn-pic.fn-sized { box-sizing: border-box; max-width: 100%; }
.fn-page-body .fn-note .fn-pic.fn-sized :is(.fn-img, .fn-crop, .fn-missing, .fn-video) { max-width: 100%; }
.fn-page-body .fn-box { position: relative; }
.fn-page-body .fn-box::after { content: ''; position: absolute; left: -14px; right: -14px; top: -14px; bottom: -14px; }
.fn-page-body .fn-a { cursor: pointer; }
.fn-page-body .fn-media { cursor: pointer; }
.fn-page-body .fn-pgmedia { display: block; box-sizing: border-box; width: 100%; max-width: 100%; }
.fn-page-body video.fn-pgmedia { max-height: 60vh; background: #000; }
.fn-page-body .fn-lineflash { animation: fn-lineflash 1.2s ease-out; }
@keyframes fn-lineflash { from { background: color-mix(in srgb, var(--forma-interactive-accent, #2f80ed) 35%, transparent); } to { background: transparent; } }
.fn-page-nav { flex: none; display: none; justify-content: space-between; gap: 8px; padding: 4px 8px var(--fn-room, 64px); border-top: 1px solid var(--forma-background-modifier-border); }
.fn-page.fn-full .fn-page-nav { display: flex; }
.fn-page-nav button { flex: 1; min-width: 0; height: 44px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; background: transparent; box-shadow: none; border: none; color: var(--forma-text-normal); font-size: 14px; }
.fn-page-nav button:first-child { text-align: left; }
.fn-page-nav button:last-child { text-align: right; }
.fn-page-nav button:disabled { opacity: 0.3; }
.fn-page-undo, .fn-page-done { display: none; }
.fn-page.fn-typing .fn-page-undo, .fn-page.fn-typing .fn-page-done { display: block; }
.fn-page.fn-typing .fn-page-x, .fn-page.fn-typing .fn-page-nav { display: none; }
.fn-page.fn-typing .fn-page-grab { visibility: hidden; }
.fn-page-typer { position: relative; }
.fn-page-body .fn-editor-wrap { position: static; z-index: auto; transform: none; }
.fn-page-body .fn-note.fn-editor { min-height: 40vh; padding-bottom: 24px; }
.fn-page-fmt { flex: none; display: flex; gap: 2px; overflow-x: auto; overscroll-behavior: contain; padding: 2px 6px var(--fn-room, 64px); border-top: 1px solid var(--forma-background-modifier-border); background: var(--forma-background-secondary); touch-action: pan-x; scrollbar-width: none; }
.fn-page.fn-kb .fn-page-fmt { padding-bottom: 2px; }
.fn-page-fmt .fn-fmt { font-weight: 600; border-radius: 6px; }
.fn-page-fmt .fn-fmt[data-format="italic"] { font-style: italic; }
.fn-page-fmt .fn-fmt[data-format="underline"] { text-decoration: underline; }
.fn-page-fmt .fn-fmt[data-format="strike"] { text-decoration: line-through; }
.fn-page-fmt .fn-fmt.fn-on { background: var(--forma-interactive-accent); color: var(--forma-text-on-accent); }
.fn-page .fn-editor .fn-resize-right { display: none; }
.fn-page .fn-editor .fn-resize-corner { width: 16px; height: 16px; margin: -3px 0 0 -3px; border-radius: 8px; touch-action: none; }
.fn-page .fn-editor .fn-resize-corner::before { inset: -14px; }
.fn-page .fn-editor :is(.fn-pic, .fn-card, .fn-missing, .fn-media) { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.fn-page-body .fn-card[data-embed$=".pdf" i], .fn-page-body .fn-card[data-embed*=".pdf#" i], .fn-page-body .fn-pdf { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.fn-lifted { opacity: 0.45; }
.fn-holding, .fn-holding * { -webkit-user-select: none !important; user-select: none !important; -webkit-touch-callout: none; }
.fn-drop { position: fixed; z-index: 60; pointer-events: none; border-radius: 2px; background: var(--forma-interactive-accent); }
.fn-page .fn-table-bar .fn-palette { grid-template-columns: repeat(4, 44px); gap: 8px; }
.fn-page .fn-table-bar .fn-palette button.fn-sw { width: 44px; height: 44px; }
.fn-page .fn-table-bar .fn-ctx button { min-height: 44px; }
`;

function ensurePageStyles(doc: Document): void {
  let el = doc.getElementById(STYLE_ID);
  if (!el) {
    el = doc.createElement('style');
    el.id = STYLE_ID;
    doc.head.appendChild(el);
  }
  if (el.textContent !== PAGE_CSS) el.textContent = PAGE_CSS;
}

/** The px at the bottom of the view [contentEl] to stay clear of; null when there is no bottom bar to measure. */
export function bottomBarRoom(contentEl: HTMLElement): number | null {
  const nav = contentEl.ownerDocument.querySelector<HTMLElement>('.mobile-navbar');
  if (!nav) return null;
  const cs = getComputedStyle(nav);
  const shown = cs.display !== 'none' && cs.visibility !== 'hidden' ? nav.getBoundingClientRect() : null;
  return barRoom(contentEl.getBoundingClientRect().bottom, shown) + 4;
}

export class NotePage {
  private sheet: HTMLElement | null = null;
  private label!: HTMLElement;
  private body!: HTMLElement;
  private prevBtn!: HTMLButtonElement;
  private nextBtn!: HTMLButtonElement;
  private noteId: string | null = null;
  private shown = '';
  private mode: PageMode = 'half';
  private viewer: PictureViewer;
  private cropper: CropScreen;
  private off: (() => void) | null = null;
  /** The handle is being pulled: a redraw must not put the sheet back to its size under the finger. */
  private pulling = false;
  /** While typing: the editor, its format bar, the text it opened with, and the size to go back to. */
  private typer: { editor: NoteEditor; bar: FormatBar; initial: string; before: PageMode; off: () => void; settle: () => void } | null = null;

  constructor(private readonly host: NotePageHost) {
    this.viewer = new PictureViewer(host.contentEl);
    this.cropper = new CropScreen(host.contentEl);
  }

  get isOpen(): boolean { return this.sheet !== null; }
  /** The note the page shows, or null when it is closed. */
  get id(): string | null { return this.noteId; }
  get size(): PageMode { return this.mode; }
  /** Is the note being typed in? */
  get isTyping(): boolean { return this.typer !== null; }
  /** How many px of the bottom of the view the sheet covers (0 when it is closed). */
  get cover(): number { return this.sheet ? this.sheet.offsetHeight || sheetHeight(this.mode, this.host.contentEl.clientHeight) : 0; }

  /** Opens the page on note [id] (a half sheet), or shows [id] if it is open already. */
  open(id: string): void {
    if (this.sheet) { this.showNote(id); return; }
    const doc = this.host.contentEl.ownerDocument;
    ensureNoteStyles(doc);
    ensurePageStyles(doc);
    const sheet = doc.createElement('div');
    sheet.className = 'fn-page';
    sheet.setAttribute('data-note-page', '1');
    const top = doc.createElement('div');
    top.className = 'fn-page-top';
    const grab = doc.createElement('div');
    grab.className = 'fn-page-grab';
    const bar = doc.createElement('div');
    bar.className = 'fn-page-bar';
    const back = this.button(doc, '←', 'Close', () => this.close());
    back.classList.add('fn-page-back');
    this.label = doc.createElement('div');
    this.label.className = 'fn-page-label';
    // While typing: ↶ undoes the last change, ✓ is done (back to reading).
    const undo = this.button(doc, '↶', 'Undo typing', () => { this.typer?.editor.command('Mod-z'); this.typer?.editor.view.focus(); });
    undo.classList.add('fn-page-undo');
    undo.addEventListener('mousedown', (e) => e.preventDefault()); // the keyboard stays up
    const done = this.button(doc, '✓', 'Done', () => this.stopTyping(true));
    done.classList.add('fn-page-done');
    const x = this.button(doc, '✕', 'Close', () => this.close());
    x.classList.add('fn-page-x');
    bar.append(back, this.label, undo, done, x);
    top.append(grab, bar);
    this.body = doc.createElement('div');
    this.body.className = 'fn-page-body';
    // A PDF page scrolled into sight gets its picture once the scrolling is still.
    let still = 0;
    this.body.addEventListener('scroll', () => {
      doc.defaultView?.clearTimeout(still);
      still = doc.defaultView?.setTimeout(() => this.host.pdfShown?.(), 200) ?? 0;
    }, { passive: true });
    const nav = doc.createElement('div');
    nav.className = 'fn-page-nav';
    this.prevBtn = this.button(doc, '', 'Previous note', () => this.step(-1));
    this.nextBtn = this.button(doc, '', 'Next note', () => this.step(1));
    nav.append(this.prevBtn, this.nextBtn);
    sheet.append(top, this.body, nav);
    this.pull(top, sheet);
    this.press(sheet);
    // Nothing on the map under it hears what is done on the page.
    for (const t of ['pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'mousedown', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'click', 'dblclick', 'wheel', 'keydown', 'keyup', 'contextmenu']) {
      sheet.addEventListener(t, (e) => e.stopPropagation());
    }
    const esc = (e: KeyboardEvent): void => {
      // Not when the key is for a window or menu over the page, the link box, or the picture viewer.
      if (e.key !== 'Escape' || e.isComposing || this.viewer.isOpen || this.cropper.isOpen || (e.target as Element | null)?.closest?.('.modal-container, .menu, .suggestion-container, .fn-linkbox, .fn-source, .fn-flows, .fn-word-screen')) return;
      e.stopPropagation();
      e.preventDefault();
      // Typing: Escape first closes a list at the caret or the table's menu, then ends the typing (keeping it); reading,
      // it closes the page.
      if (this.typer?.editor.listOpen) this.typer.editor.hideLists();
      else if (this.typer) { if (!this.typer.editor.tableBar.close()) this.stopTyping(true); }
      else this.close();
    };
    doc.addEventListener('keydown', esc, true);
    // The phone's keyboard shrinks the view (Obsidian), so the page follows the view's size, and the caret stays in sight.
    const ro = new ResizeObserver(() => {
      if (this.pulling || !this.sheet) return;
      this.applyMode();
      const ed = this.typer?.editor;
      if (ed) ed.view.dispatch(ed.view.state.tr.scrollIntoView());
    });
    ro.observe(this.host.contentEl);
    // Switching to another app may end Obsidian without a word: what is typed is kept first.
    const away = (): void => { if (doc.visibilityState === 'hidden') this.keepTyped(); };
    doc.addEventListener('visibilitychange', away);
    const resized = (): void => this.measureRoom();
    doc.defaultView?.addEventListener('resize', resized);
    this.off = () => {
      doc.defaultView?.removeEventListener('resize', resized);
      doc.removeEventListener('keydown', esc, true);
      doc.removeEventListener('visibilitychange', away);
      ro.disconnect();
    };
    this.host.contentEl.appendChild(sheet);
    this.sheet = sheet;
    this.noteId = id;
    this.nodeNote = this.host.nodeTitle?.(id) != null;
    this.mode = 'half';
    this.shown = '';
    this.sync();
    this.host.layoutChanged();
  }

  close(): void {
    if (!this.sheet) return;
    this.stopTyping(true);
    if (!this.sheet) return; // the note was emptied and went away: that closed the page already
    this.closePicture();
    this.off?.();
    this.off = null;
    this.sheet.remove();
    this.sheet = null;
    this.noteId = null;
    this.shown = '';
    this.host.layoutChanged();
  }

  /**
   * Scrolls the page to block [index] of the note (a link to a line) and flashes it once. Asked right after the page was
   * opened or changed to the note, so it is drawn first.
   */
  showLine(index: number): void {
    if (!this.sheet) return;
    this.sync();
    const el = this.body.querySelector<HTMLElement>(':scope > .fn-note')?.children[index] as HTMLElement | undefined;
    if (!el) return;
    // The line goes a little below the top, so the lines before it show above it.
    const top = el.getBoundingClientRect().top - this.body.getBoundingClientRect().top + this.body.scrollTop;
    this.body.scrollTop = Math.max(0, top - Math.round(this.body.clientHeight / 4));
    el.classList.remove('fn-lineflash');
    void el.offsetWidth; // the animation starts again
    el.classList.add('fn-lineflash');
    el.addEventListener('animationend', () => el.classList.remove('fn-lineflash'), { once: true });
  }

  /** Shows note [id] in the open page (a note tapped on the map, a link, ‹ ›). */
  showNote(id: string): void {
    if (!this.sheet || id === this.noteId) return;
    this.stopTyping(true);
    if (!this.sheet) return;
    this.closePicture();
    this.noteId = id;
    this.nodeNote = this.host.nodeTitle?.(id) != null;
    this.shown = '';
    this.body.scrollTop = 0;
    this.sync();
    this.host.layoutChanged();
  }

  /** Makes the page what the file says now: the note's text (after a tick, an undo, an edit elsewhere), its place in the order, the size. */
  sync(): void {
    const sheet = this.sheet, id = this.noteId;
    if (!sheet || id === null) return;
    const text = this.host.text(id);
    if (text === null) { this.stopTyping(false); this.close(); return; } // the note is gone (an undo, another file)
    const linked = this.host.linked(id);
    const heading = this.host.nodeTitle?.(id) ?? null;
    const pics = this.host.pictures(id);
    const key = `${heading ?? ''}\u0002${text}\u0000${pictureKey(text, pics)}\u0000${linked.map((b) => `${b.kind}|${b.path}|${b.from}|${b.line ?? ''}|${b.snippet?.text ?? ''}`).join('\u0001')}`;
    if (!this.typer && key !== this.shown) { // while typing the editor is what shows
      const doc = sheet.ownerDocument;
      this.shown = key;
      const keep = this.body.scrollTop;
      const tree = toDom(noteTree(text, pics, !!this.host.pdfShown), doc) as HTMLElement;
      tree.querySelectorAll('img').forEach((img) => cardOnError(img as HTMLImageElement));
      fillVideos(tree, pics);
      // Who links here, folded at the bottom of the page.
      const more = linked.length === 0 ? [] : [this.linkedList(doc, linked)];
      // A Node's note: its title as a heading above the note (the page of a note box has the note only).
      const head = heading === null || heading === '' ? [] : [this.heading(doc, heading)];
      this.body.replaceChildren(...head, tree, ...more);
      this.body.scrollTop = keep;
      if (tree.querySelector('.fn-pdf')) this.host.pdfShown?.();
    }
    this.label.textContent = pageLabel(this.host.filePath(id));
    const { prev, next } = neighbours(this.host.order(), id);
    this.fill(this.prevBtn, prev, '‹ ');
    this.fill(this.nextBtn, next, ' ›');
    sheet.setAttribute('data-note-id', id);
    if (!this.pulling) this.applyMode();
  }

  private heading(doc: Document, title: string): HTMLElement {
    const h = doc.createElement('div');
    h.className = 'fn-page-heading';
    h.textContent = title;
    return h;
  }

  /** The page shows the note of a Node (read only), not a note box: decided when the note is put on the page. */
  private nodeNote = false;

  /** "Linked from (N)": folded, and the same list as beside a count on a desktop. */
  private linkedList(doc: Document, linked: Backlink[]): HTMLElement {
    const d = doc.createElement('details');
    d.className = 'fn-page-linked';
    const sum = doc.createElement('summary');
    sum.textContent = `Linked from (${linked.length})`;
    d.append(sum, backlinkList(doc, linked, (b) => this.host.openLinked(b)));
    return d;
  }

  private fill(btn: HTMLButtonElement, id: string | null, mark: string): void {
    btn.disabled = id === null;
    btn.dataset.target = id ?? '';
    const t = id === null ? '' : this.host.title(id);
    btn.textContent = mark.startsWith('‹') ? `${mark}${t}` : `${t}${mark}`;
  }

  private step(by: -1 | 1): void {
    const id = this.noteId;
    if (id === null) return;
    const { prev, next } = neighbours(this.host.order(), id);
    const to = by < 0 ? prev : next;
    if (to !== null) this.host.show(to);
  }

  private setMode(mode: PageMode): void {
    this.mode = mode;
    this.applyMode();
    this.host.layoutChanged();
  }

  private applyMode(): void {
    const sheet = this.sheet;
    if (!sheet) return;
    sheet.style.height = `${sheetHeight(this.mode, this.host.contentEl.clientHeight)}px`;
    sheet.classList.toggle('fn-full', this.mode === 'full');
    sheet.setAttribute('data-size', this.mode);
    (sheet.querySelector('.fn-page-back') as HTMLElement).style.display = this.mode === 'full' ? '' : 'none';
    this.measureRoom();
  }

  /**
   * Obsidian's bottom bar floats over the view's last rows (about 80 px on a phone with gesture bar): the page pads
   * its bottom by what it measures there, so the format bar and the last line stay clear of it. No bar: the default.
   */
  private measureRoom(): void {
    const sheet = this.sheet;
    if (!sheet) return;
    const room = this.navRoom();
    if (room === null) sheet.style.removeProperty('--fn-room');
    else sheet.style.setProperty('--fn-room', `${room}px`);
  }

  private navRoom(): number | null { return bottomBarRoom(this.host.contentEl); }

  // ------------------------------------------------------------------ a picture full screen (picture tools P4)

  private closePicture(): void {
    this.cropper.close();
    this.viewer.close();
  }

  /** The picture [img] of the page full screen: with Crop, Copy and Reset size under it when it is a line of the note. */
  private showPicture(id: string, img: HTMLImageElement): void {
    const index = this.blockAt(img);
    const text = this.host.text(id);
    const pic = text === null ? null : pictureAt(text, index);
    if (!pic) {
      this.viewer.open(img.src, img.alt, cropFromData(pictureBoxOf(img).dataset.crop));
      return;
    }
    this.viewPicture({ id, index, target: pic.target, src: img.src, alt: img.alt });
  }

  private viewPicture(at: PictureAt): void {
    const text = this.host.text(at.id);
    const pic = text === null ? null : pictureAt(text, at.index);
    if (text === null || !pic || pic.target !== at.target) return; // the note changed: another picture is on that line now
    this.viewer.open(at.src, at.alt, pic.crop, {
      icon: this.host.icon ? (el, name) => this.host.icon!(el, name) : undefined,
      room: this.navRoom(),
      items: [
        ...(this.host.viewOnly ? [] : [{ id: 'crop', label: 'Crop', icon: 'crop', run: (img: HTMLImageElement) => this.cropPicture(at, text, pic, img) }]),
        { id: 'copy', label: COPY.title, icon: COPY.icon ?? '', run: () => this.host.copyPicture(at.id, pic.target, pic.crop) },
        ...(this.host.viewOnly ? [] : [{ id: 'reset', label: resetSizeItem('').title, icon: resetSizeItem('').icon ?? '', run: (img: HTMLImageElement) => this.resetPicture(at, text, pic, img) }]),
      ],
    });
  }

  /** The crop screen over the picture; Done writes it (one undo step) and shows what is left, Cancel shows it as it was. */
  private cropPicture(at: PictureAt, text: string, pic: Embed, img: HTMLImageElement): void {
    if (!img.complete || !img.naturalWidth) return; // not read yet: its shape is not known
    const from = pic.crop ?? NO_CROP;
    const natural = { w: img.naturalWidth, h: img.naturalHeight };
    // A size the line does not have is the one the map draws.
    const depth = readMarkdown(text).blocks[at.index];
    const whole = pic.width !== undefined ? pictureSize({ width: pic.width, height: pic.height }, natural, 'text')
      : unsizedWhole(natural, from, this.host.pictureRoom(at.id) - (depth?.type === 'embed' ? depth.depth * DEPTH_PX : 0));
    this.viewer.close();
    this.cropper.open({
      src: at.src, alt: at.alt, whole, from,
      icon: this.host.icon ? (el, name) => this.host.icon!(el, name) : undefined,
      room: this.navRoom(),
      end: (crop) => {
        const changed = crop && (crop.l !== from.l || crop.t !== from.t || crop.r !== from.r || crop.b !== from.b);
        if (changed) this.writePicture(at, text, { width: whole.w, height: whole.h, crop: isCropped(crop) ? crop : undefined });
        this.viewPicture(at);
      },
    });
  }

  /** The picture back at its own size (as much as a new picture gets); its crop stays. The page shows it. */
  private resetPicture(at: PictureAt, text: string, pic: Embed, img: HTMLImageElement): void {
    if (!img.complete) return;
    // (A file with no size of its own, some SVGs, gets none in its line, as on a desktop.)
    const size = storedSize(img.naturalWidth && img.naturalHeight ? { w: img.naturalWidth, h: img.naturalHeight } : null);
    this.viewer.close();
    this.writePicture(at, text, { width: size?.w, height: size?.h, crop: pic.crop });
  }

  /** Writes the picture's line, only if the note is still what it was when the picture was opened. */
  private writePicture(at: PictureAt, was: string, to: { width?: number; height?: number; crop?: Crop }): void {
    if (this.host.text(at.id) !== was) { this.host.notice('The note changed meanwhile, so the picture was left as it is.'); return; }
    const next = setPicture(was, at.index, to);
    if (next !== null && next !== was) this.host.write(at.id, next);
  }

  // ------------------------------------------------------------------ typing (P2)

  /**
   * Starts typing in the note shown: the page becomes the whole view, the caret goes where the text was tapped
   * ([at], screen coordinates), else at the end.
   */
  startTyping(at?: { clientX: number; clientY: number }, touch = false): void {
    const sheet = this.sheet, id = this.noteId;
    if (!sheet || id === null || this.typer || this.host.viewOnly) return;
    const initial = this.host.text(id);
    if (initial === null) return;
    const doc = sheet.ownerDocument;
    // Where the tap was, in the text: the same spot once the page is the whole view.
    const b0 = this.body.getBoundingClientRect();
    const spot = at ? { x: at.clientX - b0.left, y: at.clientY - b0.top } : null;
    const scroll = this.body.scrollTop;
    // "#waiting" typed in the page tags the whole note; what was picked shows as chips under the text.
    const chips = pickChips(doc);
    const source = this.host.tokens?.(id);
    const editor: NoteEditor = new NoteEditor(doc, initial, {
      tokens: source ? { ...source, parent: sheet, above: true, changed: () => chips.set(editor.tokens!.picks) } : undefined,
      changed: () => undefined, // nothing on the map follows the typing: the page covers it
      moved: () => this.typer?.bar.update(),
      openLink: (href) => { this.stopTyping(true); this.host.openLink(href, id); }, // Ctrl+click (a real keyboard)
      links: this.host.links?.(id),
      suggest: { parent: sheet, above: true, self: id },
      ownFile: () => this.host.ownFile(id),
      otherLineIds: () => this.host.otherLineIds(id),
      left: () => undefined, // typing ends with ✓, ←, ✕ or Escape, not when the focus wanders (a menu, the keyboard hidden)
      escape: () => this.stopTyping(true),
      pastePictures: this.host.pastePictures ? (files) => this.host.pastePictures!(files, id) : undefined,
      pdfShown: this.host.pdfShown,
      showDiagram: (svg, at) => { if (!at || !this.host.openDiagram?.(id, at.nth, at.code)) this.viewer.openDiagram(svg); },
      notice: (m) => this.host.notice(m),
      touch: { linkScreen: () => sheet }, // a long press lifts a picture or opens a cell's menu; the link box fills the page
    }, this.host.pictures(id));
    const bar = new FormatBar(editor.view, {
      link: () => editor.openLinkBox(),
      attach: this.host.pastePictures ? (kind) => {
        const add = (files: File[]): Promise<string[]> => this.host.pastePictures!(files, id);
        // What is chosen is saved as attachments and their lines go in at the caret, as a pasted screenshot does.
        void pickFiles(doc, kind).then((files) => (files.length > 0 ? add(files) : [])).then((lines) => {
          // The page may have closed while the files were saved: they are in the attachment folder, the note is not where the line goes.
          if (lines.length === 0) return;
          if (this.typer?.editor !== editor) { this.host.notice('The page closed before the files were added to the note. They are saved in the attachment folder.'); return; }
          editor.insertLines(lines.join('\n'));
          editor.focus();
        }).catch((e) => this.host.notice(`Could not add files: ${e instanceof Error ? e.message : String(e)}`));
      } : undefined,
      table: () => {
        const v = editor.view;
        if (!inCell(v.state)) { insertTable(v.state, v.dispatch); return; }
        const c = v.coordsAtPos(v.state.selection.head);
        editor.tableBar.openContext(c.left, c.bottom);
      },
    });
    // The editor sits in a holder that scrolls with the text, so the link box lines up with the caret.
    const holder = doc.createElement('div');
    holder.className = 'fn-page-typer';
    holder.append(editor.dom, chips.el);
    // A Node's note keeps its title above it, so the text does not jump when typing starts.
    const title = this.nodeNote ? this.host.nodeTitle?.(id) ?? '' : '';
    this.body.replaceChildren(...(title === '' ? [] : [this.heading(doc, title)]), holder);
    sheet.insertBefore(bar.dom, sheet.querySelector('.fn-page-nav'));
    // The table menu (▦, or a long press in a cell) opens over the page.
    editor.tableBar.place(sheet, 0, 0);
    // A real keyboard: no soft keyboard pops up; a finger on the text (this tap too) brings it back.
    const dom = editor.view.dom as HTMLElement;
    if (touch) this.host.hardwareKeyboard = false;
    if (this.host.hardwareKeyboard) dom.inputMode = 'none';
    const finger = (e: PointerEvent): void => {
      if (e.pointerType !== 'touch') return;
      this.host.hardwareKeyboard = false;
      dom.inputMode = '';
    };
    const key = (e: KeyboardEvent): void => { if (e.code && e.key !== 'Enter' && e.key !== 'Backspace' && !e.isComposing) this.host.hardwareKeyboard = true; };
    dom.addEventListener('pointerdown', finger);
    dom.addEventListener('keydown', key);
    // Obsidian's keyboard events: the format bar sits on the keyboard while it is up, above the app's bar otherwise.
    const win = doc.defaultView;
    const kb = (open: boolean) => (): void => {
      sheet.classList.toggle('fn-kb', open);
      // The bar comes back a moment after the keyboard goes: measure again then.
      if (!open) for (const ms of [0, 150, 400]) win?.setTimeout(() => this.measureRoom(), ms);
    };
    const show = kb(true), hide = kb(false);
    win?.addEventListener('keyboardDidShow', show);
    win?.addEventListener('keyboardDidHide', hide);
    this.typer = {
      editor, bar, initial, before: this.mode,
      settle: () => { editor.tokens?.settle(); chips.set({ tags: [], priority: undefined }); },
      off: () => {
        dom.removeEventListener('pointerdown', finger);
        dom.removeEventListener('keydown', key);
        win?.removeEventListener('keyboardDidShow', show);
        win?.removeEventListener('keyboardDidHide', hide);
      },
    };
    sheet.classList.add('fn-typing');
    this.mode = 'full';
    this.applyMode();
    this.body.scrollTop = scroll;
    const b1 = this.body.getBoundingClientRect();
    editor.focus(spot ? { clientX: b1.left + spot.x, clientY: b1.top + spot.y } : undefined);
    editor.view.dispatch(editor.view.state.tr.scrollIntoView());
    this.host.typing(id, editor, (save) => this.stopTyping(save));
    this.host.layoutChanged();
  }

  /** Ends the typing: [save] keeps the text (the view writes it); the page shows the note again, at the size it had. */
  stopTyping(save: boolean): void {
    const t = this.typer, id = this.noteId;
    if (!t || !this.sheet) return;
    this.typer = null;
    t.editor.settle();
    const text = t.editor.text;
    const picked = picksOf(t.editor);
    const doc = this.sheet.ownerDocument;
    const hadFocus = t.editor.dom.contains(doc.activeElement);
    t.off();
    t.bar.destroy();
    t.editor.destroy();
    this.sheet.classList.remove('fn-typing', 'fn-kb');
    this.mode = t.before;
    this.shown = '';
    // The map gets the keys back (a real keyboard's shortcuts); a phone's soft keyboard goes down with the editor.
    if (hadFocus || doc.activeElement === doc.body) this.host.contentEl.focus({ preventScroll: true });
    this.host.typing(id ?? '', null, null);
    // The view writes the text and redraws once, with it (may empty the note away, which closes the page).
    if (id !== null) this.host.typed(id, text, t.initial, save, picked);
    if (!this.sheet) return;
    this.sync();
    this.host.layoutChanged();
  }

  /** The app goes to the background while typing: the text so far is written (typing goes on). An empty note waits for ✓. */
  private keepTyped(): void {
    const t = this.typer, id = this.noteId;
    if (!t || id === null) return;
    t.editor.settle();
    const text = t.editor.text;
    const picked = picksOf(t.editor);
    if ((text === t.initial && !picked) || text.trim() === '') return;
    const before = t.initial;
    t.initial = text; // ✓ later writes only what changes after this
    this.host.typed(id, text, before, true, picked);
    t.settle(); // what was picked is the note's now, and the chips under the text go
  }

  private button(doc: Document, text: string, label: string, run: () => void): HTMLButtonElement {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'fn-page-btn';
    b.textContent = text;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', run);
    return b;
  }

  /** The handle and the top row pull the sheet (up: all of the view; down: half, then closed). The text below never does. */
  private pull(top: HTMLElement, sheet: HTMLElement): void {
    let drag: { id: number; y0: number; dy: number; h0: number } | null = null;
    top.addEventListener('pointerdown', (e) => {
      if (this.typer || (e.target as HTMLElement).closest('button')) return; // typing: the page stays the whole view
      top.setPointerCapture?.(e.pointerId);
      drag = { id: e.pointerId, y0: e.clientY, dy: 0, h0: sheet.offsetHeight };
      this.pulling = true;
    });
    top.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag.dy = e.clientY - drag.y0;
      const H = this.host.contentEl.clientHeight;
      sheet.style.height = `${Math.min(H, Math.max(PAGE.least, drag.h0 - drag.dy))}px`;
    });
    const end = (e: PointerEvent): void => {
      if (!drag || e.pointerId !== drag.id) return;
      const { dy } = drag;
      drag = null;
      this.pulling = false;
      if (e.type === 'pointercancel') { this.applyMode(); return; }
      if (Math.abs(dy) < PAGE.tap) { this.setMode(this.mode === 'half' ? 'full' : 'half'); return; }
      const to = snapAfterDrag(this.mode, dy, this.host.contentEl.clientHeight);
      if (to === 'closed') this.close();
      else this.setMode(to);
    };
    top.addEventListener('pointerup', end);
    top.addEventListener('pointercancel', end);
  }

  /** Taps in the text: a tick box, a link, a picture, a card; anywhere else, typing. */
  private press(sheet: HTMLElement): void {
    // Only a press that began in the page types: the tap that opened it ends with a click that may land on the text.
    let down = false, touch = false;
    // A finger held on a line (300 ms, moved less than 8 px) opens the line's menu; the click that ends the hold does nothing.
    let hold: { x: number; y: number; timer: number } | null = null;
    let held = false;
    const endHold = (): void => { if (hold) sheet.ownerDocument.defaultView?.clearTimeout(hold.timer); hold = null; };
    sheet.addEventListener('pointerdown', (e) => {
      down = this.body.contains(e.target as Node);
      touch = e.pointerType === 'touch';
      held = false;
      endHold();
      // (A PDF's card is a link, and holding it opens its line's menu all the same: Show pages is there.)
      const link = (e.target as HTMLElement).closest('a[data-href]'), pdfCard = !!link && /\.pdf($|#)/i.test(link.getAttribute('data-embed') ?? '');
      if (!down || !touch || this.typer || (link && !pdfCard) || (e.target as HTMLElement).closest('.fn-box, .fn-page-linked')) return;
      const index = this.blockAt(e.target as HTMLElement), on = e.target as HTMLElement;
      const id = this.noteId;
      if (index < 0 || id === null) return;
      const win = sheet.ownerDocument.defaultView;
      if (!win) return;
      const at = { x: e.clientX, y: e.clientY };
      hold = { x: e.clientX, y: e.clientY, timer: win.setTimeout(() => { hold = null; held = true; this.host.lineMenu(id, index, at, on); }, PAGE.hold) };
    });
    sheet.addEventListener('pointermove', (e) => { if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > PAGE.holdMove) endHold(); });
    for (const t of ['pointerup', 'pointercancel']) sheet.addEventListener(t, endHold);
    this.body.addEventListener('scroll', endHold); // the page started to scroll under the finger: no menu
    sheet.addEventListener('contextmenu', (e) => { if (touch && this.body.contains(e.target as Node)) e.preventDefault(); }); // the system's text menu does not come up over ours
    // While typing, a press on the page around the text (its margins, the header, a phone's mouse events that follow
    // the double tap that made the note) leaves the focus in the note, so the keyboard stays up.
    sheet.addEventListener('mousedown', (e) => {
      const t = e.target as HTMLElement;
      if (this.typer && !this.typer.editor.dom.contains(t) && !t.closest('input, textarea, select, .fn-linkbox')) e.preventDefault();
    });
    sheet.addEventListener('click', (e) => {
      const began = down;
      down = false;
      if (held) { held = false; e.preventDefault(); return; }
      const id = this.noteId;
      const t = e.target as HTMLElement;
      if (id === null || this.typer || !this.body.contains(t) || t.closest('.fn-page-linked')) return; // typing: the editor has its own presses; the list of links in has its own
      const box = t.closest('.fn-box');
      if (box) {
        if (this.nodeNote) return; // a to-do shows but does not tick
        const n = [...this.body.querySelectorAll('.fn-box')].indexOf(box);
        if (n >= 0 && n < taskCount(this.host.text(id) ?? '')) this.host.toggleTask(id, n);
        return;
      }
      const link = t.closest('a[data-href]');
      if (link) { e.preventDefault(); this.host.openLink(link.getAttribute('data-href') ?? '', id); return; }
      const card = t.closest('.fn-media[data-play], .fn-video[data-play]');
      if (card) { this.host.playCard(card as HTMLElement, () => this.play(card as HTMLElement)); return; }
      const pdf = t.closest<HTMLElement>('.fn-pdf');
      if (pdf) { this.host.openPdf?.(pdf); return; }
      const diagram = t.closest<HTMLElement>('.fn-diagram'), drawing = diagram?.querySelector('svg');
      if (drawing) { this.showDrawing(id, diagram!, drawing); return; }
      const img = t.closest('img.fn-img') as HTMLImageElement | null;
      if (img) { this.showPicture(id, img); return; }
      // Anywhere else in the text (or the space below it): type there.
      if (!began || t.closest('video, audio, .fn-media, .fn-video')) return;
      this.startTyping({ clientX: e.clientX, clientY: e.clientY }, touch);
    });
  }

  /** A diagram of the page was tapped: full screen, a flowchart to be changed there, any other with its code a button away. */
  private showDrawing(id: string, diagram: HTMLElement, drawing: Element): void {
    const text = this.host.text(id) ?? '';
    const nth = this.host.viewOnly ? -1 : diagramNumber(text, this.blockAt(diagram)), code = diagramCodeAt(text, nth);
    if (code === null) { this.viewer.openDiagram(drawing); return; }
    if (this.host.openDiagram?.(id, nth, code)) return;
    this.viewer.openDiagram(drawing, { run: () => this.openCode(nth), room: this.navRoom() });
  }

  /** Types in the code of diagram [nth] of the note shown. */
  openCode(nth: number): void {
    this.startTyping();
    this.typer?.editor.openDiagramCode(nth);
  }

  /** The block of the note [el] (an element of the page's text) is in, from 0; -1 when it is none. */
  private blockAt(el: HTMLElement): number {
    const note = this.body.querySelector(':scope > .fn-note');
    if (!note) return -1;
    for (let e: HTMLElement | null = el; e && e !== note; e = e.parentElement) if (e.parentElement === note) return [...note.children].indexOf(e);
    return -1;
  }

  /** A video (its frame or its card) or an audio card plays where it is, in the page. */
  private play(card: HTMLElement): void {
    const target = card.getAttribute('data-play') ?? '';
    const kind = playKind(target);
    const src = this.host.pictures(this.noteId).url(target);
    if (!kind || !src) return;
    const doc = card.ownerDocument;
    const media = mediaPlayer(doc, kind, src);
    media.className = 'fn-pgmedia';
    media.setAttribute('data-player', kind);
    if (card.classList.contains('fn-video')) { // the same size as its frame, which stays until the video has a picture
      media.style.cssText = card.style.cssText;
      media.style.backgroundImage = '';
      if (card.dataset.poster) (media as HTMLVideoElement).poster = card.dataset.poster;
    }
    card.replaceWith(media);
    void media.play?.().catch(() => undefined); // refused without a recent press in some webviews: the controls are there
  }
}
