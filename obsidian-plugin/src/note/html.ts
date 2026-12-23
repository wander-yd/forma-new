// A note drawn with its formatting: its Markdown (markdown.ts) as a small tree of HTML, which the canvas shows inside
// an SVG <foreignObject> (mapview/noterender.ts). Design 2026-12-11, step 2.
//
// Like OneNote: one line is one paragraph with no space between them; headings are bigger; a list item's number or
// bullet hangs to the left of its text; a table has thin borders. The tree is plain data, so it can be tested
// without a browser (html.test.ts) and turned into DOM nodes (toDom) without innerHTML: text typed in a note is
// always text, never markup.
//
// The styles are in css.ts (.fn-note ...), added to the page by the renderer. Nothing here uses position, transform or opacity: WebKit draws HTML
// that has its own layer in the wrong place inside a foreignObject (WebKit bug 23113).

import { baseName, fileKind } from '../attach/embed';
import { cardDetail, cardIcon, isCard, playKind } from '../attach/card';
import { Block, Mark, Run, headFor, numberItems, readMarkdown } from './markdown';
import { hlAttrs } from './syntax/highlight';
import { wikiOf } from './wikilink';
import { isPlainNumber, levelMark } from './levels';
import { tableLayout } from './tablesize';

/** An element: tag, attributes, children; or a piece of text. */
export type HNode = { tag: string; attrs?: Record<string, string>; kids: HNode[] } | string;

/**
 * What the canvas knows about the pictures a note shows (the view's: it asks Obsidian, and learns sizes as pictures
 * load). Without it (tests, a note outside a map) an embed shows as a link to the file.
 */
export interface Pictures {
  /** Where the picture can be loaded from, or null when the vault has no such file. */
  url(target: string): string | null;
  /** The size the file turned out to have, once it has loaded. */
  natural(target: string): { w: number; h: number } | null;
  /** The file's size, or null when the vault has no such file (the card of a video, audio, PDF or other file). */
  info?(target: string): { size: number } | null;
}

/** The shape drawn for a picture with no size of its own and none learned yet. */
const PLACEHOLDER = { w: 200, h: 150 };

/** The size to draw picture [b] at: what the line stores, else the file's shape (a width alone keeps it), else a placeholder. */
function pictureSize(b: { target: string; width?: number; height?: number }, pics: Pictures): { w: number; h: number } {
  if (b.width !== undefined && b.height !== undefined) return { w: b.width, h: b.height };
  const n = pics.natural(b.target);
  if (b.width !== undefined) return n ? { w: b.width, h: Math.max(1, Math.round((b.width * n.h) / n.w)) } : { w: b.width, h: Math.round((b.width * PLACEHOLDER.h) / PLACEHOLDER.w) };
  return n ?? PLACEHOLDER;
}

/** How far each list or indent level moves right, in px. */
export const DEPTH_PX = 20;

const el = (tag: string, kids: HNode[], attrs?: Record<string, string>): HNode => (attrs ? { tag, attrs, kids } : { tag, kids });

const MARK_TAG: Record<Mark, string> = { bold: 'strong', italic: 'em', strike: 's', highlight: 'mark', underline: 'u', code: 'code' };
const MARK_ORDER: Mark[] = ['bold', 'italic', 'strike', 'highlight', 'underline', 'code'];

/** Links opened by the system (the browser, the mail app, Obsidian itself); anything else is a note of the vault. */
export const OPEN_SCHEMES = ['http', 'https', 'mailto', 'obsidian', 'tel'];
/** Schemes that could run code or load something in Obsidian: never a link. */
const BAD_SCHEMES = ['javascript', 'vbscript', 'data', 'file', 'blob', 'about'];

/**
 * A link's target if it is safe to open: web, mail, Obsidian and vault links. Script and data links are not
 * (they could run code in Obsidian); their text shows without a link. The scheme is read the way a browser reads it
 * (control characters and spaces before it, and tabs and line breaks inside it, do not count), so it can't be
 * disguised. The target is never a real href anyway (data-href, opened by the view), so the browser never follows it.
 */
export function safeHref(href: string): string | null {
  const bare = href.replace(/^[\u0000-\u0020]+/, '').replace(/[\t\n\r]/g, '');
  if (bare === '') return null;
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(bare)?.[1]?.toLowerCase();
  if (scheme !== undefined && BAD_SCHEMES.includes(scheme)) return null;
  if (scheme !== undefined && OPEN_SCHEMES.includes(scheme)) return href.trim();
  return /[\u0000-\u001f]/.test(href) ? null : href; // a vault link ("Note", "Standup:Monday"): Obsidian opens it
}

/** Text with its line breaks (a table cell's "\n") as <br>. */
function textKids(text: string): HNode[] {
  const out: HNode[] = [];
  text.split('\n').forEach((part, i) => {
    if (i > 0) out.push(el('br', []));
    if (part !== '') out.push(part);
  });
  return out;
}

/** Runs as inline HTML: each mark its tag, nested in a fixed order; a link around its text. */
function inline(runs: Run[]): HNode[] {
  const out: HNode[] = [];
  for (const r of runs) {
    let kids = textKids(r.text);
    const marks = MARK_ORDER.filter((m) => r.marks?.includes(m));
    for (let i = marks.length - 1; i >= 0; i--) kids = [el(MARK_TAG[marks[i]], kids, marks[i] === 'highlight' && r.hl !== undefined ? hlAttrs(r.hl) : undefined)];
    const href = r.href === undefined ? null : safeHref(r.href);
    // A link to a note (wikilink.ts) has its own class: Forma follows it, and it looks like Obsidian's internal links.
    out.push(...(href === null ? kids : [el('a', kids, { class: wikiOf(href) === null ? 'fn-a' : 'fn-a fn-wiki', 'data-href': href })]));
  }
  return out;
}

/** A line's content; an empty line still takes a line's height. */
const lineKids = (runs: Run[]): HNode[] => {
  const kids = inline(runs);
  return kids.length ? kids : [el('br', [])];
};

const pad = (depth: number): Record<string, string> | undefined => (depth > 0 ? { style: `padding-left:${depth * DEPTH_PX}px` } : undefined);

/** How a list marker shows: the number as typed ("1.", "a)", "(i)"); -, * and + show as a bullet. */
export function markerText(head: string): string {
  const m = head.trim();
  return m === '-' || m === '*' || m === '+' ? '•' : m;
}

/**
 * Does to-do [i] show its list marker in front of its box? A numbered to-do does, and a bullet to-do whose marker is
 * "•" (typed "- [] ", or Ctrl+1 on a bullet line). A "- [ ]" to-do shows its box alone (OneNote's plain to-do).
 */
export function todoMarked(blocks: Block[], i: number, nums: (number | null)[]): boolean {
  const b = blocks[i];
  return nums[i] !== null || (b.type === 'item' && b.src?.style === b.style && b.src.head?.trim() === '•');
}

/** Item [i]'s marker as it shows: the typed one, but a plain "1." takes the shape of its depth (levels.ts). */
export function shownMarker(blocks: Block[], i: number, nums: (number | null)[]): string {
  const b = blocks[i];
  const n = nums[i];
  const shown = markerText(headFor(blocks, i, n));
  return b.type === 'item' && b.style === 'num' && n !== null && isPlainNumber(shown) ? levelMark(n, b.depth) : shown;
}

/** The classes of a to-do's box: ticked, WIP ("[/]") or empty. */
export const boxClass = (checked: boolean, wip?: boolean): string => (checked ? 'fn-box fn-done' : wip ? 'fn-box fn-wip' : 'fn-box');

function block(blocks: Block[], i: number, nums: (number | null)[], pics?: Pictures): HNode {
  const b = blocks[i];
  switch (b.type) {
    case 'paragraph': return el('p', lineKids(b.content), { class: 'fn-p', ...pad(b.depth) });
    case 'heading': return el(`h${b.level}`, lineKids(b.content), { class: 'fn-h' });
    case 'blank': return el('p', [el('br', [])], { class: 'fn-p' });
    case 'embed': return embedNode(b, pics);
    case 'code': return el('pre', [el('code', b.text === '' ? [] : [b.text])], { class: 'fn-code' });
    case 'item': {
      // A to-do shows its box alone (OneNote), unless it is numbered or has a bullet of its own.
      const kids: HNode[] = b.checked !== undefined && !todoMarked(blocks, i, nums) ? []
        : [el('span', [shownMarker(blocks, i, nums)], { class: 'fn-mark' })];
      if (b.checked !== undefined) kids.push(el('span', [], { class: boxClass(b.checked, b.wip) }));
      kids.push(el('div', lineKids(b.content), { class: 'fn-c' }));
      return el('div', kids, { class: 'fn-li', ...pad(b.depth) });
    }
    case 'table': {
      const cell = (tag: string, runs: Run[], row: number, col: number): HNode => {
        const a = b.align[col], f = b.fill?.[row]?.[col];
        return el(tag, inline(runs), a || f ? { ...(a ? { style: `text-align:${a}` } : {}), ...(f ? { 'data-fill': f } : {}) } : undefined);
      };
      const rows = b.rows.map((r, ri) => {
        const h = b.heights?.[ri];
        const cells = r.map((c, ci) => cell(ri === 0 ? 'th' : 'td', c, ri, ci));
        return h ? el('tr', cells, { style: `height:${h}px` }) : el('tr', cells);
      });
      // A table with widths: a column group, a width of its own (tablesize.ts), and no 600 px cap.
      const layout = tableLayout(b.widths);
      const cols = layout ? [el('colgroup', layout.cols.map((w) => (w === null ? el('col', []) : el('col', [], { style: `width:${w}px` }))))] : [];
      return el('div', [el('table', [...cols, ...rows], layout ? { class: 'fn-table fn-sized', style: layout.style } : { class: 'fn-table' })], { class: layout ? 'fn-tw fn-sized' : 'fn-tw' });
    }
  }
}

/** An attachment line: a picture (pictures in notes, A1), else its name as a link that opens the file. */
export function embedNode(b: Extract<Block, { type: 'embed' }>, pics?: Pictures): HNode {
  if (pics && fileKind(b.target) === 'image') {
    const name = b.alias ?? baseName(b.target);
    const url = pics.url(b.target);
    // The size as stored: with it a note is laid out before its pictures load, and a missing file keeps its place.
    const stored = b.width !== undefined || url !== null;
    const size = pictureSize(b, pics);
    const style = stored ? { style: `width:${size.w}px;aspect-ratio:${size.w}/${size.h}` } : undefined;
    const inner = url === null
      ? el('div', [`Missing: ${name}`], { class: 'fn-missing', 'data-embed': b.target, ...(b.width !== undefined ? style : undefined) })
      : el('img', [], { class: 'fn-img', src: url, alt: name, 'data-embed': b.target, ...style,
        // Its size is not all stored: the canvas learns it when the file loads (Pictures.natural).
        ...(b.width !== undefined && b.height !== undefined ? undefined : { 'data-natural': '1' }) });
    // A size in the line is the picture's own: not shrunk to the note, and the note's box grows to hold it (as for a sized table).
    return el('div', [inner], { class: b.width !== undefined ? 'fn-p fn-pic fn-sized' : 'fn-p fn-pic', ...pad(b.depth) });
  }
  if (pics && isCard(b.target)) return cardNode(b, pics);
  const name = `📎 ${b.alias ?? baseName(b.target)}`;
  const href = safeHref(b.target);
  return el('p', [href === null ? name : el('a', [name], { class: 'fn-a', 'data-href': href })], { class: 'fn-p fn-embed', ...pad(b.depth) });
}

/**
 * A video, audio, PDF or other file: a card (icon, name, type and size). PDF and other files are a link that opens
 * the file; video and audio carry data-play, which the view turns into a player over the card. A file the vault does
 * not have is the gray card.
 */
function cardNode(b: Extract<Block, { type: 'embed' }>, pics: Pictures): HNode {
  const name = b.alias ?? baseName(b.target);
  const info = pics.info ? pics.info(b.target) : { size: null };
  if (info === null) return el('div', [el('div', [`Missing: ${name}`], { class: 'fn-missing', 'data-embed': b.target })], { class: 'fn-p fn-embed', ...pad(b.depth) });
  const body = [el('span', [cardIcon(b.target)], { class: 'fn-ic' }),
    el('span', [el('span', [name], { class: 'fn-cn' }), el('span', [cardDetail(b.target, info.size)], { class: 'fn-cd' })], { class: 'fn-cb' })];
  if (playKind(b.target)) {
    return el('div', [el('div', body, { class: 'fn-card fn-media', 'data-play': b.target, 'data-embed': b.target })], { class: 'fn-p fn-embed', ...pad(b.depth) });
  }
  const href = safeHref(b.target);
  const card = href === null ? el('div', body, { class: 'fn-card', 'data-embed': b.target })
    : el('a', body, { class: 'fn-a fn-card', 'data-href': href, 'data-embed': b.target });
  return el('div', [card], { class: 'fn-p fn-embed', ...pad(b.depth) });
}

/** Note text (title first) as the tree the canvas draws. */
export function noteTree(text: string, pics?: Pictures): HNode {
  const { blocks } = readMarkdown(text);
  const nums = numberItems(blocks);
  const kids = blocks.map((_, i) => block(blocks, i, nums, pics));
  return el('div', kids.length ? kids : [el('p', [el('br', [])], { class: 'fn-p' })], { class: 'fn-note' });
}

/**
 * What besides its text decides how a note is drawn and measured: which of its pictures the vault has, and the sizes
 * learned for the ones with none stored. '' for a note with no pictures (most of them: no parsing).
 */
export function pictureKey(text: string, pics: Pictures | undefined): string {
  if (!pics || !text.includes('![[')) return '';
  return fileEmbeds(text).map((b) => {
    if (b.card) {
      const info = pics.info ? pics.info(b.target) : { size: null };
      return info === null ? '0' : `1:${info.size ?? ''}`;
    }
    const n = b.width !== undefined && b.height !== undefined ? null : pics.natural(b.target);
    return `${pics.url(b.target) === null ? 0 : 1}${n ? `:${n.w}x${n.h}` : ''}`;
  }).join('|');
}

type FileEmbed = { target: string; width?: number; height?: number; card: boolean };
const embedCache = new Map<string, FileEmbed[]>();

/** The picture and card lines of a note, kept by text (the layout asks on every redraw). */
function fileEmbeds(text: string): FileEmbed[] {
  let list = embedCache.get(text);
  if (!list) {
    list = [];
    for (const b of readMarkdown(text).blocks) {
      if (b.type !== 'embed') continue;
      if (fileKind(b.target) === 'image') list.push({ target: b.target, width: b.width, height: b.height, card: false });
      else if (isCard(b.target)) list.push({ target: b.target, card: true });
    }
    if (embedCache.size >= 500) embedCache.clear();
    embedCache.set(text, list);
  }
  return list;
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ESC[c]);
const VOID = new Set(['br', 'img', 'col']);

/** The tree as an HTML string (for tests and debugging; the canvas uses toDom). */
export function htmlOf(n: HNode): string {
  if (typeof n === 'string') return esc(n);
  const attrs = Object.entries(n.attrs ?? {}).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
  return VOID.has(n.tag) ? `<${n.tag}${attrs}>` : `<${n.tag}${attrs}>${n.kids.map(htmlOf).join('')}</${n.tag}>`;
}

/** The words the tree shows. */
export function textOf(n: HNode): string {
  return typeof n === 'string' ? n : n.kids.map(textOf).join(n.tag === 'tr' || n.tag === 'div' ? ' ' : '');
}

/** A picture that cannot be read (damaged, or a type this app cannot show) gets the gray card, not a broken icon. */
export function cardOnError(img: HTMLImageElement): void {
  img.addEventListener('error', () => {
    if (!img.getAttribute('src')) return;
    const card = img.ownerDocument.createElement('div');
    card.className = 'fn-missing';
    card.textContent = `Cannot show: ${img.alt || img.dataset.embed || ''}`;
    img.replaceWith(card);
  });
}

/** The tree as DOM nodes of document [doc]. Text goes in as text nodes, so nothing typed becomes markup. */
export function toDom(n: HNode, doc: Document): Node {
  if (typeof n === 'string') return doc.createTextNode(n);
  const e = doc.createElement(n.tag);
  for (const [k, v] of Object.entries(n.attrs ?? {})) e.setAttribute(k, v);
  for (const k of n.kids) e.appendChild(toDom(k, doc));
  return e;
}
