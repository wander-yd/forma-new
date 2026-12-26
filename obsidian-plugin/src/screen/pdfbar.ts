// The bar under the selected PDF page (ui/pagebar.ts, docs/design/read-pdf.md R2 and R4), and under a selected sheet
// (tables-and-excel.md E3): when it shows and where. It sits
// under the page (a free one, or one in the selected note box or Node), and stays at the foot of the view while the page is
// taller than that. Part of the map screen (src/mapscreen.ts).
import { bottomBarRoom } from '../mapview/notepage';
import { CLEAR } from '../pitch/steps';
import { PageBar } from '../ui/pagebar';
import type { ScreenParts } from './parts';

/** Px between the page and the bar, and between the bar and the pane's edges. */
const GAP = 8, EDGE = 8;

export class ScreenPdfBar {
  private bar: PageBar | null = null;
  /** The Node the bar is for. */
  private at = '';

  constructor(private readonly s: Pick<ScreenParts, 'bars' | 'contentEl' | 'freeFiles' | 'host' | 'nodeDrag' | 'notePages' | 'pdfNotes' | 'screenPictures' | 'shell' | 'stage' | 'viewer' | 'viewport' | 'widthDrag'>) {}

  /** The pages the bar is about for Node [id]: a free PDF's, or one written in its note or title. */
  private pagesFor(id: string): Pick<ScreenParts['freeFiles'], 'pageBar' | 'turnTo' | 'open'> & { turnBy(id: string, by: 1 | -1): unknown } {
    return this.s.freeFiles.has(id) ? this.s.freeFiles : this.s.pdfNotes;
  }

  /** Shows, hides and moves the bar for the map as it is now. */
  update(): void {
    const s = this.s, host = s.host, pitched = s.stage.on;
    const id = pitched ? s.stage.page : host.selectedIds.length === 1 ? host.selectedIds[0] : null;
    const busy = !host.doc || host.typing || host.multiMode || s.screenPictures.row.dragging || s.nodeDrag.active || s.widthDrag.active
      || s.freeFiles.resizing || s.freeFiles.pdfs.reading || s.freeFiles.readingSheet || s.pdfNotes.reading || s.notePages.page.isOpen || s.viewer.isOpen;
    const info = id && !busy ? this.pagesFor(id).pageBar(id) : null;
    // A sheet has the same button to full screen, and no pages (a Pitch has neither).
    const sheet = id && !busy && !pitched && !info ? s.freeFiles.sheetBar(id) : null;
    s.pdfNotes.barred(info && id);
    const at = info?.box ?? sheet;
    if (!id || !at) { this.bar?.hide(); return; }
    if (id !== this.at) this.bar?.hide(); // (a number half typed was for another page)
    this.at = id;
    const phone = s.shell.platform.isPhone, pane = s.contentEl;
    this.bar ??= new PageBar(pane.ownerDocument, phone, {
      step: (by) => { this.pagesFor(this.at).turnBy(this.at, by); },
      go: (n) => this.pagesFor(this.at).turnTo(this.at, n),
      done: () => pane.focus({ preventScroll: true }),
      full: pitched ? undefined : { run: () => this.pagesFor(this.at).open(this.at), icon: (el) => s.shell.platform.icon(el, 'maximize-2') },
    });
    const dom = this.bar.dom;
    if (dom.parentElement !== pane) pane.appendChild(dom);
    if (info) this.bar.show(info.page, info.pages);
    else this.bar.only();
    if (pitched) this.bar.fixed();
    const box = s.viewport.rectToScreen(at), top = s.bars.topCover;
    // The page is out of the pane: no bar at the edge pointing at nothing. (Not while a number is typed in it: a phone's
    // keyboard makes the pane small, and the bar is then held inside it.)
    if (!this.bar.typing && (box.y + box.h < top || box.y > pane.clientHeight || box.x + box.w < 0 || box.x > pane.clientWidth)) { this.bar.hide(); return; }
    // (Of a long note only a part is seen in a Pitch: the page may be on another screen of it.)
    if (pitched && !s.stage.sees(box)) { this.bar.hide(); return; }
    // (A phone's round buttons and the app's own bar are at the foot.)
    const foot = pitched ? CLEAR.bottom - EDGE : phone ? (bottomBarRoom(pane) ?? 0) + 60 : EDGE;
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
