// Attachments as elements of the page, for every place that draws one: the picture and the grey "Missing" card on the
// map (a free picture, a picture among the words of a Node's title), what a picture that cannot be read turns into, the
// player of a video or audio file, and reading a picture's own size. What an attachment shows is shown.ts's answer.

import type { Rect } from './resize';
import type { Size } from './imagesize';
import { type Pictures, missingText } from './shown';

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

/** A picture that cannot be read (damaged, or a type this app cannot show) gets the gray card, not a broken icon. */
export function cardOnError(img: HTMLImageElement): void {
  img.addEventListener('error', () => {
    if (!img.getAttribute('src')) return;
    const card = img.ownerDocument.createElement('div');
    card.className = 'fn-missing';
    card.textContent = `Cannot show: ${img.alt || img.dataset.embed || ''}`;
    // It keeps its place among the pictures of a Node's title (they are counted there: space/titlepictures.ts).
    if (img.dataset.forma) card.dataset.forma = img.dataset.forma;
    img.replaceWith(card);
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
