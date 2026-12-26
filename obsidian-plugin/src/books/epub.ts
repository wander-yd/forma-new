// An EPUB taken apart (docs/design/read-books.md §6): its title, its reading order, its table of contents, and each chapter
// cleaned (clean.ts). Only reads; the book is never changed. Nothing here is a page: reader and card draw from this.

import { type CleanEl, atHref, cleanChapter, resolvePath } from './clean';
import { type El, all, decodeText, first, lettersOf, readMarkup, titleOf, wordsOf } from './markup';
import { type Chapter, asLogged, countedText, headingMarkup, withoutComments } from './percent';
import { type BookPicture, bookPicture } from './picture';
import { BookError, Zip } from './zip';

/** A line of the table of contents: [level] from 0, [chapter] null for a heading that leads nowhere. */
export interface TocLine { label: string; level: number; chapter: number | null; anchor: string }

/** [name]: its heading, or its line in the table of contents, to show; '' when it has neither. */
export interface BookChapter extends Chapter {
  name: string;
  /** It cannot be read: chapter(i) throws. The rest of the book can. */
  damaged: boolean;
}

export interface Book {
  title: string;
  /** Several with 、 between them, as Reading Log writes them; '' when the book does not say. */
  author: string;
  /** The files in the reading order that are there. */
  chapters: BookChapter[];
  /** As the book has it; else the chapters that have a heading. */
  toc: TocLine[];
  /** The path of the picture on its cover. */
  cover: string | null;
  /** Every page has its own fixed look (a comic, a picture book): this small reader cannot show it well. */
  fixed: boolean;
  /** Chapter [i] (its index in [chapters]), ready to be drawn (draw.ts). */
  chapter(i: number): CleanEl;
  /** The picture at [path]; null when it is not there, damaged, of a kind that is not shown (svg), or far too large. */
  picture(path: string): BookPicture | null;
}

const HEADING = 300;
/** The attribute [name] of [el], without the spaces and line ends some books have around it. */
const said = (el: El, name: string): string => (el.attrs.get(name) ?? '').trim();
const PICTURE = /\.(?:png|jpe?g|jfif|gif|webp|bmp)$/i;
/** A page that is only a picture or a drawing has no words for the count, nor a heading (Reading Log passes over it). */
const SVG = /\.svg$/i;
/** One space where there are several. */
const tidy = (s: string): string => s.replace(/\s+/g, ' ').trim().slice(0, HEADING);
/** How a file is locked that is only a font, which is not read anyway. */
const FONT_LOCKS = ['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC'];

/** The book in [bytes]. Throws BookError when it cannot be shown. */
export function openBook(bytes: Uint8Array, phone: boolean): Book {
  const zip = new Zip(bytes, phone);
  /** The path [href] in [base] has in the zip, or would have. */
  const located = (base: string, href: string): string => atHref(base, href.trim(), (p) => zip.find(p)) ?? resolvePath(base, href.trim());
  const read = (path: string): Uint8Array | null => { const name = zip.find(path); return name === null ? null : zip.read(name); };
  /** A file of the book as text; null when it is not there. */
  const text = (path: string): string | null => { const b = read(path); return b && decodeText(b); };
  const xml = (path: string): El | null => { const t = text(path); return t === null ? null : readMarkup(t, false); };

  const container = xml('META-INF/container.xml');
  // (A book can come in more than one form, a PDF beside it for one: the one that says it is an EPUB, else the first.)
  const roots = (container ? all(container, 'rootfile') : []).flatMap((r) => { const path = zip.find(said(r, 'full-path')); return path === null ? [] : [{ path, epub: said(r, 'media-type') === 'application/oebps-package+xml' }]; });
  const opf = (roots.find((r) => r.epub) ?? roots.find((r) => /\.opf$/i.test(r.path)) ?? roots[0])?.path ?? zip.names().find((n) => /\.opf$/i.test(n));
  const pkg = opf === undefined ? null : xml(opf);
  if (opf === undefined || !pkg) throw new BookError('damaged');

  interface Item { path: string; type: string; properties: string[] }
  const items = new Map<string, Item>();
  for (const i of all(first(pkg, 'manifest') ?? pkg, 'item')) {
    const id = said(i, 'id');
    if (id !== '') items.set(id, { path: located(opf, said(i, 'href')), type: said(i, 'media-type'), properties: said(i, 'properties').split(/\s+/) });
  }
  const spine = first(pkg, 'spine') ?? pkg;
  const order = all(spine, 'itemref').flatMap((r) => { const item = items.get(said(r, 'idref')); return item ? [{ item, linear: said(r, 'linear') !== 'no' }] : []; });

  const locked = new Set(lockedFiles(xml('META-INF/encryption.xml')).map((uri) => located('', uri)));
  const drawn = new Set([...items.values()].filter((i) => /^image\/(?!svg)/i.test(i.type)).map((i) => i.path));
  const isPicture = (path: string): boolean => PICTURE.test(path) || drawn.has(path);
  if (order.some((o) => locked.has(o.item.path))) throw new BookError('locked');

  // The chapters are counted now, all of them: a percent needs them. Their text is not kept.
  // (A file can be in the order many times: it is counted once, or a small book could take minutes.)
  const chapters: BookChapter[] = [], counted = new Map<string, Pick<BookChapter, 'chars' | 'heading' | 'name' | 'damaged'>>();
  order.forEach(({ item, linear }, i) => {
    const path = zip.find(item.path);
    if (path === null) return;
    let c = counted.get(path);
    if (!c) {
      let b: Uint8Array | null = null, damaged = false;
      try { if (!isPicture(path)) b = read(path); } catch (e) {
        if (!(e instanceof BookError) || e.why !== 'damaged') throw e;
        damaged = true;
      }
      if (SVG.test(path)) b = null; // (read only to know whether it can be)
      const html = b ? decodeText(b) : '', logged = b ? asLogged(b) : '';
      c = { damaged, chars: countedText(logged).length, heading: countedText(headingMarkup(logged)).slice(0, HEADING), name: titleOf(readMarkup(headingMarkup(withoutComments(html)), true)).slice(0, HEADING) };
      counted.set(path, c);
    }
    chapters.push({ path, spine: i + 1, linear, ...c });
  });
  if (chapters.every((c) => c.damaged)) throw new BookError('damaged');
  const at = new Map<string, number>();
  chapters.forEach((c, i) => { if (!at.has(c.path)) at.set(c.path, i); });

  // The tables of contents, each file once. One that is damaged is as good as none: the book itself can be read.
  // [log]: as Reading Log reads it, null when it does not take it.
  const tables = new Map<string, { nav: boolean; log: El | null; tree: El }>(), named = items.get(said(spine, 'toc'));
  for (const i of items.values()) {
    const nav = i.properties.includes('nav'), log = nav || i.type === 'application/x-dtbncx+xml';
    if (tables.has(i.path) || !(log || i === named || /\.ncx$/i.test(i.path))) continue;
    let b: Uint8Array | null = null;
    try { b = read(i.path); } catch { /* damaged */ }
    if (!b) continue;
    const t = decodeText(b), other = asLogged(b), tree = readMarkup(t, nav);
    tables.set(i.path, { nav, log: !log ? null : other === t ? tree : readMarkup(other, nav), tree });
  }
  const from = (path: string, href: string | undefined): Pick<TocLine, 'chapter' | 'anchor'> => {
    href = href?.trim();
    if (!href) return { chapter: null, anchor: '' };
    const file = href.startsWith('#') ? path : zip.find(located(path, href)), hash = href.indexOf('#');
    let anchor = hash < 0 ? '' : href.slice(hash + 1);
    try { anchor = decodeURIComponent(anchor); } catch { /* as it is written */ }
    return { chapter: file === null ? null : at.get(file) ?? null, anchor };
  };
  let toc: TocLine[] = [];
  for (const nav of [true, false]) for (const [path, t] of tables) if (toc.length === 0 && t.nav === nav) toc = (nav ? navLines : ncxLines)(t.tree, (href) => from(path, href));
  // A chapter's own heading counts first (a table of contents is often wrong), then the first link to its file: the log
  // takes every link of both kinds of table, in the order of the package, and what is the end of a book hangs on it.
  // (It passes over a link without letters, that here can still give the name to show: a picture.)
  const headings = new Map<string, string>(), names = new Map<string, string>();
  const call = (lines: TocLine[]): void => {
    for (const l of lines) {
      const file = l.chapter === null ? null : chapters[l.chapter].path;
      if (file !== null && !names.has(file)) names.set(file, l.label.slice(0, HEADING));
    }
  };
  call(toc);
  for (const [path, t] of tables) {
    call((t.nav ? navLines : ncxLines)(t.tree, (href) => from(path, href)));
    if (!t.log) continue;
    const links = t.nav ? all(t.log, 'a').map((a) => ({ letters: tidy(lettersOf(a)), ...from(path, a.attrs.get('href')) }))
      : ncxLines(t.log, (src) => from(path, src)).map((l) => ({ ...l, letters: l.label }));
    for (const l of links) {
      if (l.chapter === null) continue;
      const file = chapters[l.chapter].path;
      if (l.letters && !headings.has(file)) headings.set(file, l.letters.slice(0, HEADING));
    }
  }
  for (const c of chapters) {
    if (!c.name) c.name = names.get(c.path) ?? '';
    if (!c.heading && !isPicture(c.path) && !SVG.test(c.path)) c.heading = headings.get(c.path) ?? '';
  }
  if (toc.length === 0) toc = chapters.flatMap((c, i) => (c.name ? [{ label: c.name, level: 0, chapter: i, anchor: '' }] : []));

  const pictures = new Map<string, BookPicture | null>();
  const picture = (path: string): BookPicture | null => {
    if (!isPicture(path)) return null;
    let b: Uint8Array | null = null;
    try { b = zip.read(path); } catch { /* one damaged picture is no damaged book */ }
    return b && bookPicture(b);
  };
  /** Whether it can be shown is asked once; the bytes are not kept. */
  const shown = (path: string): string | null => {
    const name = zip.find(path);
    if (name === null) return null;
    let p = pictures.get(name);
    if (p === undefined) { p = picture(name); pictures.set(name, p && { ...p, bytes: new Uint8Array(0) }); }
    return p && name;
  };

  const chapter = (i: number): CleanEl => {
    const c = chapters[i];
    if (!c) throw new RangeError(`no chapter ${i}`);
    if (isPicture(c.path)) return { tag: 'div', attrs: {}, kids: shown(c.path) === null ? [] : [{ tag: 'img', attrs: {}, picture: c.path, kids: [] }] };
    return cleanChapter(text(c.path) ?? '', { path: c.path, picture: shown, chapter: (p) => { const name = zip.find(p); return name !== null && at.has(name) ? name : null; } });
  };

  const metadata = first(pkg, 'metadata') ?? pkg, metas = all(metadata, 'meta');
  const meta = (name: string): string | undefined => metas.find((m) => said(m, 'name') === name)?.attrs.get('content')?.trim();
  const cover = (): string | null => {
    const id = meta('cover');
    const named = [...items.values()].find((i) => i.properties.includes('cover-image')) ?? (id === undefined ? undefined : items.get(id));
    const path = named && shown(named.path);
    if (path) return path;
    // Else the picture of a first page that has little else on it.
    return chapters[0].damaged || chapters[0].chars > 50 ? null : pictureIn(chapter(0));
  };

  return {
    title: wordsOf(first(metadata, 'title')),
    author: all(metadata, 'creator').map(wordsOf).filter(Boolean).join('、'),
    chapters, toc, cover: cover(),
    fixed: metas.some((m) => m.attrs.get('property') === 'rendition:layout' && wordsOf(m) === 'pre-paginated') || meta('fixed-layout') === 'true',
    chapter,
    picture: (path) => { const name = zip.find(path); return name === null ? null : picture(name); },
  };
}

function pictureIn(el: CleanEl): string | null {
  if (el.picture !== undefined) return el.picture;
  for (const k of el.kids) { const p = typeof k === 'string' ? null : pictureIn(k); if (p !== null) return p; }
  return null;
}

/** The files a shop has locked (DRM), from META-INF/encryption.xml. Fonts that are only scrambled are none. */
function lockedFiles(encryption: El | null): string[] {
  const out: string[] = [];
  for (const e of encryption ? all(encryption, 'encrypteddata') : []) {
    if (FONT_LOCKS.includes(first(e, 'encryptionmethod')?.attrs.get('algorithm') ?? '')) continue;
    const uri = first(e, 'cipherreference')?.attrs.get('uri');
    if (uri) out.push(uri);
  }
  return out;
}

type Goes = (href: string | undefined) => Pick<TocLine, 'chapter' | 'anchor'>;

/** EPUB 3: a page with lists in lists. */
function navLines(root: El, goes: Goes): TocLine[] {
  const navs = all(root, 'nav');
  // (One that says it is something else, as places or page numbers, is not taken for it.)
  const nav = navs.find((n) => said(n, 'epub:type').split(/\s+/).includes('toc')) ?? navs.find((n) => said(n, 'epub:type') === '') ?? (navs.length === 0 ? root : null);
  const out: TocLine[] = [];
  const list = (ol: El, level: number): void => {
    for (const li of ol.kids) {
      if (typeof li === 'string' || li.tag !== 'li') continue;
      const inner = li.kids.find((k): k is El => typeof k !== 'string' && k.tag === 'ol');
      const own: El = { ...li, kids: li.kids.filter((k) => k !== inner) }, a = first(own, 'a'), label = titleOf(a ?? own);
      if (label) out.push({ label, level, ...goes(a?.attrs.get('href')) });
      if (inner) list(inner, label ? level + 1 : level);
    }
  };
  const ol = nav && first(nav, 'ol');
  if (ol) list(ol, 0);
  return out;
}

/** EPUB 2: the ncx file. */
function ncxLines(ncx: El, goes: Goes): TocLine[] {
  const out: TocLine[] = [];
  const points = (el: El, level: number): void => {
    for (const p of el.kids) {
      if (typeof p === 'string' || p.tag !== 'navpoint') continue;
      const child = (tag: string): El | undefined => p.kids.find((k): k is El => typeof k !== 'string' && k.tag === tag);
      const label = wordsOf(child('navlabel') ?? null);
      if (label) out.push({ label, level, ...goes(child('content')?.attrs.get('src')) });
      points(p, label ? level + 1 : level);
    }
  };
  const map = first(ncx, 'navmap');
  if (map) points(map, 0);
  return out;
}
