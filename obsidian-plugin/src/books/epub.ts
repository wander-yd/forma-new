// An EPUB taken apart (docs/design/read-books.md §6): its title, its reading order, its table of contents, and each chapter
// cleaned (clean.ts). Only reads; the book is never changed. Nothing here is a page: reader and card draw from this.

import { imageSize, type Size } from '../attach/imagesize';
import { type CleanEl, atHref, cleanChapter, resolvePath } from './clean';
import { type El, all, decodeText, first, lettersOf, plain, readMarkup, wordsOf } from './markup';
import { type Chapter, countedText, headingMarkup } from './percent';
import { BookError, Zip } from './zip';

/** A line of the table of contents: [level] from 0, [chapter] null for a heading that leads nowhere. */
export interface TocLine { label: string; level: number; chapter: number | null; anchor: string }

/** [name]: its heading, or its line in the table of contents, to show; '' when it has neither. */
export interface BookChapter extends Chapter { name: string }

/** A picture of a book, safe to put in an img: what it is was read from its first bytes, not from its name. */
export interface BookPicture { bytes: Uint8Array; type: string; size: Size }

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

/** A picture with more pixels than this takes hundreds of MB once shown, however small its file is. */
const MAX_PIXELS = 50_000_000;
const HEADING = 300;
const PICTURE = /\.(?:png|jpe?g|jfif|gif|webp|bmp)$/i;
/** A page that is only a picture or a drawing has no words for the count, nor a heading (Reading Log passes over it). */
const SVG = /\.svg$/i;
/** One space where there are several. */
const tidy = (s: string): string => s.replace(/\s+/g, ' ').trim().slice(0, HEADING);
/** How a file is locked that is only a font, which is not read anyway. */
const FONT_LOCKS = ['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC'];

/** What a picture is, by its first bytes. */
function typeOf(b: Uint8Array): string | null {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x47 && b[1] === 0x49) return 'image/gif';
  if (b[0] === 0x52 && b[1] === 0x49) return 'image/webp';
  return b[0] === 0x42 && b[1] === 0x4d ? 'image/bmp' : null;
}

/** The book in [bytes]. Throws BookError when it cannot be shown. */
export function openBook(bytes: Uint8Array, phone: boolean): Book {
  const zip = new Zip(bytes, phone);
  /** The path [href] in [base] has in the zip, or would have. */
  const located = (base: string, href: string): string => atHref(base, href, (p) => zip.find(p)) ?? resolvePath(base, href);
  /** A file of the book as text; null when it is not there. */
  const text = (path: string): string | null => {
    const name = zip.find(path), b = name === null ? null : zip.read(name);
    return b && decodeText(b);
  };
  const xml = (path: string): El | null => { const t = text(path); return t === null ? null : readMarkup(t, false); };

  const container = xml('META-INF/container.xml');
  const opf = zip.find((container && first(container, 'rootfile')?.attrs.get('full-path')) || '') ?? zip.names().find((n) => /\.opf$/i.test(n));
  const pkg = opf === undefined ? null : xml(opf);
  if (opf === undefined || !pkg) throw new BookError('damaged');

  interface Item { path: string; type: string; properties: string[] }
  const items = new Map<string, Item>();
  for (const i of all(first(pkg, 'manifest') ?? pkg, 'item')) {
    const id = i.attrs.get('id');
    if (id !== undefined) items.set(id, { path: located(opf, i.attrs.get('href') ?? ''), type: i.attrs.get('media-type') ?? '', properties: (i.attrs.get('properties') ?? '').split(/\s+/) });
  }
  const spine = first(pkg, 'spine') ?? pkg;
  const order = all(spine, 'itemref').flatMap((r) => { const item = items.get(r.attrs.get('idref') ?? ''); return item ? [{ item, linear: r.attrs.get('linear') !== 'no' }] : []; });

  const locked = new Set(lockedFiles(xml('META-INF/encryption.xml')).map((uri) => located('', uri)));
  const drawn = new Set([...items.values()].filter((i) => /^image\/(?!svg)/i.test(i.type)).map((i) => i.path));
  const isPicture = (path: string): boolean => PICTURE.test(path) || drawn.has(path);
  if (order.some((o) => locked.has(o.item.path))) throw new BookError('locked');

  // The chapters are counted now, all of them: a percent needs them. Their text is not kept.
  // (A file can be in the order many times: it is counted once, or a small book could take minutes.)
  const chapters: BookChapter[] = [], counted = new Map<string, Pick<BookChapter, 'chars' | 'heading' | 'name'>>();
  order.forEach(({ item, linear }, i) => {
    const path = zip.find(item.path);
    if (path === null) return;
    let c = counted.get(path);
    if (!c) {
      const html = isPicture(path) || SVG.test(path) ? '' : text(path) ?? '', h = headingMarkup(html);
      c = { chars: countedText(html).length, heading: tidy(plain(h.replace(/<[^<>]*>/g, ''))), name: wordsOf(readMarkup(h, true)).slice(0, HEADING) };
      counted.set(path, c);
    }
    chapters.push({ path, spine: i + 1, linear, ...c });
  });
  if (chapters.length === 0) throw new BookError('damaged');
  const at = new Map<string, number>();
  chapters.forEach((c, i) => { if (!at.has(c.path)) at.set(c.path, i); });

  // The tables of contents, each file once. One that is damaged is as good as none: the book itself can be read.
  const tables = new Map<string, { nav: boolean; tree: El }>();
  for (const i of items.values()) {
    const nav = i.properties.includes('nav');
    if (tables.has(i.path) || !(nav || i.type === 'application/x-dtbncx+xml')) continue;
    let t: string | null = null;
    try { t = text(i.path); } catch { /* damaged */ }
    if (t !== null) tables.set(i.path, { nav, tree: readMarkup(t, nav) });
  }
  const from = (path: string, href: string | undefined): Pick<TocLine, 'chapter' | 'anchor'> => {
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
  const labels = new Map<string, { heading: string; name: string }>();
  for (const [path, t] of tables) {
    const links = t.nav ? all(t.tree, 'a').map((a) => ({ label: wordsOf(a), letters: tidy(lettersOf(a)), ...from(path, a.attrs.get('href')) }))
      : ncxLines(t.tree, (src) => from(path, src)).map((l) => ({ ...l, letters: l.label }));
    for (const l of links) if (l.chapter !== null && l.label && !labels.has(chapters[l.chapter].path)) labels.set(chapters[l.chapter].path, { heading: l.letters, name: l.label.slice(0, HEADING) });
  }
  for (const c of chapters) {
    const label = labels.get(c.path);
    if (!label) continue;
    if (!c.name) c.name = label.name;
    if (!c.heading && !isPicture(c.path) && !SVG.test(c.path)) c.heading = label.heading.slice(0, HEADING);
  }
  if (toc.length === 0) toc = chapters.flatMap((c, i) => (c.name ? [{ label: c.name, level: 0, chapter: i, anchor: '' }] : []));

  const pictures = new Map<string, BookPicture | null>();
  const picture = (path: string): BookPicture | null => {
    if (!isPicture(path)) return null;
    let b: Uint8Array | null = null;
    try { b = zip.read(path); } catch { /* one damaged picture is no damaged book */ }
    const type = b && typeOf(b), size = b && imageSize(b);
    return b && type && size && size.w * size.h <= MAX_PIXELS ? { bytes: b, type, size } : null;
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
  const meta = (name: string): string | undefined => metas.find((m) => m.attrs.get('name') === name)?.attrs.get('content');
  const cover = (): string | null => {
    const id = meta('cover');
    const named = [...items.values()].find((i) => i.properties.includes('cover-image')) ?? (id === undefined ? undefined : items.get(id));
    const path = named && shown(named.path);
    if (path) return path;
    // Else the picture of a first page that has little else on it.
    return chapters[0].chars > 50 ? null : pictureIn(chapter(0));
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
  const nav = navs.find((n) => (n.attrs.get('epub:type') ?? '').split(/\s+/).includes('toc')) ?? navs[0] ?? root;
  const out: TocLine[] = [];
  const list = (ol: El, level: number): void => {
    for (const li of ol.kids) {
      if (typeof li === 'string' || li.tag !== 'li') continue;
      const inner = li.kids.find((k): k is El => typeof k !== 'string' && k.tag === 'ol');
      const own: El = { ...li, kids: li.kids.filter((k) => k !== inner) }, a = first(own, 'a'), label = wordsOf(a ?? own);
      if (label) out.push({ label, level, ...goes(a?.attrs.get('href')) });
      if (inner) list(inner, label ? level + 1 : level);
    }
  };
  const ol = first(nav, 'ol');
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
