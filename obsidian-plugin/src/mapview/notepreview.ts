// The hover window of a Node's note (design note-preview.md): the mouse rests on a Node that has a note (or on its
// page icon) and a small window shows the whole note, drawn as a note box draws it. Plain HTML over the map, never
// inside the SVG, so it can neither change any Node's size nor move the map; it is the same size at every zoom.
// Read only until the person clicks its text (or the Node's icon): it takes no focus (the keys still act on the selected
// Node) and a to-do shows but does not tick. Then (NP4) the note editor of note boxes opens in it and the window stays
// until Esc, a click outside or the Node moving; closing writes the note as one undo step.
//
// What the screen gives it is in PreviewHost. It opens after a rest (0.5 s on the Node, 0.2 s on the icon), switches at
// once to another Node with a note, and closes after the mouse has been away from the Node and the window for 0.3 s,
// on Esc or a key, on a press on the map, on a pan or zoom, and when the Node is gone or changed or moved.

import { PREVIEW, openDelay, placePreview, type Rect } from '../space/previewplace';
import { diagramKey, onDiagrams } from '../note/diagram';
import { noteTree } from '../note/html';
import { toDom } from '../note/htree';
import { cardOnError, fillVideos } from '../attach/draw';
import type { Pictures } from '../attach/shown';
import { ensureNoteStyles } from '../note/css';
import { NoteEditor } from '../note/editor';
import type { PictureHost } from '../note/picture-tools';
import type { LinkSource } from '../note/linkindex';

/** A Node with a note, as the window needs it. */
export interface PreviewNode {
  /** The Node's title, as it is drawn (the words only). */
  title: string;
  /** The note. */
  note: string;
  /** The Node on screen, in the map's own pixels (from its top-left corner). */
  rect: Rect;
  /** The way its children grow: 1 right, -1 left. */
  side: 1 | -1;
}

export interface PreviewHost {
  contentEl: HTMLElement;
  /** A look-only screen (sharing, S2): the window is read; nothing is typed in it. */
  viewOnly?: boolean;
  /** It is opened by a click only, and stays when the mouse leaves it (a Pitch). */
  stays?: boolean;
  /** How much larger than on the map it is (a Pitch: it is read from the back of the room). */
  scale?(): number;
  /** Px above and below it that are something else's (a Pitch's path and buttons). */
  clear?: { top: number; bottom: number };
  /** The pictures and files as seen from the file that has the note of Node [id]. */
  pictures(id: string): Pictures;
  /** The Node with a note under the pointer, and whether the pointer is on its icon; null for anything else. */
  target(e: { clientX: number; clientY: number; target?: EventTarget | null }): { id: string; via: 'icon' | 'node' } | null;
  /** Node [id] now, or null when it is gone or has no note. [bare]: it may have none yet (one is being written). */
  node(id: string, bare?: boolean): PreviewNode | null;
  /** Something is going on that the window must stay out of (a drag, a press, typing, a menu, the note page). */
  busy(): boolean;
  /** A link in the note was pressed. */
  openLink(href: string, id: string): void;
  /** The window's note was built (the screen marks links to notes that are gone). */
  built(note: HTMLElement, id: string): void;
  /** What the note editor needs while the window is typed in (NP4), as the note page's host gives it. */
  links?(id: string): LinkSource | undefined;
  ownFile(id: string): string | null;
  otherLineIds(id: string): Set<string>;
  pastePictures?(files: File[], id: string): Promise<string[]>;
  /** A diagram's drawing full screen. */
  showDiagram?(svg: Element, at?: { id: string; nth: number; code: string }): void;
  notice?(message: string): void;
  /** How far the format bar at the top covers the view. */
  topInset(): number;
  /** Draws a Lucide icon into an element (the small bar beside selected words uses the top bar's icons). */
  icon?(el: HTMLElement, name: string): void;
  /** Typing began in the window ([editor] and [end], which finishes it keeping the text or not) or ended (both null): the keys of the map go to the editor. */
  lend(id: string, editor: NoteEditor | null, end: ((save: boolean) => void) | null): void;
  /** What the buttons over a selected picture of Node [id]'s note do; undefined: no buttons. */
  pictureTools?(id: string): PictureHost;
  /** What was typed in the note of Node [id] (it opened with [initial]): written as one undo step; [save] false drops it. */
  typed(id: string, text: string, initial: string, save: boolean): void;
}

/** Why the window closed: a press or a key also keeps it from coming back until the pointer has been somewhere else. */
export type CloseWhy = 'press' | 'key' | 'moved' | 'away';

/** Events that stop at the window: the map under it must not hear them (a press there would pan the map or select a Node). */
const KEEP = ['pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'mouseover', 'dblclick', 'contextmenu', 'wheel', 'touchstart', 'touchmove'] as const;

export class NotePreview {
  private shown: { id: string; key: string; rect: Rect; el: HTMLElement } | null = null;
  private pending: { id: string; via: 'icon' | 'node' } | null = null;
  private openTimer = 0;
  private closeTimer = 0;
  /** The Node whose window a press or a key closed: it does not open again until the pointer has left it. */
  private blocked: string | null = null;
  /** The note is being typed in (NP4): the editor, the text it opened with. */
  private editing: { id: string; editor: NoteEditor; initial: string } | null = null;
  /** The Node whose window was opened to write in ([write]): it may have no note yet. */
  private writing: string | null = null;
  private offDiagrams: (() => void) | null = null;
  /** A click on the text waits this long for a second click (a double click selects a word, it does not type). */
  private clickTimer = 0;

  constructor(private readonly host: PreviewHost) {}

  /** The Node whose window is open, if any. */
  get id(): string | null { return this.shown?.id ?? null; }
  get isOpen(): boolean { return this.shown !== null; }
  /** Is the note being typed in? */
  get isEditing(): boolean { return this.editing !== null; }

  private get win(): Window { return this.host.contentEl.ownerDocument.defaultView ?? window; }

  /** Some of the window's text is selected: Ctrl+C then copies that text, not the selected Node. */
  selecting(): boolean {
    const el = this.shown?.el;
    const sel = el?.ownerDocument.getSelection();
    return !!el && !!sel && !sel.isCollapsed && !!sel.anchorNode && el.contains(sel.anchorNode);
  }

  /** The pointer moved over the map (a finger never opens the window; a pen that hovers counts as a mouse). */
  move(e: PointerEvent): void {
    if (e.pointerType === 'touch' || this.editing) return; // typing in the window: the mouse may go anywhere
    // A button down (a card being dragged, a press that began elsewhere): the window stays out of the way.
    const t = this.host.busy() || e.buttons !== 0 ? null : this.host.target(e);
    if (!t) { this.away(); return; }
    this.win.clearTimeout(this.closeTimer);
    this.closeTimer = 0;
    if (this.shown?.id === t.id) { this.pending = null; this.win.clearTimeout(this.openTimer); return; }
    if (this.blocked === t.id) return;
    this.blocked = null;
    if (this.shown) { this.show(t.id); return; } // another Node with a note while a window is open: at once
    if (this.pending?.id === t.id && this.pending.via === t.via) return; // still resting on the same spot of it
    this.win.clearTimeout(this.openTimer);
    this.pending = t;
    this.openTimer = this.win.setTimeout(() => {
      this.pending = null;
      if (!this.host.busy()) this.show(t.id);
    }, openDelay(t.via));
  }

  /** The pointer is off every Node with a note (or left the map): nothing is waiting to open, the window closes soon. */
  away(): void {
    if (this.editing) return;
    this.win.clearTimeout(this.openTimer);
    this.pending = null;
    this.blocked = null;
    if (this.shown && !this.host.stays && !this.closeTimer) this.closeTimer = this.win.setTimeout(() => this.close('away'), PREVIEW.leaveDelay);
  }

  /** Closes the window and cancels one that was about to open. True when one was open. */
  close(why: CloseWhy = 'away'): boolean {
    if (this.editing) {
      // Typing: a key is for the editor and the mouse leaving changes nothing; a press elsewhere, a pan, a move of the Node end it (the text is kept).
      if (why === 'key' || why === 'away') return false;
      this.stopEdit(true);
      return true;
    }
    this.win.clearTimeout(this.openTimer);
    this.win.clearTimeout(this.closeTimer);
    this.win.clearTimeout(this.clickTimer);
    this.openTimer = this.closeTimer = this.clickTimer = 0;
    this.pending = null;
    const s = this.shown;
    if (!s) return false;
    this.shown = null;
    this.offDiagrams?.();
    this.offDiagrams = null;
    s.el.remove();
    if (why === 'press' || why === 'key') this.blocked = s.id;
    return true;
  }

  /** After a redraw or a pan or zoom: the window stays only while its Node is where it was and says what it said. */
  follow(): void {
    const s = this.shown;
    if (!s) return;
    // Typing: the note is not written until it ends, so the Node only has to be where it was.
    const n = this.editing || !this.host.busy() ? this.node(s.id) : null;
    const r = n?.rect;
    if (!n || (!this.editing && keyOf(n) !== s.key) || Math.abs(r!.x - s.rect.x) > 0.5 || Math.abs(r!.y - s.rect.y) > 0.5 || Math.abs(r!.w - s.rect.w) > 0.5 || Math.abs(r!.h - s.rect.h) > 0.5) this.close('moved');
  }

  /** Node [id] as the window shows it. */
  private node(id: string): PreviewNode | null { return this.host.node(id, id === this.writing); }

  /** Opens (or replaces) the window of Node [id]. */
  private show(id: string): void {
    if (this.editing) return;
    const n = this.node(id);
    if (!n) { this.close('moved'); return; }
    this.close('moved');
    const host = this.host.contentEl;
    const doc = host.ownerDocument;
    ensureNoteStyles(doc);
    const el = doc.createElement('div');
    el.className = 'fn-preview';
    el.dataset.forma = 'note-preview';
    el.dataset.id = id;
    const head = doc.createElement('div');
    head.className = 'fn-preview-title';
    head.textContent = n.title;
    const pictures = this.host.pictures(id);
    const note = toDom(noteTree(n.note, pictures), doc) as HTMLElement;
    note.querySelectorAll('img').forEach((img) => cardOnError(img as HTMLImageElement));
    fillVideos(note, pictures);
    this.host.built(note, id);
    if (n.title.trim() !== '') el.append(head);
    el.append(note);
    // Pointer and wheel events stay here; the window itself is the link between the Node and the pointer.
    for (const type of KEEP) el.addEventListener(type, (e) => e.stopPropagation());
    el.addEventListener('pointerenter', () => { this.win.clearTimeout(this.closeTimer); this.closeTimer = 0; });
    el.addEventListener('pointerleave', () => { if (!this.closeTimer && !this.host.stays) this.closeTimer = this.win.setTimeout(() => this.close('away'), PREVIEW.leaveDelay); });
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.editing) return; // the editor has its own presses
      const link = (e.target as Element).closest('a[data-href]');
      if (!link) {
        // A click on the text (not words being selected to copy) types there: the caret goes where it was clicked.
        this.win.clearTimeout(this.clickTimer);
        this.clickTimer = 0;
        if (e.button === 0 && e.detail <= 1 && !this.selecting()) {
          const at = { clientX: e.clientX, clientY: e.clientY };
          this.clickTimer = this.win.setTimeout(() => { this.clickTimer = 0; if (this.shown?.el === el && !this.selecting()) this.startEdit(at); }, CLICK_WAIT);
        }
        return;
      }
      e.preventDefault();
      const href = link.getAttribute('data-href') ?? '';
      this.close('press');
      this.host.openLink(href, id);
    });
    const { top, bottom } = this.host.clear ?? { top: 0, bottom: 0 };
    const area = { w: host.clientWidth, h: host.clientHeight - top - bottom };
    const scale = this.host.scale?.() ?? 1;
    if (scale !== 1) {
      const most = Math.min(PREVIEW.maxW, (area.w - 2 * PREVIEW.margin) / scale);
      el.style.transform = `scale(${scale})`;
      el.style.transformOrigin = '0 0';
      el.style.maxWidth = `${most}px`;
      el.style.minWidth = `${Math.min(PREVIEW.minW, most)}px`;
    }
    el.style.maxHeight = `${Math.max(80, Math.min(PREVIEW.maxH, (area.h - 2 * PREVIEW.margin) / scale))}px`;
    el.style.left = '0px';
    el.style.top = '0px';
    el.style.visibility = 'hidden';
    host.append(el);
    const at = placePreview({ ...n.rect, y: n.rect.y - top }, n.side, { w: el.offsetWidth * scale, h: el.offsetHeight * scale }, area);
    el.style.left = `${Math.round(at.x)}px`;
    el.style.top = `${Math.round(at.y + top)}px`;
    el.style.visibility = '';
    this.shown = { id, key: keyOf(n), rect: { ...n.rect }, el };
    // The diagram drawer may still be loading (this window can be the first to ask for it): shown again once it is there.
    if (diagramKey(n.note)) this.offDiagrams = onDiagrams(() => { if (this.shown?.el === el && !this.editing) this.show(id); });
  }

  /** Types in the note of Node [id] (a click on its icon): its window opens if it is not open, and the caret goes at the end. */
  edit(id: string): void {
    this.writing = null;
    this.type(id);
  }

  /** The same from Add note or Edit note (menus, F4): the Node may have no note yet; its window opens empty. */
  write(id: string): void {
    if (this.editing?.id === id) return;
    this.writing = id;
    this.type(id);
  }

  private type(id: string): void {
    if (this.editing?.id === id) return;
    if (this.editing) this.stopEdit(true);
    // (Shown again: a window the mouse opened before may be of the Node as it was.)
    if (this.shown?.id !== id || this.writing === id) this.show(id);
    if (this.shown?.id === id) this.startEdit();
  }

  /** The window's note becomes the note editor, in place: [at] is where the text was clicked (screen), else the caret goes to the end. */
  private startEdit(at?: { clientX: number; clientY: number }): void {
    const s = this.shown;
    if (!s || this.editing || this.host.viewOnly) return;
    this.win.clearTimeout(this.openTimer); // a window waiting to open for another Node does not replace this one
    this.pending = null;
    const n = this.node(s.id);
    const old = s.el.querySelector<HTMLElement>(':scope > .fn-note');
    if (!n || !old) return;
    const id = s.id, el = s.el, doc = el.ownerDocument;
    const tools = this.host.pictureTools?.(id);
    this.win.clearTimeout(this.closeTimer);
    this.closeTimer = 0;
    const editor = new NoteEditor(doc, n.note, {
      changed: () => this.refit(),
      resized: () => this.refit(),
      moved: () => undefined,
      openLink: (href) => { this.stopEdit(true); this.host.openLink(href, id); }, // Ctrl+click
      links: this.host.links?.(id),
      suggest: { parent: this.host.contentEl, above: false, self: id },
      ownFile: () => this.host.ownFile(id),
      otherLineIds: () => this.host.otherLineIds(id),
      left: () => this.stopEdit(true),
      escape: () => this.stopEdit(true), // the window keeps what was typed
      pastePictures: this.host.pastePictures ? (files) => this.host.pastePictures!(files, id) : undefined,
      notice: (m) => this.host.notice?.(m),
      // Full screen ends the typing first, as with a picture.
      showDiagram: this.host.showDiagram ? (svg) => { this.stopEdit(true); this.host.showDiagram!(svg); } : undefined,
      // The buttons over a selected picture, as in a note box; full screen ends the typing first (the viewer has the keys).
      ...(tools ? { pictureTools: {
        ...tools,
        fullScreen: (...args: Parameters<PictureHost['fullScreen']>) => { this.stopEdit(true); tools.fullScreen(...args); },
        cropping: (picture: HTMLElement | null) => this.cropRoom(picture),
      } } : {}),
    }, this.host.pictures(id));
    this.editing = { id, editor, initial: n.note };
    this.host.contentEl.classList.add('fn-preview-typing'); // the buttons over a picture go over the window (css.ts)
    old.replaceWith(editor.dom);
    el.classList.add('fn-editing');
    el.addEventListener('scroll', () => this.refit()); // the buttons over a picture go with it
    this.refit();
    this.host.lend(id, editor, (save) => this.stopEdit(save));
    editor.focus(at);
  }

  /** The window follows the text while it is typed (it grows to its limits) and the table and selection bars with it. */
  private refit(): void {
    const s = this.shown, e = this.editing;
    if (!s || !e) return;
    const n = this.node(s.id);
    if (!n) return;
    const host = this.host.contentEl;
    const at = placePreview(n.rect, n.side, { w: s.el.offsetWidth, h: s.el.offsetHeight }, { w: host.clientWidth, h: host.clientHeight });
    s.el.style.left = `${Math.round(at.x)}px`;
    s.el.style.top = `${Math.round(at.y)}px`;
    const inset = this.host.topInset();
    e.editor.tableBar.place(host, at.x, at.y + 38, inset);
    e.editor.selectionBar.place(host, inset, this.host.icon ? (el, name) => this.host.icon!(el, name) : undefined);
    e.editor.placePictureTools(host, inset, this.host.icon ? (el, name) => this.host.icon!(el, name) : undefined);
  }

  /**
   * Crop mode in the window: the crop frame lies over the pane, so the whole [picture] has to be inside the window. The
   * window grows as far as the pane allows and a picture still too tall for it is drawn smaller. Null: as it was.
   */
  private cropRoom(picture: HTMLElement | null): void {
    const s = this.shown;
    if (!s || !this.editing) return;
    const el = s.el, pane = this.host.contentEl.clientHeight;
    el.classList.toggle('fn-preview-cropping', picture !== null);
    el.style.removeProperty('--fn-crop-max');
    el.style.maxHeight = `${Math.max(80, picture ? pane - 2 * PREVIEW.margin : Math.min(PREVIEW.maxH, pane - 2 * PREVIEW.margin))}px`;
    if (!picture) { this.refit(); return; }
    const r = picture.getBoundingClientRect(), room = pane - CROP_AROUND;
    if (r.height > room && room > 0) el.style.setProperty('--fn-crop-max', `${Math.floor((room * r.width) / r.height)}px`);
    this.refit();
    const p = picture.getBoundingClientRect(), w = el.getBoundingClientRect();
    if (p.top < w.top || p.bottom > w.bottom) { el.scrollTop += p.top - w.top - 8; this.refit(); }
  }

  /** Ends the typing: [save] keeps the text (one undo step); the window closes. */
  private stopEdit(save: boolean): void {
    const e = this.editing;
    if (!e) return;
    this.editing = null;
    this.host.contentEl.classList.remove('fn-preview-typing');
    e.editor.settle();
    const text = e.editor.text;
    const doc = this.host.contentEl.ownerDocument;
    const hadFocus = e.editor.dom.contains(doc.activeElement);
    e.editor.destroy();
    this.host.lend(e.id, null, null);
    this.close('moved');
    // The map gets the keys back; not when the focus went somewhere else on purpose.
    if (hadFocus || doc.activeElement === doc.body) this.host.contentEl.focus({ preventScroll: true });
    this.blocked = e.id; // it does not open again until the mouse has been elsewhere
    this.host.typed(e.id, text, e.initial, save);
  }

  /** The screen closes (or another file opens). */
  destroy(): void { this.close('moved'); this.blocked = null; }
}

/** How long a click on the window's text waits for a second click before it types (ms). */
const CLICK_WAIT = 300;
/** px of the pane's height kept for what stands around a picture being cropped in the window: its title, margins, the buttons. */
const CROP_AROUND = 140;

const keyOf = (n: PreviewNode): string => `${n.title}\u0000${n.note}`;
