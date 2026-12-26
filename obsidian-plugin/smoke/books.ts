// The page side of smoke/books.mjs: the real books/epub.ts, books/draw.ts and books/reader.ts in a page, with made-up books.
import { openBook } from '../src/books/epub';
import { type BookLink } from '../src/books/clean';
import { ANCHOR, drawChapter } from '../src/books/draw';
import { type OwnReading, readingOf } from '../src/books/ownprogress';
import { type Progress } from '../src/books/progressfile';
import { BookReader } from '../src/books/reader';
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

// ---------------------------------------------------------------- the reader (books/reader.ts)

/** A picture taller than a page. */
function tall(): Uint8Array {
  const c = document.createElement('canvas');
  c.width = 300;
  c.height = 900;
  return Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), (x) => x.charCodeAt(0));
}

/** Three chapters of several pages, a contents page, a hidden note, and a word that is in one paragraph only. [pictures]: the first ends with tall pictures; 'last': the last is a line and those; 'closing': only those; 'sources': the last is what the book is made from. */
function longBook(pictures: boolean | 'last' | 'closing' | 'sources' = false): Uint8Array {
  const paragraphs = (c: number): string => Array.from({ length: 60 }, (_, i) => `<p id="p${i}">${c}-${i} The keeper of the clocks walked by the sea and counted the waves once more before the tide came in.${c === 2 && i === 40 ? ' A <em>light</em>house stood there.' : ''}</p>`).join('\n');
  return makeBook({
    title: 'The Clocks',
    files: {
      'c1.xhtml': page(`<h1>One</h1><p><a href="c3.xhtml#n">a note</a> <a href="https://a.example/x">the web</a></p><img src="dot.png" alt="dot"/>${paragraphs(1)}${pictures === true || pictures === 'last' || pictures === 'closing' ? '<p><img src="tall.png" alt="a"/></p><p><img src="tall2.png" alt="b"/></p><p><img src="tall3.png" alt="c"/></p>' : ''}`),
      'c2.xhtml': page(`<h1>Two</h1>${paragraphs(2)}${pictures === 'sources' ? '<p><a href="c3.xhtml">its source</a></p>' : ''}`),
      'c3.xhtml': page(pictures === 'last' || pictures === 'closing' ? `${pictures === 'last' ? '<p>The keeper.</p>' : ''}<p><img src="tall.png" alt="a"/></p><p><img src="tall2.png" alt="b"/></p>` : `<h1>${pictures === 'sources' ? 'References' : 'Three'}</h1>${paragraphs(3)}<aside id="n" hidden="">The hidden note.</aside>${pictures === 'sources' ? '<p><a href="c2.xhtml#p59">back up</a></p>' : ''}`),
      'nav.xhtml': page(`<nav xmlns:epub="http://www.idpf.org/2007/ops" epub:type="toc"><ol><li><a href="c1.xhtml">One</a></li><li><a href="c2.xhtml">Two</a></li><li><a href="c3.xhtml">${pictures === 'sources' ? 'References' : 'Three'}</a></li></ol></nav>`),
      'dot.png': DOT,
      ...(pictures === true || pictures === 'last' || pictures === 'closing' ? { 'tall.png': tall(), 'tall2.png': tall(), 'tall3.png': tall() } : {}),
    },
  });
}

const kept = new Map<string, string>(), webs: string[] = [];
const clock = { ahead: 0 };
let readings: Progress[] = [], reader: BookReader | null = null, told: OwnReading[] = [];

/** What the phone would write: chapter [spine] at [progression], read [ago] ms before now. */
function phoneRead(spine: number, progression: number, ago = 0, finished = false): void {
  readings = [{ md5: 'm', title: '', author: null, percent: Math.round((spine - 1 + progression) * 33), fraction: null, at: Date.now() - ago, finished, href: `OPS/c${spine}.xhtml`, spine, progression, file: 'progress-phone.json', device: null }];
}

/** Opens the reader in a box of its own, as a tab would hold it; [forget]: this device has not read the book. */
async function read(forget = false, pictures: boolean | 'last' | 'closing' | 'sources' = false): Promise<void> {
  reader?.destroy();
  told = [];
  if (forget) { kept.clear(); readings = []; }
  document.body.textContent = '';
  document.body.style.margin = '0';
  const host = document.createElement('div');
  host.style.cssText = 'width:600px;height:600px;max-width:100vw';
  document.body.append(host);
  const book = openBook(longBook(pictures), false);
  reader = new BookReader(host, book, 'm', {
    kept: { get: (k) => kept.get(k) ?? null, set: (k, v) => { kept.set(k, v); } },
    readings: async () => readings,
    progress: (own) => { told.push(readingOf(book, 'm', own, 'file')); },
    icon: (el, name) => { el.textContent = name; },
    web: (url) => { webs.push(url); },
    now: () => Date.now() + clock.ahead,
  });
  await reader.start();
  reader.focus();
}

/** The paragraphs seen on the page now, and whether any line of them is cut at a side. */
function seen(): { ids: string[]; cut: number } {
  const frame = document.querySelector('.fn-book-frame')!.getBoundingClientRect(), ids: string[] = [];
  let cut = 0;
  for (const p of document.querySelectorAll('.fn-book-flow p, .fn-book-flow h1, .fn-book-flow aside')) {
    for (const r of p.getClientRects()) {
      if (r.right <= frame.left + 1 || r.left >= frame.right - 1 || r.height === 0) continue;
      if (r.left < frame.left - 1 || r.right > frame.right + 1) cut++;
      ids.push(p.textContent!.split(' ')[0]);
    }
  }
  return { ids, cut };
}

(window as unknown as { books: object }).books = { hits, followed, draw, poke, attacks, ANCHOR, page };
(window as unknown as { reading: object }).reading = { read, clock, phoneRead, seen, webs, kept, told: () => told, check: () => reader!.check(), openAt: (chapter: string, at: number) => reader!.openAt({ chapter, at }) };
