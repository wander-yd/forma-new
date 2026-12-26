// The pages of PDFs written in note boxes and Nodes (docs/design/read-pdf.md, step R4). A PDF line that says so is drawn
// as a white box of its size (attach/markup.ts, .fn-pdf) on the map, in the editor over it and on a phone's note page; this
// finds those boxes, puts the pictures on them (space/objects/pdfspots.ts), turns them, opens them full screen, and writes
// a line again for Show pages, Show as card and Start at this page. Turning changes no file. Part of the map screen.

import { atPage, cardEmbed, fileOfTarget, isPdf, MIN_PAGE_WIDTH, PAGE_WIDTH, pageBox, showsPage } from '../attach/pdfline';
import { troubleText } from '../attach/pdfpages';
import { baseName } from '../attach/embed';
import type { Rect } from '../attach/resize';
import { type Box, NOTE } from '../layout';
import { noteOf } from '../note';
import { type PdfText, pdfLine, withPdfLine } from '../note/pdflines';
import { type PageFace, PdfSpots } from '../space/objects/pdfspots';
import { font } from '../space/font';
import { PageBar } from '../ui/pagebar';
import type { Command, MenuEntry } from '../viewhost';
import { findTopic } from '../xmind';
import type { ScreenParts } from './parts';

/** A PDF in a text: its page's box, or its card. */
const IN_TEXT = '.fn-pdf, .fn-card[data-embed]';
/** After a move, the pages are looked at once the view is still (ms). */
const STILL = 200;

/** A PDF found on screen: the Node or note it is in, which of that text's PDFs it is, and where it shows. [of]: a Node's note, or what the box shows. */
interface Found { key: string; id: string; file: string; nth: number; target: string; el: HTMLElement; where: 'map' | 'page' | 'editor'; of: PdfLineCommand['of'] }

/** Which page is which: by it this device remembers the page it is at. (A Node's title and its note each have their own.) */
const keyOf = (id: string, file: string, nth: number, of: PdfLineCommand['of']): string => `${id}\n${file}\n${nth}${of === 'note' ? '\nnote' : ''}`;

type PdfLineCommand = Extract<Command, { do: 'pdf-line' }>;

export class ScreenPdfNotes {
  private made: PdfSpots | null = null;
  private readonly faces = new WeakMap<HTMLElement, PageFace>();
  /** The page last pressed in each note or Node: the one its bar is under. */
  private readonly picked = new Map<string, string>();
  private queued = false;
  private timer = 0;
  /** Are there pages on screen (so a move of the view has something to look at)? */
  private any = false;
  /** Show pages is opening these PDFs. */
  private readonly opening = new Set<string>();

  constructor(private readonly s: Pick<ScreenParts, 'boxes' | 'contentEl' | 'drawSoon' | 'host' | 'kept' | 'noteFiles' | 'openInVault' | 'pdfBar' | 'pdfSurface' | 'pictures' | 'readPdf' | 'shell' | 'svg' | 'vaultPlatform' | 'viewport'>) {}

  /** Made when first asked for: the screen's own parts are not all there before. */
  private get spots(): PdfSpots { return (this.made ??= new PdfSpots(this.s.pdfSurface)); }

  /** Where there is no PDF.js (a shared link) every PDF is its card. */
  get supported(): boolean { return !!this.s.shell.pdfs; }

  /** Is one of them open full screen? */
  get reading(): boolean { return this.made?.reading ?? false; }

  /** Looks again in a moment: the map was drawn, or a text with a page in it was. */
  soon = (): void => {
    if (this.queued || !this.supported) return;
    this.queued = true;
    queueMicrotask(() => { this.queued = false; this.sync(); });
  };

  /** The view moved. (A note culled and brought back is the same element, so nothing else says it is there again.) */
  moved(): void {
    if (!this.made) return;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.sync(), STILL);
  }

  /** Every page in sight gets its picture; what is gone is given up. */
  private sync(): void {
    if (!this.s.contentEl || !this.supported) return;
    const els = this.s.contentEl.querySelectorAll<HTMLElement>('.fn-pdf');
    if (els.length === 0 && !this.any) return;
    const found = new Map<string, Found[]>();
    for (const el of Array.from(els)) {
      const f = this.identify(el);
      if (f) found.set(f.key, [...(found.get(f.key) ?? []), f]);
    }
    this.any = found.size > 0;
    this.spots.keep(new Set(found.keys()));
    for (const [key, list] of found) {
      const { id, target } = list[0];
      this.spots.attach(key, target, () => this.fileOf(id, target), () => this.sight(list.map((f) => f.el)),
        list.map((f) => ({ on: this.faceOf(f), name: baseName(f.file) })));
    }
    this.s.pdfBar.update();
  }

  private sight(els: HTMLElement[]): { seen: boolean; wide: number } {
    const pane = this.s.contentEl.getBoundingClientRect(), dpr = this.s.contentEl.ownerDocument.defaultView?.devicePixelRatio ?? 1;
    const mx = pane.width / 2, my = pane.height / 2;
    let seen = false, wide = 0;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.right < pane.left - mx || r.left > pane.right + mx || r.bottom < pane.top - my || r.top > pane.bottom + my) continue;
      seen = true;
      wide = Math.max(wide, r.width * dpr);
    }
    return { seen, wide };
  }

  /** Which PDF of which note or Node [el] is, or null when it is in none. */
  private identify(el: HTMLElement): Found | null {
    const scope = el.closest('[data-pdf-owner], [data-note-id], g[data-id]');
    const target = el.getAttribute('data-embed') ?? '';
    if (!scope || !isPdf(target)) return null;
    const owner = scope.getAttribute('data-pdf-owner'), page = scope.getAttribute('data-note-id');
    const id = owner ?? page ?? scope.getAttribute('data-id')!;
    const file = fileOfTarget(target);
    const nth = Array.from(scope.querySelectorAll(IN_TEXT)).filter((x) => fileOfTarget(x.getAttribute('data-embed') ?? '') === file).indexOf(el);
    const where = owner !== null ? 'editor' : page !== null ? 'page' : 'map';
    // (A phone's page of a Node shows the Node's note; everything else is a note box's words or a Node's title.)
    const of = where === 'page' && !this.s.boxes.some((b) => b.id === id && b.noteLines) ? 'note' : 'box';
    return { key: keyOf(id, file, nth, of), id, file, nth, target, el, where, of };
  }

  /** The vault file [target] means in the text of [id] (a note box may show an .md of another folder). */
  private fileOf(id: string, target: string): { path: string; stamp: string; bytes: number } | null {
    const from = this.s.noteFiles.fileOf(id);
    const path = (from === null ? this.s.pictures : this.s.pictures.of(from)).path(target);
    const f = path === null ? null : this.s.vaultPlatform.vault.get(path);
    return f && { path: f.path, stamp: `${f.mtime}`, bytes: f.size };
  }

  private faceOf(f: Found): PageFace {
    let face = this.faces.get(f.el);
    if (!face) this.faces.set(f.el, face = this.makeFace(f));
    return face;
  }

  private makeFace(f: Found): PageFace {
    const el = f.el;
    // A phone's note page has the bar right under each page, as part of the text.
    const barred = f.where === 'page' && !el.closest('.fn-editor');
    let bar: PageBar | null = null, at = 1;
    return {
      has: () => !!el.style.backgroundImage,
      picture: (url) => { el.style.backgroundImage = url ? `url("${url.replace(/"/g, '%22')}")` : ''; },
      words: (text) => { const name = el.querySelector('.fn-pdfname'); if (name) name.textContent = text; },
      count: (page, pages) => {
        at = page;
        const count = el.querySelector('.fn-pdfn');
        if (count) count.textContent = pages === null ? '' : `${page} / ${pages}`;
        if (!barred) return;
        if (pages === null) { bar?.hide(); return; }
        if (!bar) {
          bar = new PageBar(el.ownerDocument, this.s.shell.platform.isPhone, {
            step: (by) => { this.spots.turn(f.key, at + by); },
            go: (n) => { this.spots.turn(f.key, n); },
            done: () => undefined,
            full: { run: () => this.read(f), icon: (into) => this.s.shell.platform.icon(into, 'maximize-2') },
          });
          bar.dom.classList.add('fn-page-inline');
          el.after(bar.dom);
          el.setAttribute('data-barred', '');
        }
        bar.show(page, pages);
      },
    };
  }

  // ------------------------------------------------------------- the page of a selected note or Node, on the map

  /** The page on the map that Node [id]'s bar and keys mean: the one pressed last, else the first. */
  private current(id: string): Found | null {
    if (!this.any) return null;
    const group = this.s.contentEl.querySelector(`g[data-id="${CSS.escape(id)}"]`);
    const all = Array.from(group?.querySelectorAll<HTMLElement>('.fn-pdf') ?? []).filter((el) => el.getBoundingClientRect().width > 0)
      .flatMap((el) => this.identify(el) ?? []);
    return all.find((f) => f.key === this.picked.get(id)) ?? all[0] ?? null;
  }

  /** What the bar under a selected note's or Node's page shows, null when it shows none. */
  pageBar(id: string): { box: Rect; page: number; pages: number } | null {
    const f = this.current(id);
    const pages = f && this.spots.pagesOf(f.key);
    if (!f || !pages || this.spots.troubleOf(f.key)) return null;
    this.spots.catchUp(f.key);
    const r = f.el.getBoundingClientRect(), o = this.s.svg.getBoundingClientRect();
    const a = this.s.viewport.toWorld({ x: r.left - o.left, y: r.top - o.top }), b = this.s.viewport.toWorld({ x: r.right - o.left, y: r.bottom - o.top });
    return { box: { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }, page: this.spots.pageOf(f.key, f.target), pages };
  }

  /** The bar is under Node [id]'s page (null: under none of these): that page's own "3 / 12" is left out. */
  barred(id: string | null): void {
    if (!this.any) return;
    const el = id === null ? null : this.current(id)?.el ?? null;
    for (const x of Array.from(this.s.contentEl.querySelectorAll('g[data-id] .fn-pdf'))) x.toggleAttribute('data-barred', x === el);
  }

  turnTo(id: string, n: number): void {
    const f = this.current(id);
    if (f) this.spots.turn(f.key, n);
  }

  /** Page Up or Page Down with Node [id] selected: one page on or back. */
  turnBy(id: string, by: 1 | -1): void {
    const bar = this.pageBar(id);
    if (bar) this.turnTo(id, bar.page + by);
  }

  /** A page was pressed on the map: it is the one its note's bar is under. */
  press(el: HTMLElement): void {
    const f = this.identify(el);
    if (f) this.picked.set(f.id, f.key);
  }

  /** The current page of Node [id] full screen. */
  open(id: string): void {
    const f = this.current(id);
    if (f) this.read(f);
  }

  /** The page [el] full screen (a tap on it in a phone's note page). */
  openPage(el: HTMLElement): void {
    const f = this.identify(el);
    if (f) this.read(f);
  }

  /** The PDF [link] means (from [from]), read full screen where nothing else can open it (PdfService.only); false: it is not one, or not here. */
  readFile(link: string, from: string): boolean {
    const { links, vault } = this.s.vaultPlatform;
    if (!this.s.shell.pdfs?.only || !isPdf(link)) return false;
    const path = links.resolve(fileOfTarget(link), from);
    if (path === null) return false;
    const find = (): { path: string; stamp: string; bytes: number } | null => { const f = vault.get(path); return f && { path: f.path, stamp: `${f.mtime}`, bytes: f.size }; };
    this.s.readPdf({ name: baseName(path), book: (told, gone) => this.spots.book(`file ${path}`, link, told, gone, find), elsewhere: () => links.follow(link, from, true) });
    return true;
  }

  private read(f: Found): void {
    this.s.readPdf({
      name: baseName(f.file),
      book: (told, gone) => this.spots.book(f.key, f.target, told, gone, () => this.fileOf(f.id, f.target)),
      elsewhere: (page) => this.s.openInVault(atPage(f.target, page), true, this.s.noteFiles.fileOf(f.id)),
    });
  }

  // ------------------------------------------------------------- menus and what they write

  /**
   * The PDF items of the menus of note or Node [id]: Show pages on a card; Start at this page, Show as card and Open in
   * Obsidian on a page. [on]: the element pressed or, on the map, the point of a right-click (over no PDF: the only one
   * the box has); left out (a phone's ⋮), the current one.
   */
  items(id: string, on?: HTMLElement | { x: number; y: number }): MenuEntry[] {
    if (!this.supported || this.s.host.viewOnly) return [];
    let el: Element | null;
    if (on && 'closest' in on) el = on.closest(IN_TEXT);
    else {
      const group = this.s.contentEl.querySelector(`g[data-id="${CSS.escape(id)}"]`);
      const all = Array.from(group?.querySelectorAll<HTMLElement>(IN_TEXT) ?? []).filter((x) => isPdf(x.getAttribute('data-embed') ?? '') && x.getBoundingClientRect().width > 0);
      const under = on && all.find((x) => { const r = x.getBoundingClientRect(); return on.x >= r.left && on.x <= r.right && on.y >= r.top && on.y <= r.bottom; });
      el = under ?? (on ? (all.length === 1 ? all[0] : null) : all.find((x) => x === this.current(id)?.el) ?? all[0] ?? null);
    }
    const f = el && this.identify(el as HTMLElement);
    if (!f || f.where === 'editor' || !this.fileOf(f.id, f.target)) return [];
    const item = (title: string, icon: string, act: PdfLineCommand['act']): MenuEntry => ({ title, icon, cmd: { do: 'pdf-line', act, id, of: f.of, file: f.file, nth: f.nth } });
    return f.el.classList.contains('fn-pdf')
      ? [item('Start at this page', 'bookmark', 'start-page'), item('Show as card', 'file', 'show-card'), item('Open in Obsidian', 'external-link', 'open')]
      : [item('Show pages', 'book-open', 'show-pages')];
  }

  /** The text a command's PDF is written in, as it is now, how it is drawn, and how to write it. */
  private textOf(c: PdfLineCommand): { text: string; how: PdfText; room: number; write(text: string): void } | null {
    const root = this.s.host.doc?.sheets[0].rootTopic;
    const t = root ? findTopic(root, c.id) : null;
    if (!t) return null;
    if (c.of === 'note') {
      const text = noteOf(t);
      return text === null ? null : { text, how: 'note', room: PAGE_WIDTH, write: (next) => this.s.host.setNodeNote(c.id, next) };
    }
    const box: Box | undefined = this.s.boxes.find((b) => b.id === c.id);
    if (!box) return null;
    if (box.noteLines) {
      const text = box.noteText;
      if (text === undefined || (box.doc && box.doc.state !== 'open')) return null;
      return { text, how: 'note', room: box.customWidth === undefined ? PAGE_WIDTH : box.customWidth - 2 * NOTE.padX, write: (next) => this.s.host.setNoteBody(c.id, next) };
    }
    const width = box.rich?.width;
    return { text: t.title ?? '', how: box.rich?.asNote ? 'note' : 'title', room: width === undefined ? PAGE_WIDTH : width - 2 * font(box.depth).padX, write: (next) => this.s.host.setTitle(c.id, next) };
  }

  run(c: PdfLineCommand): void {
    this.s.host.finishEditing?.(true);
    const at = this.textOf(c);
    const line = at && pdfLine(at.text, at.how, c.file, c.nth);
    if (!at || !line) return;
    const key = keyOf(c.id, c.file, c.nth, c.of);
    if (c.act === 'show-pages') { void this.showPages(c, key, line.embed.target); return; }
    const page = this.spots.pageOf(key, line.embed.target);
    if (c.act === 'open') { this.s.openInVault(atPage(line.embed.target, page), true, this.s.noteFiles.fileOf(c.id)); return; }
    const next = withPdfLine(at.text, at.how, c.file, c.nth, c.act === 'show-card' ? cardEmbed : (e) => ({ ...e, target: atPage(e.target, page) }));
    if (next !== null) at.write(next);
  }

  /** Show pages: the PDF is opened for its page's shape first, and only then is the line written. */
  private async showPages(c: PdfLineCommand, key: string, target: string): Promise<void> {
    if (this.opening.has(key)) return;
    this.opening.add(key);
    const map = this.s.shell.file()?.path;
    const slow = window.setTimeout(() => this.s.shell.platform.notice('Forma: opening the PDF…'), 800);
    const got = await this.spots.shape(target, this.spots.pageOf(key, target), () => this.fileOf(c.id, target));
    window.clearTimeout(slow);
    this.opening.delete(key);
    if (!got || this.s.shell.file()?.path !== map) return; // (another file is shown by now)
    if ('trouble' in got) { this.s.shell.platform.notice(`Forma: ${troubleText(got.trouble)}`); return; }
    const at = this.textOf(c); // (read again: it may have been typed in while the PDF was opened)
    if (!at) return;
    const size = pageBox(got.size, Math.max(MIN_PAGE_WIDTH, Math.min(PAGE_WIDTH, at.room)));
    const next = withPdfLine(at.text, at.how, c.file, c.nth, (e) => (showsPage(e) ? e : { ...e, width: size.w, height: size.h }));
    if (next !== null) at.write(next);
  }

  /** Another file, or the screen goes: everything is given up. */
  reset(): void {
    window.clearTimeout(this.timer);
    this.picked.clear();
    this.any = false;
    this.opening.clear();
    this.made?.reset();
  }
}
