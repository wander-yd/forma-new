// Makes the page of a chapter from what clean.ts let through: elements and attributes by name, words as words. There is no
// innerHTML here, and no address goes into the page but those of pictures made in this window (blob:). Links are not
// addresses either: a press tells the reader, which asks or goes. The lists are looked at a second time, so a mistake
// elsewhere still puts nothing else on the page.

import { ATTRS, type BookLink, type CleanEl, TAGS } from './clean';

export interface DrawBook {
  /** The address of the picture at [path], asked once for a chapter, made with URL.createObjectURL; null: its words are shown. */
  picture(path: string): string | null;
  /** A link was pressed. */
  follow(link: BookLink): void;
}

/** The names of places are kept under this, not as ids: an id of a book could be one of Obsidian's own. */
export const ANCHOR = 'data-place';

export function drawChapter(doc: Document, chapter: CleanEl, book: DrawBook): HTMLElement {
  // A picture is asked for once, however often the chapter has it: each time means unpacking it and a blob more.
  const urls = new Map<string, string | null>();
  const picture = (path: string): string | null => {
    let url = urls.get(path);
    if (url === undefined) { url = book.picture(path); urls.set(path, url); }
    return url;
  };
  return draw(doc, chapter, { picture, follow: (link) => { book.follow(link); } });
}

function draw(doc: Document, el: CleanEl, book: DrawBook): HTMLElement {
  const url = el.tag === 'img' && el.picture !== undefined ? book.picture(el.picture) : null;
  const img = el.tag === 'img' && url !== null && url.startsWith('blob:');
  const out = doc.createElement(el.tag === 'img' && !img ? 'span' : TAGS.has(el.tag) ? el.tag : 'span');
  for (const [name, value] of Object.entries(el.attrs)) if (ATTRS.get(name)?.test(value) && (name !== 'alt' || img)) out.setAttribute(name, value);
  if (el.anchor !== undefined) out.setAttribute(ANCHOR, el.anchor);
  if (img) out.setAttribute('src', url);
  else if (el.tag === 'img') out.append(el.attrs.alt ?? '');
  const link = el.link;
  if (link) {
    out.setAttribute('role', 'link');
    out.tabIndex = 0;
    out.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); book.follow(link); });
    out.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); book.follow(link); } });
  }
  for (const k of el.kids) out.append(typeof k === 'string' ? k : draw(doc, k, book)); // (one by one: a chapter can have more than fit in one call)
  return out;
}
