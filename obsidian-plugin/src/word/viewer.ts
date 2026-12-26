// The screen a Word file is read in (docs/design/read-books.md §4): its name, find, text size and the way to another app
// above, the file below. A tab beside the space on a computer, the whole screen on a phone. It is given bytes and a place
// to draw in; it needs no Obsidian. Only looks: the file is never changed.

import { foldQuery } from '../books/find';
import type { IconFn } from '../core/platform';
import { PLACE, type WordPage, drawWord } from './draw';
import { findMatches } from './find';
import type { WordLink } from './safe';
import { CSS, PAPER_CSS } from './styles';

export interface WordHost {
  phone: boolean;
  icon: IconFn;
  /** What this device keeps: the text size. */
  kept: { get(key: string): string | null; set(key: string, value: string): void };
  /** A web link was pressed: say where it goes before going. */
  web(url: string): void;
  /** Open the file in another app. */
  elsewhere?(): void;
  /** Close the screen (the phone's ✕). Left out: no ✕. */
  close?(): void;
  /** Px the last line must stay clear of at the bottom. */
  room?: number;
}

const SIZES = [0.7, 0.85, 1, 1.15, 1.3, 1.5, 1.75, 2];
const SIZE_KEY = 'forma-word-size';
const STYLE_ID = 'forma-word-styles';
const MOST_FOUND = 500;
/** What holds a line of words, for find: words on both sides of its edge are not one. */
const LINE = 'p, li, td, th, h1, h2, h3, h4, h5, h6, caption';
/** Not searched. */
const UNSEEN = '.fn-word-missing, .docx-comment-popover, .docx-comment-ref';

/** The CSS Custom Highlight of the window, where there is one. */
interface Marks { Highlight?: new (...r: Range[]) => unknown; CSS?: { highlights?: { set(name: string, h: unknown): void; delete(name: string): void } } }

let viewers = 0;

export class WordViewer {
  private readonly el: HTMLElement;
  private readonly area: HTMLElement;
  private readonly host_: HTMLElement;
  private readonly shadow: ShadowRoot;
  private readonly style: HTMLStyleElement;
  private readonly zoomed: HTMLElement;
  private readonly message: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly count: HTMLElement;
  private readonly sizeBar: HTMLElement;
  private readonly percent: HTMLElement;
  private urls: string[] = [];
  private size: number;
  private readonly mark: string;
  private found: Range[] = [];
  private at = 0;
  /** Counts the bytes given: an earlier drawing that comes late is dropped. */
  private loads = 0;
  private watched: ResizeObserver | null = null;
  private gone = false;
  /** How wide a page is at size 1 (a computer); 0: not measured yet. */
  private width = 0;
  /** A page is on the screen. */
  shown = false;

  private get doc(): Document { return (this.el ?? this.root).ownerDocument; }

  constructor(private readonly root: HTMLElement, name: string, private readonly host: WordHost) {
    const size = Number(host.kept.get(SIZE_KEY));
    this.size = SIZES.includes(size) ? size : 1;
    this.mark = `forma-word-${++viewers}`;
    this.ensureStyles();
    const make = (cls: string, tag = 'div'): HTMLElement => { const e = this.doc.createElement(tag); e.className = cls; return e; };
    this.el = make('fn-word');
    this.el.tabIndex = 0;
    this.el.setAttribute('data-word-reader', '1');
    if (host.phone) this.el.classList.add('fn-word-phone');
    const head = make('fn-word-head'), title = make('fn-word-name');
    title.textContent = name;
    if (host.close) head.append(this.button('close', 'Close', 'x', () => host.close?.()));
    head.append(title, this.button('find', 'Find in the file', 'search', () => this.finder(this.bar.hidden === true)),
      this.button('size', 'Text size', 'type', () => { this.sizeBar.hidden = !this.sizeBar.hidden; }));
    if (host.elsewhere) head.append(this.button('elsewhere', host.phone ? 'Open in another app' : 'Open in default app', 'external-link', () => host.elsewhere?.()));

    this.bar = make('fn-word-bar');
    this.bar.hidden = true;
    this.input = this.doc.createElement('input');
    this.input.type = 'search';
    this.input.placeholder = 'Find in the file';
    this.count = make('fn-word-count', 'span');
    this.bar.append(this.input, this.count, this.button('prev', 'Previous', 'chevron-up', () => this.step(-1)),
      this.button('next', 'Next', 'chevron-down', () => this.step(1)), this.button('find-close', 'Close find', 'x', () => this.finder(false)));
    this.input.addEventListener('input', () => this.search());
    this.input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) this.step(e.shiftKey ? -1 : 1); });

    this.sizeBar = make('fn-word-bar');
    this.sizeBar.hidden = true;
    this.percent = make('fn-word-count', 'span');
    this.percent.textContent = `${Math.round(this.size * 100)}%`;
    this.sizeBar.append(this.button('smaller', 'Smaller', 'minus', () => this.resize(-1)), this.percent, this.button('larger', 'Larger', 'plus', () => this.resize(1)));

    this.area = make('fn-word-area');
    this.host_ = make('fn-word-paper');
    this.shadow = this.host_.attachShadow({ mode: 'open' });
    this.style = this.doc.createElement('style');
    this.zoomed = this.doc.createElement('div');
    this.zoomed.className = 'fn-word-zoom';
    this.shadow.append(this.style, this.zoomed);
    this.message = make('fn-word-msg');
    this.message.textContent = 'Opening…';
    this.area.append(this.host_, this.message);
    if (host.room) this.area.style.paddingBottom = `${host.room}px`;
    this.el.append(head, this.bar, this.sizeBar, this.area);
    root.append(this.el);
    this.el.addEventListener('keydown', (e) => this.key(e));
  }

  private ensureStyles(): void {
    const doc = this.doc;
    let el = doc.getElementById(STYLE_ID);
    if (!el) {
      el = doc.createElement('style');
      el.id = STYLE_ID;
      doc.head.appendChild(el);
    }
    if (el.textContent !== CSS) el.textContent = CSS;
  }

  private button(id: string, label: string, icon: string, run: () => void): HTMLButtonElement {
    const b = this.doc.createElement('button');
    b.type = 'button';
    b.className = 'fn-word-btn';
    b.dataset.word = id;
    b.title = label;
    b.setAttribute('aria-label', label);
    this.host.icon(b, icon);
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', (e) => { e.stopPropagation(); run(); });
    return b;
  }

  focus(): void { this.el.focus({ preventScroll: true }); }

  /**
   * Shows the Word file in [bytes]; a file shown before stays at about the same place. When it cannot be shown, the words
   * say why; a file that was shown stays (Word may still be writing it). Whether it is shown now.
   */
  async load(bytes: Uint8Array): Promise<boolean> {
    const load = ++this.loads;
    let page: WordPage;
    try {
      page = await drawWord(this.doc, bytes, { phone: this.host.phone, follow: (link) => this.follow(link) });
    } catch (e) {
      if (!this.gone && load === this.loads && !this.shown) this.fail((e as Error).message);
      return false;
    }
    if (this.gone || load !== this.loads) { for (const url of page.urls) URL.revokeObjectURL(url); return false; }
    const place = this.shown ? this.placeNow() : null;
    this.revoke();
    this.urls = page.urls;
    this.style.textContent = `${page.css}\n${PAPER_CSS}\n::highlight(${this.mark}) { background: #ffd54a; color: #000; }\n::highlight(${this.mark}-at) { background: #ff9a2e; color: #000; }`;
    this.zoomed.className = `fn-word-zoom${this.host.phone ? ' fn-word-narrow' : ''}`;
    this.zoomed.style.zoom = '1';
    this.zoomed.replaceChildren(page.body);
    this.message.hidden = true;
    this.shown = true;
    // (A tab that is not in sight has no width to measure yet: fit() then measures it when it shows.)
    this.width = 0;
    this.fit();
    if (place) this.goBack(place);
    if (!this.watched) {
      const Observer = (this.doc.defaultView as unknown as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
      if (Observer) { this.watched = new Observer(() => this.fit()); this.watched.observe(this.area); }
    }
    if (!this.bar.hidden) this.search(false);
    return true;
  }

  fail(words: string): void {
    this.message.textContent = words;
    this.message.hidden = false;
  }

  destroy(): void {
    this.gone = true;
    this.watched?.disconnect();
    this.unmark();
    this.revoke();
    this.el.remove();
  }

  private revoke(): void {
    for (const url of this.urls) URL.revokeObjectURL(url);
    this.urls = [];
  }

  // ------------------------------------------------------------- the size

  /** A computer's page is made smaller until it fits the tab; a phone's words already follow the screen. */
  private fit(): void {
    if (!this.shown || this.area.clientWidth < 40) return;
    let zoom = this.size;
    if (!this.host.phone) {
      // (Measured at size 1, once: changing the size to measure would move what is being read.)
      if (this.width === 0) {
        const was = this.zoomed.style.zoom;
        this.zoomed.style.zoom = '1';
        this.width = Math.max(0, ...[...this.zoomed.querySelectorAll<HTMLElement>('section.docx')].map((s) => s.offsetWidth));
        this.zoomed.style.zoom = was;
      }
      if (this.width > 0) zoom *= Math.min(1, (this.area.clientWidth - 32) / this.width);
    }
    const next = String(Math.round(zoom * 1000) / 1000);
    if (this.zoomed.style.zoom === next) return;
    const place = this.placeNow();
    this.zoomed.style.zoom = next;
    if (place) this.goBack(place);
  }

  private resize(by: 1 | -1): void {
    this.size = SIZES[Math.min(SIZES.length - 1, Math.max(0, SIZES.indexOf(this.size) + by))];
    this.host.kept.set(SIZE_KEY, String(this.size));
    this.percent.textContent = `${Math.round(this.size * 100)}%`;
    this.fit();
  }

  // ------------------------------------------------------------- where the reader is

  private lines(): HTMLElement[] { return [...this.zoomed.querySelectorAll<HTMLElement>(LINE)]; }

  /** The first line in sight: its words, its number, and how far from the top it is. */
  private placeNow(): { words: string; line: number; off: number; top: number } | null {
    const top = this.area.getBoundingClientRect().top, lines = this.lines();
    const line = lines.findIndex((l) => l.getBoundingClientRect().bottom > top + 1);
    if (line < 0 || this.area.scrollTop === 0) return null;
    return { words: lines[line].textContent ?? '', line, off: lines[line].getBoundingClientRect().top - top, top: this.area.scrollTop };
  }

  /** To the line with the same words nearest to where it was; the same height when it is gone. */
  private goBack(place: { words: string; line: number; off: number; top: number }): void {
    const lines = this.lines();
    let best = -1;
    if (place.words.trim() !== '') {
      lines.forEach((l, i) => { if (l.textContent === place.words && (best < 0 || Math.abs(i - place.line) < Math.abs(best - place.line))) best = i; });
    }
    if (best < 0) { this.area.scrollTop = place.top; return; }
    this.area.scrollTop += lines[best].getBoundingClientRect().top - this.area.getBoundingClientRect().top - place.off;
  }

  // ------------------------------------------------------------- links

  private follow(link: WordLink): void {
    if ('web' in link) { this.host.web(link.web); return; }
    const to = [...this.zoomed.querySelectorAll<HTMLElement>(`[${PLACE}]`)].find((e) => e.getAttribute(PLACE) === link.place);
    // (A bookmark has no size of its own: its paragraph is what is scrolled to.)
    (to?.closest<HTMLElement>(LINE) ?? to)?.scrollIntoView({ block: 'start' });
  }

  // ------------------------------------------------------------- find

  private finder(open: boolean): void {
    this.bar.hidden = !open;
    if (open) { this.input.focus(); this.input.select(); this.search(); }
    else { this.unmark(); this.focus(); }
  }

  private unmark(): void {
    const highlights = (this.doc.defaultView as unknown as Marks | null)?.CSS?.highlights;
    highlights?.delete(this.mark);
    highlights?.delete(`${this.mark}-at`);
    this.found = [];
  }

  private search(go = true): void {
    this.unmark();
    const query = foldQuery(this.input.value);
    // The words of each line, and the pieces of the page they are in.
    const lines: Text[][] = [];
    const walker = this.doc.createTreeWalker(this.zoomed, 4 /* SHOW_TEXT */);
    let held: Element | null = null;
    for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
      const parent = n.parentElement;
      if (!parent || parent.closest(UNSEEN)) continue;
      const line = parent.closest(LINE) ?? parent;
      if (line !== held) { lines.push([]); held = line; }
      lines[lines.length - 1].push(n);
    }
    for (const m of findMatches(lines.map((pieces) => pieces.map((t) => t.data).join('')), query, MOST_FOUND)) {
      const range = this.doc.createRange();
      let at = 0, begun = false;
      for (const t of lines[m.line]) {
        const end = at + t.data.length;
        if (!begun && m.from < end) { range.setStart(t, m.from - at); begun = true; }
        if (begun && m.to <= end) { range.setEnd(t, m.to - at); break; }
        at = end;
      }
      this.found.push(range);
    }
    this.at = 0;
    if (go) this.show();
    else this.paint();
  }

  private step(by: 1 | -1): void {
    if (this.found.length === 0) return;
    this.at = (this.at + by + this.found.length) % this.found.length;
    this.show();
  }

  private paint(): void {
    const win = this.doc.defaultView as unknown as Marks;
    if (win.Highlight && win.CSS?.highlights && this.found.length > 0) {
      win.CSS.highlights.set(this.mark, new win.Highlight(...this.found));
      win.CSS.highlights.set(`${this.mark}-at`, new win.Highlight(this.found[this.at]));
    }
    this.count.textContent = foldQuery(this.input.value) === '' ? '' : this.found.length === 0 ? 'Not found' : `${this.at + 1} / ${this.found.length}`;
  }

  private show(): void {
    this.paint();
    const range = this.found[this.at];
    if (!range) return;
    const box = range.getBoundingClientRect(), area = this.area.getBoundingClientRect();
    if (box.top < area.top || box.bottom > area.bottom) this.area.scrollTop += box.top - area.top - area.height / 3;
    if (box.left < area.left || box.right > area.right) range.startContainer.parentElement?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  private key(e: KeyboardEvent): void {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') { e.preventDefault(); e.stopPropagation(); this.finder(true); return; }
    if (e.key !== 'Escape') return;
    if (!this.bar.hidden) this.finder(false);
    else if (!this.sizeBar.hidden) this.sizeBar.hidden = true;
    else if (this.host.close) this.host.close();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
}
