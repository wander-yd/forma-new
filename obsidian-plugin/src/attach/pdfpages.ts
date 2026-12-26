// The pages of PDFs as pictures (docs/design/read-pdf.md, step R1): opens a PDF, draws a page, closes it again. The only
// place that calls PDF.js. What is kept is pictures, never open PDFs: 12 PDFs kept open took 1,190 MB, their pictures 437.
//
// Every spot that shows a PDF has a place (PdfPages.place) and says there what it wants to show now, or null while it is
// out of sight. What to draw next is read from the places each time, so pages passed by quickly are never drawn. One
// PdfPages serves the whole app, because its limits are the device's. No screen uses it yet (R2).

import type { PdfDocument, PdfKit, PdfPage, PdfSource, PdfTask } from '../core/platform';
import type { Size } from './imagesize';

/** Why a PDF, or one page of it, cannot be shown. */
export type PdfTrouble = 'password' | 'damaged' | 'toobig' | 'unread' | 'noreader' | 'slow' | 'page';

const WORDS: Record<PdfTrouble, string> = {
  password: 'This PDF has a password.',
  damaged: 'This PDF is damaged.',
  toobig: 'This PDF is too big to show here.',
  unread: 'This PDF could not be read.',
  noreader: 'PDF pages cannot be shown here.',
  slow: 'This PDF took too long to open.',
  page: 'This page cannot be shown.',
};
/** The sentence that says so. */
export const troubleText = (t: PdfTrouble): string => WORDS[t];

/** Page [page] (from 1) of the PDF at [path]. [stamp] changes when the file does, [bytes] is its size; [sharp]: for a place that is zoomed in on. [front]: it covers the screen (full screen), so it is drawn first and sharp whatever the others hold. */
export interface PdfAsk { path: string; stamp: string; bytes: number; page: number; sharp?: boolean; front?: boolean }

/** A drawn page: a JPEG's address and its size in pixels. */
export interface PdfPicture { readonly url: string; readonly w: number; readonly h: number; readonly page: number }

/**
 * What a place can show now. [picture]: the page asked for, or while that is drawn the one shown there before it (see
 * its [page]). [page]: the page meant (the last one when the PDF has fewer). [pages] and [size] (the page's own, in
 * points) are null until the PDF has been opened once. With [trouble] there is no picture.
 */
export interface PdfShown { picture: PdfPicture | null; page: number; pages: number | null; size: Size | null; trouble: PdfTrouble | null }

export interface PdfPlace {
  /** Says what this place shows now (null: nothing, it is out of sight) and gives what there is. Cheap to ask at every draw. */
  want(ask: PdfAsk | null): PdfShown;
  /** The place is gone. */
  close(): void;
}

/** What drawing needs of the page it runs in (browserPaper; a stand-in in the unit tests). */
export interface PdfPaper {
  canvas(w: number, h: number): HTMLCanvasElement;
  /** The address of what is drawn on [canvas], as a JPEG. */
  picture(canvas: HTMLCanvasElement): Promise<string>;
  drop(url: string): void;
  /** Runs [f] in [ms]; returns the way to call it off. */
  later(ms: number, f: () => void): () => void;
  /** Whether the window draws frames now (a minimised or covered one does not). */
  frames(): Promise<boolean>;
  /** Runs [f] with the next frame, however long that takes. */
  awake(f: () => void): void;
  /** Whether this is Apple's browser engine (every iPhone and iPad; Safari). */
  apple(): boolean;
}

export interface PdfHost {
  source: PdfSource;
  /** The bytes of a file, for this alone: PDF.js takes them away from whoever else holds them. */
  read(path: string): Promise<Uint8Array>;
  phone: boolean;
  paper?: PdfPaper;
}

const MB = 1024 * 1024;
/** [open]: PDFs open at a time. [kept]: how much the pictures may take, as pixels in memory. [file]: the biggest file that is opened. */
const LIMITS = {
  phone: { open: 1, kept: 60 * MB, file: 100 * MB },
  desktop: { open: 2, kept: 200 * MB, file: 300 * MB },
};
/** How wide a page is drawn, and for a place that is zoomed in on (px). */
const WIDTH = 800, SHARP_WIDTH = 1600;
const MAX_PIXELS = 4_000_000;
/** No side longer than this: phones refuse a longer canvas. */
const MAX_SIDE = 8192;
/** A PDF nobody turned a page of for this long is closed (ms). */
const IDLE = 5000;
/** How long opening a PDF or drawing a page may take, and reading the file (ms). */
const PATIENCE = 30_000, READ_PATIENCE = 60_000;
/** A picture that takes longer than this to make no longer holds up the page read full screen (ms). */
const SLOW_PICTURE = 500;
/** How long the next PDF waits for one that is closing (ms). */
const CLOSING = 1000;
/** How long a read nobody waits for any more still keeps others from starting (ms). */
const LEAVE_READING = 2000;
/** Trouble that may pass (a busy device, a file being synced) is tried again when it is asked for after this long (ms). */
const AGAIN = 60_000;

/** The pixels a page of [size] is drawn with. */
export function pdfPixels(size: Size, sharp: boolean): Size {
  const wide = sharp ? SHARP_WIDTH : WIDTH;
  const scale = Math.min(wide / size.w, Math.sqrt(MAX_PIXELS / (size.w * size.h)), MAX_SIDE / size.h);
  const px = (side: number): number => Math.max(1, Math.floor(side * scale + 0.001)); // (800, not 799 for 799.9999)
  return { w: px(size.w), h: px(size.h) };
}

export const browserPaper: PdfPaper = {
  // (The main window's page, also for a pop-out: PDF.js puts a PDF's fonts there, and a canvas finds only its own page's.)
  canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  },
  picture: (canvas) => new Promise((done, fail) => {
    canvas.toBlob((b) => { if (b) done(URL.createObjectURL(b)); else fail(new Error('no picture')); }, 'image/jpeg', 0.85);
  }),
  drop: (url) => URL.revokeObjectURL(url),
  later(ms, f) {
    const t = window.setTimeout(f, ms);
    return () => window.clearTimeout(t);
  },
  awake: (f) => { window.requestAnimationFrame(f); },
  apple: () => navigator.vendor.startsWith('Apple'),
  frames: () => new Promise((done) => {
    const t = window.setTimeout(() => done(false), 500);
    window.requestAnimationFrame(() => { window.clearTimeout(t); done(true); });
  }),
};

/** What is known of one version of a file. [trouble] of the whole file is under 0, of page n under n, of drawing it sharp under -n. [slow]: what took too long once (0: opening it). */
interface Known { pages: number | null; sizes: Map<number, Size>; trouble: Map<number, { why: PdfTrouble; passes: boolean; over: boolean }>; slow: Set<number> }
/** [printed]: drawn as for printing, because the window had no frames (some marks can be missing): to be drawn again. */
interface Kept extends PdfPicture { path: string; key: string; sharp: boolean; printed: boolean }
interface Place { ask: PdfAsk | null; shows: Kept | null; since: number; told: () => void }
/** [opened]: its PDF did open. [painting]: its page is being drawn. [encoding]: it is drawn and takes long to become a picture, for which the PDF is not used any more. [cancel]: how to stop what it does now, when that can be. */
interface Job { key: string; ask: PdfAsk; page: number; sharp: boolean; opened: boolean; painting: boolean; encoding: boolean; cancel: (() => void) | null; cancelled: boolean }
interface Open { task: PdfTask; doc: Promise<PdfDocument>; callOff: (() => void) | null }

class Trouble extends Error {
  constructor(readonly why: PdfTrouble) { super(why); }
}

/** Nobody waits for the PDF any more: not trouble. */
class Left extends Error {}

const keyOf = (a: PdfAsk): string => `${a.path}\0${a.stamp}`;
const memory = (s: Size): number => s.w * s.h * 4;

export class PdfPages {
  private readonly limit: (typeof LIMITS)['phone'];
  private readonly paper: PdfPaper;
  private readonly files = new Map<string, Known>();
  /** The drawn pages, the one looked at longest ago first. */
  private readonly kept = new Map<string, Kept>();
  private readonly places = new Set<Place>();
  private readonly open = new Map<string, Open>();
  /** PDFs on their way out: they still take their memory. */
  private readonly closing = new Set<Promise<void>>();
  private readonly jobs = new Set<Job>();
  private kit: Promise<PdfKit> | null = null;
  private asks = 0;
  private closed = false;
  /** Trouble that may have passed was forgotten: it is tried again. */
  private passed = false;
  /** The window draws frames again: what was drawn as for printing is drawn anew. */
  private awake = true;

  constructor(private readonly host: PdfHost) {
    this.limit = host.phone ? LIMITS.phone : LIMITS.desktop;
    this.paper = host.paper ?? browserPaper;
  }

  /** A place that shows a page. [told] runs when there is something new to show there: ask [want] again. */
  place(told: () => void): PdfPlace {
    const place: Place = { ask: null, shows: null, since: 0, told };
    this.places.add(place);
    return {
      want: (ask) => {
        if (this.closed || !this.places.has(place)) return this.shown(place);
        const was = place.ask;
        const changed = was?.path !== ask?.path || was?.stamp !== ask?.stamp || was?.page !== ask?.page || !was?.sharp !== !ask?.sharp;
        if (changed) {
          place.ask = ask && { ...ask };
          place.since = ++this.asks;
          if (ask) this.meet(ask);
        }
        const now = this.shown(place);
        if (changed || this.passed) this.next();
        return now;
      },
      close: () => {
        place.ask = place.shows = null;
        this.places.delete(place);
        this.next();
      },
    };
  }

  /** Closes every PDF and drops every picture. */
  close(): void {
    this.closed = true;
    for (const job of this.jobs) this.cancel(job);
    for (const key of [...this.open.keys()]) void this.shut(key);
    for (const p of this.kept.values()) this.paper.drop(p.url);
    this.kept.clear();
    this.files.clear();
    for (const p of this.places) p.ask = p.shows = null;
    this.places.clear();
  }

  // ------------------------------------------------------------------ what a place shows

  /** The file of [ask] is asked for: what is known of its older versions is dropped once no place wants them. */
  private meet(ask: PdfAsk): void {
    const key = keyOf(ask);
    if (this.files.has(key)) return;
    this.files.set(key, { pages: null, sizes: new Map(), trouble: new Map(), slow: new Set() });
    if (ask.bytes > this.limit.file) this.blame(key, 0, 'toobig', false);
    const wanted = new Set([...this.places].map((p) => p.ask && keyOf(p.ask)));
    // (Not while there are pictures of it, or one is being made: the file may go back to that version, and they need their count and sizes.)
    for (const p of [...this.kept.values(), ...this.jobs]) wanted.add(p.key);
    for (const old of [...this.files.keys()]) if (old !== key && old.startsWith(`${ask.path}\0`) && !wanted.has(old)) this.files.delete(old);
  }

  private blame(key: string, page: number, why: PdfTrouble, passes: boolean): void {
    const known = this.files.get(key);
    if (!known) return;
    const t = { why, passes, over: false };
    known.trouble.set(page, t);
    if (passes) this.paper.later(AGAIN, () => { t.over = true; });
  }

  /** The page [ask] means: the last one when the PDF has fewer. */
  private pageOf(ask: PdfAsk): number {
    const n = Math.max(1, Math.floor(ask.page) || 1);
    return Math.min(n, this.files.get(keyOf(ask))?.pages ?? n);
  }

  private troubleOf(ask: PdfAsk): PdfTrouble | null {
    const key = keyOf(ask);
    return this.standing(key, 0) ?? this.standing(key, this.pageOf(ask));
  }

  /** The trouble noted under [n] of a file, forgotten when it may have passed. */
  private standing(key: string, n: number): PdfTrouble | null {
    const known = this.files.get(key), t = known?.trouble.get(n);
    if (!t || !known) return null;
    if (!t.over) return t.why;
    known.trouble.delete(n);
    this.passed = true;
    return null;
  }

  private find(key: string, page: number, sharp: boolean): Kept | null {
    return this.kept.get(`${key}\0${page}\0${sharp ? 1 : 0}`) ?? null;
  }

  private shown(place: Place): PdfShown {
    const ask = place.ask;
    if (!ask) {
      place.shows = null;
      return { picture: null, page: 1, pages: null, size: null, trouble: null };
    }
    const key = keyOf(ask), page = this.pageOf(ask), known = this.files.get(key);
    const got = this.find(key, page, !!ask.sharp) ?? this.find(key, page, !ask.sharp), trouble = got ? null : this.troubleOf(ask);
    if (ask.sharp) this.standing(key, -page); // (so that it is tried again)
    if (trouble) place.shows = null;
    else if (got) place.shows = got;
    else if (place.shows?.path !== ask.path) place.shows = null;
    const pic = place.shows;
    if (pic && this.kept.get(this.nameOf(pic)) === pic) { // now the one looked at last
      this.kept.delete(this.nameOf(pic));
      this.kept.set(this.nameOf(pic), pic);
    }
    return {
      picture: pic && { url: pic.url, w: pic.w, h: pic.h, page: pic.page },
      page, pages: known?.pages ?? null, size: known?.sizes.get(page) ?? null, trouble,
    };
  }

  private nameOf(p: Kept): string { return `${p.key}\0${p.page}\0${p.sharp ? 1 : 0}`; }

  // ------------------------------------------------------------------ what is drawn next

  /** What [place] still lacks: the page, then the sharp one when it fits beside what the other places show. */
  private lacks(place: Place): { key: string; ask: PdfAsk; page: number; sharp: boolean } | null {
    const ask = place.ask;
    if (!ask || this.troubleOf(ask)) return null; // (a page drawn before the trouble stays as it is)
    const key = keyOf(ask), page = this.pageOf(ask);
    const good = (sharp: boolean): boolean => { const p = this.find(key, page, sharp); return !!p && !(p.printed && this.awake); };
    if (good(true)) return null;
    if (!good(false)) return { key, ask, page, sharp: false };
    const size = this.files.get(key)?.sizes.get(page);
    if (!ask.sharp || !size || this.standing(key, -page)) return null;
    if (pdfPixels(size, true).w <= pdfPixels(size, false).w) return null; // (a very long page is as sharp as it gets)
    if (ask.front) return { key, ask, page, sharp: true };
    const others = new Set([...this.places].filter((p) => p !== place && p.shows).map((p) => p.shows!));
    let used = memory(pdfPixels(size, true));
    for (const p of others) used += memory(p);
    return used <= this.limit.kept ? { key, ask, page, sharp: true } : null;
  }

  private wanted(job: Job): boolean {
    return !this.closed && [...this.places].some((p) => { const l = this.lacks(p); return l?.key === job.key && l.page === job.page && l.sharp === job.sharp; });
  }

  /** Does a place still lack something of this file? */
  private wantsFile(key: string): boolean {
    return !this.closed && [...this.places].some((p) => this.lacks(p)?.key === key);
  }

  private cancel(job: Job): void {
    if (!job.cancel || job.cancelled) return;
    job.cancelled = true;
    job.cancel();
  }

  /** Gives up what nobody waits for any more and starts what is wanted most. */
  private next(): void {
    this.passed = false;
    for (const job of this.jobs) if (!(job.painting ? this.wanted(job) : this.wantsFile(job.key))) this.cancel(job);
    // (One page more, for what covers the screen, beside one whose picture takes long to make.)
    while (!this.closed && this.jobs.size - Math.min(1, [...this.jobs].filter((j) => j.encoding).length) < this.limit.open) {
      // What covers the screen first, then a blank place before a sharper picture, a PDF that is open before another, the
      // latest ask before older ones.
      const best = [...this.places]
        .map((p) => ({ since: p.since, front: Number(!!p.ask?.front), lack: this.lacks(p) }))
        .filter((w) => w.lack && ![...this.jobs].some((j) => j.key === w.lack!.key && (!j.encoding || (j.page === w.lack!.page && j.sharp === w.lack!.sharp))))
        .sort((a, b) => b.front - a.front || Number(a.lack!.sharp) - Number(b.lack!.sharp)
          || Number(this.open.has(b.lack!.key)) - Number(this.open.has(a.lack!.key)) || b.since - a.since)[0]?.lack;
      if (!best || (this.jobs.size >= this.limit.open && !best.ask.front)) break;
      void this.run({ ...best, opened: false, painting: false, encoding: false, cancel: null, cancelled: false });
    }
    this.trim();
  }

  /** Drops the pictures looked at longest ago until the rest fits; what a place shows stays. */
  private trim(): void {
    let used = 0;
    for (const p of this.kept.values()) used += memory(p);
    const shown = new Set([...this.places].map((p) => p.shows));
    for (const [name, p] of [...this.kept]) {
      if (used <= this.limit.kept) return;
      if (shown.has(p)) continue;
      this.kept.delete(name);
      this.paper.drop(p.url);
      used -= memory(p);
    }
  }

  private async run(job: Job): Promise<void> {
    this.jobs.add(job);
    const opened = this.open.get(job.key);
    opened?.callOff?.();
    if (opened) opened.callOff = null;
    try {
      await this.draw(job);
    } catch (e) {
      if (e instanceof Left) void this.shut(job.key);
      else if (!this.closed && !job.cancelled) this.failed(job, e);
    }
    this.jobs.delete(job);
    const still = this.open.get(job.key);
    if (this.closed) return;
    if (still && ![...this.jobs].some((j) => j.key === job.key)) still.callOff = this.paper.later(IDLE, () => { void this.shut(job.key); });
    // (Each takes its new picture first: what no place shows may be dropped.)
    const waiting = [...this.places].filter((p) => p.ask && keyOf(p.ask) === job.key);
    for (const p of waiting) this.shown(p);
    this.next();
    for (const p of waiting) p.told();
  }

  private failed(job: Job, e: unknown): void {
    const why = e instanceof Trouble ? e.why : 'page', known = this.files.get(job.key);
    // Nothing more comes from a PDF that was slow, and one that did not open is of no use.
    if (why !== 'page') void this.shut(job.key);
    if (job.sharp) { this.blame(job.key, -job.page, why, true); return; } // the other picture stays
    // Slow once (a busy phone, or one that slept in the middle): one more try.
    const at = job.opened ? job.page : 0;
    if (why === 'slow' && known && !known.slow.delete(at)) { known.slow.add(at); return; }
    // (Too slow once it was open: that page is too heavy, the others may be fine.)
    if (why === 'page' || (why === 'slow' && job.opened)) this.blame(job.key, job.page, 'page', true);
    else this.blame(job.key, 0, why, why !== 'password' && why !== 'damaged');
  }

  // ------------------------------------------------------------------ PDF.js

  /** [p], or Trouble 'slow' when it takes longer than [ms]. */
  private within<T>(p: Promise<T>, ms = PATIENCE): Promise<T> {
    return new Promise((done, fail) => {
      const callOff = this.paper.later(ms, () => fail(new Trouble('slow')));
      p.then(done, fail).finally(callOff);
    });
  }

  /** [p], or Left once no place wants anything of the PDF of [job] any more ([grace] ms after that). */
  private whileWanted<T>(job: Job, p: Promise<T>, grace: number): Promise<T> {
    return new Promise((done, fail) => {
      let callOff = (): void => undefined;
      job.cancel = () => {
        callOff = this.paper.later(grace, () => {
          if (this.wantsFile(job.key)) job.cancelled = false; // back in sight meanwhile
          else fail(new Left());
        });
      };
      const over = (): void => { callOff(); job.cancel = null; job.cancelled = false; }; // (before what comes next sets its own)
      p.then((v) => { over(); done(v); }, (e: unknown) => { over(); fail(e as Error); });
    });
  }

  private async shut(key: string): Promise<void> {
    const o = this.open.get(key);
    if (!o) return;
    this.open.delete(key);
    o.callOff?.();
    const gone = this.within(o.task.destroy(), CLOSING).catch(() => undefined);
    this.closing.add(gone);
    await gone;
    this.closing.delete(gone);
  }

  /** The PDF of [job], opened when it is not; another one is closed first when too many would be open. */
  private async document(job: Job): Promise<PdfDocument> {
    const there = this.open.get(job.key);
    if (there) return there.doc;
    this.kit ??= this.host.source();
    const kit = await this.within(this.kit).catch(() => { this.kit = null; throw new Trouble('noreader'); });
    const busy = new Set([...this.jobs].filter((j) => !j.encoding).map((j) => j.key));
    const idle = [...this.open.keys()].filter((key) => !busy.has(key));
    for (const key of idle.slice(0, Math.max(0, idle.length + busy.size - this.limit.open))) void this.shut(key);
    await Promise.all(this.closing);
    if (!this.wantsFile(job.key)) throw new Left();
    // (Reading cannot be stopped. It gets a moment to end, so that many big files passed by are not read side by side.)
    const read = this.within(this.host.read(job.ask.path), READ_PATIENCE).catch(() => { throw new Trouble('unread'); });
    const data = await this.whileWanted(job, read, LEAVE_READING);
    if (!this.wantsFile(job.key)) throw new Left();
    const task = kit.lib.getDocument({
      data,
      isEvalSupported: false, // no code made from a PDF's fonts: a hole in versions before 4.2.67 (GHSA-wgrm-67xf-hhpq)
      useWorkerFetch: false, // the page fetches the tables: PDF.js's own thread may not reach the app's addresses
      verbosity: 0,
      // The first JPEG that Apple's own decoder gives PDF.js is blank, so a scan was a white page: there PDF.js reads them itself (slower).
      ...(this.paper.apple() ? { isImageDecoderSupported: false } : {}),
      ...(kit.data ? { cMapUrl: `${kit.data}cmaps/`, cMapPacked: true, standardFontDataUrl: `${kit.data}standard_fonts/`, wasmUrl: `${kit.data}wasm/` } : {}),
    });
    const doc = this.within(task.promise).catch((e: unknown) => {
      if (e instanceof Trouble) throw e;
      const name = (e as { name?: string } | null)?.name ?? '';
      throw new Trouble(name === 'PasswordException' ? 'password' : /InvalidPDF|FormatError|XRef/.test(name) ? 'damaged' : 'noreader');
    });
    this.open.set(job.key, { task, doc, callOff: null });
    return this.whileWanted(job, doc, 0);
  }

  private async draw(job: Job): Promise<void> {
    const doc = await this.document(job), known = this.files.get(job.key);
    job.opened = true;
    if (!known) return;
    if (!(doc.numPages > 0)) throw new Trouble('damaged');
    known.pages = doc.numPages;
    known.slow.delete(0);
    if (!this.wanted(job)) return; // turned on meanwhile, or the PDF has fewer pages: the page meant is drawn next
    const page = await this.within(doc.getPage(job.page));
    const own = page.getViewport({ scale: 1 }), size = { w: own.width, h: own.height };
    if (!(size.w > 0 && size.h > 0 && Number.isFinite(size.w * size.h))) throw new Trouble('page');
    known.sizes.set(job.page, size);
    const px = pdfPixels(size, job.sharp), { url, printed } = await this.paint(job, page, size, px);
    known.slow.clear();
    if (this.closed) { this.paper.drop(url); return; }
    const made: Kept = { url, ...px, page: job.page, path: job.ask.path, key: job.key, sharp: job.sharp, printed };
    const old = this.kept.get(this.nameOf(made));
    if (old) this.paper.drop(old.url);
    for (const p of this.places) if (old && p.shows === old) p.shows = made;
    this.kept.set(this.nameOf(made), made);
    if (printed && this.awake) {
      this.awake = false;
      this.paper.awake(() => { this.awake = true; if (!this.closed) this.next(); });
    }
  }

  private async paint(job: Job, page: PdfPage, size: Size, px: Size): Promise<{ url: string; printed: boolean }> {
    // PDF.js draws with the main window's frames. A window that has none now (minimised, with the space in a pop-out)
    // would leave the page waiting; what it draws for printing does not wait for frames.
    const printed = !(await this.paper.frames());
    const canvas = this.paper.canvas(px.w, px.h);
    try {
      try {
        const task = page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport: page.getViewport({ scale: px.w / size.w }), intent: printed ? 'print' : 'display' });
        job.painting = true;
        job.cancel = () => task.cancel();
        if (!this.wanted(job)) this.cancel(job);
        await this.within(task.promise);
      } finally {
        job.cancel = null;
        page.cleanup();
      }
      // (A busy Chromium can take 10 s to make a sharp page's JPEG: the page turned to meanwhile does not wait for it.)
      const callOff = this.paper.later(SLOW_PICTURE, () => { job.encoding = true; this.next(); });
      try {
        return { url: await this.paper.picture(canvas), printed };
      } finally {
        callOff();
      }
    } finally {
      canvas.width = canvas.height = 0; // (a phone gives a canvas's memory back only then)
    }
  }
}
