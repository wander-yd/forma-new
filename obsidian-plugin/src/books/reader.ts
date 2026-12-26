// The reader of an EPUB (docs/design/read-books.md §3): pages, contents, find, text size, and going on where the phone
// stopped. It is given a book that is already open (epub.ts) and a place to draw in; it needs no Obsidian. The book is
// never changed; what is kept is this device's own place and text size, and the place is told to the host, which writes it
// down for the other devices (ownprogress.ts).

import { WheelTurn } from '../ui/readlayout';
import type { BookLink, CleanEl } from './clean';
import { ANCHOR, drawChapter } from './draw';
import type { Book } from './epub';
import { type ChapterText, type Match, chapterText, findIn, foldQuery } from './find';
import { type Offer, type OwnPlace, PLACE_KEY, ago, canCount, finishedThere, onOpen, ownAt, parseOwn, percentWords, samePlace, startOf, trusted, whileOpen } from './follow';
import { Pages } from './pages';
import { type Place, endsWith, lastChapter } from './percent';
import type { Progress } from './progressfile';
import { quoteLines, rangeAt, shareOf } from './quote';
import { type BookQuote, type BookSpot, QUOTE_TYPE } from './spot';
import { rangeBetween } from './spots';

export interface ReaderHost {
  /** What this device keeps. */
  kept: { get(key: string): string | null; set(key: string, value: string): void };
  /** What other devices say about this book, the newest first. */
  readings(early?: (some: Progress[]) => void): Promise<Progress[]>;
  /** Where this device is in the book now, for the other devices. Also told when the book opens, in case it was not written then. */
  progress(own: OwnPlace): void;
  icon(el: HTMLElement, name: string): void;
  /** A web link of the book was pressed: say where it goes before going. */
  web(url: string): void;
  /** Words of the book as they go to a note, with a link back. Left out: they are copied and dragged as they are. */
  quote?(q: BookQuote): string;
  /** Open the file in the computer's own app. */
  elsewhere?(): void;
  now(): number;
}

/** Where to show a chapter: a share of it, its last page, a named place in it, or the words found. */
type Target = { at: number } | { end: true } | { anchor: string } | { found: Match } | { words: number };
/** A place that was left, for the way back: whether it was the end of the book, or only looked at ([BookReader.ended], [looked]). */
type Left = Place & { ended: boolean; looked: boolean; unasked: OwnPlace | null };
type Panel = 'contents' | 'find' | 'size';

const SIZES = [0.85, 1, 1.15, 1.3, 1.5, 1.75, 2];
const BASE_PX = 17;
const WIDEST = 700;
const MOST_FOUND = 200;
/** The longest the other devices' files are waited for before the book shows (ms). */
const WAIT = 2000;
const SIZE_KEY = 'forma-book-size';
const STYLE_ID = 'forma-book-styles';

const CSS = `
.fn-book { position: relative; display: flex; flex-direction: column; width: 100%; height: 100%; overflow: hidden; background: var(--forma-background-primary, #fff); color: var(--forma-text-normal, #222); }
.fn-book:focus { outline: none; }
.fn-book-head, .fn-book-foot { display: flex; flex: none; align-items: center; gap: 4px; padding: 2px 8px; font: 14px var(--forma-font-interface, sans-serif); }
.fn-book-foot { justify-content: center; }
.fn-book-name { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: center; color: var(--forma-text-muted, #666); }
.fn-book-where { min-width: 160px; text-align: center; color: var(--forma-text-muted, #666); }
.fn-book .fn-book-btn { display: flex; flex: none; align-items: center; justify-content: center; min-width: 44px; height: 44px; margin: 0; padding: 0 8px; border: none; border-radius: 8px; background: transparent; box-shadow: none; color: inherit; font-size: 16px; cursor: pointer; }
.fn-book .fn-book-btn:hover { background: var(--forma-background-modifier-hover, rgba(0,0,0,0.07)); }
.fn-book .fn-book-btn:disabled { opacity: 0.35; cursor: default; }
.fn-book-btn svg { width: 20px; height: 20px; }
.fn-book-bar { display: flex; flex: none; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; padding: 2px 8px; background: var(--forma-background-secondary, #f3f3f3); font: 14px var(--forma-font-interface, sans-serif); }
.fn-book-bar[hidden] { display: none; }
.fn-book .fn-book-bar > .fn-book-btn[data-book="go"], .fn-book .fn-book-bar > .fn-book-btn[data-book="back"], .fn-book .fn-book-bar > .fn-book-btn[data-book="elsewhere"] { border: 1px solid var(--forma-background-modifier-border, #ccc); height: 36px; font-size: 14px; }
.fn-book-area { position: relative; flex: 1; min-height: 0; overflow: hidden; }
.fn-book-frame { position: absolute; top: 16px; left: 50%; transform: translateX(-50%); overflow: hidden; }
.fn-book-flow { column-fill: auto; font-family: var(--forma-font-text, serif); line-height: 1.65; overflow-wrap: break-word; user-select: text; -webkit-user-select: text; }
.fn-book-flow img { max-width: 100%; max-height: var(--fn-page-h); height: auto; object-fit: contain; }
.fn-book-flow table { max-width: 100%; border-collapse: collapse; }
.fn-book-flow td, .fn-book-flow th { border: 1px solid var(--forma-background-modifier-border, #ccc); padding: 2px 6px; }
.fn-book-flow pre { white-space: pre-wrap; }
.fn-book-flow [role="link"] { color: var(--forma-text-accent, #2a63c5); text-decoration: underline; cursor: pointer; }
.fn-book-msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 24px; color: var(--forma-text-muted, #666); text-align: center; pointer-events: none; }
.fn-book-msg[hidden] { display: none; }
.fn-book-panel { position: absolute; top: 0; bottom: 0; left: 0; z-index: 2; display: flex; flex-direction: column; width: min(340px, 100%); overflow: hidden; background: var(--forma-background-secondary, #f3f3f3); box-shadow: 2px 0 12px rgba(0,0,0,0.2); font: 14px var(--forma-font-interface, sans-serif); }
.fn-book-panel[hidden] { display: none; }
.fn-book-panel input { flex: none; margin: 8px; height: 36px; font-size: 16px; }
.fn-book-list { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 8px 16px; }
.fn-book .fn-book-line { display: block; width: 100%; min-height: 36px; height: auto; margin: 0; padding: 6px 8px; border: none; border-radius: 6px; background: transparent; box-shadow: none; color: inherit; text-align: left; white-space: normal; font: inherit; cursor: pointer; }
.fn-book .fn-book-line:hover { background: var(--forma-background-modifier-hover, rgba(0,0,0,0.07)); }
.fn-book .fn-book-line[aria-current="true"] { font-weight: 600; }
.fn-book .fn-book-line:disabled { opacity: 0.6; cursor: default; }
.fn-book-line small { display: block; color: var(--forma-text-muted, #666); }
.fn-book-note { padding: 6px 8px; color: var(--forma-text-muted, #666); }
.fn-book-sizes { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 12px; }
`;

function ensureStyles(doc: Document): void {
  let el = doc.getElementById(STYLE_ID);
  if (!el) {
    el = doc.createElement('style');
    el.id = STYLE_ID;
    doc.head.appendChild(el);
  }
  if (el.textContent !== CSS) el.textContent = CSS;
}

/** The CSS Custom Highlight of the window, where there is one. */
interface Marks { Highlight?: new (...r: Range[]) => unknown; CSS?: { highlights?: { set(name: string, h: unknown): void; delete(name: string): void } } }

let readers = 0;

export class BookReader {
  private readonly el: HTMLElement;
  private readonly area: HTMLElement;
  private readonly flow: HTMLElement;
  private readonly pages: Pages;
  private readonly bar: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly message: HTMLElement;
  private readonly heading: HTMLElement;
  private readonly where: HTMLElement;
  private readonly prev: HTMLButtonElement;
  private readonly next: HTMLButtonElement;

  private chapter = 0;
  /** How far in the chapter: what the page is worked out from when the size changes. */
  private at = 0;
  /** What to show once it can be measured; kept until a page is turned, as pictures that load move things. */
  private target: Target = { at: 0 };
  private drawn: HTMLElement | null = null;
  private urls: string[] = [];
  private own: OwnPlace | null;
  /** The page shown was kept as read: pictures that come later move it, and it is kept again. */
  private counted = false;
  /** The book opened at this device's own place, and that is what is shown. */
  private atOwn = false;
  /** The bar over the page: the book went to another device's place, or one is offered. */
  private offer: { offer: Offer; back: Left | null; /** The way back of an offer that was taken, while another is made. */ was?: Left | null } | null = null;
  /** The place shown was read as the end of the book, or comes after it and was reached from there. (That larger text or a narrower window makes more pages does not change it.) */
  private ended = false;
  /** The pages of the chapter shown were counted. */
  private measured = false;
  /** A search or a link led to the page shown: it is looked at, not read. */
  private looked = false;
  /** The place it opened at was kept before Forma asked whether a book was finished: told once the page shows whether it was. */
  private unasked: OwnPlace | null = null;
  private readonly told = new Set<string>();
  /** A link to words of the book: asked for before the book showed; the place left for it, for the way back. */
  private asked: BookSpot | null = null;
  private left: Left | null = null;
  /** The page that was read last before links of the book were followed. */
  private from: Left | null = null;
  /** The place a link names is not in this copy of the book. */
  private missing = false;
  /** A page was turned since a link was followed: the next link's way back leads to where the reading is now. */
  private readOn = false;
  private open: Panel | null = null;
  private query = '';
  private readonly texts = new Map<number, ChapterText | null>();
  private found: { chapter: number; match: Match }[] = [];
  private searching: number | null = null;
  private size: number;
  private readonly mark: string;
  private readonly markStyle: HTMLStyleElement;
  private readonly wheel = new WheelTurn();
  private watched: ResizeObserver | null = null;
  private started = false;
  private gone = false;

  /** The page the tab is in: another one once it is moved to a window of its own. */
  private get doc(): Document { return (this.el ?? this.root).ownerDocument; }

  constructor(private readonly root: HTMLElement, private readonly book: Book, private readonly md5: string, private readonly host: ReaderHost) {
    ensureStyles(this.doc);
    this.own = this.readOwn();
    const size = Number(host.kept.get(SIZE_KEY));
    this.size = SIZES.includes(size) ? size : 1;
    this.mark = `forma-find-${++readers}`;
    this.markStyle = this.doc.createElement('style');
    this.markStyle.textContent = `::highlight(${this.mark}) { background: #ffd54a; color: #000; }`;

    const make = (cls: string, tag = 'div'): HTMLElement => { const e = this.doc.createElement(tag); e.className = cls; return e; };
    this.el = make('fn-book');
    this.el.tabIndex = 0;
    this.el.setAttribute('data-book-reader', '1');
    const head = make('fn-book-head'), foot = make('fn-book-foot');
    this.heading = make('fn-book-name');
    head.append(this.button('contents', 'Contents', 'list', () => this.toggle('contents')), this.heading,
      this.button('find', 'Find in the book', 'search', () => this.toggle('find')), this.button('size', 'Text size', 'type', () => this.toggle('size')));
    this.bar = make('fn-book-bar');
    this.bar.hidden = true;
    this.area = make('fn-book-area');
    const frame = make('fn-book-frame');
    this.flow = make('fn-book-flow');
    frame.append(this.flow);
    this.message = make('fn-book-msg');
    this.message.hidden = true;
    this.panel = make('fn-book-panel');
    this.panel.hidden = true;
    this.area.append(frame, this.message, this.panel);
    this.pages = new Pages(frame, this.flow);
    this.prev = this.button('prev', 'Previous page', 'chevron-left', () => this.turn(-1));
    this.next = this.button('next', 'Next page', 'chevron-right', () => this.turn(1));
    this.where = make('fn-book-where');
    foot.append(this.prev, this.where, this.next);
    this.el.append(head);
    if (book.fixed) this.el.append(this.fixedBar());
    this.el.append(this.bar, this.area, foot, this.markStyle);
    root.append(this.el);

    this.el.addEventListener('keydown', (e) => this.key(e));
    this.area.addEventListener('wheel', (e) => this.roll(e), { passive: false });
    // A picture that has loaded takes room: the pages are counted again.
    this.flow.addEventListener('load', () => this.layout(true), true);
    this.flow.addEventListener('error', () => this.layout(true), true);
    // Words copied or dragged out of the book take a link back to their chapter (§3).
    this.el.addEventListener('copy', (e) => {
      const words = (e.target as HTMLElement).tagName === 'INPUT' ? null : this.selected();
      if (words === null || !e.clipboardData) return;
      e.preventDefault();
      e.clipboardData.setData('text/plain', words);
    });
    this.flow.addEventListener('dragstart', (e) => {
      const words = this.selected(e.target as Node);
      if (words === null || !e.dataTransfer) return;
      e.dataTransfer.clearData();
      e.dataTransfer.setData('text/plain', words);
      e.dataTransfer.setData(QUOTE_TYPE, words);
      e.dataTransfer.effectAllowed = 'copy';
    });
  }

  /** The words selected on the page, as they go to a note; null when none are. [dragged]: what is being dragged, which must be among them. */
  private selected(dragged?: Node): string | null {
    const selection = this.doc.defaultView!.getSelection(), page = this.drawn;
    if (!this.host.quote || !page || !selection || selection.isCollapsed || selection.rangeCount === 0) return null;
    // (It must begin or end in the text: "select all" is of the whole window, not of words of the book.)
    if (!page.contains(selection.anchorNode) && !page.contains(selection.focusNode)) return null;
    const range = selection.getRangeAt(0).cloneRange();
    if (dragged && !range.intersectsNode(dragged)) return null;
    if (!page.contains(range.startContainer)) range.setStart(page, 0);
    if (!page.contains(range.endContainer)) range.setEnd(page, page.childNodes.length);
    const around = range.commonAncestorContainer;
    const inPre = !!(around.nodeType === 1 ? around as Element : around.parentElement)?.closest('pre');
    const lines = quoteLines(range.cloneContents(), inPre);
    if (lines.length === 0) return null;
    return this.host.quote({
      lines, title: this.book.title, name: this.nameOf(this.chapter),
      chapter: this.book.chapters[this.chapter].path, at: shareOf(page, range.startContainer, range.startOffset),
    });
  }

  /** A link to words of this book was followed: their page shows, with the way back. */
  openAt(spot: BookSpot): void {
    if (!this.started) { this.asked = spot; return; }
    const chapter = this.book.chapters.findIndex((c) => c.path === spot.chapter);
    const from = this.leave();
    this.close();
    this.offer = null;
    this.missing = chapter < 0;
    if (chapter >= 0) {
      this.go(chapter, { words: spot.at });
      // (Where the way back led already is kept when one link is followed after another with nothing read in between.)
      if (this.readOn || !this.left) this.left = samePlace(this.book.chapters, from, this.place) ? null : from;
      this.readOn = false;
    }
    this.drawBar();
    this.focus();
  }

  /** Shows the book where it was last read, on whichever device that was. */
  async start(): Promise<void> {
    // (A folder on the network can take long: the book then opens where this device was, and what comes is only offered.)
    this.message.textContent = 'Opening…';
    this.message.hidden = false;
    const win = this.doc.defaultView!;
    let timer = 0;
    let some: Progress[] = [];
    const asked = this.host.readings((s) => { some = s; }).catch(() => some);
    const all = await Promise.race([asked, new Promise<null>((done) => { timer = win.setTimeout(() => done(null), WAIT); })]);
    win.clearTimeout(timer);
    if (this.gone) return;
    if (all === null) void asked.then((r) => { if (this.answered === 0) this.heard(r); });
    const readings = all ?? some;
    const opening = onOpen(this.book.chapters, this.own, readings);
    const own = this.own, mine = own?.finished === true || (!opening.went && finishedThere(this.book.chapters, own, opening.place, readings));
    const offer = opening.went ? { offer: opening.went.offer, back: { ...opening.went.back, ended: mine, looked: false, unasked: null } } : opening.ask && { offer: opening.ask, back: null };
    if (offer) { this.offer = offer; this.told.add(offer.offer.key); }
    this.started = true;
    this.go(opening.place.chapter, { at: opening.place.at }, opening.went ? opening.went.offer.finished : mine);
    this.atOwn = !opening.went;
    if (own && own.at > 0) {
      if (own.finished !== undefined) this.host.progress(own);
      else if (!opening.went) { this.unasked = own; this.answer(); }
    }
    this.status();
    this.drawBar();
    // Opened by a link: its place is shown, and the way back leads to where the book would have opened.
    if (this.asked) {
      const spot = this.asked;
      this.asked = null;
      this.openAt(spot);
    }
    const Observer = (this.doc.defaultView as unknown as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
    if (Observer) { this.watched = new Observer(() => this.layout()); this.watched.observe(this.area); }
  }

  /** How often the other devices' files were asked for, and the last of these that has answered. */
  private checks = 0;
  private answered = 0;

  /** The window or tab came to the front: has another device read on? The book does not move; it is only offered. */
  async check(): Promise<void> {
    if (!this.started) return;
    // (What a slow folder has can be the newest: the others count alone only when it does not answer.)
    let some: Progress[] = [];
    const turn = ++this.checks, readings = await this.host.readings((s) => { some = s; }).catch(() => some);
    // (One that was asked later has answered already.)
    if (turn < this.answered) return;
    this.answered = turn;
    this.heard(readings);
  }

  private heard(readings: Progress[]): void {
    if (this.gone) return;
    const own = this.own && trusted(this.own, this.host.now());
    if (finishedThere(this.book.chapters, own, this.place, readings)) this.ended = true;
    const offer = whileOpen(this.book.chapters, own, this.place, readings, this.told);
    if (!offer) return;
    this.told.add(offer.key);
    this.offer = { offer, back: null, was: this.offer?.back ?? this.offer?.was };
    this.drawBar();
  }

  focus(): void { this.el.focus({ preventScroll: true }); }

  destroy(): void {
    this.gone = true;
    this.watched?.disconnect();
    if (this.searching !== null) this.doc.defaultView?.clearTimeout(this.searching);
    this.unmark();
    this.markStyle.remove();
    this.revoke();
    this.el.remove();
  }

  private get place(): Place { return { chapter: this.chapter, at: this.at }; }

  private readOwn(): OwnPlace | null {
    return parseOwn(this.host.kept.get(PLACE_KEY + this.md5), this.host.now());
  }

  /** A page was turned here: this is where this device is now. */
  private remember(): void {
    this.counted = true;
    this.looked = false;
    this.ended = this.isEnd();
    this.from = null;
    this.keep(this.host.now(), this.ended);
    this.status();
  }

  private keep(at: number, finished: boolean): void {
    this.own = { ...ownAt(this.book.chapters, this.place, at), finished };
    this.host.kept.set(PLACE_KEY + this.md5, JSON.stringify(this.own));
    this.host.progress(this.own);
  }

  /** How many pages the chapter has is known. (Pictures that have not loaded take no room yet: there may be more.) */
  private get settled(): boolean { return this.measured && this.drawn !== null && [...this.flow.querySelectorAll('img')].every((i) => i.complete); }

  private get lastPage(): boolean { return this.pages.page >= this.pages.count - 1 && this.settled; }

  /** The last page is shown, or was read. (What comes after it, a closing picture too, is the end only when it was reached from there.) */
  private isEnd(): boolean { return this.ended || (this.chapter === lastChapter(this.book.chapters) && this.lastPage); }

  /** The book is read to its end where it is shown now: not one that a search or a link only led to. */
  private get readToEnd(): boolean { return this.ended || (!this.looked && this.isEnd()); }

  /** The last page is shown, and nobody was told: the book opened there. */
  private get untold(): boolean {
    const said = this.own?.finished === true && (this.counted || this.atOwn);
    return !said && !this.looked && this.isEnd();
  }

  private leave(): Left { return { ...this.place, ended: this.readToEnd, looked: this.looked, unasked: this.unasked }; }

  private goBack(to: Left): void {
    this.go(to.chapter, { at: to.at }, to.ended);
    this.looked = to.looked;
    this.unasked = to.unasked;
    this.answer();
  }

  private answer(): void {
    const own = this.unasked;
    if (!own || !this.settled) return;
    this.unasked = null;
    this.ended ||= this.lastPage && endsWith(this.book.chapters, this.chapter);
    if ((this.readOwn()?.at ?? 0) > own.at) return; // (read on in another tab)
    this.own = { ...own, finished: this.ended };
    this.host.kept.set(PLACE_KEY + this.md5, JSON.stringify(this.own));
    this.host.progress(this.own);
  }

  // ------------------------------------------------------------- the page

  private revoke(): void {
    for (const url of this.urls) URL.revokeObjectURL(url);
    this.urls = [];
  }

  /** Shows a chapter. [ended]: whether that place is the end of the book, as far as is known; without it, what is looked at from the end. */
  private go(chapter: number, target: Target, ended = this.readToEnd && chapter > lastChapter(this.book.chapters)): void {
    this.unasked = null;
    if (!('anchor' in target)) this.from = null;
    this.looked = 'anchor' in target || 'found' in target || 'words' in target;
    this.unmark();
    this.revoke();
    this.chapter = chapter;
    this.ended = ended;
    this.measured = false;
    this.target = target;
    this.at = 'at' in target ? target.at : 'end' in target ? 1 : 0;
    this.drawn = null;
    this.counted = this.atOwn = false;
    let trouble = '';
    try {
      this.drawn = drawChapter(this.doc, this.book.chapter(chapter), {
        picture: (path) => {
          const p = this.book.picture(path);
          if (!p) return null;
          const url = URL.createObjectURL(new Blob([p.bytes as BlobPart], { type: p.type }));
          this.urls.push(url);
          return url;
        },
        follow: (link) => this.follow(link),
      });
    } catch { trouble = 'This part of the book is damaged.'; }
    this.pages.put(this.drawn);
    this.message.textContent = trouble;
    this.message.hidden = trouble === '';
    this.layout();
  }

  /** Counts the pages for the size there is now, and shows the one meant. [loaded]: a picture has come. */
  private layout(loaded = false): void {
    if (this.gone || !this.started) return;
    const w = this.area.clientWidth, h = this.area.clientHeight;
    if (w < 40 || h < 80) return; // (a tab that is not in sight: it is measured when it shows)
    ensureStyles(this.doc);
    this.flow.style.fontSize = `${BASE_PX * this.size}px`;
    const pages = this.pages;
    pages.layout(Math.min(WIDEST, w - 48), h - 32);
    this.measured = true;
    const target = this.target;
    let page: number | null = null;
    if ('end' in target) page = pages.count - 1;
    else if ('anchor' in target) page = this.anchorPage(target.anchor);
    else if ('found' in target) page = this.foundPage(target.found);
    else if ('words' in target) page = this.wordsPage(target.words);
    pages.show(page ?? Math.floor(this.at * pages.count + 1e-6));
    // A target says where to look; the share is what is kept of it. A share that was asked for stays as it was.
    if (!('at' in target)) this.at = pages.page / pages.count;
    if (this.counted && this.own) {
      // (All of the last chapter on one page is its end, but only for as long as it is: see [ended].)
      const own = this.own, finished = this.isEnd();
      if (loaded) this.ended = finished;
      // (Not over a later place that another tab of this book has kept meanwhile.)
      if ((this.at !== own.progression || finished !== own.finished) && (this.readOwn()?.at ?? 0) <= own.at) this.keep(own.at, finished);
    }
    this.answer();
    this.status();
  }

  private anchorPage(anchor: string): number | null {
    if (anchor === '' || !this.drawn) return null;
    const all = [this.drawn, ...this.drawn.querySelectorAll<HTMLElement>(`[${ANCHOR}]`)];
    const el = all.find((e) => e.getAttribute(ANCHOR) === anchor);
    if (!el) return null;
    // What the book hides (a note, often) shows once a link points at it.
    let shown = false;
    for (let p: HTMLElement | null = el; p && p !== this.flow; p = p.parentElement) if (p.hidden) { p.hidden = false; shown = true; }
    if (shown) this.pages.layout(this.flow.clientWidth, this.flow.clientHeight);
    return this.pages.pageAt(el.getClientRects()[0] ?? el.getBoundingClientRect());
  }

  private foundPage(found: Match): number | null {
    const range = this.drawn && rangeBetween(this.drawn, found.from, found.to);
    if (!range) return null;
    const win = this.doc.defaultView as unknown as Marks;
    if (win.Highlight && win.CSS?.highlights) win.CSS.highlights.set(this.mark, new win.Highlight(range));
    const rect = range.getClientRects()[0];
    return rect ? this.pages.pageAt(rect) : null;
  }

  private wordsPage(share: number): number | null {
    const range = this.drawn && rangeAt(this.drawn, share);
    return range ? this.pages.pageAt(range.getClientRects()[0]) : null;
  }

  private unmark(): void {
    (this.doc.defaultView as unknown as Marks | null)?.CSS?.highlights?.delete(this.mark);
  }

  /** The next chapter that is read in passing, going [by]; -1 at the end. */
  private beside(by: 1 | -1): number {
    for (let i = this.chapter + by; i >= 0 && i < this.book.chapters.length; i += by) if (this.book.chapters[i].linear) return i;
    return -1;
  }

  private turn(by: 1 | -1): void {
    if (!this.started) return;
    const to = this.pages.page + by, was = this.readToEnd, last = lastChapter(this.book.chapters);
    if (to >= 0 && to < this.pages.count) {
      this.unmark();
      this.pages.show(to);
      this.ended = was && (by > 0 || this.chapter > last);
      this.unasked = null;
      this.at = to / this.pages.count;
      this.target = { at: this.at };
      this.status();
    } else {
      const chapter = this.beside(by);
      if (chapter < 0) {
        if (by > 0 && this.untold) this.remember();
        return;
      }
      this.go(chapter, by > 0 ? { at: 0 } : { end: true }, was && (by > 0 || chapter > last));
    }
    this.readOn = true;
    this.remember();
    this.close();
  }

  /** The name of the chapter, else of the last heading before it. */
  private nameOf(chapter: number): string {
    for (let i = chapter; i >= 0; i--) if (this.book.chapters[i].name) return this.book.chapters[i].name;
    return '';
  }

  private status(): void {
    const name = this.nameOf(this.chapter), pct = percentWords(this.book.chapters, this.place);
    this.heading.textContent = [this.book.title, name].filter(Boolean).join(' · ');
    this.where.textContent = [`${this.pages.page + 1} / ${this.pages.count}`, pct].filter(Boolean).join(' · ');
    this.prev.disabled = this.pages.page === 0 && this.beside(-1) < 0;
    this.next.disabled = this.pages.page >= this.pages.count - 1 && this.beside(1) < 0 && !this.untold;
  }

  private follow(link: BookLink): void {
    if ('web' in link) { this.host.web(link.web); return; }
    const chapter = this.book.chapters.findIndex((c) => c.path === link.path);
    if (chapter < 0) return;
    // (A note is looked at from the page that is read, and a link of the note leads back to it.)
    const from = this.looked ? this.from : this.leave();
    this.go(chapter, { anchor: link.anchor });
    if (from?.chapter === chapter && Math.floor(from.at * this.pages.count + 1e-6) === this.pages.page) { this.ended = from.ended; this.looked = from.looked; }
    this.from = from;
    this.focus();
  }

  // ------------------------------------------------------------- the other device

  private fixedBar(): HTMLElement {
    const bar = this.doc.createElement('div');
    bar.className = 'fn-book-bar';
    bar.append('This book has fixed pages, which this reader does not show well.');
    if (this.host.elsewhere) bar.append(this.button('elsewhere', 'Open in default app', '', () => this.host.elsewhere?.()));
    return bar;
  }

  private drawBar(): void {
    const bar = this.bar, shown = this.offer;
    bar.textContent = '';
    bar.hidden = !shown && !this.left && !this.missing;
    if (!shown) {
      if (!bar.hidden) this.quoteBar();
      return;
    }
    const { offer, back, was } = shown, words = this.doc.createElement('span');
    const goBack = (back: Left): HTMLElement => {
      const to = this.backWords(back);
      return this.button('back', to ? `Back to ${to}` : 'Back', '', () => {
        this.offer = { offer, back: null };
        this.goBack(back);
        this.drawBar();
      });
    };
    if (back) {
      words.textContent = `From ${offer.from}: ${offer.percent}%`;
      bar.append(words, goBack(back));
    } else {
      words.textContent = [`On ${offer.from}: ${offer.percent}%`, this.nameOf(offer.place.chapter), ago(offer.at, this.host.now())].filter(Boolean).join(' · ');
      bar.append(words, this.button('go', 'Go there', '', () => {
        this.offer = { offer, back: this.leave() };
        this.left = null;
        this.missing = false;
        this.go(offer.place.chapter, { at: offer.place.at }, offer.finished);
        this.drawBar();
      }));
      if (was) bar.append(goBack(was));
    }
    bar.append(this.button('dismiss', 'Close', 'x', () => { this.offer = null; this.drawBar(); }));
  }

  /** The bar after a link: the way back to where the book was. */
  private quoteBar(): void {
    const words = this.doc.createElement('span'), back = this.left;
    const shut = (): void => { this.left = null; this.missing = false; this.drawBar(); };
    words.textContent = this.missing ? 'The place the link names is not in this book.' : 'From a link';
    this.bar.append(words);
    if (back) {
      const to = this.backWords(back);
      this.bar.append(this.button('back', to ? `Back to ${to}` : 'Back', '', () => { this.goBack(back); shut(); }));
    }
    this.bar.append(this.button('dismiss', 'Close', 'x', shut));
  }

  /** How "Back to …" names [place]; '' when there is nothing to count. */
  private backWords(place: Place): string {
    const start = startOf(this.book.chapters);
    if (!canCount(this.book.chapters)) return '';
    return place.chapter === start.chapter && place.at === 0 ? 'start' : percentWords(this.book.chapters, place);
  }

  // ------------------------------------------------------------- contents, find, text size

  private button(id: string, label: string, icon: string, run: () => void): HTMLButtonElement {
    const b = this.doc.createElement('button');
    b.type = 'button';
    b.className = 'fn-book-btn';
    b.dataset.book = id;
    b.title = label;
    b.setAttribute('aria-label', label);
    if (icon) this.host.icon(b, icon); else b.textContent = label;
    // (The keys stay with the page.)
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', (e) => { e.stopPropagation(); run(); });
    return b;
  }

  private toggle(panel: Panel): void {
    if (this.open === panel) this.close();
    else this.show(panel);
  }

  private close(): void {
    if (this.open === null) return;
    this.open = null;
    this.panel.hidden = true;
    this.panel.textContent = '';
    this.focus();
  }

  private show(panel: Panel): void {
    if (!this.started) return;
    this.open = panel;
    this.panel.textContent = '';
    this.panel.hidden = false;
    this.panel.dataset.panel = panel;
    if (panel === 'contents') this.contents();
    else if (panel === 'find') this.finder();
    else this.sizes();
  }

  private list(): HTMLElement {
    const list = this.doc.createElement('div');
    list.className = 'fn-book-list';
    this.panel.append(list);
    return list;
  }

  private line(list: HTMLElement, run: () => void): HTMLButtonElement {
    const b = this.doc.createElement('button');
    b.type = 'button';
    b.className = 'fn-book-line';
    b.addEventListener('click', (e) => { e.stopPropagation(); run(); });
    list.append(b);
    return b;
  }

  private contents(): void {
    const list = this.list();
    let here = -1;
    this.book.toc.forEach((t, i) => { if (t.chapter !== null && t.chapter <= this.chapter && (here < 0 || t.chapter > (this.book.toc[here].chapter ?? -1))) here = i; });
    this.book.toc.forEach((t, i) => {
      const b = this.line(list, () => {
        if (t.chapter === null) return;
        this.go(t.chapter, t.anchor ? { anchor: t.anchor } : { at: 0 });
        this.remember();
        this.close();
      });
      b.textContent = t.label;
      b.style.paddingLeft = `${8 + t.level * 16}px`;
      b.disabled = t.chapter === null;
      if (i === here) b.setAttribute('aria-current', 'true');
    });
    if (this.book.toc.length === 0) list.textContent = 'This book has no table of contents.';
    list.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
  }

  private finder(): void {
    const input = this.doc.createElement('input');
    input.type = 'search';
    input.placeholder = 'Find in the book';
    input.value = this.query;
    this.panel.append(input);
    const list = this.list();
    const results = (): void => {
      list.textContent = '';
      const note = this.doc.createElement('div');
      note.className = 'fn-book-note';
      note.textContent = foldQuery(this.query) === '' ? '' : this.found.length === 0 ? 'Not found.' : this.found.length >= MOST_FOUND ? `The first ${MOST_FOUND} places.` : `${this.found.length} found.`;
      list.append(note);
      for (const f of this.found) {
        const b = this.line(list, () => {
          this.go(f.chapter, { found: f.match });
          this.close();
        });
        const mark = this.doc.createElement('mark'), name = this.doc.createElement('small');
        mark.textContent = f.match.match;
        name.textContent = this.nameOf(f.chapter);
        b.append(f.match.before, mark, f.match.after, name);
      }
    };
    const run = (): void => { this.search(input.value); results(); };
    input.addEventListener('input', () => {
      const win = this.doc.defaultView!;
      if (this.searching !== null) win.clearTimeout(this.searching);
      this.searching = win.setTimeout(() => { this.searching = null; if (this.open === 'find') run(); }, 250);
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) run(); });
    results();
    input.focus();
    input.select();
  }

  private search(query: string): void {
    this.query = query;
    const q = foldQuery(query);
    this.found = [];
    for (let i = 0; i < this.book.chapters.length && this.found.length < MOST_FOUND && q !== ''; i++) {
      let text = this.texts.get(i);
      if (text === undefined) {
        let tree: CleanEl | null = null;
        try { tree = this.book.chapter(i); } catch { /* damaged: nothing to find in it */ }
        text = tree && chapterText(tree);
        this.texts.set(i, text);
      }
      if (text) for (const match of findIn(text, q, MOST_FOUND - this.found.length)) this.found.push({ chapter: i, match });
    }
  }

  private sizes(): void {
    const row = this.doc.createElement('div');
    row.className = 'fn-book-sizes';
    const now = this.doc.createElement('span');
    const step = (by: 1 | -1): void => {
      const i = Math.min(SIZES.length - 1, Math.max(0, SIZES.indexOf(this.size) + by));
      this.size = SIZES[i];
      this.host.kept.set(SIZE_KEY, String(this.size));
      say();
      this.layout();
    };
    const smaller = this.button('smaller', 'Smaller text', 'minus', () => step(-1)), larger = this.button('larger', 'Larger text', 'plus', () => step(1));
    const say = (): void => {
      now.textContent = `${Math.round(this.size * 100)}%`;
      smaller.disabled = this.size === SIZES[0];
      larger.disabled = this.size === SIZES[SIZES.length - 1];
    };
    say();
    row.append(smaller, now, larger);
    this.panel.append(row);
  }

  // ------------------------------------------------------------- keys and wheel

  private key(e: KeyboardEvent): void {
    const on = e.target as HTMLElement;
    const take = (): void => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === 'Escape' && this.open !== null) { take(); this.close(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f') { take(); this.show('find'); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || on.tagName === 'INPUT' || this.panel.contains(on)) return;
    if (e.key === ' ' && (on.tagName === 'BUTTON' || on.getAttribute('role') === 'link')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) { take(); this.turn(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) { take(); this.turn(-1); }
  }

  /** One roll of the wheel (or swipe of a trackpad) turns one page. */
  private roll(e: WheelEvent): void {
    if (e.ctrlKey || this.panel.contains(e.target as Node)) return;
    e.preventDefault();
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    const way = this.wheel.roll(e.deltaMode === 1 ? d * 33 : d, e.timeStamp, true, true);
    if (way !== 0) this.turn(way);
  }
}
