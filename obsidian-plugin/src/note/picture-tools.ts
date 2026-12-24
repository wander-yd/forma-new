// What the buttons over a selected picture of a note box do (design picture-tools.md, P1): Full screen, Copy, Reset
// size, Take out, and under ⋯ Show link, Open in Obsidian and Delete. The bar itself is ui/picturebar.ts. A picture the
// vault does not have has only ⋯; videos, PDFs and other files have no bar. It hides while a picture is dragged or
// resized and while its link field is open.

import { deleteSelection } from 'prosemirror-commands';
import { closeHistory } from 'prosemirror-history';
import { NodeSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { fileKind } from '../attach/embed';
import { firstPictureBox } from '../attach/draw';
import type { Crop } from '../attach/crop';
import { type BarItem, PictureBar } from '../ui/picturebar';
import { COPY, DELETE, openInObsidianItem, resetSizeItem } from '../menuitems';
import type { IconFn } from '../core/platform';
import { resetPictureSize } from './pm/pictures';
import { markResize } from './pm/sizes';
import { nodes } from './pm/schema';

/** What the buttons need from whoever holds the note (space/editing.ts). */
export interface PictureHost {
  /** Shows the file [target] names full screen; a cropped picture's part only ([crop]). */
  fullScreen(target: string, crop?: Crop): void;
  /** Puts that picture on the clipboard, cut as [crop] says. */
  copy(target: string, crop?: Crop): void;
  /** The picture at [pos] of the note goes out onto the space. */
  takeOut(pos: number): void;
  /** Opens the file in Obsidian. */
  open(target: string): void;
}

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

  /** [showLink]: opens the link field of the attachment at a place. */
  constructor(private readonly view: EditorView, private readonly actions: PictureHost, private readonly showLink: (pos: number) => void) {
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

  /** Closes the ⋯ list; true if it was open (Escape). */
  closeMenu(): boolean { return this.bar.closeMore(); }

  /** Shows, hides and moves the bar for the selection as it is now. */
  update(): void {
    const view = this.view, host = this.host;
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

  destroy(): void { this.bar.destroy(); }

  private items(target: string, crop: Crop | undefined): BarItem[] {
    return [
      { id: 'full', label: 'Full screen', icon: 'maximize', run: () => this.actions.fullScreen(target, crop) },
      { id: 'copy', ...words(COPY), run: () => this.actions.copy(target, crop) },
      { id: 'reset', ...words(resetSizeItem('')), run: () => this.reset() },
      { id: 'out', label: 'Take out', icon: 'arrow-up-right', run: () => { const p = this.selected(); if (p !== null) this.actions.takeOut(p); } },
    ];
  }

  private moreItems(there: boolean): BarItem[] {
    const link: BarItem = { id: 'link', label: 'Show link', icon: 'link', run: () => { const p = this.selected(); if (p !== null) this.showLink(p); } };
    const open: BarItem = { id: 'open', ...words(openInObsidianItem('')), run: () => { const p = this.selected(); if (p !== null) this.actions.open(this.view.state.doc.nodeAt(p)!.attrs.target as string); } };
    const del: BarItem = { id: 'delete', ...words(DELETE), run: () => { deleteSelection(this.view.state, this.view.dispatch); this.view.focus(); } };
    return there ? [link, open, del] : [link, del];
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
