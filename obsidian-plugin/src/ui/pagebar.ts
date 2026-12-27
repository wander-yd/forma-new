// The bar under a PDF's page (docs/design/read-pdf.md, R2): ‹ 3 / 12 ›, and a press on the numbers takes a page to go to.
// Under a sheet (tables-and-excel.md E3) it is only the full screen button.
// The bar of a page on the map has a button for full screen; the full screen (pdfview.ts) has the same bar without it.
// It looks like the bar of a picture (picturebar.ts) and lies over the pane, so its size does not follow the zoom; a
// press on it is never the map's. This file is only the bar: where it is and what turns are the caller's (screen/pdfbar.ts).

export interface PageBarEnds {
  /** One page on (1) or back (-1). */
  step(by: 1 | -1): void;
  /** To page [n]. */
  go(n: number): void;
  /** The typing ended with a key: the map takes the keys again. */
  done(): void;
  /** The button that opens the page full screen; without it there is none (the bar of the full screen itself). */
  full?: { run(): void; icon(el: HTMLElement): void };
}

export class PageBar {
  readonly dom: HTMLElement;
  private readonly back: HTMLButtonElement;
  private readonly on: HTMLButtonElement;
  private readonly where: HTMLButtonElement;
  private readonly input: HTMLInputElement;
  private page = 1;

  /** [touch]: buttons a finger can press (44 px). */
  constructor(doc: Document, touch: boolean, private readonly ends: PageBarEnds) {
    this.dom = doc.createElement('div');
    this.dom.className = `fn-sel-bar fn-pic-bar fn-page-bar${touch ? ' fn-page-touch' : ''}`;
    this.dom.setAttribute('role', 'toolbar');
    this.dom.setAttribute('aria-label', 'PDF pages');
    this.dom.hidden = true;
    const stop = (e: Event): void => e.stopPropagation();
    for (const type of ['pointerdown', 'pointerup', 'click', 'dblclick', 'keydown', 'paste']) this.dom.addEventListener(type, stop);
    this.dom.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); });
    const button = (id: string, label: string, text: string): HTMLButtonElement => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.title = label;
      b.setAttribute('aria-label', label);
      b.dataset.page = id;
      b.textContent = text;
      // What has the keyboard keeps it.
      b.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
      return b;
    };
    this.back = button('back', 'Previous page', '‹');
    this.on = button('on', 'Next page', '›');
    this.where = button('where', 'Go to page', '');
    this.input = doc.createElement('input');
    this.input.type = 'text';
    this.input.inputMode = 'numeric';
    this.input.enterKeyHint = 'go';
    this.input.setAttribute('aria-label', 'Page number');
    this.input.hidden = true;
    this.input.addEventListener('mousedown', stop);
    this.back.addEventListener('click', () => ends.step(-1));
    this.on.addEventListener('click', () => ends.step(1));
    this.where.addEventListener('click', () => {
      this.input.value = `${this.page}`;
      this.where.hidden = true;
      this.input.hidden = false;
      this.input.focus();
      this.input.select();
    });
    this.input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      this.endTyping(e.key === 'Enter');
      ends.done();
    });
    this.input.addEventListener('blur', () => this.endTyping(true));
    this.dom.append(this.back, this.where, this.input, this.on);
    const full = ends.full;
    if (full) {
      const line = doc.createElement('span');
      line.className = 'fn-page-line';
      const b = button('full', 'Full screen', '');
      full.icon(b);
      b.addEventListener('click', () => full.run());
      this.dom.append(line, b);
    }
  }

  /** Is a page number being typed? The bar then stays as it is. */
  get typing(): boolean { return !this.input.hidden; }

  private endTyping(go: boolean): void {
    if (this.input.hidden) return;
    const n = Number(this.input.value.trim().normalize('NFKC')); // (a Chinese input method types full-width digits)
    this.input.hidden = true;
    this.where.hidden = false;
    if (go && Number.isInteger(n) && n > 0) this.ends.go(n);
  }

  /** Only the button to full screen: what it is under has no pages (a sheet). */
  only(): void {
    this.endTyping(false);
    this.pages(false);
    this.dom.hidden = false;
  }

  private pages(on: boolean): void {
    for (const el of [this.back, this.where, this.on, this.dom.querySelector<HTMLElement>('.fn-page-line')]) if (el) el.hidden = !on;
    this.dom.setAttribute('aria-label', on ? 'PDF pages' : 'Sheet');
  }

  show(page: number, pages: number): void {
    this.pages(true);
    this.page = page;
    this.where.textContent = `${page} / ${pages}`;
    this.back.disabled = page <= 1;
    this.on.disabled = page >= pages;
    this.dom.hidden = false;
  }

  /** The numbers are only read: every key is somebody else's (a Pitch's). */
  fixed(): void { this.where.style.pointerEvents = 'none'; }

  hide(): void {
    this.endTyping(false);
    this.dom.hidden = true;
  }
}
