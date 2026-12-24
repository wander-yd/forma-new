// Recentre, fit and zoom from the keys and commands; each asks the viewport (space/viewport.ts). Part of the map screen
// (src/mapscreen.ts).
import { selectionRect } from '../space/fitkeys';
import { contentBounds } from '../space/minimap';
import type { Rect } from '../space/viewport';
import { centreRect, pageTitleOf, topPan } from '../space/centre';
import type { ScreenParts } from './parts';

/** The view put somewhere on purpose: Recentre, Fit whole map, Fit selection, and the keys that zoom about the centre. */
export class ScreenFitting {
  constructor(private readonly s: Pick<ScreenParts, 'bars' | 'boxes' | 'cancelReveal' | 'freeFrames' | 'host' | 'mapSpace' | 'render' | 'viewport'>) {}

  /**
   * Recentre: the view goes to the central Node and its first branches, whole, and is kept like any move (space/centre.ts).
   * On a page it is Back to top: the title at the top left, at 100% (docs/design/page-space.md).
   */
  recentre(): void {
    if (!this.s.host.doc) return;
    this.s.host.finishEditing?.(true);
    this.s.cancelReveal();
    const view = this.s.mapSpace();
    const title = pageTitleOf(this.s.boxes);
    if (title) {
      if (!view.w || !view.h) return;
      this.s.viewport.jumpTo(topPan(title, view, this.s.bars.topCover));
      this.s.render();
    } else if (this.s.viewport.recentre(centreRect(this.s.boxes), view)) this.s.render();
  }

  /** Shift+1 and the command "Fit whole map": every Node and object, never zoomed in past 150%; kept like any move. */
  all(): void { this.to(contentBounds([...this.s.boxes, ...this.s.freeFrames.areas()])); }

  /** Shift+2 and the command "Fit selection": the selected Nodes that are drawn; with none selected, the whole map. A selection with nothing drawn in it (a card inside a board) does nothing. */
  selection(): void {
    if (this.s.host.selectedIds.length === 0) { this.all(); return; }
    const ids = this.s.host.selectedIds, rects = [selectionRect(this.s.boxes, ids), ...ids.map((id) => this.s.freeFrames.area(id))];
    this.to(contentBounds(rects.filter((r) => r !== null)));
  }

  private to(target: Rect | null): void {
    if (!this.s.host.doc) return;
    this.s.host.finishEditing?.(true);
    this.s.cancelReveal();
    const view = this.s.mapSpace();
    if (this.s.viewport.recentre(target, view)) this.s.render();
  }

  /** Ctrl+= / - / 0: zooms about the middle of the view. */
  zoom(newScale: number): void {
    this.s.cancelReveal();
    const room = this.s.mapSpace();
    this.s.viewport.zoomAt({ x: room.w / 2, y: room.h / 2 }, newScale);
    this.s.render();
  }
}
