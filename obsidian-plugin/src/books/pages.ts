// One chapter laid out in pages: CSS columns the width of the page, moved sideways. Only the chapter in [flow] exists on
// the page; the reader (reader.ts) puts it there and says which page shows.

/** Space between two columns, which is never seen: the frame is one column wide. */
const GAP = 48;

export class Pages {
  count = 1;
  page = 0;
  private step = 0;
  /** An empty block after the chapter: the column it is in is the last page. */
  private readonly end: HTMLElement;

  constructor(private readonly frame: HTMLElement, private readonly flow: HTMLElement) {
    this.end = flow.ownerDocument.createElement('div');
    this.end.style.height = '0';
    // (A chapter written right to left still has its next page to the right.)
    flow.dir = 'ltr';
    // A press Tab brings a link into sight by scrolling the frame, which would leave the page half a page off.
    frame.addEventListener('scroll', () => { frame.scrollLeft = 0; frame.scrollTop = 0; });
  }

  put(chapter: Node | null): void {
    this.flow.textContent = '';
    if (chapter) this.flow.append(chapter);
    this.flow.append(this.end);
    this.page = 0;
    this.count = 1;
  }

  /** Lays out for pages of [width] x [height] and counts them. */
  layout(width: number, height: number): void {
    this.step = width + GAP;
    this.frame.style.width = `${width}px`;
    this.frame.style.height = `${height}px`;
    const s = this.flow.style;
    s.width = `${width}px`;
    s.height = `${height}px`;
    s.columnWidth = `${width}px`;
    s.columnGap = `${GAP}px`;
    s.setProperty('--fn-page-h', `${height}px`);
    this.count = this.pageAt(this.end.getBoundingClientRect()) + 1;
  }

  /** The page the top left of [rect] (of something in the chapter, as it is now) is on. */
  pageAt(rect: { left: number }): number {
    return this.step === 0 ? 0 : Math.max(0, Math.floor((rect.left - this.flow.getBoundingClientRect().left + 1) / this.step));
  }

  show(page: number): void {
    this.page = Math.min(this.count - 1, Math.max(0, page));
    this.flow.style.transform = `translateX(${-this.page * this.step}px)`;
    this.frame.scrollLeft = 0;
  }
}
