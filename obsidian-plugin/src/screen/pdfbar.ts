// The bar under the selected PDF page (ui/pagebar.ts, docs/design/read-pdf.md R2): when it shows and where. It sits under
// the page, and stays at the foot of the view while the page is taller than that. Part of the map screen (src/mapscreen.ts).
import { bottomBarRoom } from '../mapview/notepage';
import { PageBar } from '../ui/pagebar';
import type { ScreenParts } from './parts';

/** Px between the page and the bar, and between the bar and the pane's edges. */
const GAP = 8, EDGE = 8;

export class ScreenPdfBar {
  private bar: PageBar | null = null;
  /** The Node the bar is for. */
  private at = '';

  constructor(private readonly s: Pick<ScreenParts, 'bars' | 'contentEl' | 'freeFiles' | 'host' | 'nodeDrag' | 'notePages' | 'screenPictures' | 'shell' | 'viewer' | 'viewport' | 'widthDrag'>) {}

  /** Shows, hides and moves the bar for the map as it is now. */
  update(): void {
    const s = this.s, host = s.host;
    const id = host.selectedIds.length === 1 ? host.selectedIds[0] : null;
    const busy = !host.doc || host.typing || host.multiMode || s.screenPictures.row.dragging || s.nodeDrag.active || s.widthDrag.active
      || s.freeFiles.resizing || s.freeFiles.pdfs.reading || s.notePages.page.isOpen || s.viewer.isOpen;
    const info = id && !busy ? s.freeFiles.pageBar(id) : null;
    if (!id || !info) { this.bar?.hide(); return; }
    if (id !== this.at) this.bar?.hide(); // (a number half typed was for another page)
    this.at = id;
    const phone = s.shell.platform.isPhone, pane = s.contentEl;
    this.bar ??= new PageBar(pane.ownerDocument, phone, {
      step: (by) => { s.freeFiles.turnBy(this.at, by); },
      go: (n) => s.freeFiles.turnTo(this.at, n),
      done: () => pane.focus({ preventScroll: true }),
      full: { run: () => s.freeFiles.open(this.at), icon: (el) => s.shell.platform.icon(el, 'maximize-2') },
    });
    const dom = this.bar.dom;
    if (dom.parentElement !== pane) pane.appendChild(dom);
    this.bar.show(info.page, info.pages);
    const box = s.viewport.rectToScreen(info.box), top = s.bars.topCover;
    // The page is out of the pane: no bar at the edge pointing at nothing. (Not while a number is typed in it: a phone's
    // keyboard makes the pane small, and the bar is then held inside it.)
    if (!this.bar.typing && (box.y + box.h < top || box.y > pane.clientHeight || box.x + box.w < 0 || box.x > pane.clientWidth)) { this.bar.hide(); return; }
    // (A phone's round buttons and the app's own bar are at the foot.)
    const foot = phone ? (bottomBarRoom(pane) ?? 0) + 60 : EDGE;
    const w = dom.offsetWidth, h = dom.offsetHeight;
    const left = Math.max(EDGE, Math.min(box.x + box.w / 2 - w / 2, pane.clientWidth - (s.bars.pageList?.width ?? 0) - w - EDGE));
    // (Under the page's handles and the dot a connector is pulled from.)
    const under = Math.min(box.y + box.h + GAP + 14, pane.clientHeight - foot - h);
    dom.style.left = `${left}px`;
    dom.style.top = `${Math.max(top + EDGE, under)}px`;
  }

  /** Another file, or the map goes. */
  reset(): void {
    this.bar?.hide();
    this.at = '';
  }
}
