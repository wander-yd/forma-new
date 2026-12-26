// The pages of the PDFs on the space (docs/design/read-pdf.md, step R2), for the free files (files.ts): each Node that
// shows a page has one spot here, which asks the plugin's PdfPages for the picture, puts it on the page as it comes and
// knows which page this device left it at. Only pictures are on the space: PdfPages opens and closes the PDFs. A PDF out
// of sight asks for nothing, and a sharper picture is asked for once the view is still. A PDF read full screen
// (ui/pdfview.ts) has a place of its own here (book).

import { decoded } from '../../attach/draw';
import { fileOfTarget, startPage } from '../../attach/pdfline';
import { type PdfAsk, type PdfPlace, type PdfShown, type PdfTrouble, troubleText } from '../../attach/pdfpages';
import type { PdfService } from '../../attach/pdfreads';
import type { Size } from '../../attach/imagesize';
import type { Rect } from '../../attach/resize';
import type { ReadBook } from '../../ui/pdfview';
import { drawRange, meets } from '../cull';

const SVG = 'http://www.w3.org/2000/svg';

export interface PdfSurface {
  /** The plugin's; null where there is no PDF.js (the web version): every PDF is a card. */
  readonly service: PdfService | null;
  /** The vault file [target] means, null when there is none. [stamp] changes when the file does. */
  file(target: string): { path: string; stamp: string; bytes: number } | null;
  /** Where this device left each PDF (attach/pdfmemory.ts). */
  readonly memory: { get(map: string, id: string): number | null; set(map: string, id: string, page: number): void };
  /** The path of the space shown. */
  mapPath(): string;
  /** The part of the map on screen (map units), null while the view has no size. */
  visible(): Rect | null;
  /** Screen pixels for one map unit, the screen's own density included. */
  density(): number;
  /** Draws the map again in a moment (a PDF became a card, or a page again). */
  redraw(): void;
  /** Something a spot shows changed (the bar under a page is brought up to date). */
  changed(): void;
  /** Runs [f] in [ms]; returns the way to call it off. */
  later(ms: number, f: () => void): () => void;
}

/** A page is drawn sharp when it takes more screen pixels than this (the plain picture is 800 wide). */
const SHARP_FROM = 1000;
/** The view counts as still after this long without a move (ms). */
const STILL = 200;

interface Face { image: SVGImageElement; name: SVGTextElement; label: SVGSVGElement; labelBack: SVGRectElement; labelText: SVGTextElement; labelled: boolean; file: string }
interface Spot {
  id: string;
  target: string;
  place: PdfPlace;
  box: Rect;
  face: Face | null;
  pages: number | null;
  /** Why the whole PDF is a card instead (not 'page': one page that cannot be shown says so where it would be). */
  trouble: PdfTrouble | null;
  sharp: boolean;
  /** The page asked for last. */
  asked: number | null;
  /** The picture asked to be shown last (an older one that decodes late is not put over it). */
  url: string | null;
}

export class PdfSpots {
  private readonly spots = new Map<string, Spot>();
  private still: (() => void) | null = null;
  /** Show pages is waiting for these PDFs' first page. */
  private readonly waiting = new Set<() => void>();
  /** What ends each PDF open full screen. */
  private readonly books = new Set<() => void>();

  constructor(private readonly s: PdfSurface) {}

  get supported(): boolean { return this.s.service !== null; }

  /** Is one open full screen? */
  get reading(): boolean { return this.books.size > 0; }

  private spot(id: string, target: string, box: Rect): Spot | null {
    const service = this.s.service;
    if (!service) return null;
    let spot = this.spots.get(id);
    if (spot && fileOfTarget(spot.target) !== fileOfTarget(target)) { this.drop(id); spot = undefined; }
    if (!spot) {
      const made: Spot = { id, target, box, face: null, pages: null, trouble: null, sharp: false, asked: null, url: null, place: service.pages.place(() => this.refresh(made)) };
      this.spots.set(id, spot = made);
    }
    spot.target = target;
    spot.box = box;
    spot.sharp = this.sharpFor(box);
    return spot;
  }

  private sharpFor(box: Rect): boolean { return box.w * this.s.density() > SHARP_FROM; }

  private drop(id: string): void {
    this.spots.get(id)?.place.close();
    this.spots.delete(id);
  }

  /** Only the Nodes [ids] still show pages: the spots of the others are given up. */
  keep(ids: ReadonlySet<string>): void {
    for (const id of [...this.spots.keys()]) if (!ids.has(id)) this.drop(id);
  }

  /** Why Node [id]'s PDF cannot be shown at all (it is then drawn as a card that says so), or null. */
  troubleOf(id: string): PdfTrouble | null { return this.spots.get(id)?.trouble ?? null; }

  /** How many pages Node [id]'s PDF has, null until it was opened. */
  pagesOf(id: string): number | null { return this.spots.get(id)?.pages ?? null; }

  /** The page Node [id] (its link [target]) is at on this device. */
  pageOf(id: string, target: string): number {
    const n = this.s.memory.get(this.s.mapPath(), id) ?? startPage(target);
    return Math.min(n, this.spots.get(id)?.pages ?? n);
  }

  /**
   * Node [id]'s PDF to be read full screen, from the page it is at: a place of its own, drawn sharp and first. Opening it
   * and turning it is reading it (section 6), and the page it is left at is the page the Node is at. [told] runs when
   * there is something new, [gone] when the space goes. Null where there is no PDF.js.
   */
  book(id: string, target: string, told: () => void, gone: () => void): ReadBook | null {
    const service = this.s.service;
    if (!service) return null;
    const place = service.pages.place(told);
    let page = this.pageOf(id, target), pages: number | null = null, counted = false;
    const close = (): void => {
      if (!this.books.delete(end)) return;
      place.close();
      this.s.changed();
    };
    const end = (): void => { close(); gone(); };
    this.books.add(end);
    this.s.changed();
    return {
      now: () => {
        const file = this.s.file(target);
        const shown = place.want(file && { ...file, page, sharp: true, front: true });
        if (!file) return { ...shown, page, pages, trouble: 'unread' };
        if (shown.pages !== null) { pages = shown.pages; page = shown.page; }
        if (!counted && pages !== null) { counted = true; service.read(file.path, page, pages); }
        return { ...shown, page, pages };
      },
      turn: (n) => {
        const file = this.s.file(target);
        if (!file || pages === null || !Number.isFinite(n)) return false;
        const to = Math.min(pages, Math.max(1, Math.round(n)));
        if (to === page) return false;
        page = to;
        this.s.memory.set(this.s.mapPath(), id, page);
        service.read(file.path, page, pages);
        const spot = this.spots.get(id);
        if (spot) this.refresh(spot);
        return true;
      },
      close,
    };
  }

  /** Turns Node [id] to page [n]; not a change to the file. Whether it moved. */
  turn(id: string, n: number): boolean {
    const spot = this.spots.get(id);
    if (!spot?.pages || !Number.isFinite(n)) return false;
    const page = Math.min(spot.pages, Math.max(1, Math.round(n)));
    if (page === this.pageOf(id, spot.target)) return false;
    this.s.memory.set(this.s.mapPath(), id, page);
    const file = this.s.file(spot.target);
    if (file) this.s.service!.read(file.path, page, spot.pages);
    this.refresh(spot);
    this.s.changed();
    return true;
  }

  /**
   * The page of Node [id] as an element for the map, at [box]: white, with the picture (or the file's name until there is
   * one) and, unless [picked] is the only thing selected, "3 / 12" at its bottom right. It is a nested <svg> placed like a
   * picture, so a resize drag only moves its box.
   */
  draw(doc: Document, id: string, target: string, name: string, box: Rect, picked: boolean): SVGSVGElement {
    const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] => {
      const e = doc.createElementNS(SVG, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      return e;
    };
    const whole = { width: '100%', height: '100%' };
    const face = el('svg', { overflow: 'hidden', 'data-pdf': target });
    face.appendChild(el('rect', { ...whole, fill: '#ffffff' })); // (white in every theme: the page's own colour)
    const words = el('text', { x: '8', y: '18', 'font-size': '12', 'font-family': 'sans-serif', fill: '#6b6b6b' });
    words.textContent = name;
    const image = el('image', { ...whole, preserveAspectRatio: 'xMidYMid meet', draggable: 'false' });
    face.append(words, image);
    face.appendChild(el('rect', { ...whole, fill: 'none', stroke: '#c4c4c4', 'stroke-width': '1', 'vector-effect': 'non-scaling-stroke' }));
    const label = el('svg', { x: '100%', y: '100%', overflow: 'visible' });
    const labelBack = el('rect', { y: '-22', height: '17', rx: '8', fill: 'rgba(0,0,0,0.55)' });
    const labelText = el('text', { x: '-12', y: '-10', 'text-anchor': 'end', 'font-size': '11', 'font-family': 'sans-serif', fill: '#ffffff' });
    label.append(labelBack, labelText);
    face.appendChild(label);
    const spot = this.spot(id, target, box);
    if (spot) {
      spot.face = { image, name: words, label, labelBack, labelText, labelled: !picked, file: name };
      spot.url = null;
      this.refresh(spot);
    }
    return face;
  }

  /** Node [id] is drawn as the card of a PDF that could not be shown: it is asked for again now and then. */
  retry(id: string, target: string, box: Rect): void {
    const spot = this.spot(id, target, box);
    if (!spot) return;
    spot.face = null;
    this.refresh(spot);
  }

  /** Says what [spot] shows now and puts what there is on its elements. */
  private refresh(spot: Spot): void {
    if (this.spots.get(spot.id) !== spot) return;
    const file = this.s.file(spot.target);
    const view = this.s.visible();
    const seen = !view || meets(drawRange(view), spot.box);
    const ask: PdfAsk | null = file && seen ? { ...file, page: this.pageOf(spot.id, spot.target), sharp: spot.sharp } : null;
    const shown = spot.place.want(ask);
    if (!ask) return;
    spot.asked = ask.page;
    const pages = shown.pages ?? spot.pages, trouble = shown.trouble === 'page' ? null : shown.trouble;
    const news = pages !== spot.pages;
    spot.pages = pages;
    if (trouble !== spot.trouble) {
      spot.trouble = trouble;
      this.s.redraw();
    }
    if (spot.face) this.paint(spot, spot.face, shown);
    if (news) this.s.changed();
  }

  private paint(spot: Spot, face: Face, shown: PdfShown): void {
    const url = shown.picture?.url ?? null;
    if (shown.trouble === 'page') {
      face.image.removeAttribute('href');
      face.name.textContent = troubleText('page');
      spot.url = null;
    } else if (url && url !== spot.url) {
      // A picture that is there is swapped for the next one only once that one can be drawn, so nothing flashes.
      const first = !face.image.hasAttribute('href');
      spot.url = url;
      const put = (): void => {
        if (spot.face !== face || spot.url !== url) return;
        face.image.setAttribute('href', url);
        face.name.textContent = '';
      };
      if (first) put();
      else {
        void decoded(url).then(put);
      }
    }
    // (Turned on from a page that cannot be shown: its sentence goes while the next one is drawn.)
    if (shown.trouble !== 'page' && !face.image.hasAttribute('href') && !url) face.name.textContent = face.file;
    const words = shown.pages === null ? '' : `${shown.page} / ${shown.pages}`;
    face.label.style.display = words && face.labelled ? '' : 'none';
    face.labelText.textContent = words;
    const w = words.length * 6 + 12;
    face.labelBack.setAttribute('x', `${-6 - w}`);
    face.labelBack.setAttribute('width', `${w}`);
  }

  /** The page Node [id] is at was turned by another tab of the space: what is shown here follows. */
  catchUp(id: string): void {
    const spot = this.spots.get(id);
    if (spot?.asked != null && spot.asked !== this.pageOf(id, spot.target)) this.refresh(spot);
  }

  /** The view moved: once it is still, what is in sight is asked for, sharp where it is zoomed in on. */
  moved(): void {
    this.still?.();
    this.still = this.spots.size === 0 ? null : this.s.later(STILL, () => {
      this.still = null;
      for (const spot of this.spots.values()) {
        spot.sharp = this.sharpFor(spot.box);
        this.refresh(spot);
      }
    });
  }

  /** The shape of the page [target] starts at, or why it cannot be had: for Show pages, before anything is written.
   *  Null when the screen went meanwhile. */
  shape(target: string, page: number): Promise<{ size: Size } | { trouble: PdfTrouble } | null> {
    const service = this.s.service, file = this.s.file(target);
    if (!service || !file) return Promise.resolve({ trouble: service ? 'unread' : 'noreader' });
    return new Promise((done) => {
      const place = service.pages.place(() => ask());
      const end = (got: Parameters<typeof done>[0]): void => { if (this.waiting.delete(cancel)) { place.close(); done(got); } };
      const cancel = (): void => end(null);
      const ask = (): void => {
        if (!this.waiting.has(cancel)) return;
        const shown = place.want({ ...file, page });
        if (shown.trouble && shown.trouble !== 'page') end({ trouble: shown.trouble });
        // (A page that cannot be drawn may still have said its size; without one, a sheet of paper's.)
        else if (shown.picture?.page === shown.page || shown.trouble === 'page') end({ size: shown.size ?? { w: 595, h: 842 } });
      };
      this.waiting.add(cancel);
      ask();
    });
  }

  /** Another file, or the screen goes: everything is given up. */
  reset(): void {
    for (const end of [...this.books]) end();
    this.still?.();
    this.still = null;
    for (const cancel of [...this.waiting]) cancel();
    this.keep(new Set());
  }
}
