// What the buttons over a selected picture of a note do (design picture-tools.md, P1, P3 and P5): Crop, Full screen,
// Copy, Reset size, Take out (a note box), and under ⋯ Show link, Open in Obsidian and Delete. The bar itself is ui/picturebar.ts. A
// picture the vault does not have has only ⋯; videos, PDFs and other files have no bar. It hides while a picture is
// dragged or resized and while its link field is open.
//
// Crop mode (§4): the whole picture shows in the note, which grows to hold it, under the crop frame (ui/cropframe.ts),
// and the bar has Done, Cancel and Whole picture. The note's text does not change until Done (or Enter, or a press
// somewhere else), which is one undo step; Cancel or Escape leaves it as it was.

import { deleteSelection } from 'prosemirror-commands';
import { closeHistory } from 'prosemirror-history';
import { NodeSelection } from 'prosemirror-state';
import { Node } from 'prosemirror-model';
import { EditorView } from 'prosemirror-view';
import { fileKind } from '../attach/embed';
import { firstPictureBox } from '../attach/draw';
import { type Crop, NO_CROP, isCropped } from '../attach/crop';
import { CropFrame } from '../ui/cropframe';
import { type BarItem, PictureBar } from '../ui/picturebar';
import { COPY, DELETE, openInObsidianItem, resetSizeItem } from '../menuitems';
import type { IconFn } from '../core/platform';
import { resetPictureSize } from './pm/pictures';
import { type EmbedView, embedViewAt } from './pm/picture-view';
import { markResize } from './pm/sizes';
import { nodes } from './pm/schema';

/** What the buttons need from whoever holds the note (space/editing.ts). */
export interface PictureHost {
  /** Shows the file [target] names full screen; a cropped picture's part only ([crop]). */
  fullScreen(target: string, crop?: Crop): void;
  /** Puts that picture on the clipboard, cut as [crop] says. */
  copy(target: string, crop?: Crop): void;
  /** The picture at [pos] of the note goes out onto the space; absent where a note has no way out (a Node's note). */
  takeOut?(pos: number): void;
  /** Opens the file in Obsidian. */
  open(target: string): void;
  /** Crop mode begins with the whole picture drawn as [picture], or ends (null): a window around the note makes room. */
  cropping?(picture: HTMLElement | null): void;
}

/** What crop mode needs from the editor around it (editor.ts). */
export interface CropSurface {
  /** Lays the note out as [doc] would be (the whole picture shows), or as it is again (null). */
  layout(doc: Node | null): void;
  /** A key pressed on the crop frame. */
  key(e: KeyboardEvent): void;
  /** The focus left the crop frame. */
  blur(e: FocusEvent): void;
}

/** The crop mode that is up. */
interface Cropping {
  pos: number;
  view: EmbedView;
  frame: CropFrame;
  /** The whole picture's size in the note's px, and what was cut from it when the mode began. */
  whole: { w: number; h: number };
  from: Crop;
  /** Stops listening for a press somewhere else. */
  off(): void;
}

/** How far the note box reaches past its text (map units): its padding and the grip on its top. */
const NOTE_EDGE = 24;

const sameCrop = (a: Crop, b: Crop): boolean => a.l === b.l && a.t === b.t && a.r === b.r && a.b === b.b;

/** A shared menu item's words and icon (menuitems.ts writes them once). */
const words = (item: { title: string; icon?: string }): { label: string; icon: string } => ({ label: item.title, icon: item.icon ?? '' });

export class PictureTools {
  private readonly bar: PictureBar;
  private host: HTMLElement | null = null;
  private inset = 0;
  private icon: IconFn | undefined;
  /** A picture is being dragged or resized: the bar waits. */
  private held = false;
  /** The picture the ⋯ list was opened for. */
  private at = -1;
  private mode: Cropping | null = null;

  /** [showLink]: opens the link field of the attachment at a place. */
  constructor(private readonly view: EditorView, private readonly actions: PictureHost, private readonly showLink: (pos: number) => void, private readonly surface: CropSurface) {
    this.bar = new PictureBar(view.dom.ownerDocument);
  }

  /** The pane the bar lives in (the map's), set by the map each time the note is placed; see select-bar.ts place. */
  place(host: HTMLElement, inset = 0, icon?: IconFn): void {
    this.host = host;
    this.inset = inset;
    this.icon = icon;
    this.update();
  }

  /** A drag of a picture begins ([on]) or ends. */
  hold(on: boolean): void {
    if (this.held === on) return;
    this.held = on;
    this.update();
  }

  /** Is crop mode up? */
  get cropping(): boolean { return this.mode !== null; }

  /** Is [el] part of crop mode (its frame or its buttons)? */
  owns(el: globalThis.Node | null): boolean {
    return !!el && !!this.mode && (this.mode.frame.dom.contains(el) || this.bar.dom.contains(el));
  }

  /** A key in crop mode: Enter is Done, Escape undoes a drag or is Cancel; no other key reaches the note. */
  cropKey(e: KeyboardEvent): void {
    if (e.isComposing) return;
    if (e.key === 'Enter') this.endCrop(true);
    else if (e.key === 'Escape' && !this.mode?.frame.cancelDrag()) this.endCrop(false);
  }

  /**
   * Ends crop mode, if it is up. [keep]: what the frame keeps is written, as one undo step. [focus]: the editor takes the
   * keys again (not when they are on their way somewhere else).
   */
  endCrop(keep: boolean, focus = true): void {
    const m = this.mode;
    if (!m) return;
    const crop = m.frame.crop;
    this.leaveCrop();
    const node = this.view.state.doc.nodeAt(m.pos);
    if (keep && !sameCrop(crop, m.from) && node?.type === nodes.embed) {
      const tr = this.view.state.tr.setNodeMarkup(m.pos, undefined, this.cropped(node, m.whole, crop));
      tr.setSelection(NodeSelection.create(tr.doc, m.pos));
      this.view.dispatch(closeHistory(markResize(tr))); // a size only: the view stays where it is
      this.view.dispatch(closeHistory(this.view.state.tr)); // one undo step of its own
    } else this.surface.layout(null);
    if (focus) this.view.focus();
    this.update();
  }

  /** Ends crop mode without writing anything: the note is about to be read and closed, or was changed under it. */
  dropCrop(): void {
    const m = this.mode;
    if (!m) return;
    const had = m.frame.dom.contains(this.view.dom.ownerDocument.activeElement);
    this.leaveCrop();
    if (had) this.view.focus(); // the keys go back to the note
  }

  /** Closes the ⋯ list; true if it was open (Escape). */
  closeMenu(): boolean { return this.bar.closeMore(); }

  /** Shows, hides and moves the bar for the selection as it is now. */
  update(): void {
    const view = this.view, host = this.host;
    if (this.mode) return this.placeCrop();
    const sel = view.state.selection;
    if (this.held || !host || view.isDestroyed || !(sel instanceof NodeSelection) || sel.node.type !== nodes.embed) return this.bar.hide();
    const target = sel.node.attrs.target as string;
    const dom = view.nodeDOM(sel.from) as HTMLElement | null;
    // (A cropped picture is its crop box: the picture inside it is the whole one.)
    const shown = dom && fileKind(target) === 'image' ? firstPictureBox(dom) ?? dom.querySelector<HTMLElement>('.fn-missing') : null;
    if (!dom || !shown || dom.classList.contains('fn-linking')) return this.bar.hide();
    const r = shown.getBoundingClientRect(), at = host.getBoundingClientRect();
    const box = { left: r.left - at.left, top: r.top - at.top, right: r.right - at.left, bottom: r.bottom - at.top };
    // The picture is out of the pane: no bar at the edge pointing at nothing.
    if (box.bottom < this.inset || box.top > host.clientHeight || box.right < 0 || box.left > host.clientWidth) return this.bar.hide();
    if (sel.from !== this.at) this.bar.closeMore();
    this.at = sel.from;
    const there = !shown.classList.contains('fn-missing');
    this.bar.show(there ? this.items(target, (sel.node.attrs.crop as Crop | null) ?? undefined) : [], this.moreItems(there), host, box, this.inset, this.icon);
  }

  destroy(): void {
    if (this.mode) this.leaveCrop();
    this.bar.destroy();
  }

  private items(target: string, crop: Crop | undefined): BarItem[] {
    return [
      { id: 'crop', label: 'Crop', icon: 'crop', run: () => this.startCrop() },
      { id: 'full', label: 'Full screen', icon: 'maximize', run: () => this.actions.fullScreen(target, crop) },
      { id: 'copy', ...words(COPY), run: () => this.actions.copy(target, crop) },
      { id: 'reset', ...words(resetSizeItem('')), run: () => this.reset() },
      ...(this.actions.takeOut ? [{ id: 'out', label: 'Take out', icon: 'arrow-up-right', run: () => { const p = this.selected(); if (p !== null) this.actions.takeOut!(p); } }] : []),
    ];
  }

  private moreItems(there: boolean): BarItem[] {
    const link: BarItem = { id: 'link', label: 'Show link', icon: 'link', run: () => { const p = this.selected(); if (p !== null) this.showLink(p); } };
    const open: BarItem = { id: 'open', ...words(openInObsidianItem('')), run: () => { const p = this.selected(); if (p !== null) this.actions.open(this.view.state.doc.nodeAt(p)!.attrs.target as string); } };
    const del: BarItem = { id: 'delete', ...words(DELETE), run: () => { deleteSelection(this.view.state, this.view.dispatch); this.view.focus(); } };
    return there ? [link, open, del] : [link, del];
  }

  private startCrop(): void {
    const pos = this.selected(), host = this.host;
    if (pos === null || !host) return;
    const node = this.view.state.doc.nodeAt(pos)!, view = embedViewAt(this.view, pos);
    const dom = this.view.nodeDOM(pos) as HTMLElement | null;
    const shown = dom ? firstPictureBox(dom) : null;
    if (!view || !shown || shown.offsetWidth < 1 || shown.offsetHeight < 1) return;
    const from = (node.attrs.crop as Crop | null) ?? NO_CROP;
    const { width, height } = node.attrs as { width: number | null; height: number | null };
    // A size read off a picture that has not loaded is a placeholder's: it would be written, and stretch the picture.
    const img = shown.matches('img') ? shown as HTMLImageElement : shown.querySelector('img');
    if (!img?.complete || !img.naturalWidth) return;
    // A size the line does not have is the one drawn, taken back to the whole picture's.
    const whole = width !== null && height !== null ? { w: width, h: height }
      : { w: Math.round(shown.offsetWidth / (1 - from.l - from.r)), h: Math.round(shown.offsetHeight / (1 - from.t - from.b)) };
    if (!view.showWhole(whole)) return;
    const doc = this.view.dom.ownerDocument, win = doc.defaultView!;
    const frame = new CropFrame(doc, { key: (e) => this.surface.key(e), blur: (e) => this.surface.blur(e) });
    // A press anywhere else is Done. On the note itself that is all the press does:
    // the note shrinks as the crop ends, so the press would land somewhere else than where it was aimed. Elsewhere it
    // then does what it does there.
    const outside = (e: PointerEvent): void => {
      if (this.owns(e.target as globalThis.Node)) return;
      if (this.onNote(e.clientX, e.clientY)) { e.preventDefault(); e.stopPropagation(); }
      this.endCrop(true);
    };
    win.addEventListener('pointerdown', outside, true);
    this.mode = { pos, view, frame, whole, from, off: () => win.removeEventListener('pointerdown', outside, true) };
    frame.set(whole, from);
    this.bar.closeMore();
    this.surface.layout(this.view.state.tr.setNodeMarkup(pos, undefined, this.cropped(node, whole, NO_CROP)).doc);
    this.actions.cropping?.(firstPictureBox(view.dom));
    this.placeCrop();
    frame.focus();
  }

  /** Is the screen point on the note being typed in (with the edge the box draws round its text)? */
  private onNote(x: number, y: number): boolean {
    const wrap = this.view.dom.parentElement!;
    const r = wrap.getBoundingClientRect();
    const edge = NOTE_EDGE * (r.width / (wrap.offsetWidth || 1) || 1);
    return x >= r.left - edge && x <= r.right + edge && y >= r.top - edge && y <= r.bottom + edge;
  }

  private cropped(node: Node, whole: { w: number; h: number }, crop: Crop): Node['attrs'] {
    return { ...node.attrs, width: whole.w, height: whole.h, crop: isCropped(crop) ? crop : null };
  }

  private leaveCrop(): void {
    const m = this.mode!;
    this.mode = null; // first: taking the frame away may report a blur
    m.off();
    m.frame.destroy();
    m.view.showWhole(null);
    this.actions.cropping?.(null);
    this.bar.hide();
  }

  /** The frame lies over the whole picture and the bar over the frame, wherever the map has put them. */
  private placeCrop(): void {
    const m = this.mode!, host = this.host;
    const shown = firstPictureBox(m.view.dom);
    if (!host || !shown) return;
    const r = shown.getBoundingClientRect(), at = host.getBoundingClientRect();
    const box = { left: r.left - at.left, top: r.top - at.top, right: r.right - at.left, bottom: r.bottom - at.top };
    m.frame.place(host, { left: box.left, top: box.top, width: r.width, height: r.height });
    const items: BarItem[] = [
      { id: 'done', label: 'Done', icon: 'check', run: () => this.endCrop(true) },
      { id: 'cancel', label: 'Cancel', icon: 'x', run: () => this.endCrop(false) },
      { id: 'whole', label: 'Whole picture', icon: 'undo-2', run: () => m.frame.whole() },
    ];
    // A tall picture may reach past the pane both ways: the buttons stay in it.
    this.bar.show(items, [], host, box, this.inset, this.icon);
  }

  private selected(): number | null {
    const sel = this.view.state.selection;
    return sel instanceof NodeSelection && sel.node.type === nodes.embed ? sel.from : null;
  }

  private reset(): void {
    const pos = this.selected();
    if (pos === null) return;
    const img = (this.view.nodeDOM(pos) as HTMLElement | null)?.querySelector<HTMLImageElement>('img.fn-img');
    if (!img || !img.complete) return; // not read yet: its shape is not known
    const tr = resetPictureSize(this.view.state, pos, img.naturalWidth && img.naturalHeight ? { w: img.naturalWidth, h: img.naturalHeight } : null);
    if (!tr) return;
    this.view.dispatch(closeHistory(markResize(tr))); // a size only: the view stays where it is
    this.view.dispatch(closeHistory(this.view.state.tr)); // one undo step of its own
    this.view.focus();
  }
}
