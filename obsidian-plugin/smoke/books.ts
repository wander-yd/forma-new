// The page side of smoke/books.mjs: the real books/epub.ts and books/draw.ts in a page, with made-up books.
import { openBook } from '../src/books/epub';
import { type BookLink } from '../src/books/clean';
import { ANCHOR, drawChapter } from '../src/books/draw';
import { DOT, attacks, makeBook, page } from '../src/books/book.samples';

const hits: string[] = [], followed: BookLink[] = [];
(window as unknown as { hit(n: string): void }).hit = (n) => { hits.push(n); };

/** Draws [body] as the chapter of a book. */
function draw(body: string): HTMLElement {
  const book = openBook(makeBook({ files: { 'c.xhtml': page(body), 'dot.png': DOT } }), false);
  const host = document.createElement('div');
  document.body.append(host);
  host.append(drawChapter(document, book.chapter(0), {
    picture: (path) => { const p = book.picture(path); return p && URL.createObjectURL(new Blob([p.bytes as BlobPart], { type: p.type })); },
    follow: (link) => { followed.push(link); },
  }));
  return host;
}

/** Presses, points at and focuses everything in [el]. */
function poke(el: HTMLElement): void {
  for (const e of el.querySelectorAll<HTMLElement>('*')) {
    for (const type of ['mouseover', 'click', 'auxclick', 'focus', 'error', 'load', 'toggle', 'animationstart']) e.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
    e.focus?.();
  }
}

(window as unknown as { books: object }).books = { hits, followed, draw, poke, attacks, ANCHOR, page };
