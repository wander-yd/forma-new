// The note editor on the canvas (desktop): ProseMirror over the note, drawn with the canvas's own HTML and styles
// (html.ts, css.ts), so nothing moves or changes look when a note opens for typing. Design 2026-12-11, step 3.
//
// The view (view.ts) places it over the note, scaled to the zoom, and saves the text when it closes. Everything a
// key does is in pm/commands.ts; this file is the DOM: the list markers, the to-do boxes, the link box (Ctrl+K),
// paste and copy as Markdown.

import { Node, Slice } from 'prosemirror-model';
import { CodeView, type DiagramHost, diagramAt, diagramCaret, diagramOf } from './pm/code-view';
import { AllSelection, Command, EditorState, NodeSelection, Plugin, Selection, TextSelection, Transaction } from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView, NodeView } from 'prosemirror-view';
import { keydownHandler } from 'prosemirror-keymap';
import { history, closeHistory } from 'prosemirror-history';
import { baseKeymap } from 'prosemirror-commands';
import { gapCursor } from 'prosemirror-gapcursor';
import { dropCursor } from 'prosemirror-dropcursor';
import { CellSelection, tableEditing } from 'prosemirror-tables';
import { tableSizing } from './pm/sizing';
import { touchTools } from './pm/touch';
import { isResize } from './pm/sizes';
import { MdDoc, numberItems } from './markdown';
import { boxClass, shownMarker, todoMarked } from './html';
import { DEPTH_PX } from './htree';
import type { Pictures } from '../attach/shown';
import { blocksOf, docFromText, sliceFromText, textFromSlice, textOf, titleDocFromText, titleSliceFromText, titleSliceOf, titleTextOf } from './pm/convert';
import { settled, tableFormulas } from './pm/formulas';
import { isAddress, keys, linkTarget, setLink, titleKeys, typingRules, wikiPlain } from './pm/commands';
import { copySerializer } from './pm/copy';
import { caretAfter, pastAttachment, selectedFile, writeSource } from './pm/pictures';
import { lineIds } from './pm/lineid';
import { newLineId, stripLineIds, stripLineIdsIn } from './syntax/lineid';
import { EmbedView, type SourceHost, embedViewAt } from './pm/picture-view';
import { loneAddress } from '../linktitle';
import { announceAddress } from './pasteaddress';
import { MAX_HTML, htmlToMarkdown, isOwnHtml, ownText, pastedMarkdown } from './pasted';
import { asDiagramBlock, isDiagramLang, wholeDiagram } from './diagram';
import { liftPictures, onlyPictures, pictureFiles, placePictures } from './pastedpictures';
import { exactCopy, rememberCopy, shareInline, shareText } from './share';
import { withOwnText } from './tohtml';
import { nodes } from './pm/schema';
import { TableBar } from './table-bar';
import { SelectionBar } from './select-bar';
import { type PictureHost, PictureTools } from './picture-tools';
import { WIKI, singleWiki, stripOwnFile, wikiOf } from './wikilink';
import { QUOTE_TYPE } from '../books/spot';
import { type Embed, writeEmbedLine } from './syntax/embed';
import { fileKind } from '../attach/embed';
import { firstPictureBox } from '../attach/draw';
import { markedEmbed } from '../attach/crop';
import type { PictureRef } from '../attach/copyout';
import type { LinkSource } from './linkindex';
import { openLinkDialog } from './linkdialog';
import { NoteTokens, type NoteTokenSurface } from './pm/tokens';
import { NoteLinks } from './pm/links';

export interface NoteEditorHost {
  /**
   * The text changed (every change, for the live layout). [moveCaret]: the caret may have moved, so the view may need
   * to follow it; false while something is only resized (a drag on a table border or a picture).
   */
  changed(text: string, moveCaret: boolean): void;
  /** Ctrl+click (Cmd+click) on a link; [newTab] (Ctrl+Alt+click): in a new tab, where the link leads to a file. */
  openLink(href: string, newTab?: boolean): void;
  /** Where a link can lead to: the search of the Ctrl+K box and the name of an address. */
  links?: LinkSource;
  /**
   * "[[" typed in the text lists the places of [links] to link to: the element the list hangs in, above the caret on
   * a phone. [self]: the Node typed in, which is not offered. Not given: no list.
   */
  suggest?: { parent: HTMLElement; above: boolean; self?: string };
  /** The open file's path: a link copied with Copy link, pasted into this file, drops the file's name (so it survives a rename). */
  ownFile?(): string | null;
  /**
   * Right-click on a line of the note (not in a table cell): the view shows its menu (Copy link to line, Cut, Copy, Paste)
   * at [at] (px of the page) for block [index]. When this is not given, the system's menu shows.
   */
  lineMenu?(index: number, at: { x: number; y: number }): void;
  /** The line ids of the file's other note boxes: a paste that brings one of them drops it (an id is one line's). */
  otherLineIds?(): Set<string>;
  /** The focus left the editor (and its link box): the edit is over. */
  left(): void;
  /** Escape. */
  escape(): void;
  /** Files pasted (a screenshot, or files copied in a file manager; no text with them): saved as attachments; their lines go in at the caret. */
  pastePictures?(files: File[]): Promise<string[]>;
  notice?(message: string): void;
  /** The text or the caret changed (the phone's format bar lights its buttons for the caret). */
  moved?(): void;
  /**
   * A picture of the note is being dragged with the mouse (F2): where it is in the note ([pos], for removeEmbed) and its
   * line, with the size it is shown at. Null when the drag is over. The map lets such a picture go on empty space: a
   * free picture then.
   */
  pictureDrag?(drag: { pos: number; line: string } | null): void;
  /**
   * A selected picture gets a row of buttons over it (a note box on a desktop: picture-tools.ts), and these do what the
   * editor cannot. Not given: no buttons.
   */
  pictureTools?: PictureHost;
  /**
   * The phone's note page (P3): a finger's long press lifts a picture or opens a table cell's menu, and the link box
   * is a full-screen list that fills [linkScreen] instead of a small box at the caret.
   */
  touch?: { linkScreen(): HTMLElement };
  /**
   * A finger types here (a phone's title or card, which has no [touch] tools): a selected attachment gets a button that
   * shows its link, as Enter does.
   */
  linkButton?: boolean;
  /**
   * The line with an attachment's link came, went or grew (the text is unchanged): a host that sizes what holds the editor
   * takes its new height. Not given: the editor grows by itself.
   */
  resized?(): void;
  /** Shows a diagram's drawing full screen (the Full screen button over it; not given: no button). */
  showDiagram?(svg: Element, at?: { nth: number; code: string }): void;
  /**
   * "#waiting" and "!1" typed in the note (I3): where the list hangs and what the note can take. Not given: nothing is
   * offered. What was picked is [NoteEditor.tokens].picks; the one who closes the editor writes it with the text.
   */
  tokens?: NoteTokenSurface;
  /** More plugins for the document (quick capture's day words, pm/whenmark.ts). */
  plugins?: Plugin[];
  /**
   * A Node's title, not a note (design node-title-editing.md, A2): lines of words (typing makes no list or heading), and
   * Enter calls this (the title ends, as in XMind); Shift+Enter and Ctrl+Enter start a new line. Returning false makes
   * this Enter a new line too (a phone's soft keyboard).
   */
  titleEnter?(): void | boolean;
  /** PDF lines show their pages (screen/pdfnotes.ts): called when one is drawn. Left out: they are cards. */
  pdfShown?: () => void;
}

/** Each list item's marker as shown ("1.", "b)", "•"), a node decoration the item view reads. */
function markerPlugin(): Plugin {
  const build = (doc: Node): DecorationSet => {
    const blocks = blocksOf(doc);
    const nums = numberItems(blocks);
    const decos: Decoration[] = [];
    let i = 0;
    doc.forEach((n, pos) => {
      if (n.type === nodes.item) {
        // A to-do shows its box alone (OneNote), unless it is numbered (html.ts does the same).
        const mark = n.attrs.checked !== null && !todoMarked(blocks, i, nums) ? '' : shownMarker(blocks, i, nums);
        decos.push(Decoration.node(pos, pos + n.nodeSize, {}, { mark }));
      }
      i++;
    });
    return DecorationSet.create(doc, decos);
  };
  return new Plugin({
    state: {
      init: (_, s) => build(s.doc),
      apply: (tr, old) => (tr.docChanged ? build(tr.doc) : old),
    },
    props: { decorations(state) { return this.getState(state); } },
  });
}

/** A list item: its marker, its to-do box (a click ticks it), and its text. Same DOM as the canvas (html.ts). */
class ItemView implements NodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  private mark: HTMLElement;
  private box: HTMLElement;

  constructor(private node: Node, view: EditorView, getPos: () => number | undefined, decos: readonly Decoration[]) {
    const doc = view.dom.ownerDocument;
    this.dom = doc.createElement('div');
    this.dom.className = 'fn-li';
    this.mark = doc.createElement('span');
    this.mark.className = 'fn-mark';
    this.mark.contentEditable = 'false';
    this.box = doc.createElement('span');
    this.box.contentEditable = 'false';
    this.box.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const pos = getPos();
      if (pos === undefined) return;
      const n = view.state.doc.nodeAt(pos);
      if (n?.type === nodes.item && n.attrs.checked !== null) view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...n.attrs, checked: !n.attrs.checked, wip: false }));
    });
    this.contentDOM = doc.createElement('div');
    this.contentDOM.className = 'fn-c';
    this.dom.append(this.mark, this.box, this.contentDOM);
    this.draw(node, decos);
  }

  private draw(node: Node, decos: readonly Decoration[]): void {
    this.node = node;
    const depth = node.attrs.depth as number;
    this.dom.style.paddingLeft = depth > 0 ? `${depth * DEPTH_PX}px` : '';
    const mark = (decos.find((d) => (d.spec as { mark?: string }).mark !== undefined)?.spec as { mark?: string } | undefined)?.mark ?? '';
    this.mark.textContent = mark;
    this.mark.style.display = mark === '' ? 'none' : '';
    const checked = node.attrs.checked as boolean | null;
    this.box.className = checked === null ? '' : boxClass(checked, node.attrs.wip as boolean);
    this.box.style.display = checked === null ? 'none' : '';
  }

  update(node: Node, decos: readonly Decoration[]): boolean {
    if (node.type !== this.node.type) return false;
    this.draw(node, decos);
    return true;
  }

  ignoreMutation(m: { type: string; target: globalThis.Node }): boolean {
    return m.type !== 'selection' && !this.contentDOM.contains(m.target);
  }
}

/** Is [el] the attachment itself (its picture, card or link), not the empty space around it? */
function onObject(el: HTMLElement): boolean {
  return !!el.closest?.('img, .fn-card, .fn-video, .fn-pdf, .fn-missing, a');
}

/**
 * Pictures on lines next to each other sit in one row. Where the line at [y] is such a row, the position just after its
 * last picture, else null.
 */
function rowEndAt(view: EditorView, y: number): number | null {
  const pics: { end: number; top: number; bottom: number }[] = [];
  view.state.doc.forEach((n, pos) => {
    if (n.type !== nodes.embed) return;
    const dom = view.nodeDOM(pos) as HTMLElement | null;
    if (!dom?.classList.contains('fn-pic')) return; // pictures only: a card is a line of its own
    const r = dom.getBoundingClientRect();
    pics.push({ end: pos + n.nodeSize, top: r.top, bottom: r.bottom });
  });
  // The row is the pictures that start at the same height as the one under [y] (they are aligned at the top).
  const hit = pics.find((p) => y >= p.top && y <= p.bottom);
  if (!hit) return null;
  return Math.max(...pics.filter((p) => Math.abs(p.top - hit.top) < 1.5).map((p) => p.end));
}

export class NoteEditor {
  /** The editor's element (the view places and scales it). */
  readonly dom: HTMLElement;
  readonly view: EditorView;
  readonly tableBar: TableBar;
  /** The small bar beside selected words (desktop only; the map places it). */
  readonly selectionBar: SelectionBar;
  private md: MdDoc;
  private initial: Node;
  private lastKey: KeyboardEvent | null = null;
  /** The attachment whose link field is open. */
  private source: EmbedView | null = null;
  /** The flowchart with a step or line selected: the keys are its own. */
  private diagram: CodeView | null = null;
  private linkBox: HTMLElement | null = null;
  private closed = false;
  /** Who wants to know when the text, the selection or the marks at the caret change (the bar at the top of the space). */
  private readonly watchers = new Set<() => void>();
  /** A cut is in progress: the text it puts on the clipboard keeps the lines' ids. */
  private cutting = false;
  /** What the copy in hand wrote, until its HTML carries it. */
  private written: string | null = null;
  private readonly onKey: (view: EditorView, e: KeyboardEvent) => boolean;
  /** A Node's title (the host gave titleEnter): lines of words, no lists or headings. */
  readonly titleMode: boolean;
  /** The editor's own keys (a title's differ: see titleKeys). */
  private readonly keymap: Record<string, Command>;
  /** The buttons over a selected picture, when the host takes them. */
  private readonly pictureTools: PictureTools | null;
  /** The words "#tag" and "!1" typed in the note, when the host takes them. */
  readonly tokens: NoteTokens | null;
  /** The list that "[[" opens, when the host takes it. */
  private readonly linking: NoteLinks | null;

  /** [pics]: the pictures the canvas shows, so a picture in the note looks the same while it is edited. */
  constructor(private doc: Document, text: string, private host: NoteEditorHost, pics?: Pictures) {
    this.titleMode = !!host.titleEnter;
    const { doc: pmDoc, md } = this.titleMode ? titleDocFromText(text) : docFromText(text);
    this.md = md;
    this.initial = pmDoc;
    // The editor's keys first, then ProseMirror's usual ones (Delete, Ctrl+A ...), so the browser never edits the
    // document on its own (it would break a list item's marker).
    this.keymap = host.titleEnter ? titleKeys((state, dispatch, view) => (host.titleEnter?.() === false ? this.keymap['Shift-Enter'](state, dispatch, view) : true)) : keys;
    this.onKey = keydownHandler({ ...baseKeymap, ...this.keymap });
    this.dom = doc.createElement('div');
    this.dom.className = 'fn-editor-wrap';
    const state = EditorState.create({
      doc: pmDoc,
      // gapCursor: a place for the caret after a table, code block or attachment at the end (to type below it).
      plugins: [history(), typingRules(!this.titleMode), lineIds(), tableFormulas(), markerPlugin(), diagramCaret(), wikiPlain(), gapCursor(), dropCursor({ color: 'var(--forma-interactive-accent)', width: 2 }), tableSizing(), tableEditing(), ...(host.touch ? [touchTools({ tableMenu: (x, y) => { this.tableMenuAt(x, y); } })] : []), ...(host.plugins ?? [])],
    });
    this.view = new EditorView(this.dom, {
      state,
      attributes: { class: 'fn-note fn-editor', spellcheck: 'true' },
      nodeViews: { item: (n, v, g, d) => new ItemView(n, v, g, d), code_block: (n, v, g) => new CodeView(n, v, g, this.diagramHost), embed: (n, v, g) => new EmbedView(n, v, g, pics, this.sourceHost, host.pdfShown), inline_embed: (n, v, g) => new EmbedView(n, v, g, pics, this.sourceHost, host.pdfShown) },
      dispatchTransaction: (tr) => {
        if (this.closed) return;
        const inDiagram = diagramAt(this.view.state);
        const before = this.view.state.doc;
        this.view.updateState(this.view.state.apply(tr));
        // A plugin can change the note after a move of the caret alone (a cell's formula, taken when the caret leaves it).
        const changed = this.view.state.doc !== before;
        // A diagram's code opened or closed with the caret alone: what holds the editor takes its new height.
        if (!changed && inDiagram !== diagramAt(this.view.state)) this.host.resized?.();
        if (changed) this.pictureTools?.dropCrop(); // the note changed from elsewhere under the crop frame
        if (changed || tr.selectionSet) this.tableBar.update();
        if (changed || tr.selectionSet || tr.storedMarksSet) {
          this.selectionBar.update();
          for (const f of this.watchers) f();
        }
        if (changed || tr.selectionSet || tr.storedMarksSet) this.host.moved?.();
        if (changed) this.host.changed(this.text, !isResize(tr));
        this.tokens?.after(tr); // after the map was laid out again: the list hangs at the caret as it is now
        this.linking?.after(tr);
        if (changed || tr.selectionSet) this.pictureTools?.update(); // after the layout too: the picture is where it is now
      },
      handleKeyDown: (_, e) => this.key(e),
      handleDOMEvents: {
        // A picture picked up with the mouse: told to the map, which may take it out of the note (ProseMirror still moves it inside).
        dragstart: (view, e) => { this.pictureTools?.hold(true); this.startPictureDrag(view, e as DragEvent); return false; },
        dragend: () => { this.pictureTools?.hold(false); this.host.pictureDrag?.(null); return false; },
        drop: () => { this.pictureTools?.hold(false); return false; },
        // Nothing is pasted under the crop frame (Linux pastes at a middle press).
        paste: (_, e) => { if (!this.pictureTools?.cropping) return false; e.preventDefault(); return true; },
      },
      handleClickOn: (view, _pos, node, nodePos, e, direct) => {
        // The empty space beside an attachment is not the attachment: the caret goes there (a click on the picture itself selects it).
        if (!direct || (node.type !== nodes.embed && node.type !== nodes.inline_embed) || onObject(e.target as HTMLElement)) return false;
        view.dispatch(caretAfter(view.state, nodePos + node.nodeSize).scrollIntoView());
        return true;
      },
      handleClick: (view, pos, e) => {
        // The empty space to the right of a row of pictures: the caret goes after the row.
        if (e.target === view.dom) {
          const end = rowEndAt(view, e.clientY);
          if (end !== null) {
            view.dispatch(caretAfter(view.state, end).scrollIntoView());
            return true;
          }
        }
        // Ctrl+click (Cmd on a Mac) opens a link, as in OneNote and Obsidian; a plain click puts the caret in it.
        if (!(e.ctrlKey || e.metaKey)) return false;
        const a = (e.target as HTMLElement).closest?.('a.fn-a');
        const href = a?.getAttribute('data-href');
        if (!href) return false;
        this.host.openLink(href, e.altKey);
        return true;
      },
      handlePaste: (_view, e) => this.pasteContent(
        e.clipboardData?.getData('text/plain') ?? '',
        e.clipboardData?.getData('text/html') ?? '',
        Array.from(e.clipboardData?.files ?? []).filter((f) => f.size > 0), // a folder copied in a file manager is no file
      ),
      // Words dragged out of a book come as they are written (with their link back), read as a paste of them is.
      handleDrop: (view, e) => {
        const quote = e.dataTransfer?.getData(QUOTE_TYPE);
        const at = quote ? view.posAtCoords({ left: e.clientX, top: e.clientY }) : null;
        if (!quote || !at) return false;
        e.preventDefault();
        view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(at.pos))));
        this.pasteContent(quote, '', []);
        view.focus();
        return true;
      },
      // Words dragged in from elsewhere (a web page, a note): in a Node's title they become lines of words, as a paste does.
      transformPasted: (slice) => (this.titleMode ? titleSliceOf(slice) : slice),
      // The plain text is the words only, to share; what Forma wrote rides along for a paste back into Forma (below).
      clipboardTextSerializer: (slice) => {
        const written = textFromSlice(slice, this.cutting);
        const shared = textFromSlice(slice, false, shareInline, shareText);
        rememberCopy(shared, written);
        this.written = written;
        return shared;
      },
      clipboardSerializer: copySerializer,
    });
    this.tokens = host.tokens ? new NoteTokens(this.view, host.tokens) : null;
    this.linking = host.suggest && host.links ? new NoteLinks(this.view, { ...host.suggest, source: () => this.host.links }) : null;
    this.pictureTools = host.pictureTools ? new PictureTools(this.view, host.pictureTools, (pos) => embedViewAt(this.view, pos)?.showSource(), {
      layout: (doc) => { if (!this.closed) this.host.changed(doc ? textOf(doc) : this.text, false); },
      key: (e) => { this.key(e); },
      blur: (e) => this.blurred(e),
    }) : null;
    // (A drag whose end was never told, its picture having been drawn anew, does not hide the buttons for good.)
    if (this.pictureTools) this.view.dom.addEventListener('pointerdown', () => this.pictureTools?.hold(false), true);
    this.tableBar = new TableBar(this.view);
    this.selectionBar = new SelectionBar(this.view, !host.touch, undefined, !this.titleMode);
    this.view.dom.addEventListener('pointerdown', () => this.tableBar.close());
    // A cut keeps the ids of its lines (the text pasted back has them, so links to the lines follow); a copy does not.
    this.view.dom.addEventListener('cut', () => { this.cutting = true; queueMicrotask(() => { this.cutting = false; }); }, true);
    // After ProseMirror filled the clipboard: the HTML also carries the text as written (tohtml.ts withOwnText).
    const carry = (e: ClipboardEvent): void => {
      const written = this.written;
      this.written = null;
      const html = e.clipboardData?.getData('text/html');
      if (written !== null && html) e.clipboardData!.setData('text/html', withOwnText(html, written));
    };
    this.view.dom.addEventListener('copy', carry);
    this.view.dom.addEventListener('cut', carry);
    this.view.dom.addEventListener('contextmenu', (e) => this.contextMenu(e));
    this.view.dom.addEventListener('blur', (e) => this.blurred(e));
  }

  /** What a diagram needs from the editor (pm/code-view.ts). A flowchart is clicked in with a mouse; a finger opens it full screen. */
  private get diagramHost(): DiagramHost {
    const mouse = !this.host.touch && !this.doc.defaultView?.matchMedia('(pointer: coarse)').matches;
    return {
      resized: () => { if (!this.closed) this.host.resized?.(); },
      showDiagram: this.host.showDiagram?.bind(this.host),
      notice: (m) => this.host.notice?.(m),
      ...(mouse ? { flow: {
        keys: (view, on) => { if (on) this.diagram = view; else if (this.diagram === view) this.diagram = null; },
        key: (e) => this.key(e),
        left: (to) => {
          if (this.closed || (to && (this.dom.contains(to) || this.linkBox?.contains(to)))) return;
          this.host.left();
        },
      } } : {}),
    };
  }

  /** What an attachment's link field needs from the editor (pm/picture-view.ts). */
  private get sourceHost(): SourceHost {
    return {
      button: !!(this.host.touch || this.host.linkButton),
      opened: (view) => { this.source = view; },
      resized: () => { if (!this.closed) { this.host.resized?.(); this.pictureTools?.update(); } },
      held: (on) => { if (!this.closed) this.pictureTools?.hold(on); },
      typed: (pos, value, next) => {
        if (this.closed) return;
        const tr = writeSource(this.view.state, pos, value, this.titleMode, next);
        if (tr) this.view.dispatch(tr);
      },
      left: (to) => {
        if (this.closed || (to && (this.dom.contains(to) || this.linkBox?.contains(to)))) return;
        this.host.left();
      },
    };
  }

  /** What is typed in an open link field is written now (the editor is about to be read and closed). */
  settle(): void {
    this.source?.closeSource(true, false);
    this.diagram?.flow?.finish(true);
    this.pictureTools?.dropCrop(); // a crop not said Done to is not written
  }

  /** Is the link field of an attachment open, or a part of a flowchart selected? Its keys (Escape too) are its own. */
  get sourceOpen(): boolean {
    return this.source !== null || this.diagram !== null;
  }

  /** Closes the link field and drops what was typed there (Escape, where the app took the key before the field). */
  dropSource(): void {
    this.source?.closeSource(false, true);
    this.diagram?.flow?.back();
  }

  /** What the view is to keep in sight, on screen: the caret, or what is selected in a flowchart. */
  caretRect(): { left: number; top: number; width: number; height: number } {
    const at = this.diagram?.flow?.rect();
    if (at) return at;
    const c = this.view.coordsAtPos(this.view.state.selection.head);
    return { left: c.left, top: c.top, width: 0, height: c.bottom - c.top };
  }

  /** The caret goes into the code of diagram [nth] of the note (from 0), which opens it. */
  openDiagramCode(nth: number): void {
    const { state } = this.view;
    let at = -1, seen = 0;
    state.doc.descendants((n, pos) => { if (n.type === nodes.code_block && isDiagramLang(n.attrs.lang as string) && seen++ === nth) at = pos + n.nodeSize - 1; });
    if (at < 0) return;
    this.view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, at)).scrollIntoView());
    this.view.focus();
  }

  /** The note is a flowchart just made (New flowchart): the words of its first step are typed. */
  typeFirstStep(): void {
    const view = diagramOf(this.view.dom.querySelector('.fn-diagram'));
    view?.caretAfter();
    view?.typeFirst();
  }

  /**
   * Pastes [raw] (the clipboard's text), [html] and [files] as the editor does: addresses and links over selected words,
   * attachments, Markdown from other apps. False: nothing to do here (the browser pastes).
   */
  pasteContent(raw: string, html: string, files: File[]): boolean {
    if (this.pasteWithPictures(html)) return true;
    // A copy made in Forma: what it wrote, not the words it gave other apps (share.ts; with pictures, the plain text has
    // the words only and the text as written rides in the HTML).
    const written = ownText(html) ?? (isOwnHtml(html) ? exactCopy(raw) : null) ?? raw;
    const own = this.host.ownFile?.();
    const text = own ? stripOwnFile(written, own) : written;
    // Files with no text (a screenshot, files copied in a file manager): saved as attachments. A Node's title takes
    // pictures only, as its text box did (a title has no file cards); other files are left out.
    if (text === '' && files.length > 0 && this.host.pastePictures) {
      const taken = this.titleMode ? files.filter((f) => f.type.startsWith('image/')) : files;
      if (taken.length) void this.host.pastePictures(taken).then((lines) => { if (lines.length) this.insertLines(lines.join('\n')); });
      return true;
    }
    if (text === '' && html === '') return false;
    const view = this.view;
    const { state } = view;
    if (isAddress(text) && !(state.selection.$from.parent.type.spec.code)) {
      const t = state.selection.empty ? { from: state.selection.from, to: state.selection.from } : state.selection;
      setLink(t.from, t.to, text.trim())(state, view.dispatch);
      // Pasted on its own (not over words, which stay the link's text): the page's title may take its place.
      const url = t.from === t.to ? loneAddress(text) : null;
      if (url) announceAddress(view.dom, url, (title) => this.titleLink(url, title, t.from));
      return true;
    }
    const wiki = singleWiki(text);
    if (wiki !== null && !state.selection.empty && !state.selection.$from.parent.type.spec.code) {
      // A link copied with Copy link, over selected words: those words become the link (as with a web address).
      setLink(state.selection.from, state.selection.to, WIKI + wiki)(state, view.dispatch);
      return true;
    }
    const $from = state.selection.$from;
    if ($from.parent.type.spec.code) {
      if (written === raw) return false; // plain text into a code block
      view.dispatch(state.tr.insertText(text).setMeta('uiEvent', 'paste').scrollIntoView());
      return true;
    }
    const inCell = $from.depth > 1;
    // OneNote, Word and web pages: their HTML has the tables, lists and bold that the plain text loses (pasted.ts).
    // Some apps put only HTML on the clipboard: it is read the same way, never by the browser's own paste.
    const fromHtml = pastedMarkdown(html, text) ?? (text !== '' || html.length > MAX_HTML ? null : htmlToMarkdown(html));
    let md = fromHtml ?? text;
    if (md.trim() === '') return true;
    const others = this.host.otherLineIds?.();
    if (others) md = stripLineIdsIn(md, others);
    if (this.titleMode) md = stripLineIds(md); // lines cut from a note carry their ids; a Node's title has none
    // (a paste: words in it that look like "#tag" open no list)
    // A Node's title: plain text comes in line by line as written; a heading, list or table from another app (HTML)
    // brings its words, line by line, as a drop does.
    const slice = !this.titleMode || inCell ? sliceFromText(md, inCell) : fromHtml !== null ? titleSliceOf(sliceFromText(md, false)) : titleSliceFromText(md);
    view.dispatch(pastAttachment(state.tr.replaceSelection(slice)).setMeta('uiEvent', 'paste').scrollIntoView());
    // Mermaid code from elsewhere turns into its diagram, as a step of its own: Undo gives the code back as words.
    const diagram = this.titleMode || inCell || isOwnHtml(html) || (fromHtml !== null && wholeDiagram(fromHtml) !== null) ? null : asDiagramBlock(text);
    if (diagram) this.toDiagram(state.tr.replaceSelectionWith(sliceFromText(diagram, false).content.firstChild!, false));
    return true;
  }

  /**
   * The note as [as] has it (a paste made into a diagram), in place of how it is now: one undo step. The caret goes
   * after the diagram, so it shows as a diagram and not as its code.
   */
  private toDiagram(as: Transaction): void {
    const { state } = this.view;
    const now = state.doc, then = as.doc;
    const start = now.content.findDiffStart(then.content);
    if (start === null || start === undefined) return;
    let { a: end, b: endThen } = now.content.findDiffEnd(then.content)!;
    const overlap = start - Math.min(end, endThen);
    if (overlap > 0) { end += overlap; endThen += overlap; }
    const tr = closeHistory(state.tr).replace(start, end, then.slice(start, endThen));
    let after: number | null = null;
    tr.doc.forEach((n, at) => { if (at + n.nodeSize > start && after === null && n.type === nodes.code_block) after = at + n.nodeSize; });
    if (after !== null) tr.setSelection(caretAfter(EditorState.create({ doc: tr.doc }), after).selection);
    this.view.dispatch(tr.scrollIntoView());
    this.view.dispatch(closeHistory(this.view.state.tr)); // what is typed next is another step
  }

  /** The link pasted at [where] that shows only [url] shows [title] instead, as an undo step of its own. False: none, or the editor is closed. */
  private titleLink(url: string, title: string, where: number): boolean {
    if (this.closed) return false;
    const { state } = this.view;
    const found: { from: number; node: Node }[] = [];
    state.doc.descendants((node, pos) => {
      if (node.isText && node.text === url && node.marks.some((m) => m.type.name === 'link' && m.attrs.href === url)) found.push({ from: pos, node });
    });
    if (found.length === 0) return false;
    const tr = closeHistory(state.tr);
    const f = found.sort((a, b) => Math.abs(a.from - where) - Math.abs(b.from - where))[0]; // the one just pasted
    tr.replaceWith(f.from, f.from + url.length, state.schema.text(title, f.node.marks));
    this.view.dispatch(tr);
    this.view.dispatch(closeHistory(this.view.state.tr)); // what is typed next is another step
    return true;
  }

  /**
   * Right-click in a table cell: the colours and the table actions at the pointer. The cell under the pointer gets the
   * caret, unless it is one of the cells already selected (then they are all coloured). Elsewhere the system's menu.
   */
  private contextMenu(e: MouseEvent): void {
    if (!(e.target as HTMLElement).closest?.('td, th')) {
      // A finger held on a word is the system's (selecting it, its handles); a code block keeps the system's menu too.
      const touch = (e as PointerEvent).pointerType === 'touch' || (e as PointerEvent).pointerType === 'pen';
      if (!touch && !this.view.state.selection.$from.parent.type.spec.code) this.lineMenuAt(e);
      return;
    }
    if (this.tableMenuAt(e.clientX, e.clientY)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  /** Right-click on a line: the host's menu for the line under the pointer, in place of the system's. */
  private lineMenuAt(e: MouseEvent): void {
    if (!this.host.lineMenu) return;
    const at = this.view.posAtCoords({ left: e.clientX, top: e.clientY });
    if (!at) return;
    const index = this.view.state.doc.resolve(at.pos).index(0);
    e.preventDefault();
    e.stopPropagation();
    this.host.lineMenu(Math.min(index, this.view.state.doc.childCount - 1), { x: e.clientX, y: e.clientY });
  }

  /** The table menu at a point on screen, for the cell there (right-click, or a finger held on it). False when no cell is there. */
  tableMenuAt(clientX: number, clientY: number): boolean {
    const at = this.view.posAtCoords({ left: clientX, top: clientY });
    if (!at) return false;
    const { state } = this.view;
    const $at = state.doc.resolve(at.pos);
    let cell = -1;
    for (let d = $at.depth; d > 0 && cell < 0; d--) if ($at.node(d).type === nodes.table_cell || $at.node(d).type === nodes.table_header) cell = $at.before(d);
    if (cell < 0) return false;
    let inside = false;
    if (state.selection instanceof CellSelection) state.selection.forEachCell((_, pos) => { if (pos === cell) inside = true; });
    if (!inside) this.view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(cell + 1))));
    this.view.focus();
    this.tableBar.openContext(clientX, clientY);
    return true;
  }

  /** The picture file line [index] of the note as it is now holds (a line that is only a picture), or null: for Copy picture. */
  pictureAt(index: number): PictureRef | null {
    const { doc } = this.view.state;
    if (index < 0 || index >= doc.childCount) return null;
    const node = doc.child(index);
    if (node.type !== nodes.embed || fileKind(node.attrs.target as string) !== 'image') return null;
    const crop = node.attrs.crop as Embed['crop'] | null;
    return { target: node.attrs.target as string, ...(crop ? { crop } : {}) };
  }

  /** Can line [index] of the note as it is now take a link (not a blank line, a table or a code block)? */
  linkable(index: number): boolean {
    const { doc } = this.view.state;
    if (index < 0 || index >= doc.childCount) return false;
    const node = doc.child(index);
    if (node.type !== nodes.paragraph && node.type !== nodes.heading && node.type !== nodes.item && node.type !== nodes.embed) return false;
    return node.type === nodes.embed || node.content.size > 0;
  }

  /**
   * The id of line [index] (a block of the text) for a link to it: the one it has, else a new one that is none of
   * [taken] (the ids of the file's other notes) nor of this note's, put on the line (one more edit). Null when there
   * is no such line or it cannot have an id (a blank line, a table, a code block).
   */
  lineId(index: number, taken: Set<string>, make: (length: number) => string): string | null {
    const { state } = this.view;
    if (!this.linkable(index)) return null;
    const node = state.doc.child(index);
    if (typeof node.attrs.lid === 'string') return node.attrs.lid;
    state.doc.forEach((n) => { if (typeof n.attrs.lid === 'string') taken.add(n.attrs.lid); });
    const lid = newLineId(taken, make);
    let pos = 0;
    state.doc.forEach((_n, p, i) => { if (i === index) pos = p; });
    this.view.dispatch(state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, lid }));
    return lid;
  }

  /** The note's text now: the text it opened with, unless something was edited. */
  get text(): string {
    if (this.view.state.doc.eq(this.initial)) return this.md.source ?? '';
    return this.titleMode ? titleTextOf(this.view.state.doc) : textOf(settled(this.view.state).doc, this.md);
  }

  /** The text as it would be without [from, to) of the document (the editor itself is not changed). */
  textWithout(from: number, to: number): string {
    return textOf(settled(this.view.state).delete(from, to).doc, this.md);
  }

  /** Selects all the text (a Node's title opens so, as the text box did: typing replaces it). */
  selectAll(): void {
    const { state } = this.view;
    const { doc } = state;
    // A title that is one file alone: the file itself is selected, so it shows as picked and Enter shows its link.
    const only = doc.childCount === 1 && doc.firstChild!.type === nodes.embed;
    this.view.dispatch(state.tr.setSelection(only ? NodeSelection.create(doc, 0) : new AllSelection(doc)));
  }

  /** Focus, with the caret at a point on screen (where the note was clicked), else at the end. */
  focus(at?: { clientX: number; clientY: number }): void {
    this.view.focus();
    // The editor opens with the caret at its start. A diagram there shows its code then, and what is below it is not
    // where it was pressed: the code is closed first.
    if (at && diagramAt(this.view.state) === 0) this.view.dispatch(caretAfter(this.view.state, this.view.state.doc.firstChild!.nodeSize));
    // On a diagram that is clicked in: its step, line or buttons, and not its code.
    const diagram = at ? diagramOf(this.doc.elementFromPoint(at.clientX, at.clientY)) : null;
    if (diagram?.isDrawn) {
      diagram.caretAfter();
      diagram.press(at!);
      return;
    }
    const { state } = this.view;
    let pos: number | null = null;
    let inside = -1;
    if (at && this.doc.elementFromPoint(at.clientX, at.clientY) === this.view.dom) {
      const end = rowEndAt(this.view, at.clientY); // beside a row of pictures
      if (end !== null) { this.view.dispatch(caretAfter(state, end)); return; }
    }
    if (at) {
      const hit = this.view.posAtCoords({ left: at.clientX, top: at.clientY });
      pos = hit?.pos ?? null;
      inside = hit?.inside ?? -1;
    }
    // An attachment under the click: selected if the click is on the picture itself, else the caret goes after it.
    const hitEmbed = inside >= 0 ? state.doc.nodeAt(inside) : null;
    if (hitEmbed?.type === nodes.embed) {
      const under = at ? this.doc.elementFromPoint(at.clientX, at.clientY) : null;
      const onIt = !!under && this.view.dom.contains(under) && onObject(under as HTMLElement);
      this.view.dispatch(onIt ? state.tr.setSelection(NodeSelection.create(state.doc, inside)) : caretAfter(state, inside + hitEmbed.nodeSize));
      return;
    }
    const sel = pos !== null ? TextSelection.near(state.doc.resolve(pos)) : TextSelection.atEnd(state.doc);
    // Nothing but an attachment there (the end of a note that ends with one): the caret goes after it, to type below.
    if (sel instanceof NodeSelection && sel.node.type === nodes.embed) this.view.dispatch(caretAfter(state, sel.to));
    else this.view.dispatch(state.tr.setSelection(sel));
  }

  /**
   * A key, from the editor or from the view's scope (Obsidian offers keys to the scope before the page; the same key
   * may then reach the editor too: it runs once).
   */
  key(e: KeyboardEvent): boolean {
    if (this.source) return false; // the keys are the link field's
    if (e === this.lastKey) return true;
    if (this.diagram?.flow) {
      const { flow } = this.diagram, undo = !flow.typing && (e.ctrlKey || e.metaKey) && !e.altKey && ['z', 'y'].includes(e.key.toLowerCase());
      const done = flow.key(e) || (undo && this.onKey(this.view, e));
      if (done) { this.lastKey = e; e.preventDefault(); }
      return done;
    }
    // Crop mode has all the keys.
    if (this.pictureTools?.cropping) {
      this.lastKey = e;
      e.preventDefault();
      this.pictureTools.cropKey(e);
      return true;
    }
    // The list after "[[" has its keys first: Enter and Tab pick, Escape closes it.
    if (this.linking && !e.isComposing && this.linking.key(e)) { this.lastKey = e; return true; }
    // The tag list (or a pick just made) has the key first: Enter and Tab pick, Escape closes the list, Backspace takes a pick back.
    if (this.tokens && !e.isComposing && this.tokens.key(e)) { this.lastKey = e; return true; }
    if (e.key === 'Escape' && !e.isComposing) {
      this.lastKey = e;
      e.preventDefault();
      // Esc closes what is open over the text first (the table's menu, the colours of the bar beside the words).
      if (!this.tableBar.close() && !this.selectionBar.closePalette() && !this.pictureTools?.closeMenu()) this.host.escape();
      return true;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
      this.lastKey = e;
      e.preventDefault();
      this.openLinkBox();
      return true;
    }
    // An input method is still composing (Chinese, Japanese): its Enter picks the word, it does not end a title.
    if (e.isComposing || e.keyCode === 229) return false;
    // Enter on a selected picture or file shows its ![[...]] (the picture stays), as Obsidian does.
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const at = selectedFile(this.view.state);
      const view = at === null ? null : embedViewAt(this.view, at);
      if (view) {
        this.lastKey = e;
        e.preventDefault();
        view.showSource();
        return true;
      }
    }
    const done = this.onKey(this.view, e);
    if (done) { this.lastKey = e; e.preventDefault(); }
    return done;
  }

  /** A picture is being picked up: its place and its line (with the size it is drawn at) go to the host. */
  private startPictureDrag(view: EditorView, e: DragEvent): void {
    const host = this.host;
    if (!host.pictureDrag) return;
    const el = (e.target as HTMLElement | null)?.closest?.('.fn-pic');
    if (!el) { host.pictureDrag(null); return; }
    let found: { pos: number; node: Node } | null = null;
    view.state.doc.forEach((node, pos) => { if (node.type === nodes.embed && view.nodeDOM(pos) === el) found = { pos, node }; });
    if (!found) { host.pictureDrag(null); return; }
    const { pos } = found as { pos: number; node: Node };
    host.pictureDrag({ pos, line: this.embedLine(pos)! });
  }

  /** The line of the attachment at [pos], with the size it is drawn at where its own line says none; null when there is none. */
  embedLine(pos: number): string | null {
    const node = this.view.state.doc.nodeAt(pos);
    if (!node || node.type !== nodes.embed) return null;
    const dom = this.view.nodeDOM(pos) as HTMLElement | null;
    const img = dom ? firstPictureBox(dom) : null;
    const crop = node.attrs.crop as Embed['crop'] | null;
    // A size the line does not have is the one drawn; for a cropped picture that is the part, and the line says the whole.
    const drawn = img ? { width: Math.round(img.offsetWidth), height: Math.round(img.offsetHeight) } : { width: 0, height: 0 };
    const whole = crop ? markedEmbed({ target: '', ...drawn }, crop) : drawn;
    const width = (node.attrs.width as number | null) ?? (drawn.width > 0 ? whole.width! : 0);
    const height = (node.attrs.height as number | null) ?? (drawn.height > 0 ? whole.height! : 0);
    return writeEmbedLine({ target: node.attrs.target as string, ...(node.attrs.alias ? { alias: node.attrs.alias as string } : {}), ...(width > 0 ? { width } : {}), ...(width > 0 && height > 0 ? { height } : {}), ...(crop ? { crop } : {}) });
  }

  /** Puts the buttons of a selected picture in the pane [host] (the map's), each time the note is placed. */
  placePictureTools(host: HTMLElement, inset = 0, icon?: (el: HTMLElement, name: string) => void): void {
    this.pictureTools?.place(host, inset, icon);
  }

  /** Takes the attachment line at [pos] out of the note (what a picture dragged out of it leaves). False when there is none there. */
  removeEmbed(pos: number): boolean {
    if (this.closed) return false;
    const n = this.view.state.doc.nodeAt(pos);
    if (!n || n.type !== nodes.embed) return false;
    this.view.dispatch(this.view.state.tr.delete(pos, pos + n.nodeSize));
    return true;
  }

  /**
   * OneNote's copy with pictures written into its HTML (pastedpictures.ts): they are saved as attachments, and the
   * words go in with each picture's line where it stood. False: not such a copy, or nowhere to save pictures.
   */
  private pasteWithPictures(html: string): boolean {
    const save = this.host.pastePictures;
    if (!save || this.view.state.selection.$from.parent.type.spec.code) return false;
    const lifted = liftPictures(html);
    if (!lifted) return false;
    const md = htmlToMarkdown(lifted.html);
    void save.call(this.host, pictureFiles(lifted.pictures)).then((lines) => {
      if (this.closed) { this.host.notice?.('The note was closed before the pictures were saved: paste again.'); return; }
      if (onlyPictures(md)) { if (lines.length) this.insertLines(lines.join('\n')); return; }
      this.pasteContent(placePictures(md, lines), '', []);
    });
    return true;
  }

  /** Saves [files] as attachments of the file this text is in; gives their lines. */
  saveFiles(files: File[]): Promise<string[]> { return this.host.pastePictures?.(files) ?? Promise.resolve([]); }

  /** Puts note text (attachment lines) in at the caret, as lines of their own. */
  insertLines(text: string): void {
    if (this.closed) return;
    const blocks = docFromText(text).doc.content;
    const { state } = this.view;
    const tr = pastAttachment(state.tr.replaceSelection(new Slice(blocks, 0, 0)));
    this.view.dispatch(tr.scrollIntoView());
  }

  /** [f] runs whenever the text, the selection or the marks at the caret change; the returned call stops it. */
  watch(f: () => void): () => void {
    this.watchers.add(f);
    return () => { this.watchers.delete(f); };
  }

  /** Runs a named key ("Tab", "Shift-Tab", "Enter") as if pressed (the view's scope and buttons). */
  command(name: string): void {
    const cmd = this.keymap[name];
    if (cmd) cmd(this.view.state, this.view.dispatch, this.view);
  }

  /** Is a list open at the caret (tags, a priority, places to link to)? */
  get listOpen(): boolean { return !!(this.tokens?.open || this.linking?.busy); }
  hideLists(): void { this.tokens?.hide(); this.linking?.hide(); }
  /** The map moved: an open list stays at the caret. */
  placeLists(): void { this.tokens?.place(); this.linking?.place(); }

  private blurred(e: FocusEvent): void {
    const to = e.relatedTarget as globalThis.Node | null;
    if (this.pictureTools?.cropping) {
      // The keys went to the crop frame, or came from it to another window.
      if (this.pictureTools.owns(to) || this.doc.activeElement === this.view.dom || this.pictureTools.owns(this.doc.activeElement)) return;
      this.pictureTools.endCrop(true, false); // on their way somewhere else: Done, and the edit is over
    }
    if (!(to && this.dom.contains(to))) this.hideLists();
    if (to && (this.dom.contains(to) || this.linkBox?.contains(to))) return;
    // A window losing focus (alt+tab) keeps the editor; it is still the active element when the window comes back.
    if (this.doc.activeElement === this.view.dom) return;
    this.host.left();
  }

  // ------------------------------------------------------------------ link box

  /** Ctrl+K: the link box (linkdialog.ts): the words to show, the address, a search for a place. OK sets the link, an empty address takes it off. */
  openLinkBox(): void {
    this.closeLinkBox();
    const target = linkTarget(this.view.state);
    const screen = this.host.touch?.linkScreen() ?? null;
    const parent = screen ?? this.dom.parentElement ?? this.doc.body;
    const c = this.view.coordsAtPos(target.to);
    const pr = parent.getBoundingClientRect();
    const wiki = wikiOf(target.href);
    // The editor takes the focus back before the box goes (a focused element that is removed may report a blur).
    const back = (): void => { this.view.focus(); this.closeLinkBox(); };
    const dialog = openLinkDialog({
      doc: this.doc, parent,
      at: { left: c.left - pr.left, top: c.bottom - pr.top + 4 },
      full: screen !== null,
      text: target.text,
      href: target.href,
      label: wiki === null ? null : (this.host.links?.label(wiki) ?? null),
      search: (q) => this.host.links?.search(q) ?? Promise.resolve([]),
      done: (made) => {
        // The line the link is to gets its id first (a link in that very line changes its words, which find it).
        if (made?.claim) this.host.links?.claim?.(made.claim);
        if (made) setLink(target.from, target.to, made.href, made.text)(this.view.state, this.view.dispatch);
        back();
      },
      left: (to) => {
        if (this.linkBox !== dialog.box) return; // closed already
        this.closeLinkBox();
        if (to && this.dom.contains(to as globalThis.Node)) return;
        if (!this.closed) this.host.left();
      },
    });
    this.linkBox = dialog.box;
    dialog.focus();
    // A link to a place of another file shows its name once that file has been read.
    if (wiki !== null && this.host.links?.ready) {
      void this.host.links.ready(wiki).then(() => {
        const name = this.host.links?.label(wiki);
        if (name && this.linkBox === dialog.box) dialog.setLabel(name);
      });
    }
  }

  private closeLinkBox(): void {
    const box = this.linkBox;
    this.linkBox = null;
    box?.remove();
  }

  /** Is the link box open (tests, and the view's keys)? */
  get linkBoxOpen(): boolean {
    return this.linkBox !== null;
  }

  destroy(): void {
    if (this.closed) return;
    this.closed = true;
    this.watchers.clear();
    this.tokens?.destroy();
    this.linking?.destroy();
    this.host.pictureDrag?.(null);
    this.closeLinkBox();
    this.tableBar.dom.remove();
    this.selectionBar.destroy();
    this.pictureTools?.destroy();
    this.view.destroy();
    this.dom.remove();
  }
}

