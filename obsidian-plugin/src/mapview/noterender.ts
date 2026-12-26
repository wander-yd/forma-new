// Notes on the canvas drawn with their formatting (headings, tables, bold, lists): the HTML of note/html.ts inside an
// SVG <foreignObject>, measured by the browser itself so the box fits what is drawn. Design 2026-12-11, step 2.
//
// What it draws is a text, not a topic ([Drawing]): the text, the file it is in (whose links and attachments it has), the
// width, and whether it is a note or a Node's title (note/titlehtml.ts). A Node's title comes here when it has something
// to draw (bold, a link, a to-do's box, a picture, a video); how tall it may be is the box it is given ([show]).
//
// Speed (200 notes open and drag smoothly; smoke/map.mjs "notes: speed"):
// - sizes are kept per (text, width): a note is measured once, not on every redraw;
// - notes not yet measured are measured together, in one browser layout (prewarm), and the elements built to
//   measure them are the ones then drawn;
// - each note's drawing is kept and reused while its text and width stay the same;
// - a note off screen is hidden (display: none), and its HTML is only built when it first comes into view
//   (tldraw culls the same way; building and dropping DOM at the screen edge is what makes Obsidian Canvas stutter).
//
// Safari: HTML with its own layer (position, transform, opacity) is drawn in the wrong place inside a foreignObject
// (WebKit bug 23113), so none is used inside; the canvas's own zoom is an SVG transform on the outside.

import type { Box, MeasureNote, TitlePicture } from '../layout';
import { NOTE, textLeft } from '../layout';
import { noteTree, pictureKey } from '../note/html';
import { toDom } from '../note/htree';
import { TITLE_PICTURE, titleKey, noteTitleTree, titleTree } from '../note/titlehtml';
import type { Check } from '../note/titletext';
import { cardOnError, fillVideos, putAt } from '../attach/draw';
import { cropFromData } from '../attach/crop';
import type { Pictures, PicturesOf } from '../attach/shown';
import { ensureNoteStyles } from '../note/css';
import { sizedPicturesWidth, sizedTablesWidth } from '../note/tablesize';
import { blockStarts } from '../note/linemarks';
import { sameSize, type KeptSizes } from '../store/devicesizes';
import type { KeptLook } from '../space/keptpanels';
import { font } from '../space/font';
import type { TitleAsk, TitleSize } from '../space/measure';
import { DEFAULT_WRAP } from '../wrap';

const SVG = 'http://www.w3.org/2000/svg';

/** How many measurements the debug log keeps. */
const MAX_LOG = 400;

/** One measurement: when, why, which note (its first line), the size, and (if another measurement of it differs) that one. */
export interface MeasureLog { t: number; reason: string; note: string; w: number; h: number; other?: Size; otherIs?: string }
export interface NoteCheck { id: string; note: string; kept: Size | null; fresh: Size; drawn: Size | null }

/** A built note's size as a box (padding added), measured in the hidden box. */
function sizeOf(note: HTMLElement, customWidth: number | undefined): Size {
  const r = note.getBoundingClientRect();
  // A width set by hand holds, unless a table with column widths or a picture with a size is wider than it (the box grows to hold it).
  const w = customWidth !== undefined
    ? Math.max(customWidth, NOTE.minW, sizedTablesWidth(note) + 2 * NOTE.padX, sizedPicturesWidth(note) + 2 * NOTE.padX)
    : Math.max(NOTE.minW, Math.ceil(r.width) + 2 * NOTE.padX);
  return { w, h: Math.ceil(r.height) + 2 * NOTE.padY };
}

/** Is the plugin's styles.css applied in [host]'s page now? (Debug report only: notes no longer depend on it.) */
export function styleSheetApplied(host: HTMLElement): boolean {
  const probe = host.ownerDocument.createElement('div');
  probe.className = 'forma-capture-buttons';
  host.appendChild(probe);
  const ok = (host.ownerDocument.defaultView ?? window).getComputedStyle(probe).display === 'flex';
  probe.remove();
  return ok;
}

/** Where a block of a note is drawn: its source line, its top (px below the text's top), its first line's height and its whole height. */
/** [full]: the height of the whole block; [lines]: how many lines of words it is, 1 for a block that is or has something else (a picture, a table). */
export interface LineSpan { line: number; y: number; h: number; full: number; lines: number }

/** What of a note is not lines of words: a cut in the middle of one would show. */
const NOT_WORDS = 'img, svg, video, table, pre, [data-embed]';

/** Past this many kept sizes, start again (a long session of typing makes many). */
const MAX_SIZES = 4000;

/** How far past the screen's edge notes still count as on screen, as a part of the screen's size. */
export const CULL_MARGIN = 0.5;

type Size = { w: number; h: number };

/**
 * A text to draw (docs/design/embedded-markdown.md section 8). It may come from anywhere: a note box, a Node's title, or
 * another file, whose text can change outside the map, or arrive after its box (it is asked for again then).
 */
export interface Drawing {
  text: string;
  /** The file the text is in: its attachments are found from there. Absent: the open file. */
  from?: string;
  /** The box's width when it is set; absent: as wide as the text needs. */
  customWidth?: number;
  /** A Node's title, and how it looks (its level, its to-do's box); absent: a note. */
  title?: { depth: number; check?: Check; asNote?: true };
}

/** What is drawn in box [b]: its title when the notes draw it, else its note. */
function drawingOf(b: Box): Drawing {
  if (b.rich) return { text: b.title, customWidth: b.rich.width, title: { depth: b.depth, check: b.rich.check, asNote: b.rich.asNote }, ...(b.rich.from !== undefined ? { from: b.rich.from } : {}) };
  return { text: b.noteText ?? '', customWidth: b.customWidth, ...(b.doc ? { from: b.doc.file } : {}) };
}

/** What a picture learns about its file: called when a picture that has no stored size has loaded. [from]: the file its text is in (Drawing.from). */
export type LearnSize = (target: string, size: { w: number; h: number }, from?: string) => void;

/**
 * A note's HTML, ready to measure or draw. Without a custom width it is as wide as its text (up to 300 px).
 * Pictures with a stored size load only once the note is on screen (their address waits in data-src, set by
 * [activate]); the others load at once, to learn their size.
 */
function buildNote(doc: Document, d: Drawing, pics?: Pictures, learn?: LearnSize, pages?: boolean): HTMLElement {
  if (d.title) return buildTitle(doc, d, d.title, pics, learn, pages);
  const note = toDom(noteTree(d.text, pics, pages), doc) as HTMLElement;
  waitPictures(note, d, pics, learn);
  return styleNote(note, d.customWidth);
}

/** What decides a drawn note's size: set on the elements. [customWidth] absent: as wide as its text. */
function styleNote(note: HTMLElement, customWidth: number | undefined): HTMLElement {
  // What decides a note's size is set here as well as in css.ts: while a theme or snippet change reloads the
  // stylesheets, notes measured with no styles came out as wide as the page (about 1200 px).
  Object.assign(note.style, { display: 'flow-root', boxSizing: 'border-box', margin: '0', padding: '0', fontFamily: 'sans-serif',
    fontSize: `${NOTE.size}px`, lineHeight: `${NOTE.lineH}`, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' });
  // Pictures on lines next to each other sit in a row while there is room (css.ts); set here too, as above.
  for (const c of Array.from(note.children) as HTMLElement[]) {
    if (!c.classList.contains('fn-pic')) continue;
    const sized = c.classList.contains('fn-sized'); // a size in the line holds: the note's box grows to it
    Object.assign(c.style, { display: 'inline-block', verticalAlign: 'top', maxWidth: sized ? 'none' : '100%', margin: '0 6px 0 0' });
    if (sized) for (const i of Array.from(c.querySelectorAll<HTMLElement>('.fn-img, .fn-crop, .fn-missing'))) i.style.maxWidth = 'none';
  }
  if (customWidth === undefined) {
    note.classList.add('fn-natural');
    note.style.display = 'inline-block';
    note.style.verticalAlign = 'top';
    for (const c of Array.from(note.children) as HTMLElement[]) {
      if (c.classList.contains('fn-tw')) { if (!c.classList.contains('fn-sized')) c.style.maxWidth = '600px'; }
      else if (/\bfn-(p|h|li|code)\b/.test(c.className) || (c.classList.contains('fn-pic') && !c.classList.contains('fn-sized'))) c.style.maxWidth = '300px';
    }
  }
  return note;
}

/** The space between a picture or a file card of a title and the row over or under it (px). */
const ROW_GAP = 4;

/** The width the words of title [d] wrap at. */
const titleRoom = (d: Drawing, padX: number): number => (d.customWidth !== undefined ? Math.max(1, d.customWidth - 2 * padX) : DEFAULT_WRAP);

/** A Node made from a note, drawn as its note box was (note/model.ts drawnAsNote), in the type of its level. */
function buildNoteTitle(doc: Document, d: Drawing, look: NonNullable<Drawing['title']>, pics?: Pictures, learn?: LearnSize, pages?: boolean): HTMLElement {
  const f = font(look.depth), room = titleRoom(d, f.padX);
  const el = styleNote(toDom(noteTitleTree(d.text, pics, pages), doc) as HTMLElement, d.customWidth);
  waitPictures(el, d, pics, learn);
  Object.assign(el.style, { fontSize: `${f.size}px`, fontWeight: `${f.weight}`, lineHeight: '1.3' }); // (as the editor: css.ts)
  if (d.customWidth !== undefined) el.style.width = `${room}px`;
  else el.style.maxWidth = 'none'; // (its lines and pictures hold the widths, as in the note box)
  return el;
}

/** A Node's title as HTML (note/titlehtml.ts), in the size, weight and line height of its level, as its plain words have. */
function buildTitle(doc: Document, d: Drawing, look: NonNullable<Drawing['title']>, pics?: Pictures, learn?: LearnSize, pages?: boolean): HTMLElement {
  if (look.asNote) return buildNoteTitle(doc, d, look, pics, learn, pages);
  const f = font(look.depth), room = titleRoom(d, f.padX);
  const el = toDom(titleTree(d.text, look.check, room, pics, pages), doc) as HTMLElement;
  waitPictures(el, d, pics, learn);
  if (look.depth === 0) el.classList.add('fn-root'); // (light words on the central Node's dark box)
  // Set here as well as in css.ts, as for a note; as one text each, since a map just opened may build thousands.
  el.style.cssText = `box-sizing:border-box;margin:0;padding:0;font-family:sans-serif;font-size:${f.size}px;font-weight:${f.weight};line-height:1.3;`
    + 'white-space:pre-wrap;overflow-wrap:anywhere;vertical-align:top;'
    + (d.customWidth !== undefined ? `display:flow-root;width:${room}px` : `display:inline-block;max-width:${room}px`);
  let was: boolean | null = null;
  for (const c of Array.from(el.children) as HTMLElement[]) {
    const file = c.classList.contains('fn-pic') || c.classList.contains('fn-embed');
    c.style.cssText += `;display:block;max-width:100%;margin:${was !== null && (file || was) ? ROW_GAP : 0}px 0 0`;
    was = file;
  }
  // A Node made narrow by hand: its cards are as narrow, not cut off at the edge.
  if (d.customWidth !== undefined) for (const card of Array.from(el.querySelectorAll<HTMLElement>('.fn-card'))) card.style.minWidth = '0';
  return el;
}

/** The pictures and videos of [el] that know their size load once it is on screen ([activate]); the others at once, to learn it. */
function waitPictures(el: HTMLElement, d: Drawing, pics?: Pictures, learn?: LearnSize): void {
  fillVideos(el, pics, true);
  for (const img of Array.from(el.querySelectorAll('img.fn-img')) as HTMLImageElement[]) {
    cardOnError(img);
    if (img.dataset.natural === '1') {
      img.addEventListener('load', () => { if (img.naturalWidth > 0 && img.naturalHeight > 0) learn?.(img.dataset.embed ?? '', { w: img.naturalWidth, h: img.naturalHeight }, d.from); });
    } else {
      img.dataset.src = img.getAttribute('src') ?? '';
      img.removeAttribute('src');
    }
  }
}

/** Lets the pictures and videos of [note] that were waiting for the screen load. */
function activate(note: HTMLElement, pics?: Pictures): void {
  fillVideos(note, pics);
  for (const img of Array.from(note.querySelectorAll('img.fn-img[data-src]')) as HTMLImageElement[]) {
    img.setAttribute('src', img.dataset.src!);
    img.removeAttribute('data-src');
  }
}

/**
 * A note shown the same way on every device of a kind: its size must come out the same, or the kept sizes (kept on this
 * device, store/devicesizes.ts) are not for this look (a font, a theme, a snippet, a pixel ratio changed it).
 */
const SAMPLE = '# Title of a sample\nA line of **bold** and ==marked== words, long enough to wrap around the edge of the box.\n- one\n- two\n| a | b |\n|---|---|\n| 1 | 2 |';

/** What the kept sizes did (the speed report). */
export interface KeptStats { fingerprintMs: number; verified: number; wrong: number }

interface Shown {
  /** A number no other drawn note has had (drawKey). */
  n: number;
  key: string;
  fo: SVGForeignObjectElement;
  /** Its HTML is built (it has been on screen). */
  built: boolean;
  what: Drawing;
  box: { x: number; y: number; w: number; h: number };
}

export class NoteRenderer {
  private sizes = new Map<string, Size>();
  /** Whole measurements (drawn size, plain lines and anchor), per (text, width). */
  private measured = new Map<string, ReturnType<MeasureNote>>();
  /** Elements built while measuring, waiting to be drawn (taken by draw, dropped after each redraw). */
  private spare = new Map<string, HTMLElement>();
  private shown = new Map<string, Shown>();
  private lastShown = 0;
  /** Where the lines of a note are drawn, per (text, width): see lineSpans. */
  private spans = new Map<string, LineSpan[]>();
  private host: HTMLElement | null = null;
  private view: { x: number; y: number; w: number; h: number } | null = null;
  /** Called with a note's HTML each time it is built for drawing (the view marks links to notes that are gone). */
  onBuilt?: (note: HTMLElement) => void;
  /** Why notes are being measured now (set by the view before a redraw), for the debug report. */
  reason = 'redraw';
  /** The last measurements: when, why, which note, and the size. */
  readonly log: MeasureLog[] = [];
  private pics: PicturesOf | undefined;
  /** PDF lines show their pages (where there is PDF.js; screen/pdfnotes.ts draws them). Set before the first draw. */
  showPages = false;
  private learn: LearnSize | undefined;
  /** This file's sizes kept on the device (null: every size is measured), and whether this device is a phone (part of its look). */
  private kept: KeptSizes | null = null;
  private phone = false;
  /** After a style change (reset) nothing kept is trusted until another file is opened: the notes are measured again. */
  private keptOff = false;
  /** The device's look for kept sizes (pixel ratio, phone or desktop, how a sample note comes out), measured once. */
  private fp: string | null = null;
  /** Sizes taken from the device's record that no built note has been compared with yet. */
  private unverified = new Set<string>();
  /** Notes that came into view with a kept size: built and measured together, then drawn (flushVerify). */
  private pending: { s: Shown; note: HTMLElement }[] = [];
  /** Called when a kept size turned out wrong: the map is laid out again with the right one. */
  onWrong?: () => void;
  /** More of the device's look, from the other boxes whose sizes are kept (how a sample board comes out, G2). */
  lookMore?: () => string;
  readonly keptStats: KeptStats = { fingerprintMs: 0, verified: 0, wrong: 0 };
  /** The attachments of the file the text [d] is in. */
  private picsOf(d: Drawing): Pictures | undefined {
    return d.from === undefined ? this.pics : this.pics?.of(d.from);
  }

  /** What [d] is drawn from, as text: itself, its file, its width and its attachments (which are there, how big their files are). */
  private keyOf(d: Drawing): string {
    const { text, customWidth: w = '', title: t } = d, from = d.from === undefined ? '' : `${d.from}\0`;
    return t ? `${from}t${Math.min(t.depth, 2)}${t.asNote ? 'n' : ''}${t.check ?? ''}|${w}|${titleKey(text, this.picsOf(d))}|${text}`
      : `${from}${w}|${pictureKey(text, this.picsOf(d))}|${text}`;
  }

  private build(doc: Document, d: Drawing): HTMLElement {
    return buildNote(doc, d, this.picsOf(d), this.learn, this.showPages);
  }

  /** Uses [kept] (this file's sizes on the device) from now on; null: none. [phone]: this device is a phone. */
  useKept(kept: KeptSizes | null, phone: boolean): void {
    if (kept !== this.kept || phone !== this.phone) this.fp = null;
    this.kept = kept;
    this.phone = phone;
    this.keptOff = false;
    kept?.opened();
  }

  /**
   * This file's sizes kept on the device and the device's look, for the other boxes whose sizes are kept (boards and Sprint
   * boxes, G2: one look for the whole file); null when none are in use (none kept, or a style changed since the file opened).
   */
  keptLook(): KeptLook | null {
    return this.kept && !this.keptOff ? { sizes: this.kept, look: this.fingerprint() } : null;
  }

  /** The device's look: how a sample note comes out here, measured once (one layout of a small page). */
  private fingerprint(): string {
    if (this.fp !== null) return this.fp;
    const t = performance.now();
    const host = this.measureHost();
    const doc = host.ownerDocument;
    const els = [undefined, 200].map((w) => {
      const note = buildNote(doc, { text: SAMPLE, customWidth: w });
      if (w !== undefined) note.style.width = `${this.innerWidth(w)}px`;
      const row = doc.createElement('div');
      row.appendChild(note);
      host.appendChild(row);
      return { w, note, row };
    });
    const sizes = els.map(({ w, note }) => sizeOf(note, w));
    for (const { row } of els) row.remove();
    const ratio = (doc.defaultView ?? window).devicePixelRatio;
    this.fp = `${ratio}|${this.phone ? 'p' : 'd'}|${sizes.map((z) => `${z.w}x${z.h}`).join('|')}|${this.lookMore?.() ?? ''}`;
    this.keptStats.fingerprintMs = performance.now() - t;
    return this.fp;
  }

  /** The vault's pictures, and what to call when a picture with no stored size has loaded and its size is known. */
  setPictures(pics: PicturesOf, learn: LearnSize): void {
    this.pics = pics;
    this.learn = learn;
  }

  /**
   * [plain]: the note measured as plain text, which places it (Box.anchor) and sizes its editor. [doc]: the view's
   * document (a map in a popout window is measured and drawn in that window).
   */
  constructor(private plain: MeasureNote, private doc: () => Document = () => activeDocument) {}

  /** Measures a note as drawn: the size of its HTML, the plain lines, and the plain size as its anchor. */
  readonly measure: MeasureNote = (text, customWidth, id, doc) => {
    const what: Drawing = { text, customWidth, from: doc?.file }, k = this.keyOf(what);
    let m = this.measured.get(k);
    if (!m) {
      const p = this.plain(text, customWidth, id);
      const s = this.sizeKept(what);
      m = { w: s.w, h: s.h, lines: p.lines, anchor: { w: p.w, h: p.h } };
      if (this.measured.size >= MAX_SIZES) this.measured.clear();
      this.measured.set(k, m);
    }
    return { ...m, lines: [...m.lines] };
  };

  /** A hidden place in the page to measure notes in (wide, so a note is as wide as its own text says). */
  private measureHost(): HTMLElement {
    const doc = this.doc();
    ensureNoteStyles(doc);
    if (this.host?.isConnected && this.host.ownerDocument === doc) return this.host;
    this.host?.remove();
    this.spare.clear(); // built for the other window
    const h = doc.createElement('div');
    h.className = 'fn-measure';
    Object.assign(h.style, { position: 'absolute', left: '0', top: '0', width: '4000px', height: '0', overflow: 'hidden', visibility: 'hidden', pointerEvents: 'none' });
    doc.body.appendChild(h);
    this.host = h;
    return h;
  }

  /** Measures notes [items] that have no size yet, all in one layout of the page. */
  prewarm(items: Drawing[]): void {
    const missing = new Map<string, Drawing>();
    for (const it of items) {
      const k = this.keyOf(it);
      if (!this.sizes.has(k)) missing.set(k, it);
    }
    if (missing.size === 0) return;
    if (this.sizes.size + missing.size > MAX_SIZES) { this.sizes.clear(); this.unverified.clear(); }
    // The device's look is taken before anything is built for measuring (it is a layout of its own).
    const fp = this.kept ? this.fingerprint() : '';
    const todo = new Map<string, Drawing>();
    for (const [k, it] of missing) {
      // A size kept on this device is used as it is; a built note is compared with it when the note is drawn (flushVerify).
      const kept = this.keptOff ? undefined : this.kept?.get(fp, k);
      if (kept) {
        this.sizes.set(k, kept);
        this.unverified.add(k);
      } else todo.set(k, it);
    }
    if (todo.size === 0) return;
    const host = this.measureHost();
    const els = [...todo].map(([k, it]) => {
      const note = this.build(host.ownerDocument, it);
      if (it.customWidth !== undefined) note.style.width = `${this.innerWidth(it.customWidth)}px`;
      const row = host.ownerDocument.createElement('div');
      row.appendChild(note);
      host.appendChild(row);
      return { k, it, note, row };
    });
    // Every write above, then every read: the page is laid out once.
    for (const { k, it, note } of els) {
      const s = sizeOf(note, it.customWidth);
      this.sizes.set(k, s);
      this.unverified.delete(k);
      this.kept?.put(fp, k, s);
      this.record(this.reason, it.text, s);
    }
    for (const { k, note, row } of els) {
      row.remove();
      note.remove();
      if (!this.spare.has(k)) this.spare.set(k, note);
    }
  }

  /**
   * Debug log: [text]'s note was measured at [size] because [reason]. [other]: a different size the same note had a
   * moment ago (the drawn note's, when the editor says otherwise), or, left out, the size of its last measurement
   * here when that differs (a size that jumps is what the report is for).
   */
  record(reason: string, text: string, size: Size, other?: Size): void {
    const note = text.split('\n')[0].slice(0, 40);
    const entry: MeasureLog = { t: Date.now(), reason, note, w: size.w, h: size.h };
    const prev = this.log[this.log.length - 1];
    if (prev && prev.reason === reason && prev.note === note && prev.w === size.w && prev.h === size.h && !other === !prev.other) return; // typing repeats itself: keep the log for what is new
    if (other) { entry.other = other; entry.otherIs = 'drawn'; }
    else {
      const last = [...this.log].reverse().find((l) => l.note === note);
      if (last && (Math.abs(last.w - size.w) > 1 || Math.abs(last.h - size.h) > 1)) { entry.other = { w: last.w, h: last.h }; entry.otherIs = 'same first line, before'; }
    }
    this.log.push(entry);
    if (this.log.length > MAX_LOG) this.log.splice(0, this.log.length - MAX_LOG);
  }

  /**
   * Debug: each note's size now (kept) against a fresh measurement of the same text, and against what its drawn HTML
   * takes (CSS px; 0 when it is not built). A difference means a size was kept from a moment the page measured
   * differently.
   */
  check(notes: (Drawing & { id: string })[]): { notes: NoteCheck[]; stylesCss: boolean } {
    const host = this.measureHost();
    const stylesCss = styleSheetApplied(host);
    return { stylesCss, notes: notes.map((n) => {
      const m = this.measured.get(this.keyOf(n)); // the size the layout uses
      const kept = m ? { w: m.w, h: m.h } : null;
      const note = this.build(host.ownerDocument, n);
      if (n.customWidth !== undefined) note.style.width = `${this.innerWidth(n.customWidth)}px`;
      const row = host.ownerDocument.createElement('div');
      row.appendChild(note);
      host.appendChild(row);
      const fresh = sizeOf(note, n.customWidth);
      row.remove();
      // A note hidden off screen has no drawn size (display: none).
      const s = this.shown.get(n.id);
      const drawnEl = s?.built && s.fo.style.display !== 'none' ? s.fo.firstElementChild as HTMLElement | null : null;
      const drawn = drawnEl ? { w: drawnEl.offsetWidth + 2 * NOTE.padX, h: drawnEl.offsetHeight + 2 * NOTE.padY } : null;
      return { id: n.id, note: n.text.split('\n')[0].slice(0, 40), kept, fresh, drawn };
    }) };
  }

  private innerWidth(customWidth: number): number {
    return Math.max(customWidth, NOTE.minW) - 2 * NOTE.padX;
  }

  /** Formatted bounds without the legacy position calculation needed by note boxes. */
  size(text: string, customWidth: number | undefined): Size { return this.sizeKept({ text, customWidth }); }

  private sizeKept(what: Drawing): Size {
    const k = this.keyOf(what);
    if (!this.sizes.has(k)) this.prewarm([what]);
    return this.sizes.get(k)!;
  }

  /**
   * The titles [asks] measured as they are drawn, all in one layout of the page: what is inside the Node's padding. Not
   * kept here (space/measure.ts keeps every title's size); the elements built are the ones drawn, for those near the screen.
   */
  titles(asks: readonly TitleAsk[]): TitleSize[] {
    const host = this.measureHost(), all = host.ownerDocument.createElement('div');
    const els = asks.map((a) => {
      const d: Drawing = { text: a.text, customWidth: a.customWidth, title: { depth: a.depth, check: a.check, asNote: a.asNote }, ...(a.from !== undefined ? { from: a.from } : {}) };
      const el = this.build(host.ownerDocument, d), row = host.ownerDocument.createElement('div');
      row.appendChild(el);
      all.appendChild(row);
      return { d, el };
    });
    host.appendChild(all);
    const px = (n: number): number => Math.round(n * 100) / 100;
    const sizes = els.map(({ d, el }): TitleSize => {
      const r = el.getBoundingClientRect();
      const pictures = Array.from(el.querySelectorAll<HTMLElement>(`[data-forma="${TITLE_PICTURE}"]`), (p): TitlePicture => {
        const q = p.getBoundingClientRect();
        const crop = cropFromData(p.dataset.crop);
        return { target: p.dataset.embed ?? '', x: px(q.left - r.left), y: px(q.top - r.top), w: px(q.width), h: px(q.height), ...(crop ? { crop } : {}), ...(p.dataset.natural === '1' && !this.picsOf(d)?.natural(p.dataset.embed ?? '') ? { guess: true as const } : {}) };
      });
      const room = d.customWidth !== undefined ? titleRoom(d, font(d.title!.depth).padX) : Math.max(1, Math.ceil(r.width));
      return { w: d.title!.asNote ? Math.max(room, sizedTablesWidth(el), sizedPicturesWidth(el)) : room, h: px(r.height), pictures };
    });
    all.remove();
    for (const { d, el } of els) {
      el.remove();
      const k = this.keyOf(d);
      if (!this.spare.has(k)) this.spare.set(k, el);
    }
    return sizes;
  }

  /** The formatted text of box [b] (its note, or its title), to add to its group. */
  draw(b: Box): SVGForeignObjectElement {
    const f = b.rich ? font(b.depth) : NOTE;
    // A title's box is a little taller than its words, so that nothing of the last line is cut off.
    const at = b.rich ? { x: textLeft(b, f.padX), y: b.y + f.padY, w: b.rich.w, h: Math.ceil(b.rich.h) }
      : { x: b.x + f.padX, y: b.y + f.padY, w: Math.max(0, b.w - 2 * f.padX), h: b.doc?.textH ?? Math.max(0, b.h - 2 * f.padY) };
    return this.show(b.id, drawingOf(b), at);
  }

  /**
   * [what] drawn at [box] for the box [id] of the map, kept and reused while it stays the same. Only to look at (typing is
   * the editor's); what is taller than [box] is cut off.
   */
  show(id: string, what: Drawing, box: { x: number; y: number; w: number; h: number }): SVGForeignObjectElement {
    ensureNoteStyles(this.doc());
    const key = this.keyOf(what);
    let s = this.shown.get(id);
    if (!s || s.key !== key) {
      const fo = this.doc().createElementNS(SVG, 'foreignObject');
      fo.setAttribute('class', 'fn-fo');
      s = { n: ++this.lastShown, key, fo, built: false, what, box };
      this.shown.set(id, s);
    }
    s.box = box;
    putAt(s.fo, box);
    if (s.built) (s.fo.firstChild as HTMLElement).style.width = `${box.w}px`;
    this.cullOne(s);
    return s.fo;
  }

  /**
   * What [draw] gives for note [b] now, as text (I2): while the answer is the same, the element [draw] gave before is the
   * one it would give again, with the same text, width and pictures (its place and size are the box's). Null: [draw]
   * would make another element (the note was never drawn, was forgotten, or its text changed).
   */
  drawKey(b: Box): string | null {
    const s = this.shown.get(b.id);
    return s && s.key === this.keyOf(drawingOf(b)) ? `${s.n}` : null;
  }

  /** After a redraw: forget what is gone (the notes of the map and the titles on the page, ids [kept], stay) and the measuring leftovers. */
  sweep(kept: Set<string>): void {
    for (const id of this.shown.keys()) if (!kept.has(id)) this.shown.delete(id);
    this.spare.clear();
    this.flushVerify();
  }

  /** The part of the map on screen (map units); notes well outside it are hidden. */
  setView(v: { x: number; y: number; w: number; h: number }): void {
    const mx = v.w * CULL_MARGIN, my = v.h * CULL_MARGIN;
    this.view = { x: v.x - mx, y: v.y - my, w: v.w + 2 * mx, h: v.h + 2 * my };
    for (const s of this.shown.values()) this.cullOne(s);
    this.flushVerify();
  }

  /** How many notes are drawn now, and how many of them are hidden as off screen (smoke tests). */
  counts(): { drawn: number; hidden: number; built: number } {
    let hidden = 0, built = 0;
    const notes = [...this.shown.values()].filter((s) => !s.what.title);
    for (const s of notes) {
      if (s.fo.style.display === 'none') hidden++;
      if (s.built) built++;
    }
    return { drawn: notes.length, hidden, built };
  }

  /**
   * Where each line of [text] is drawn in a note [innerWidth] px wide (Kanban 6c, the marks by the lines of a note that
   * was a board): for each source line that starts a block, its top (px below the text's top) and the height of the
   * block's first line. Measured in the hidden place, once per text and width. [from]: see Drawing.
   */
  lineSpans(text: string, innerWidth: number, from?: string): LineSpan[] {
    const what: Drawing = { text, customWidth: innerWidth, from }, k = this.keyOf(what);
    const hit = this.spans.get(k);
    if (hit) return hit;
    const host = this.measureHost();
    const note = this.build(host.ownerDocument, what);
    note.style.width = `${innerWidth}px`;
    note.style.display = 'flow-root';
    const row = host.ownerDocument.createElement('div');
    row.appendChild(note);
    host.appendChild(row);
    const starts = blockStarts(text);
    const out: LineSpan[] = [];
    // One drawn element for each block, in order (a note with no block is drawn as one empty paragraph).
    if (note.children.length === starts.length) {
      const top = note.getBoundingClientRect().top;
      const view = host.ownerDocument.defaultView ?? window;
      starts.forEach((line, i) => {
        const el = note.children[i] as HTMLElement;
        const r = el.getBoundingClientRect();
        const lh = parseFloat(view.getComputedStyle(el).lineHeight);
        const h = Math.min(r.height, Number.isFinite(lh) ? lh : NOTE.size * NOTE.lineH), n = h > 0 ? r.height / h : 1;
        const words = Math.abs(n - Math.round(n)) < 0.1 && !el.matches(NOT_WORDS) && !el.querySelector(NOT_WORDS);
        out.push({ line, y: r.top - top, h, full: r.height, lines: words ? Math.round(n) : 1 });
      });
    }
    row.remove();
    // A block count that does not match is not kept: it is asked again at the next redraw.
    if (out.length === starts.length) {
      if (this.spans.size >= 300) this.spans.clear();
      this.spans.set(k, out);
    }
    return out;
  }

  /** Forget every size (the theme's fonts changed). */
  reset(): void {
    this.spans.clear();
    this.sizes.clear();
    this.measured.clear();
    this.spare.clear();
    this.shown.clear();
    this.fp = null;
    this.keptOff = true;
    this.unverified.clear();
    this.pending = [];
  }

  destroy(): void {
    this.reset();
    this.host?.remove();
    this.host = null;
  }

  private cullOne(s: Shown): void {
    // A title is drawn only near the screen (space/render.ts), so it is always built, and never hidden.
    const v = s.what.title ? null : this.view, b = s.box;
    const on = !v || (b.x < v.x + v.w && v.x < b.x + b.w && b.y < v.y + v.h && v.y < b.y + b.h);
    const display = on ? '' : 'none';
    if (s.fo.style.display !== display) s.fo.style.display = display;
    if (!on || s.built) return;
    const spare = this.spare.get(s.key);
    if (!spare && this.unverified.has(s.key)) {
      // Its size was kept from an earlier open: built now, and measured with the others that come into view (one layout).
      if (!this.pending.some((p) => p.s === s)) {
        this.pending.push({ s, note: this.build(this.doc(), s.what) });
        if (this.pending.length === 1) queueMicrotask(() => this.flushVerify());
      }
      return;
    }
    this.mount(s, spare ?? this.build(this.doc(), s.what));
    this.spare.delete(s.key);
  }

  private mount(s: Shown, note: HTMLElement): void {
    Object.assign(note.style, { width: `${s.box.w}px`, ...(s.what.title ? { maxWidth: 'none' } : {}) });
    note.style.display = 'flow-root'; // drawn as a block (measured as an inline-block, as wide as its text)
    activate(note, this.picsOf(s.what));
    s.fo.appendChild(note);
    s.built = true;
    this.onBuilt?.(note);
  }

  /**
   * The notes that came into view with a kept size: all measured in one layout and compared with what was kept (the
   * safety net of store/devicesizes.ts), then drawn. A size that is wrong is replaced by the measured one and the map is
   * laid out again; the record of the file is dropped when that happens twice.
   */
  private flushVerify(): void {
    if (this.pending.length === 0) return;
    const todo = this.pending;
    this.pending = [];
    const host = this.measureHost();
    const rows = todo.map(({ s, note }) => {
      if (s.what.customWidth !== undefined) note.style.width = `${this.innerWidth(s.what.customWidth)}px`;
      const row = host.ownerDocument.createElement('div');
      row.appendChild(note);
      host.appendChild(row);
      return row;
    });
    const fresh = todo.map(({ s, note }) => sizeOf(note, s.what.customWidth));
    let wrong = false;
    todo.forEach(({ s }, i) => {
      if (!this.unverified.delete(s.key)) return; // another note of the same text and width was compared already
      this.keptStats.verified++;
      const had = this.sizes.get(s.key);
      if (had && sameSize(had, fresh[i])) return;
      wrong = true;
      this.keptStats.wrong++;
      this.sizes.set(s.key, fresh[i]);
      const m = this.measured.get(s.key);
      if (m) { m.w = fresh[i].w; m.h = fresh[i].h; }
      this.kept?.wrong(this.fingerprint(), s.key, fresh[i]);
      this.record('kept size wrong', s.what.text, fresh[i], had);
    });
    rows.forEach((row) => row.remove());
    for (const { s, note } of todo) if (!s.built) this.mount(s, note);
    if (wrong) this.onWrong?.();
  }
}
