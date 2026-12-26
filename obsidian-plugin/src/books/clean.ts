// What may come out of a book onto a page (docs/design/read-books.md §6). A book is a stranger's web page, and code in
// Obsidian on a computer can reach every file, so a chapter is never handed to the browser as it is. What is on the lists
// here is copied, name by name, into a plain tree; whatever is not on them is not there. draw.ts makes the page from that
// tree, and from nothing else. So a script, a style, a frame, a form, an event (onclick=) or an address that loads
// something has no way through, also one nobody thought of.

import { type El, first, readMarkup, wordsOf } from './markup';

/** Where a link goes: a place in this book ([path] as the zip has it, [anchor] '' for its start), or outside. */
export type BookLink = { path: string; anchor: string } | { web: string };
/** [anchor]: the name links call this place by. [picture]: a picture of this book, by its path (an img without it shows its words only). */
export interface CleanEl { tag: string; attrs: Record<string, string>; anchor?: string; link?: BookLink; picture?: string; kids: Clean[] }
export type Clean = CleanEl | string;

/** The elements that are copied. */
export const TAGS: ReadonlySet<string> = new Set(('a abbr aside b bdi bdo blockquote br caption cite code col colgroup dd del dfn div dl dt em figcaption figure '
  + 'h1 h2 h3 h4 h5 h6 header hr i img ins kbd li mark ol p pre q rb rp rt rtc ruby s samp section small span strong sub sup table tbody td tfoot th thead tr u ul var wbr').split(' '));
/** The attributes that are copied, and what their value has to look like. Links, pictures and names of places are not attributes here. */
export const ATTRS: ReadonlyMap<string, RegExp> = new Map([
  ['alt', /^[^]*$/], ['lang', /^[a-z0-9-]{1,35}$/i], ['dir', /^(?:ltr|rtl|auto)$/], ['colspan', /^[1-9]\d?$/], ['rowspan', /^[1-9]\d{0,3}$/],
  ['hidden', /^$/], ['start', /^-?\d{1,6}$/], ['value', /^-?\d{1,6}$/], ['reversed', /^$/], ['type', /^[1aAiI]$/],
]);
/** The element an attribute belongs to; the others go with any. */
const OWNER: Record<string, string[]> = { alt: ['img'], colspan: ['td', 'th'], rowspan: ['td', 'th'], start: ['ol'], reversed: ['ol'], type: ['ol'], value: ['li'] };
/** Not copied, and what is in them neither. */
const GONE = new Set(('script style template iframe frame frameset noframes applet embed video audio source track canvas map head title meta link base '
  + 'input select textarea button option optgroup datalist output progress meter dialog annotation annotation-xml').split(' '));
/** Not copied, but their words are a block of their own. */
const BLOCK = new Set('address article body center details dir fieldset footer form hgroup html legend main menu nav search summary'.split(' '));
/** Old names for what is on the list. */
const NOW: Record<string, string> = { strike: 's', tt: 'code', acronym: 'abbr' };
/** The longest words for a picture, and the longest address, that are taken. */
const ALT = 1000, LONG = 4000;

/** What a chapter can point at. */
export interface BookFiles {
  /** The path of the chapter itself. */
  path: string;
  /** The picture at this path as the zip has it, null when there is none that can be shown. */
  picture(path: string): string | null;
  /** The chapter at this path as the zip has it, null when there is none. */
  chapter(path: string): string | null;
}

/** [href], written in the file [base], as a path in the zip. [asWritten]: %20 stays %20. */
export function resolvePath(base: string, href: string, asWritten = false): string {
  let path = href.split(/[?#]/)[0];
  if (!asWritten) { try { path = decodeURIComponent(path); } catch { /* a % that is only a %: as it is written */ } }
  path = path.replace(/\\/g, '/'); // (zip.ts does the same with the names in the zip)
  const parts = path.startsWith('/') ? [] : base.split('/').slice(0, -1);
  for (const p of path.split('/')) { if (p === '..') parts.pop(); else if (p !== '.' && p !== '') parts.push(p); }
  return parts.join('/');
}

/** What [find] has for [href], written in the file [base]: some zips have a%20b.xhtml for a name where others have a space. */
export const atHref = <T>(base: string, href: string, find: (path: string) => T | null): T | null => find(resolvePath(base, href)) ?? (href.includes('%') ? find(resolvePath(base, href, true)) : null);

/** Where [href] goes, or null: only https, http, mailto, and places in the book. */
export function linkOf(href: string, files: BookFiles): BookLink | null {
  if (href.length > LONG) return null;
  // (A browser reads "java\nscript:" as javascript:, so what it passes over is taken out before looking what kind it is.)
  const h = [...href].filter((c) => c > ' ' && c !== '\u007f').join(''), written = href.trim();
  if (h === '') return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(h)) {
    let url: URL;
    try { url = new URL(written); } catch { return null; }
    return ['https:', 'http:', 'mailto:'].includes(url.protocol) ? { web: url.href } : null;
  }
  if (/^[\\/]{2}/.test(h)) return null; // another site, by the protocol of this page
  const hash = written.indexOf('#'), path = hash === 0 ? files.path : atHref(files.path, written, (p) => files.chapter(p));
  if (path === null) return null;
  let anchor = hash < 0 ? '' : written.slice(hash + 1);
  try { anchor = decodeURIComponent(anchor); } catch { /* as it is written */ }
  return { path, anchor };
}

/** The chapter in [text] as a tree that can be drawn: one div, with the language and direction of the whole. */
export function cleanChapter(text: string, files: BookFiles): CleanEl {
  const root = readMarkup(text, true);
  const html = root.kids.find((k): k is El => typeof k !== 'string' && k.tag === 'html') ?? root;
  const body = html.kids.find((k): k is El => typeof k !== 'string' && k.tag === 'body') ?? html;
  const out: CleanEl = { tag: 'div', attrs: { ...attrsOf(html, 'div'), ...attrsOf(body, 'div') }, kids: [] };
  if (body.attrs.get('id')) out.anchor = body.attrs.get('id');
  // (What is written before the body is part of it too.)
  const inside = (e: El): El['kids'] => e.kids.flatMap((k) => (k === html || k === body ? inside(k) : typeof k === 'string' && e !== body && k.trim() === '' ? [] : [k]));
  copy({ tag: '', attrs: new Map(), kids: inside(root) }, out.kids, files);
  return out;
}

function attrsOf(from: El, tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, looks] of ATTRS) {
    if (Object.keys(OWNER).includes(name) && !OWNER[name].includes(tag)) continue;
    const written = from.attrs.get(name) ?? (name === 'lang' ? from.attrs.get('xml:lang') : undefined);
    if (written === undefined) continue;
    const value = name === 'alt' ? written.slice(0, ALT) : name === 'reversed' || name === 'hidden' ? '' : written.trim();
    if (looks.test(value)) out[name] = value;
  }
  return out;
}

const pictureAt = (href: string | undefined, files: BookFiles): string | null =>
  href === undefined || /^\s*(?:[a-z][a-z0-9+.-]*:|[\\/]{2})/i.test(href) ? null : atHref(files.path, href.trim(), (p) => files.picture(p));

/** Nothing to see, only a place that links go to. */
const spot = (anchor: string): CleanEl => ({ tag: 'span', attrs: {}, anchor, kids: [] });

/** Copies what is in [from] to the end of [to]. */
function copy(from: El, to: Clean[], files: BookFiles): void {
  for (const k of from.kids) {
    if (typeof k === 'string') { to.push(k); continue; }
    if (GONE.has(k.tag)) continue;
    const anchor = k.attrs.get('id') || (k.tag === 'a' ? k.attrs.get('name') : '') || '';
    // What a book hides is drawn hidden, not left out: it can be a note that a link shows. [out]: where what is made of [k] goes, when it is not an element of its own.
    const hidden = k.attrs.has('hidden'), out: Clean[] = hidden ? [] : to;
    const done = (): void => { if (hidden) to.push({ tag: 'span', attrs: { hidden: '' }, kids: out }); };
    if (k.tag === 'svg' || k.tag === 'image') { drawing(k, out, files); done(); continue; }
    if (k.tag === 'switch') { const other = first(k, 'default'); if (other) copy(other, out, files); done(); continue; } // (its cases are for what is not drawn here)
    const photo = k.tag === 'object' ? pictureAt(k.attrs.get('data'), files) : null;
    if (photo !== null) { if (anchor) out.push(spot(anchor)); out.push({ tag: 'img', attrs: {}, picture: photo, kids: [] }); done(); continue; }
    const tag = Object.keys(NOW).includes(k.tag) ? NOW[k.tag] : BLOCK.has(k.tag) ? 'div' : k.tag;
    if (!TAGS.has(tag) && !hidden) {
      if (anchor) to.push(spot(anchor));
      copy(k, to, files);
      continue;
    }
    const el: CleanEl = { tag: TAGS.has(tag) ? tag : 'span', attrs: attrsOf(k, tag), kids: [] };
    if (anchor) el.anchor = anchor;
    if (tag === 'a') {
      const link = linkOf(k.attrs.get('href') ?? k.attrs.get('xlink:href') ?? '', files);
      if (link) el.link = link; else el.tag = 'span';
    }
    if (tag === 'img') {
      const picture = pictureAt(k.attrs.get('src'), files);
      if (picture !== null) el.picture = picture;
    } else copy(k, el.kids, files);
    to.push(el);
  }
}

/** Whether there is anything to see in [el]. */
const shows = (el: CleanEl): boolean => el.tag === 'img' || el.kids.some((k) => (typeof k === 'string' ? k.trim() !== '' : shows(k)));
const links = (el: CleanEl): boolean => el.link !== undefined || el.kids.some((k) => typeof k !== 'string' && links(k));

/** What a drawing only defines, to be used elsewhere in it. */
const DEFINED = new Set(['defs', 'clippath', 'mask', 'pattern', 'symbol', 'marker']);

/** A drawing (svg) is not copied: covers are often a photo in one, and that photo is shown, and the words in it; else its title. */
function drawing(svg: El, to: Clean[], files: BookFiles): void {
  const photos: CleanEl[] = [], words: CleanEl[] = [];
  let title = svg.attrs.get('aria-label') ?? '';
  const look = (e: El, link: BookLink | null): void => {
    const anchor = e.attrs.get('id');
    if (anchor) to.push(spot(anchor));
    const linked = (el: CleanEl): CleanEl => (link ? { tag: 'a', attrs: {}, link, kids: [el] } : el);
    const href = e.attrs.get('href') ?? e.attrs.get('xlink:href');
    const picture = e.tag === 'image' ? pictureAt(href, files) : null;
    if (picture !== null) photos.push(linked({ tag: 'img', attrs: {}, picture, kids: [] }));
    if (e.tag === 'title' && !title) title = wordsOf(e);
    if (e.tag === 'foreignobject' || e.tag === 'text') { // a piece of page in it, or a line of words
      const page: CleanEl = { tag: e.tag === 'text' ? 'span' : 'div', attrs: {}, kids: [] };
      copy(e, page.kids, files);
      if (shows(page)) words.push(link && !links(page) ? linked(page) : page); else to.push(page);
      return;
    }
    const goes = e.tag === 'a' && href !== undefined ? linkOf(href, files) : link;
    for (const k of e.kids) {
      if (typeof k === 'string' || DEFINED.has(k.tag)) continue;
      const before = photos.length + words.length;
      look(k, goes);
      if (e.tag === 'switch' && photos.length + words.length > before) break; // the same thing in other ways: only one is shown
    }
  };
  look(svg, null);
  const alt = title ? { alt: title.slice(0, ALT) } : null;
  if (photos.length > 0) {
    for (const p of photos) { if (alt) Object.assign(p.link ? (p.kids[0] as CleanEl).attrs : p.attrs, alt); to.push(p); }
  }
  words.forEach((w, i) => { if (i > 0) to.push(' '); to.push(w); });
  if (photos.length === 0 && words.length === 0 && alt) to.push({ tag: 'img', attrs: alt, kids: [] });
}
