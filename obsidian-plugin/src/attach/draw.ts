// Attachments as elements of the page, for every place that draws one: the picture and the grey "Missing" card on the
// map (a free picture, a picture among the words of a Node's title), what a picture that cannot be read turns into, the
// player of a video or audio file, and reading a picture's own size. What an attachment shows is shown.ts's answer.

import type { Rect } from './resize';
import type { Size } from './imagesize';
import { type Frame as FrameAddress, type Pictures, missingText } from './shown';

const SVG = 'http://www.w3.org/2000/svg';
type Page = Pick<Document, 'createElementNS'>;

/** The picture at [url] for the map's SVG, stretched to the box its owner gives it. */
export function svgPicture(doc: Page, url: string): SVGImageElement {
  const img = doc.createElementNS(SVG, 'image');
  img.setAttribute('href', url);
  img.setAttribute('preserveAspectRatio', 'none');
  img.setAttribute('draggable', 'false');
  return img;
}

/** Puts [el] at rectangle [r]. */
export function putAt(el: Element, r: Rect): void {
  el.setAttribute('x', `${r.x}`);
  el.setAttribute('y', `${r.y}`);
  el.setAttribute('width', `${r.w}`);
  el.setAttribute('height', `${r.h}`);
}

/** A file the vault does not have, on the map: a grey card as big as the picture (its line keeps the size), with its name. */
export interface MissingCard { card: SVGRectElement; label: SVGTextElement; place(r: Rect): void }
export function svgMissing(doc: Page, name: string): MissingCard {
  const card = doc.createElementNS(SVG, 'rect');
  card.setAttribute('fill', '#d9d9d9');
  card.setAttribute('stroke', '#bdbdbd');
  const label = doc.createElementNS(SVG, 'text');
  label.setAttribute('font-size', '12');
  label.setAttribute('font-family', 'sans-serif');
  label.setAttribute('fill', '#555');
  label.textContent = missingText(name);
  return {
    card, label,
    place(r) {
      putAt(card, r);
      label.setAttribute('x', `${r.x + 8}`);
      label.setAttribute('y', `${r.y + 18}`);
    },
  };
}

/**
 * A free video at rest on the map: its first frame (dark, with its name, until that is read) and a ▶. It is a nested
 * <svg> placed like a picture, so a resize drag only moves its box. A press on the ▶ (data-video-play) plays it.
 */
export function svgVideo(doc: Page, frame: string | null, name: string, size: Size): SVGSVGElement {
  const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] => {
    const e = doc.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  const whole = { width: '100%', height: '100%' };
  const face = el('svg', { overflow: 'hidden' });
  face.appendChild(el('rect', { ...whole, fill: '#1e1e1e' }));
  if (frame) face.appendChild(el('image', { ...whole, href: frame, preserveAspectRatio: 'xMidYMid meet', draggable: 'false' }));
  else {
    const label = el('text', { x: '8', y: '18', 'font-size': '12', 'font-family': 'sans-serif', fill: '#ccc' });
    label.textContent = name;
    face.appendChild(label);
  }
  const r = Math.max(10, Math.min(22, size.w * 0.18, size.h * 0.3));
  const middle = el('svg', { x: '50%', y: '50%', overflow: 'visible' });
  const play = el('g', { 'data-video-play': '', cursor: 'pointer' });
  play.appendChild(el('circle', { r: `${r}`, fill: 'rgba(0,0,0,0.55)', stroke: '#fff', 'stroke-width': '1.5' }));
  play.appendChild(el('path', { d: `M ${-r * 0.3} ${-r * 0.45} L ${r * 0.5} 0 L ${-r * 0.3} ${r * 0.45} Z`, fill: '#fff' }));
  middle.appendChild(play);
  face.appendChild(middle);
  return face;
}

/**
 * A book's cover on the map (docs/design/read-books.md): the picture, and on it how far the book is read ([badge]). Until
 * the picture is read ([url] null) a white page with the book's [name]. Placed like a picture, so a resize only moves it.
 */
export function svgCover(doc: Page, url: string | null, badge: string, name: string): SVGSVGElement {
  const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] => {
    const e = doc.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  const whole = { width: '100%', height: '100%' };
  const face = el('svg', { overflow: 'hidden' });
  face.appendChild(el('rect', { ...whole, fill: '#ffffff', stroke: '#bdbdbd' }));
  if (url) face.appendChild(el('image', { ...whole, href: url, preserveAspectRatio: 'xMidYMid slice', draggable: 'false' }));
  else {
    const label = el('text', { x: '8', y: '18', 'font-size': '12', 'font-family': 'sans-serif', fill: '#555' });
    label.textContent = name;
    face.appendChild(label);
  }
  if (!badge) return face;
  const foot = el('svg', { x: '50%', y: '100%', overflow: 'visible' });
  // (No text can be measured here: about 6 px a letter at 11 px.)
  const w = badge.length * 6 + 18;
  foot.appendChild(el('rect', { x: `${-w / 2}`, y: '-30', width: `${w}`, height: '22', rx: '11', fill: 'rgba(0,0,0,0.7)' }));
  const text = el('text', { x: '0', y: '-19', 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': '11', 'font-family': 'sans-serif', fill: '#fff' });
  text.textContent = badge;
  foot.appendChild(text);
  face.appendChild(foot);
  return face;
}

/** A frame is never wider than this (px): sharp enough for a video drawn big, small enough to keep many. */
const FRAME_MAX_WIDTH = 960;
/** A file bigger than this is not read whole into memory for its frame (a phone has little to spare). */
const FRAME_MAX_BYTES = 100 * 1024 * 1024;
/** How many videos are loaded at a time: one slow file must not keep the others dark. */
const FRAME_READS = 3;
/** How many times a video that gave a blank picture is asked to seek again, and the wait before the first (ms, more each time). */
const FRAME_BLANK_TRIES = 5;
const FRAME_BLANK_WAIT = 50;
const VIDEO_TYPES: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', ogv: 'video/ogg', mkv: 'video/x-matroska' };

/**
 * A video's own size and its first frame as a picture's address; [refused]: the page may not read this file's pixels;
 * [late]: no picture came in time.
 */
interface Frame { size: Size; url: string | null; refused?: boolean; late?: boolean }

/** True when nothing at all was drawn on [canvas] (every pixel of a small copy of it is still see-through). */
function isBlank(canvas: HTMLCanvasElement): boolean {
  const small = document.createElement('canvas');
  small.width = small.height = 16;
  const to = small.getContext('2d');
  if (!to) return false;
  to.drawImage(canvas, 0, 0, small.width, small.height);
  return to.getImageData(0, 0, small.width, small.height).data.every((v, i) => i % 4 !== 3 || v === 0);
}

/** Loads the video at [src] far enough to know its size and draw its first frame; null when it cannot be played here. */
function loadFrame(src: string): Promise<Frame | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((done) => {
    const video = document.createElement('video');
    let size: Size | null = null;
    const finish = (frame: Frame | null): void => {
      window.clearTimeout(late);
      video.onloadedmetadata = video.onseeked = video.onloadeddata = video.onerror = null;
      video.removeAttribute('src');
      video.load();
      done(frame);
    };
    // Some webviews give the size but no picture until a press: the video is then drawn dark, in its own shape.
    const late = window.setTimeout(() => finish(size && { size, url: null, late: true }), 8000);
    let seeked = false, blanks = 0;
    const draw = (): void => {
      if (!size || !seeked || video.readyState < 2) return;
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(FRAME_MAX_WIDTH, size.w);
      canvas.height = Math.max(1, Math.round((canvas.width * size.h) / size.w));
      try {
        canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
        // The browser may say it has sought before it has the picture, and then draws nothing: that would be kept as a black
        // frame. After a short wait, a seek a hair further on brings the picture. A video that is still blank after a few
        // tries is taken as it is (one that starts see-through, or a browser that only draws once it plays).
        if (blanks < FRAME_BLANK_TRIES && isBlank(canvas)) {
          seeked = false;
          window.setTimeout(() => { video.currentTime += 0.001; }, FRAME_BLANK_WAIT * ++blanks);
          return;
        }
        finish({ size, url: canvas.toDataURL('image/jpeg', 0.8) });
      } catch {
        finish({ size, url: null, refused: true });
      }
    };
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.onloadedmetadata = () => {
      if (!video.videoWidth) { finish(null); return; }
      size = { w: video.videoWidth, h: video.videoHeight };
      // A moment in: some files show nothing at 0, and a seek is what makes a phone load a picture at all.
      video.currentTime = Math.min(0.1, (video.duration || 0) / 2) || 0.001;
    };
    video.onseeked = () => { seeked = true; draw(); };
    video.onloadeddata = draw;
    video.onerror = () => finish(null);
    video.src = src;
    video.load(); // (a phone may not start on a video that is not on the page by itself)
  });
}

/** What reading a video's bytes needs, taken when the video is asked about: the open file may be another one later. */
export type FileBytes = () => Promise<Uint8Array>;

/**
 * The first frames of free videos, read as they are drawn and kept while the view lives. A file's address changes when
 * the file does, so a changed file is read again. [file]: how to read the file's content, for where the app's own
 * address for it may be played but not read (another origin). [learned] hears a video's size once it is known, and
 * again for another link to the same file. A text of another file asks with that file's pictures ([P]).
 */
export class FrameReader<P extends Pictures = Pictures> {
  private readonly known = new Map<string, Frame | null>();
  private readonly waiting: { url: string; target: string; pics: P; file: FileBytes | null }[] = [];
  /** The files being read or waiting for it, each with the answer to come and who asked (a link, in the texts of a file). */
  private readonly asked = new Map<string, { frame: Promise<string | null>; done: (url: string | null) => void; by: { target: string; pics: P }[] }>();
  /** The files that gave no picture in time once: they get one more try. */
  private readonly slow = new Set<string>();
  private running = 0;

  constructor(private readonly pictures: P, private readonly file: (target: string, pics: P) => FileBytes | null,
    private readonly learned: (target: string, size: Size, pics: P) => void) {}

  /** The first frame of [target] when it has been read; else the promise of it, and it is read now. */
  frame(target: string, pics: P = this.pictures): FrameAddress {
    const url = pics.url(target);
    if (!url) return null;
    const known = this.known.get(url);
    if (known !== undefined) {
      const size = known?.size, had = pics.natural(target);
      if (size && (had?.w !== size.w || had.h !== size.h)) this.learned(target, size, pics);
      return known?.url ?? null;
    }
    let ask = this.asked.get(url);
    if (!ask) {
      let done: (url: string | null) => void = () => undefined;
      ask = { frame: new Promise<string | null>((r) => { done = r; }), done: (u) => done(u), by: [] };
      this.asked.set(url, ask);
      const small = (pics.info?.(target)?.size ?? 0) <= FRAME_MAX_BYTES;
      this.waiting.push({ url, target, pics, file: small ? this.file(target, pics) : null });
      this.next();
    }
    if (!ask.by.some((a) => a.target === target && a.pics === pics)) ask.by.push({ target, pics });
    return ask.frame;
  }

  /** The first frame of [target] when it has been read; else null, and it is read now. */
  get(target: string): string | null {
    const got = this.frame(target);
    return typeof got === 'string' ? got : null;
  }

  private next(): void {
    while (this.running < FRAME_READS && this.waiting.length) {
      const job = this.waiting.shift()!;
      this.running++;
      void this.read(job).catch(() => { this.known.set(job.url, null); return false; }).then((again) => {
        this.running--;
        // Slow once (a busy device): it gets one more try, and those who asked still wait for it.
        if (again) this.waiting.push(job);
        else {
          const ask = this.asked.get(job.url);
          this.asked.delete(job.url);
          ask?.done(this.known.get(job.url)?.url ?? null);
        }
        this.next();
      });
    }
  }

  /** Reads one file. True: it was slow this time, and is to be read again. */
  private async read({ url, target, file }: { url: string; target: string; file: FileBytes | null }): Promise<boolean> {
    let frame = await loadFrame(url);
    if (frame?.refused && file) {
      const data = await file().catch(() => null);
      if (data) {
        const type = VIDEO_TYPES[target.slice(target.lastIndexOf('.') + 1).toLowerCase()] ?? '';
        const own = URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type }));
        frame = (await loadFrame(own)) ?? frame;
        URL.revokeObjectURL(own);
      }
    }
    const again = !!frame?.late && !this.slow.has(url);
    if (again) this.slow.add(url);
    else this.known.set(url, frame);
    // Every link that asked learns the size, while it still means this file (another map may be open by now).
    if (frame) for (const a of this.asked.get(url)?.by ?? []) if (a.pics.url(a.target) === url) this.learned(a.target, frame.size, a.pics);
    return again;
  }
}

/**
 * Gives the videos drawn in a text under [root] (attach/markup.ts, .fn-video) their first frames, read now or when they
 * are. [unsized]: only those whose line does not say their shape, which have to be read to lay the text out.
 */
export function fillVideos(root: Element, pics: Pictures | undefined, unsized = false): void {
  if (!pics?.frame) return;
  for (const box of Array.from(root.querySelectorAll<HTMLElement>(unsized ? '.fn-video[data-natural]' : '.fn-video'))) {
    if (box.dataset.poster) continue;
    const show = (url: string | null): void => {
      if (!url) return;
      box.dataset.poster = url;
      box.style.backgroundImage = `url("${url}")`;
      box.classList.add('fn-has-frame');
    };
    const got = pics.frame(box.dataset.embed ?? '');
    if (got === null || typeof got === 'string') show(got);
    else void got.then(show);
  }
}

/** What a drawn picture [img] takes up: the box that crops it when it is cropped (attach/markup.ts), else itself. */
export const pictureBoxOf = (img: HTMLElement): HTMLElement => img.parentElement?.closest<HTMLElement>('.fn-crop') ?? img;

/** The first drawn picture under [root] as what it takes up (document order puts a crop box before its picture). */
export const firstPictureBox = (root: Element): HTMLElement | null => root.querySelector<HTMLElement>('.fn-crop, img.fn-img');

/** A picture that cannot be read (damaged, or a type this app cannot show) gets the gray card, not a broken icon. */
export function cardOnError(img: HTMLImageElement): void {
  img.addEventListener('error', () => {
    if (!img.getAttribute('src')) return;
    const card = img.ownerDocument.createElement('div');
    card.className = 'fn-missing';
    card.textContent = `Cannot show: ${img.alt || img.dataset.embed || ''}`;
    // (A cropped picture's box goes with it.) It keeps its place among the pictures of a Node's title (they are counted
    // there: space/titlepictures.ts).
    const drawn = pictureBoxOf(img);
    if (drawn.dataset.forma) card.dataset.forma = drawn.dataset.forma;
    drawn.replaceWith(card);
  });
}

/** The player of the video or audio file at [src], with its controls; it starts by itself where the app lets it. */
export function mediaPlayer(doc: Document, kind: 'video' | 'audio', src: string): HTMLMediaElement {
  const media = doc.createElement(kind);
  media.controls = true;
  media.autoplay = true;
  media.preload = 'metadata';
  if (media instanceof HTMLVideoElement) media.playsInline = true;
  media.src = src;
  return media;
}

/**
 * Reads the own size of pictures whose line does not say it, by loading the file. [learned] hears each size once it is
 * known. A file that would not load is not asked for again (every draw would otherwise start another load).
 */
export class SizeReader {
  private readonly reading = new Set<string>();
  private readonly unreadable = new Set<string>();

  constructor(private readonly pictures: Pictures, private readonly learned: (target: string, size: Size) => void) {}

  /** Reads the size of [target] unless it is known or being read. */
  read(target: string): void {
    const url = this.pictures.url(target);
    if (!url || this.pictures.natural(target) || this.reading.has(url) || this.unreadable.has(url)) return;
    this.reading.add(url);
    void this.load(url).then((size) => {
      this.reading.delete(url);
      if (size) this.learned(target, size);
      else this.unreadable.add(url);
    });
  }

  /** The size of [target], known or read now; null when it cannot be (the vault lacks it, or it is no picture). */
  ask(target: string): Promise<Size | null> {
    const known = this.pictures.natural(target), url = this.pictures.url(target);
    return known || !url ? Promise.resolve(known) : this.load(url);
  }

  private load(url: string): Promise<Size | null> {
    if (typeof Image === 'undefined') return Promise.resolve(null);
    return new Promise((done) => {
      const img = new Image();
      img.onload = () => done(img.naturalWidth > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : null);
      img.onerror = () => done(null);
      img.src = url;
    });
  }
}

/** Done once the picture at [url] can be put on screen at once, so that swapping it in does not flash. */
export function decoded(url: string): Promise<void> {
  if (typeof Image === 'undefined') return Promise.resolve();
  const img = new Image();
  img.src = url;
  return img.decode().catch(() => undefined);
}
