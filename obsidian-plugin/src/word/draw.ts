// Makes the page of a Word file. docx-preview draws it aside, in a document that loads and runs nothing; only what safe.ts
// lets through is then copied, element by element, to the page. There is no innerHTML here, and no address goes into the
// page but those of the file's own pictures (blob:). Links are not addresses either: a press tells the viewer.

import { parseAsync, renderDocument } from 'docx-preview';
import type { HElement } from 'docx-preview';
import { bookPicture } from '../books/picture';
import { NOTE_FROM, NOTE_TO, sayMissing } from './missing';
import { WordError, openWord, wordError } from './open';
import { GONE, MATH_ATTRS, MATH_TAGS, TAGS, type WordLink, linkOf, mathValue, safeCss, safeSelector } from './safe';

/** Names of places are kept here, not as ids. */
export const PLACE = 'data-place';
const HTML = 'http://www.w3.org/1999/xhtml', MATHML = 'http://www.w3.org/1998/Math/MathML';

export interface WordPage {
  /** The styles of the file, only those that can load nothing. */
  css: string;
  body: DocumentFragment;
  /** The addresses of its pictures: revoke them when the page goes. */
  urls: string[];
}

export interface DrawWord {
  /** A phone: no pages, no page headers, the words follow the screen's width. */
  phone: boolean;
  follow(link: WordLink): void;
}

/** docx-preview's own element builder, making the elements in [aside] (a document with no window). */
const builder = (aside: Document) => function h(elem: HElement | Node | string): Node {
  // (What a file leaves out, a comment's author for one, comes as nothing.)
  if (elem === null || elem === undefined || typeof elem !== 'object') return aside.createTextNode(String(elem ?? ''));
  if ('nodeType' in elem) return elem as Node;
  const { ns, tagName, className, style, children, ...props } = elem as HElement;
  const kids = (to: Node): Node => { for (const c of children ?? []) to.appendChild(h(c)); return to; };
  if (tagName === '#fragment') return kids(aside.createDocumentFragment());
  if (tagName === '#comment') return aside.createComment('');
  const out = (ns ? aside.createElementNS(ns, tagName) : aside.createElement(tagName)) as HTMLElement;
  if (className) out.setAttribute('class', className);
  if (typeof style === 'string') out.setAttribute('style', style);
  else if (style) Object.assign(out.style, style);
  for (const [key, value] of Object.entries(props)) if (value !== undefined) (out as unknown as Record<string, unknown>)[key] = value;
  return kids(out);
};

/** The page of the Word file in [bytes], for the document [live]. Throws WordError. */
export async function drawWord(live: Document, bytes: Uint8Array, how: DrawWord): Promise<WordPage> {
  const urls: string[] = [];
  const done = (): void => { for (const url of urls) URL.revokeObjectURL(url); };
  try {
    const aside = live.implementation.createHTMLDocument('');
    const options = {
      className: 'docx', inWrapper: true, ignoreFonts: true, ignoreWidth: how.phone, ignoreHeight: how.phone, breakPages: !how.phone,
      renderHeaders: !how.phone, renderFooters: !how.phone, renderChanges: true, renderComments: true,
      // (A piece of web page inside the file would be put in a frame, where its code can reach this window.)
      renderAltChunks: false, experimental: false, useBase64URL: false, h: builder(aside),
    };
    const file = await parseAsync(openWord(bytes, how.phone, sayMissing), options);
    if (!file.documentPart) throw new WordError('damaged');
    // Every picture goes through here: only one that can be shown, and is not far too large, gets an address.
    const given = new Map<Blob, Promise<string>>();
    const address = async (blob: Blob): Promise<string> => {
      const picture = bookPicture(new Uint8Array(await blob.arrayBuffer()));
      if (!picture) return '';
      const url = URL.createObjectURL(new Blob([picture.bytes as BlobPart], { type: picture.type }));
      urls.push(url);
      return url;
    };
    file.blobToURL = (blob: Blob | null): Promise<string> => {
      if (!blob) return Promise.resolve('');
      let url = given.get(blob);
      if (!url) given.set(blob, url = address(blob));
      return url;
    };
    const drawn = await renderDocument(file, options);
    // (The library marks the commented words for the whole window: they are marked here by nothing.)
    (live.defaultView as unknown as { CSS?: { highlights?: Map<string, unknown> } } | null)?.CSS?.highlights?.delete('docx-comments');
    let styles = '';
    const body = live.createDocumentFragment(), own = new Set(urls);
    for (const node of drawn) {
      if (node.nodeName === 'STYLE') styles += `${node.textContent ?? ''}\n`;
      else copy(node, body, { live, own, follow: how.follow });
    }
    return { css: cleanCss(live, styles), body, urls };
  } catch (e) {
    done();
    throw wordError(e);
  }
}

/** The rules of [text] that are plain styles of the file and can load nothing. */
export function cleanCss(live: Document, text: string): string {
  const win = live.defaultView as unknown as { CSSStyleSheet: typeof CSSStyleSheet; CSSStyleRule: typeof CSSStyleRule };
  let sheet: CSSStyleSheet;
  // (A phone too old to read styles this way shows the words without the file's looks.)
  try { sheet = new win.CSSStyleSheet(); sheet.replaceSync(text); } catch { return ''; }
  const out: string[] = [];
  for (const rule of sheet.cssRules) {
    if (!(rule instanceof win.CSSStyleRule) || (rule as unknown as { cssRules?: CSSRuleList }).cssRules?.length) continue;
    if (safeSelector(rule.selectorText) && safeCss(rule.style.cssText)) out.push(rule.cssText);
  }
  return out.join('\n');
}

interface Copying { live: Document; own: Set<string>; follow(link: WordLink): void }

/** A sentence that says what is not shown. */
function note(c: Copying, words: string): HTMLElement {
  const span = c.live.createElement('span');
  span.className = 'fn-word-missing';
  span.textContent = words;
  return span;
}

function copyText(text: string, to: Node, c: Copying): void {
  const parts = text.split(NOTE_FROM);
  to.appendChild(c.live.createTextNode(parts[0]));
  for (const part of parts.slice(1)) {
    const [said, after = ''] = part.split(NOTE_TO);
    to.appendChild(note(c, said));
    to.appendChild(c.live.createTextNode(after));
  }
}

/** Copies [node] (drawn aside) to the end of [to]. */
function copy(node: Node, to: Node, c: Copying): void {
  if (node.nodeType === 3) { copyText(node.textContent ?? '', to, c); return; }
  if (node.nodeType !== 1) return;
  const from = node as HTMLElement, name = from.localName;
  if (name === 'svg') { oldPicture(from, to, c); return; }
  if (GONE.has(name)) return;
  const math = from.namespaceURI === MATHML && MATH_TAGS.has(name);
  if (name === 'img') {
    const src = from.getAttribute('src') ?? '';
    if (!c.own.has(src)) { to.appendChild(note(c, 'Picture: not shown here. Open the file in Word to see it.')); return; }
    const img = c.live.createElement('img');
    img.src = src;
    img.alt = '';
    look(from, img);
    to.appendChild(img);
    return;
  }
  const out = math ? c.live.createElementNS(MATHML, name) as HTMLElement : c.live.createElement(from.namespaceURI === HTML && TAGS.has(name) ? name : 'span');
  look(from, out);
  const id = from.getAttribute('id');
  if (id) out.setAttribute(PLACE, id);
  if (math) {
    for (const a of MATH_ATTRS) { const v = from.getAttribute(a); if (v !== null && mathValue(v)) out.setAttribute(a, v); }
  } else {
    for (const a of ['colspan', 'rowspan', 'span']) { const v = from.getAttribute(a); if (v !== null && /^[1-9]\d{0,3}$/.test(v)) out.setAttribute(a, v); }
  }
  if (name === 'a') {
    const link = linkOf(from.getAttribute('href') ?? '');
    if (link) {
      out.setAttribute('role', 'link');
      out.tabIndex = 0;
      out.addEventListener('click', (e) => { e.preventDefault(); c.follow(link); });
      out.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); c.follow(link); } });
    }
  }
  for (const k of from.childNodes) copy(k, out, c);
  if (from.classList.contains('docx-comment-ref')) press(out);
  if (name === 'table') {
    // (A table wider than the screen is dragged sideways by itself.)
    const wide = c.live.createElement('div');
    wide.className = 'fn-word-wide';
    wide.appendChild(out);
    to.appendChild(wide);
  } else to.appendChild(out);
}

/** The class and the style of [from], on [out]. A picture or box that floats over the words is marked, for the phone. */
function look(from: HTMLElement, out: HTMLElement): void {
  const classes = from.getAttribute('class'), style = (from as Partial<HTMLElement>).style;
  if (classes) out.setAttribute('class', classes);
  // (The language picks the shapes of Chinese and Japanese characters.)
  const lang = from.getAttribute('lang');
  if (lang && /^[a-z0-9-]{1,35}$/i.test(lang)) out.setAttribute('lang', lang);
  if (!style?.cssText || !safeCss(style.cssText)) return;
  out.setAttribute('style', style.cssText);
  if (style.position === 'relative' && style.width === '0px') out.classList.add('fn-word-float');
}

/** A comment opens at a press: a finger cannot point at it. */
function press(mark: HTMLElement): void {
  mark.setAttribute('role', 'button');
  mark.setAttribute('aria-label', 'Comment');
  mark.tabIndex = 0;
  const open = (e: Event): void => {
    e.preventDefault();
    const box = mark.nextElementSibling;
    if (box?.classList.contains('docx-comment-popover')) box.classList.toggle('fn-open');
  };
  mark.addEventListener('click', open);
  mark.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') open(e); });
}

/** An old kind of picture is drawn as a drawing with the picture in it: only the picture is taken. */
function oldPicture(svg: Element, to: Node, c: Copying): void {
  const image = [...svg.getElementsByTagName('*')].find((e) => e.localName === 'image');
  const src = image?.getAttribute('href') ?? '';
  if (!c.own.has(src)) { to.appendChild(note(c, 'Picture: not shown here. Open the file in Word to see it.')); return; }
  const img = c.live.createElement('img');
  img.src = src;
  img.alt = '';
  const { width, height } = (svg as SVGElement).style;
  if (safeCss(`${width};${height}`)) { img.style.width = width; img.style.height = height; }
  to.appendChild(img);
}
