// The pages of the PDFs on the space (docs/design/read-pdf.md, steps R2 and R4): each page shown has one spot here, which
// asks the plugin's PdfPages for the picture, puts it on the page as it comes and knows which page this device left it at.
// Only pictures are on the space: PdfPages opens and closes the PDFs. A PDF out of sight asks for nothing, and a sharper
// picture is asked for once the view is still. A PDF read full screen (ui/pdfview.ts) has a place of its own here (book).
// The free files (files.ts) keep one of these for their pages, drawn here (draw); the pages in note boxes and Nodes are
// HTML, which screen/pdfnotes.ts finds and hands over as faces (attach), with one of these of its own.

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

/** What a spot's page is drawn on: the SVG of a free page, or the box in a note's or a Node's text. */
export interface PageFace {
  /** Is a picture on it? */
  has(): boolean;
  /** Puts the picture at [url] on it; null takes it off. */
  picture(url: string | null): void;
  /** Words where the picture would be: the file's name, or why a page cannot be shown. */
  words(text: string): void;
  /** Where it is: [pages] is null while that is not known. */
  count(page: number, pages: number | null): void;
}

/** The vault file a spot's page is of, null when there is none ([stamp] changes when the file does). */
export type PdfFile = () => { path: string; stamp: string; bytes: number } | null;

/** Whether a spot is in sight, and how many screen pixels wide its page is. */
export type PdfSight = () => { seen: boolean; wide: number };

/** A page is drawn sharp when it takes more screen pixels than this (the plain picture is 800 wide). */
const SHARP_FROM = 1000;
/** The view counts as still after this long without a move (ms). */
const STILL = 200;

/** A face on a spot: [url] is the picture asked to be shown last (an older one that decodes late is not put over it). */
interface Face { on: PageFace; name: string; url: string | null }
interface Spot {
  id: string;
  target: string;
  place: PdfPlace;
  find: PdfFile;
  sight: PdfSight;
  faces: Face[];
  pages: number | null;
  /** Why the whole PDF is a card instead (not 'page': one page that cannot be shown says so where it would be). */
  trouble: PdfTrouble | null;
  sharp: boolean;
  /** The page asked for last. */
  asked: number | null;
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

  private spot(id: string, target: string, sight: PdfSight, find: PdfFile = () => this.s.file(this.spots.get(id)?.target ?? target)): Spot | null {
    const service = this.s.service;
    if (!service) return null;
    let spot = this.spots.get(id);
    if (spot && fileOfTarget(spot.target) !== fileOfTarget(target)) { this.drop(id); spot = undefined; }
    if (!spot) {
      const made: Spot = { id, target, find, sight, faces: [], pages: null, trouble: null, sharp: false, asked: null, place: service.pages.place(() => this.refresh(made)) };
      this.spots.set(id, spot = made);
    }
    spot.target = target;
    spot.find = find;
    spot.sight = sight;
    spot.sharp = sight().wide > SHARP_FROM;
    return spot;
  }

  /** A free page's sight: its box on the map. */
  private onMap(box: Rect): PdfSight {
    return () => {
      const view = this.s.visible();
      return { seen: !view || meets(drawRange(view), box), wide: box.w * this.s.density() };
    };
  }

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
  book(id: string, target: string, told: () => void, gone: () => void, find: PdfFile = () => this.s.file(target)): ReadBook | null {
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
        const file = find();
        const shown = place.want(file && { ...file, page, sharp: true, front: true });
        if (!file) return { ...shown, page, pages, trouble: 'unread' };
        if (shown.pages !== null) { pages = shown.pages; page = shown.page; }
        if (!counted && pages !== null) { counted = true; service.read(file.path, page, pages); }
        return { ...shown, page, pages };
      },
      turn: (n) => {
        const file = find();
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
    const file = spot.find();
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
    const spot = this.spot(id, target, this.onMap(box));
    if (spot) {
      const on: PageFace = {
        has: () => image.hasAttribute('href'),
        picture: (url) => { if (url) image.setAttribute('href', url); else image.removeAttribute('href'); },
        words: (text) => { words.textContent = text; },
        count: (page, pages) => {
          const t = pages === null ? '' : `${page} / ${pages}`;
          label.style.display = t && !picked ? '' : 'none';
          labelText.textContent = t;
          const w = t.length * 6 + 12;
          labelBack.setAttribute('x', `${-6 - w}`);
          labelBack.setAttribute('width', `${w}`);
        },
      };
      spot.faces = [{ on, name, url: null }];
      this.refresh(spot);
    }
    return face;
  }

  /**
   * The page [id] of the PDF written as [target] shows on [faces] (the same page may be on the map and on a phone's note
   * page at once). [find] is its file as seen from the text it is written in.
   */
  attach(id: string, target: string, find: PdfFile, sight: PdfSight, faces: readonly { on: PageFace; name: string }[]): void {
    const spot = this.spot(id, target, sight, find);
    if (!spot) return;
    spot.faces = faces.map((f) => spot.faces.find((x) => x.on === f.on) ?? { on: f.on, name: f.name, url: null });
    this.refresh(spot);
  }

  /** Node [id] is drawn as the card of a PDF that could not be shown: it is asked for again now and then. */
  retry(id: string, target: string, box: Rect): void {
    const spot = this.spot(id, target, this.onMap(box));
    if (!spot) return;
    spot.faces = [];
    this.refresh(spot);
  }

  /** Says what [spot] shows now and puts what there is on its faces. */
  private refresh(spot: Spot): void {
    if (this.spots.get(spot.id) !== spot) return;
    const file = spot.find();
    const ask: PdfAsk | null = file && spot.sight().seen ? { ...file, page: this.pageOf(spot.id, spot.target), sharp: spot.sharp } : null;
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
    for (const face of spot.faces) this.paint(spot, face, shown);
    if (news) this.s.changed();
  }

  private paint(spot: Spot, face: Face, shown: PdfShown): void {
    // (The whole PDF cannot be shown: a free one is drawn again as its card; a page in a text says why, at its size.)
    const why = spot.trouble ?? (shown.trouble === 'page' ? 'page' : null);
    const url = shown.picture?.url ?? null;
    if (why) {
      face.on.picture(null);
      face.on.words(troubleText(why));
      face.url = null;
    } else if (url && url !== face.url) {
      // A picture that is there is swapped for the next one only once that one can be drawn, so nothing flashes.
      const first = !face.on.has();
      face.url = url;
      const put = (): void => {
        if (!spot.faces.includes(face) || face.url !== url) return;
        face.on.picture(url);
        face.on.words('');
      };
      if (first) put();
      else {
        void decoded(url).then(put);
      }
    }
    // (Turned on from a page that cannot be shown: its sentence goes while the next one is drawn.)
    if (!why && !face.on.has() && !url) face.on.words(face.name);
    face.on.count(shown.page, spot.trouble ? null : shown.pages);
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
        spot.sharp = spot.sight().wide > SHARP_FROM;
        this.refresh(spot);
      }
    });
  }

  /** The shape of the page [target] starts at, or why it cannot be had: for Show pages, before anything is written.
   *  Null when the screen went meanwhile. */
  shape(target: string, page: number, find: PdfFile = () => this.s.file(target)): Promise<{ size: Size } | { trouble: PdfTrouble } | null> {
    const service = this.s.service, file = find();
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
