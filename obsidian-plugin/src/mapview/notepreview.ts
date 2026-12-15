// The hover window of a Node's note (design note-preview.md): the mouse rests on a Node that has a note (or on its
// page icon) and a small window shows the whole note, drawn as a note box draws it. Plain HTML over the map, never
// inside the SVG, so it can neither change any Node's size nor move the map; it is the same size at every zoom.
// Read only: it takes no focus (the keys still act on the selected Node), a to-do shows but does not tick.
//
// What the screen gives it is in PreviewHost. It opens after a rest (0.5 s on the Node, 0.2 s on the icon), switches at
// once to another Node with a note, and closes after the mouse has been away from the Node and the window for 0.3 s,
// on Esc or a key, on a press on the map, on a pan or zoom, and when the Node is gone or changed or moved.

import { PREVIEW, openDelay, placePreview, type Rect } from '../space/previewplace';
import { Pictures, cardOnError, noteTree, toDom } from '../note/html';
import { ensureNoteStyles } from '../note/css';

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
  pictures: Pictures;
  /** The Node with a note under the pointer, and whether the pointer is on its icon; null for anything else. */
  target(e: { clientX: number; clientY: number; target?: EventTarget | null }): { id: string; via: 'icon' | 'node' } | null;
  /** Node [id] now, or null when it is gone or has no note. */
  node(id: string): PreviewNode | null;
  /** Something is going on that the window must stay out of (a drag, a press, typing, a menu, the note page). */
  busy(): boolean;
  /** A link in the note was pressed. */
  openLink(href: string, id: string): void;
  /** The window's note was built (the screen marks links to notes that are gone). */
  built(note: HTMLElement): void;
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

  constructor(private readonly host: PreviewHost) {}

  /** The Node whose window is open, if any. */
  get id(): string | null { return this.shown?.id ?? null; }
  get isOpen(): boolean { return this.shown !== null; }

  private get win(): Window { return this.host.contentEl.ownerDocument.defaultView ?? window; }

  /** Some of the window's text is selected: Ctrl+C then copies that text, not the selected Node. */
  selecting(): boolean {
    const el = this.shown?.el;
    const sel = el?.ownerDocument.getSelection();
    return !!el && !!sel && !sel.isCollapsed && !!sel.anchorNode && el.contains(sel.anchorNode);
  }

  /** The pointer moved over the map (a finger never opens the window; a pen that hovers counts as a mouse). */
  move(e: PointerEvent): void {
    if (e.pointerType === 'touch') return;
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
    this.win.clearTimeout(this.openTimer);
    this.pending = null;
    this.blocked = null;
    if (this.shown && !this.closeTimer) this.closeTimer = this.win.setTimeout(() => this.close('away'), PREVIEW.leaveDelay);
  }

  /** Closes the window and cancels one that was about to open. True when one was open. */
  close(why: CloseWhy = 'away'): boolean {
    this.win.clearTimeout(this.openTimer);
    this.win.clearTimeout(this.closeTimer);
    this.openTimer = this.closeTimer = 0;
    this.pending = null;
    const s = this.shown;
    if (!s) return false;
    this.shown = null;
    s.el.remove();
    if (why === 'press' || why === 'key') this.blocked = s.id;
    return true;
  }

  /** After a redraw or a pan or zoom: the window stays only while its Node is where it was and says what it said. */
  follow(): void {
    const s = this.shown;
    if (!s) return;
    const n = this.host.busy() ? null : this.host.node(s.id);
    const r = n?.rect;
    if (!n || keyOf(n) !== s.key || Math.abs(r!.x - s.rect.x) > 0.5 || Math.abs(r!.y - s.rect.y) > 0.5 || Math.abs(r!.w - s.rect.w) > 0.5 || Math.abs(r!.h - s.rect.h) > 0.5) this.close('moved');
  }

  /** Opens (or replaces) the window of Node [id]. */
  private show(id: string): void {
    const n = this.host.node(id);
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
    const note = toDom(noteTree(n.note, this.host.pictures), doc) as HTMLElement;
    note.querySelectorAll('img').forEach((img) => cardOnError(img as HTMLImageElement));
    this.host.built(note);
    if (n.title.trim() !== '') el.append(head);
    el.append(note);
    // Pointer and wheel events stay here; the window itself is the link between the Node and the pointer.
    for (const type of KEEP) el.addEventListener(type, (e) => e.stopPropagation());
    el.addEventListener('pointerenter', () => { this.win.clearTimeout(this.closeTimer); this.closeTimer = 0; });
    el.addEventListener('pointerleave', () => { if (!this.closeTimer) this.closeTimer = this.win.setTimeout(() => this.close('away'), PREVIEW.leaveDelay); });
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const link = (e.target as Element).closest('a[data-href]');
      if (!link) return;
      e.preventDefault();
      const href = link.getAttribute('data-href') ?? '';
      this.close('press');
      this.host.openLink(href, id);
    });
    const area = { w: host.clientWidth, h: host.clientHeight };
    el.style.maxHeight = `${Math.max(80, Math.min(PREVIEW.maxH, area.h - 2 * PREVIEW.margin))}px`;
    el.style.left = '0px';
    el.style.top = '0px';
    el.style.visibility = 'hidden';
    host.append(el);
    const at = placePreview(n.rect, n.side, { w: el.offsetWidth, h: el.offsetHeight }, area);
    el.style.left = `${Math.round(at.x)}px`;
    el.style.top = `${Math.round(at.y)}px`;
    el.style.visibility = '';
    this.shown = { id, key: keyOf(n), rect: { ...n.rect }, el };
  }

  /** The screen closes (or another file opens). */
  destroy(): void { this.close('moved'); this.blocked = null; }
}

const keyOf = (n: PreviewNode): string => `${n.title}\u0000${n.note}`;
