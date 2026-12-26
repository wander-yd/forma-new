// The room the map has on screen: its size, kept so that moving the map never asks the page for it, and what is worked out
// again when it changes. Part of the map screen (src/mapscreen.ts).
import type { ScreenParts } from './parts';

export class ScreenRoom {
  constructor(private readonly s: Pick<ScreenParts, 'bars' | 'contentEl' | 'drawing' | 'host' | 'links' | 'notePages' | 'notes' | 'place' | 'render' | 'reveal' | 'revealSoon' | 'viewport'>) {}

  /** The view's size in px as last read (0 before the first): kept by a ResizeObserver, so moving the map never asks the page for it. */
  w = 0;
  h = 0;

  /** The size kept is out of date: the next ask reads it from the page. */
  forget(): void {
    this.w = 0;
    this.h = 0;
  }

  /** The room the map has (px): the space less the page list that stands at its right edge. Fits, centres, zooms and reveals work in this. */
  mapSpace(): { w: number; h: number } {
    return { w: Math.max(0, this.s.contentEl.clientWidth - (this.s.bars.pageList?.width ?? 0)), h: this.s.contentEl.clientHeight };
  }

  /** The view's size on screen (px), or null while it has none (not laid out yet: nothing is hidden or left out). */
  viewSize(): { w: number; h: number } | null {
    if (this.w === 0 || this.h === 0) {
      ({ w: this.w, h: this.h } = this.mapSpace());
    }
    return this.w === 0 || this.h === 0 ? null : { w: this.w, h: this.h };
  }

  /** Tells the note renderer which part of the map is on screen: notes far outside it are hidden. */
  showNotes(): void {
    const size = this.viewSize();
    if (!size) return; // not laid out yet: nothing is hidden
    this.s.notes.setView(this.s.viewport.visible(size));
  }

  /** The space changed its size, or the page list opened, closed or changed its width: what is on screen is worked out again. */
  resized(): void {
    this.s.bars.pageList?.place(); // its width keeps to the window's
    ({ w: this.w, h: this.h } = this.mapSpace());
    this.s.bars.branchTabs?.update(); // the level row and the path fold to the new width
    this.showNotes(); // notes the new size brings into view show, whatever happens next
    this.s.drawing.refill(); // and so do the Nodes and lines
    this.s.place.readBranchSoon(); // a tab that had no size when it opened (in the background) learns its branch now
    if (this.s.host.finishEditing || this.s.reveal.typedAt()) {
      if (!this.s.notePages.page.isTyping) this.s.revealSoon('keyboard'); // typing in the page: the map is under it, nothing to show
      return;
    }
    if (this.s.host.doc && !this.s.viewport.fitted) { this.s.render(); this.s.links.settle(); }
  }
}
