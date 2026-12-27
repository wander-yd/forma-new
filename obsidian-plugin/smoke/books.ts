// The page side of smoke/books.mjs: the real books/epub.ts, books/draw.ts and books/reader.ts in a page, with made-up books.
import { openBook } from '../src/books/epub';
import { type BookLink } from '../src/books/clean';
import { ANCHOR, drawChapter } from '../src/books/draw';
import { type OwnReading, readingOf } from '../src/books/ownprogress';
import { type Progress } from '../src/books/progressfile';
import { BookReader } from '../src/books/reader';
import { MarkFinder } from '../src/books/markplace';
import { BookMarks, OwnMarks } from '../src/books/ownmarks';
import { type MarkPlace, ownMarksName, parseMarks } from '../src/books/marks';
import { rangeBetween, spotAt } from '../src/books/spots';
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

/** The highlights files of this device, kept in the page (as the .reading folder has them). */
const markFiles = new Map<string, string>(), markStore = new Map<string, string>();
let ids = 0, lastColour: string | null = null;
const ownMarks = (): OwnMarks => new OwnMarks({
  kept: { get: (k) => markStore.get(k) ?? null, set: (k, v) => { markStore.set(k, v); } },
  id: () => 'pc', device: 'pc',
  read: async () => {
    const marks = [...markFiles].flatMap(([name, text]) => parseMarks(text, name, 'm') ?? []);
    return { marks, own: marks.filter((m) => m.file === ownMarksName('pc')), file: ownMarksName('pc') };
  },
  file: async () => ({
    path: ownMarksName('pc'),
    read: async () => markFiles.get(ownMarksName('pc')) ?? null,
    write: async (text) => { markFiles.set(ownMarksName('pc'), text); },
    putAside: async () => {},
  }),
  gone: async () => false,
  now: () => Date.now(),
  later: (run) => { const t = setTimeout(run, 10); return () => { clearTimeout(t); }; },
  failed: () => {}, damaged: () => {},
});

/** Opens the reader in a box of its own, as a tab would hold it; [forget]: this device has not read the book. */
async function read(forget = false, pictures: boolean | 'last' | 'closing' | 'sources' = false): Promise<void> {
  reader?.destroy();
  told = [];
  if (forget) { kept.clear(); readings = []; markFiles.clear(); markStore.clear(); }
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
    marking: (finder) => ({
      marks: new BookMarks(ownMarks(), () => 'clocks.epub', { md5: 'm', title: book.title, author: '' }, finder, () => `smoke-mark-${++ids}`),
      device: 'pc',
      lastColour: () => lastColour,
      rememberColour: (c) => { lastColour = c; },
    }),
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

// ---------------------------------------------------------------- highlights (books/markplace.ts, books/spots.ts)

/** A book that says the same things again and again, with ruby, marks in the middle of words, lists, and a note it hides. */
function markBook(): ReturnType<typeof openBook> {
  const say = (i: number): string => `<p>The tide <em>came</em> in. ${i % 3 === 0 ? 'The keeper counted the waves.' : 'No one was there.'} 他說<ruby>時計<rt>とけい</rt></ruby>壞了，沒有人會修。 ${i % 7 === 0 ? `Only on day ${i} was there light.` : ''}</p>\n   <ul><li>one</li><li>two &amp; three</li></ul>`;
  return openBook(makeBook({ files: { 'c1.xhtml': page(`<h1>One</h1>${Array.from({ length: 80 }, (_, i) => say(i)).join('\n')}<aside hidden="">The hidden note.</aside>`), 'c2.xhtml': page('<p>Two</p>') } }), false);
}

/** Selects [count] passages on a page of one width as a person would, writes them down, and finds them on a page of another width with a finder of its own. Says what went wrong. */
function marks(count: number): { named: number; wrong: string[]; ruby: string | undefined; hidden: string | undefined; outside: unknown } {
  const sides = [900, 330].map((width) => {
    const book = markBook(), host = document.createElement('div');
    host.style.width = `${width}px`;
    document.body.append(host);
    const root = drawChapter(document, book.chapter(0), { picture: () => null, follow: () => {} });
    host.append(root);
    return { root, finder: new MarkFinder(book.chapters, (i) => book.chapter(i)) };
  });
  const [pc, phone] = sides, selection = getSelection()!, wrong: string[] = [];
  const texts: Text[] = [];
  for (let w = document.createTreeWalker(pc.root, NodeFilter.SHOW_TEXT), n = w.nextNode(); n; n = w.nextNode()) if (n.parentElement!.getClientRects().length > 0) texts.push(n as Text);
  let seed = 7, named = 0;
  const rnd = (n: number): number => Math.floor(((seed = (seed * 16807) % 2147483647) / 2147483647) * n);
  const write = (r: Range): MarkPlace | null => {
    const from = spotAt(pc.root, r.startContainer, r.startOffset), to = spotAt(pc.root, r.endContainer, r.endOffset);
    return from && to && pc.finder.name(0, from, to);
  };
  const plain = (r: Range): string => { const c = r.cloneContents(); c.querySelectorAll('rt,[hidden]').forEach((e) => { e.remove(); }); return c.textContent!.replace(/[\s&]/g, ''); };
  for (let i = 0; i < count; i++) {
    const a = rnd(texts.length), b = Math.min(texts.length - 1, a + rnd(6));
    selection.setBaseAndExtent(texts[a], rnd(texts[a].length), texts[b], texts[b].length - (a === b ? 0 : rnd(texts[b].length)));
    const picked = selection.getRangeAt(0), m = write(picked);
    if (!m) { if (plain(picked) !== '' && !picked.commonAncestorContainer.parentElement!.closest('rt')) wrong.push(`not written: ${picked.toString()}`); continue; }
    named++;
    const at = phone.finder.find(JSON.parse(JSON.stringify(m)) as MarkPlace), there = at && rangeBetween(phone.root, at.from, at.to), here = at && rangeBetween(pc.root, at.from, at.to);
    if (!there || !here) { wrong.push(`not found: ${m.text}`); continue; }
    // (The same words at the same place: as many letters of the chapter before them.)
    const before = (root: Node, r: Range): number => { const x = document.createRange(); x.setStart(root, 0); x.setEnd(r.startContainer, r.startOffset); return plain(x).length; };
    if (plain(there) !== plain(picked) || before(phone.root, there) !== before(pc.root, picked) || plain(here) !== plain(picked)) wrong.push(`${m.text} at ${before(pc.root, picked)}: ${plain(there)} at ${before(phone.root, there)}`);
  }
  const of = (el: Element): Range => { const r = document.createRange(); r.selectNodeContents(el); return r; };
  const note = pc.root.querySelector<HTMLElement>('aside')!;
  note.hidden = false;
  const away = document.createRange();
  away.selectNodeContents(phone.root);
  return { named, wrong, ruby: write(of(pc.root.querySelector('ruby')!))?.text, hidden: write(of(note))?.text, outside: write(away) };
}

(window as unknown as { books: object }).books = { hits, followed, draw, poke, attacks, ANCHOR, page, marks };
(window as unknown as { reading: object }).reading = { read, clock, phoneRead, seen, webs, kept, told: () => told, check: () => reader!.check(), openAt: (chapter: string, at: number) => reader!.openAt({ chapter, at }),
  /** What this device's highlights file has. */
  marked: () => (parseMarks(markFiles.get(ownMarksName('pc')) ?? '{}', ownMarksName('pc'), 'm') ?? []).map((m) => `${m.deleted ? 'deleted ' : ''}${m.text} ${m.colour}${m.note ? ` "${m.note}"` : ''}`),
  /** The phone deletes every highlight this computer has. */
  phoneDeletes: () => {
    const marks = (parseMarks(markFiles.get(ownMarksName('pc')) ?? '{}', ownMarksName('pc'), 'm') ?? []).map((m) => ({ ...m.raw, deleted: true, changed: new Date(m.changed + 1).toISOString() }));
    markFiles.set('marks-phone.json', JSON.stringify({ format: 'reading-app-marks', version: 1, books: [{ md5: 'm', marks }] }));
  },
  painted: () => [...CSS.highlights].filter(([name]) => name.startsWith('forma-hl-')).map(([name, h]) => `${name.split('-').pop()}: ${[...h].map(String).join(' | ')}`).sort() };
