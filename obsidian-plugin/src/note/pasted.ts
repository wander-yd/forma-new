// HTML from other apps (OneNote, Word, web pages, ChatGPT) as note text: note editor PR 4, design 2026-12-11.
//
// A note is Markdown (markdown.ts), so a paste keeps what Markdown can say and drops the rest, like OneNote's "Keep
// Text Only" plus structure:
// - kept: headings, paragraphs and blank lines, bold, italic, underline, strike, highlight, inline code, links to the
//   web, mail and Obsidian, lists with their levels and numbering (HTML lists, OneNote's <ol> inside <ol>, and Word's
//   mso-list paragraphs), data tables with alignment and cell colours (the palette's nearest, fill.ts), code blocks;
// - OneNote's To Do tag (a small picture) becomes a task box; its other tags are dropped;
// - dropped: font, size, text colour, Word's mso-* and o:p noise, layout tables (their contents stay, as lines),
//   scripts, styles, hidden text, pictures, comments, and links that are not to the web (onenote:, javascript:, ../x).
//
// The reader is htmltree.ts (no DOM), so this runs the same in the tests, on desktop and on a phone. What it makes
// is checked against the Markdown reader in pasted.test.ts: every block it makes reads back the same.

import { HChild, HEl, parseHtml, textContent } from './htmltree';
import { Align, Block, Mark, Run, keyOf, numberItems, readInline, readMarkdown, tidyRuns, writeInline, writeMarkdown } from './markdown';
import { BASE, FILLS, Fill } from './fill';
import { hlOf } from './syntax/highlight';
import { ORDERED, Style, markFor, ordinalOf } from './source';
import { ROMAN } from './markers';
import { safeHref } from './href';
import { looksMermaid } from './diagram';

/** Where a picture stood in lifted HTML (pastedpictures.ts): "\uE000 n \uE001", kept by a split. */
const PICTURE_MARK = /(\uE000\d+\uE001)/;

/** Clipboard HTML longer than this is not read (a whole page): the plain text is pasted. */
export const MAX_HTML = 2_000_000;

/** HTML that Forma itself put on the clipboard (the note editor's copy, a note copied on the map): its text is exact. */
const OWN = /data-pm-slice|data-forma=/;

/** Is [html] a copy made by Forma? */
export const isOwnHtml = (html: string): boolean => OWN.test(html.slice(0, 4000));

/**
 * The text a Forma copy kept in its HTML (tohtml.ts withOwnText), exactly as written (the plain text of a copy is words
 * only: share.ts), or null when [html] has none.
 */
export function ownText(html: string | null | undefined): string | null {
  // (no MAX_HTML limit: the pictures travel inside as data, so a few screenshots are longer than that)
  if (!html) return null;
  const m = /<div data-forma="1" data-forma-text="([^"]*)"/.exec(html);
  // The browser may write the attribute again on its way through the clipboard: a no-break space as &nbsp;, CRLF line ends.
  return m ? m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&').replace(/\r\n?/g, '\n') : null;
}

/**
 * The note text to paste for clipboard [html] (with its [plain] text), or null when the plain text should be pasted as
 * it is: no HTML, Forma's own, or HTML that adds nothing to the text (plain paragraphs, or the same Markdown).
 */
export function pastedMarkdown(html: string | null | undefined, plain: string): string | null {
  if (!html || html.length > MAX_HTML || isOwnHtml(html)) return null;
  // OneNote with several note containers selected: one note each, told apart by a gap of two blank lines.
  const boxes = oneNoteContainers(html);
  if (boxes) return boxes;
  const blocks = htmlToBlocks(html);
  if (blocks.every(isPlainBlock)) return null;
  // Already Markdown that says the same (ChatGPT's copy): keep the text as typed.
  if (plain.trim() !== '' && plain.length < MAX_HTML && keyOf(readMarkdown(plain.replace(/\r\n?/g, '\n').trim()).blocks) === keyOf(blocks)) return null;
  return writeMarkdown({ blocks }, { fresh: true });
}

/** The containers of a clipboard that holds several of OneNote's (one note each), or null (see oneNoteContainers). */
export function pastedBoxes(html: string | null | undefined): string | null {
  return !html || html.length > MAX_HTML || isOwnHtml(html) ? null : oneNoteContainers(html);
}

/**
 * OneNote writes each note container it copies as a div with its place on the page (margin-left, width) inside one outer
 * div. A selection of several can also be one placed div around them all, and containers that stand side by side come in
 * a table that only places them (isPlacement), one a cell. Copy several and paste them as separate notes: their text, a gap of two blank lines between (the gap "Paste as separate notes"
 * splits at, so a container's own empty line must not make one: three blank lines in a row close up).
 * Null for anything else: not OneNote's HTML, or fewer than two containers (nothing to tell apart).
 */
export function oneNoteContainers(html: string): string | null {
  if (!isOneNote(html)) return null;
  const found: HEl[] = [];
  let stray = false; // words outside every container: something this reading would drop
  const isPlaced = (el: HEl): boolean => {
    const css = cssOf(el);
    return el.tag === 'div' && css['margin-left'] !== undefined && css.width !== undefined;
  };
  /** A placed div or a cell of a placing table: a group when it holds only placed divs and placing tables, else one container. */
  const container = (el: HEl): void => {
    const kids = el.kids.filter((k) => typeof k !== 'string' || k.trim() !== '');
    const group = kids.length > 0 && kids.every((k) => typeof k !== 'string' && (isPlaced(k) || isPlacement(k)));
    if (!group) { found.push(el); return; }
    for (const k of kids as HEl[]) (isPlacement(k) ? placed : container)(k);
  };
  const placed = (table: HEl): void => {
    for (const row of rowsOf(table).slice(1)) for (const cell of row) if (textContent(cell).trim() !== '') container(cell);
  };
  const find = (el: HEl): void => {
    for (const k of el.kids) {
      if (typeof k === 'string') { if (k.trim() !== '') stray = true; continue; }
      if (SKIP.has(k.tag)) continue;
      if (isPlaced(k)) container(k); // (the first such div down each branch)
      else if (isPlacement(k)) placed(k);
      else find(k);
    }
  };
  find(parseHtml(html));
  if (found.length < 2 || stray) return null;
  const texts: string[] = [];
  for (const el of found) {
    const r = new Reader();
    r.kids(el, { ...ROOT, onenote: true });
    // (a gap of 3 newlines or more inside would split it: closed up to one blank line, except inside a code block)
    let fenced = false, blanks = 0;
    const lines: string[] = [];
    for (const line of writeMarkdown({ blocks: r.finish() }, { fresh: true }).trim().split('\n')) {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
      blanks = !fenced && line.trim() === '' ? blanks + 1 : 0;
      if (blanks <= 1) lines.push(line);
    }
    const text = lines.join('\n');
    if (text !== '') texts.push(text);
  }
  return texts.length < 2 ? null : texts.join('\n\n\n');
}

/** HTML as note text (Markdown). */
export function htmlToMarkdown(html: string): string {
  return writeMarkdown({ blocks: htmlToBlocks(html) }, { fresh: true });
}

/** HTML as note blocks (no src: they are new). */
export function htmlToBlocks(html: string): Block[] {
  const r = new Reader();
  r.kids(parseHtml(html), isOneNote(html) ? { ...ROOT, onenote: true } : ROOT);
  return r.finish();
}

const isPlainBlock = (b: Block): boolean =>
  b.type === 'blank' || (b.type === 'paragraph' && b.depth === 0 && b.content.every((r) => !r.marks && r.href === undefined));

// ------------------------------------------------------------------ style

type Css = Record<string, string>;

/** An element's inline style as property -> value (lower case, !important dropped). */
function cssOf(el: HEl): Css {
  const out: Css = {};
  const s = el.attrs.style;
  if (!s) return out;
  for (const part of s.split(';')) {
    const c = part.indexOf(':');
    if (c < 0) continue;
    out[part.slice(0, c).trim().toLowerCase()] = part.slice(c + 1).replace(/!important/i, '').replace(/\s+/g, ' ').trim().toLowerCase();
  }
  return out;
}

const NAMED: Record<string, [number, number, number]> = {
  yellow: [255, 255, 0], lime: [0, 255, 0], green: [0, 128, 0], aqua: [0, 255, 255], cyan: [0, 255, 255], blue: [0, 0, 255],
  navy: [0, 0, 128], teal: [0, 128, 128], fuchsia: [255, 0, 255], magenta: [255, 0, 255], purple: [128, 0, 128], red: [255, 0, 0],
  maroon: [128, 0, 0], orange: [255, 165, 0], gold: [255, 215, 0], pink: [255, 192, 203], gray: [128, 128, 128], grey: [128, 128, 128],
  silver: [192, 192, 192], black: [0, 0, 0], white: [255, 255, 255], olive: [128, 128, 0], darkyellow: [128, 128, 0],
  darkred: [139, 0, 0], darkblue: [0, 0, 139], darkgreen: [0, 100, 0], darkcyan: [0, 139, 139], darkmagenta: [139, 0, 139],
  darkgray: [169, 169, 169], lightgray: [211, 211, 211], lightgrey: [211, 211, 211], lightyellow: [255, 255, 224],
  lightgreen: [144, 238, 144], lightblue: [173, 216, 230], violet: [238, 130, 238], turquoise: [64, 224, 208], brightgreen: [0, 255, 0],
};

/** The first colour in a CSS value ("#ffc000", "rgb(1, 2, 3)", "yellow none repeat"), or null; see-through counts as none. */
export function parseColour(v: string | undefined): [number, number, number] | null {
  if (!v) return null;
  const hex = /#([0-9a-f]{3,8})\b/i.exec(v)?.[1];
  if (hex && [3, 6, 8].includes(hex.length)) {
    const h = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
    if (h.length === 8 && parseInt(h.slice(6, 8), 16) < 128) return null;
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
  }
  const rgb = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)/i.exec(v);
  if (rgb) {
    const a = rgb[4] === undefined ? 1 : rgb[4].endsWith('%') ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4]);
    return a < 0.5 ? null : [1, 2, 3].map((i) => Math.min(255, Math.round(parseFloat(rgb[i])))) as [number, number, number];
  }
  for (const w of v.toLowerCase().split(/[\s,]+/)) if (NAMED[w]) return NAMED[w];
  return null;
}

function hsl([r, g, b]: [number, number, number]): { h: number; s: number; l: number } {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

const HUES = FILLS.filter((f) => f !== 'gray').map((f) => [f, hsl(BASE[f]).h] as const);

/** The palette colour nearest to a pasted cell colour: by hue, gray for greys; none for white, near-white and black. */
export function nearestFill(c: [number, number, number] | null): Fill | null {
  if (!c) return null;
  const { h, s, l } = hsl(c);
  if (l < 0.2 || l > 0.97) return null;
  if (s < 0.15) return l > 0.9 ? null : 'gray';
  let best: Fill = 'yellow', dist = 999;
  for (const [f, fh] of HUES) {
    const d = Math.min(Math.abs(h - fh), 360 - Math.abs(h - fh));
    if (d < dist) { dist = d; best = f; }
  }
  return best;
}

/**
 * OneNote's clipboard HTML names it in its head (ProgId OneNote.File, Generator Microsoft OneNote). A clipboard read that
 * cleans the HTML up drops the head; OneNote's outer div (its odd "border-width:100%") is still there.
 */
export const isOneNote = (html: string): boolean => {
  const top = html.slice(0, 20000);
  return /<meta\b[^>]*\b(?:OneNote\.File|Microsoft OneNote)\b/i.test(top) || /<div style="direction:\s*ltr;\s*border-width:\s*100%/i.test(top);
};

/** A colour as a highlight keeps it ("#rrggbb", syntax/highlight.ts). */
const hexOf = (c: [number, number, number]): string => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/** A background on words that reads as a highlighter on a web page: a clear colour, not white, grey or a faint wash. */
function isHighlight(c: [number, number, number] | null): boolean {
  if (!c) return false;
  const { s, l } = hsl(c);
  return s >= 0.3 && l >= 0.3 && l < 0.95;
}

const bgOf = (el: HEl, css: Css): [number, number, number] | null =>
  parseColour(css['background-color'] ?? css.background) ?? parseColour(el.attrs.bgcolor);

// ------------------------------------------------------------------ the walk

/** Never content: their text is code, data or a control. */
const SKIP = new Set(['script', 'style', 'head', 'title', 'meta', 'link', 'noscript', 'template', 'svg', 'math', 'canvas', 'iframe',
  'object', 'embed', 'video', 'audio', 'img', 'picture', 'button', 'select', 'option', 'textarea', 'input', 'xml', 'map', 'area']);
/** Elements that make a line of their own. */
const BLOCK = new Set(['p', 'div', 'section', 'article', 'main', 'header', 'footer', 'nav', 'aside', 'blockquote', 'address', 'figure',
  'figcaption', 'dd', 'dt', 'dl', 'center', 'fieldset', 'details', 'summary', 'caption', 'form', 'body', 'html', 'legend']);
/** Where a background colour is a box, not a highlight on words. */
const NOT_INLINE = new Set([...BLOCK, 'table', 'tbody', 'thead', 'tfoot', 'tr', 'td', 'th', 'ul', 'ol', 'li', 'pre',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

interface Ctx {
  marks: Mark[];
  href?: string;
  /** The highlight's colour, when the words are highlighted with one ("#rrggbb"); none is the plain highlight. */
  hl?: string;
  /** The HTML is OneNote's: a background on words is always its highlighter, white too. */
  onenote?: boolean;
  /** Inside a link: its underline is the link's, not the words'. */
  link: boolean;
}
const ROOT: Ctx = { marks: [], link: false };

function hidden(el: HEl, css: Css): boolean {
  return el.attrs.hidden !== undefined || el.attrs['aria-hidden'] === 'true' || css.display === 'none'
    || css.visibility === 'hidden' || css['mso-hide'] === 'all';
}

/** A link target worth keeping: the web, mail, phone and Obsidian. Others (onenote:, javascript:, a page-relative path) are not. */
function linkOf(href: string | undefined): string | undefined {
  if (!href) return undefined;
  const h = href.replace(/[\r\n\t]/g, '').trim();
  if (!/^(https?:\/\/|mailto:|tel:|obsidian:\/\/)/i.test(h)) return undefined;
  return safeHref(h) ?? undefined;
}

/** The marks, link and so on inside [el]: from its tag and from its style. */
function inside(ctx: Ctx, el: HEl, css: Css): Ctx {
  const marks = new Set(ctx.marks);
  const tag = el.tag;
  if (tag === 'b' || tag === 'strong') marks.add('bold');
  else if (tag === 'i' || tag === 'em' || tag === 'cite' || tag === 'dfn' || tag === 'var') marks.add('italic');
  else if ((tag === 'u' || tag === 'ins') && !ctx.link) marks.add('underline');
  else if (tag === 's' || tag === 'strike' || tag === 'del') marks.add('strike');
  let hl = ctx.hl;
  if (tag === 'mark') {
    // <mark> (Obsidian's ==, Forma's own copy, Highlightr's <mark style="background: ...">): its colour if it says one.
    marks.add('highlight');
    // A palette name first (Forma's own copy, back from another app), then the colour it shows.
    const name = /(?:^|\s)hl-([a-z]+)(?:\s|$)/.exec(el.attrs.class ?? '')?.[1];
    const bg = parseColour(css['background-color'] ?? css.background);
    hl = name !== undefined ? hlOf(name) : bg ? hexOf(bg) : undefined;
  }
  else if (tag === 'code' || tag === 'tt' || tag === 'kbd' || tag === 'samp') marks.add('code');
  const weight = css['font-weight'];
  if (weight !== undefined) {
    if (/^(bold|bolder|[6-9]00)$/.test(weight)) marks.add('bold');
    else if (/^(normal|lighter|[1-5]00)$/.test(weight)) marks.delete('bold');
  }
  const style = css['font-style'];
  if (style === 'italic' || style === 'oblique') marks.add('italic');
  else if (style === 'normal') marks.delete('italic');
  const deco = `${css['text-decoration'] ?? ''} ${css['text-decoration-line'] ?? ''}`;
  if (deco.includes('line-through')) marks.add('strike');
  const link = ctx.link || tag === 'a';
  if (deco.includes('underline') && !link) marks.add('underline');
  if (!NOT_INLINE.has(tag) && tag !== 'mark') {
    // A highlight keeps its own colour, white too (owner, 2026-12-15). OneNote and Word say it in mso-highlight
    // (a name or #rrggbb); OneNote may give only a background. On web pages, white and grey are page backgrounds.
    const mso = css['mso-highlight'];
    const bg = bgOf(el, css);
    if (mso === 'none') { marks.delete('highlight'); hl = undefined; } else if (mso) {
      // A colour name Forma does not know is still a highlight: the plain one (or the background's colour).
      const c = parseColour(mso) ?? bg;
      marks.add('highlight');
      hl = c ? hexOf(c) : undefined;
    } else if (bg && (ctx.onenote || isHighlight(bg))) { marks.add('highlight'); hl = hexOf(bg); }
  }
  if (tag === 'th') marks.delete('bold'); // a header cell is bold already
  let href = ctx.href;
  if (tag === 'a') href = linkOf(el.attrs.href);
  return { ...ctx, marks: [...marks], href, link, hl: marks.has('highlight') ? hl : undefined };
}

/** OneNote's To Do tag: a small picture at the start of a line, told by its alt words (the plain text has nothing). */
const isToDo = (el: HEl): boolean => el.tag === 'img' && el.attrs.alt === 'To Do';

/**
 * The picture of a ticked To Do (a filled circle with a tick, from the owner's copy): the two states have the same alt
 * words. The empty circle, or a picture not known here, is not ticked, so nothing is marked done by mistake.
 */
const TICKED_PICTURE =
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMA' +
  'AA7DAcdvqGQAAALjSURBVDhPdZNfTJtVGMZ/7/n61QyrfNACauiKgZFFZzSgEDO6sQtjmFsGJrCN6ZZlxnjhhYnhwpsZvTO70Exv' +
  'XMiURTMXjNmImkWTwYAbbDZ1y0Ql1VHG+F9a6ErL157jxeysJPtdnYvnOcn7vM8rbCA6Mtdy7fvpjsnI4rZMMlsHYm9y7FuhZyvG' +
  'nmirPl+/o/JysV4Kj0RCl188Hjnxc//kq4BdLCpgQDd2hfpefK/pbceRZQofJBKm7OzhwQs3I4vhjaaNGA2PNwdGDp5pbXccFbcA' +
  'GjIvnRz/4XbHRjGAMeDxKESEhdurGFeTXXVDd2bvVPSP9Q5IdGSu5VTX0DDIvXGKUUphWxYTsVleOLKNQLWPix9ep7SshNe+CofV' +
  'LwOx7mKz8si9ZESEB2wPN2LT1DZVcvTzFsQL2bSL8gi/DsQOqKmry0/eVYPOa1JLWcSAUoJlKf6amqeizsfx0X1c+vQ3Pnt3lMqq' +
  'h8m5eSavxJ9Wa8lsCCCfM2wq9VK1pZSFmVWMNizeSqFKhBOXD/D74Awn3/iRR3ylKK9gNGRW1oPKIKIswU25eEtsei61EX6znsjM' +
  '3yyZVXq+2U3Wdfng5W8JyEP4/T5yOY0IGESsPVuPtKcWsjW212I6usxyOs3Rj8PMTayw81A9z3fW8c72r9FLmmC1n+x6vhAX5cEH' +
  '//BsbvRfnx1P7lSWUBbw0f9JhFQiQ8+XbQC8v32A5J9rbKmtIpXOgvkv8mBD2RWJjs6HT3UODQN4vRaZNZeJ+Tn2vPIMCsXgF+Ns' +
  'fsxPHo3WGina9uv9rTsE4NxbP/VePXfzGIDHtsivaxZmV1AI/kd9oASdN/9rSuP+0Omuj5qP/VtlXX728ND5QpVF7jbwfoSaAsPd' +
  'fa0djqPiCsBxVPzgmV37GjpregH3fmaDyTV2hk539+1qdxwVp/gaC0RH58PXvpvaG4ssNaeT6zUAJY4dCz0XGHtqd/BCbUvlSLH+' +
  'H9YVIKiOkAfiAAAAAElFTkSuQmCC';
const isTicked = (el: HEl): boolean => (el.attrs.src ?? '').replace(/\s/g, '').endsWith(`base64,${TICKED_PICTURE}`);

/**
 * A OneNote list with no item of its own that holds tagged lines, itself or in such lists inside it. The outermost one
 * is no level; the ones inside it are (an indented line).
 */
function isTagWrapper(el: HEl): boolean {
  const kids = el.kids.filter((k): k is HEl => typeof k !== 'string');
  if (kids.some((k) => k.tag === 'li')) return false;
  return kids.some((k) => (k.tag === 'p' && k.kids.some((i) => typeof i !== 'string' && isToDo(i))) || (k.tag === 'ul' && isTagWrapper(k)));
}

/** A line being gathered: a paragraph (at a depth), a heading, or a list item. [box]: it has OneNote's To Do tag. */
type Open = { runs: Run[]; box?: boolean } & (
  | { kind: 'p'; depth: number }
  | { kind: 'h'; level: number }
  | { kind: 'li'; style: Style; depth: number; ord?: number }
);

/** Word's list paragraph (style mso-list: l0 level2 lfo1): its level and the marker it shows ("a.", "·"). */
function wordItem(el: HEl): { level: number; marker: string } | null {
  const v = /mso-list:\s*([^;]+)/i.exec(el.attrs.style ?? '')?.[1];
  if (!v || /^\s*(none|ignore)/i.test(v)) return null;
  const level = /level(\d+)/i.exec(v);
  if (!level) return null;
  const ignored = (n: HChild): HEl | null => {
    if (typeof n === 'string') return null;
    if (/mso-list:\s*ignore/i.test(n.attrs.style ?? '')) return n;
    for (const k of n.kids) { const f = ignored(k); if (f) return f; }
    return null;
  };
  const mark = ignored(el);
  return { level: Math.max(1, Math.min(9, Number(level[1]))), marker: mark ? textContent(mark) : '' };
}

/**
 * A Word marker's list style and the number it shows: 3. → num 3, c. → alpha 3, iii. → roman 3. Letters need their
 * full stop or bracket: Word's second bullet is a bare "o" (and the third "§", the first "·").
 */
function wordStyle(marker: string, level: number): { style: Style; ord?: number } {
  const t = marker.replace(/[\s\u00a0]+/g, '');
  const m = /^(?:\(([0-9]+|[a-zA-Z]{1,4})\)|([0-9]+|[a-zA-Z]{1,4})[.)]|([0-9]+))$/.exec(t);
  if (!m) return { style: 'bullet' };
  const x = m[1] ?? m[2] ?? m[3];
  if (/^[0-9]+$/.test(x)) return { style: 'num', ord: Number(x) };
  const lower = x === x.toLowerCase();
  if (ROMAN.test(x.toLowerCase()) && (x.length > 1 || level % 3 === 0)) {
    const style: Style = lower ? 'roman' : 'ROMAN';
    return { style, ord: ordinalOf(x, style) };
  }
  if (x.length === 1) {
    const style: Style = lower ? 'alpha' : 'ALPHA';
    return { style, ord: ordinalOf(x, style) };
  }
  return { style: 'bullet' };
}

/** An <ol>'s numbering from its type attribute or list-style-type. */
function olStyle(type: string | undefined, css: Css): Style {
  const t = type ?? '';
  if (t === 'a') return 'alpha';
  if (t === 'A') return 'ALPHA';
  if (t === 'i') return 'roman';
  if (t === 'I') return 'ROMAN';
  const lst = css['list-style-type'] ?? '';
  if (lst === 'lower-alpha' || lst === 'lower-latin') return 'alpha';
  if (lst === 'upper-alpha' || lst === 'upper-latin') return 'ALPHA';
  if (lst === 'lower-roman') return 'roman';
  if (lst === 'upper-roman') return 'ROMAN';
  return 'num';
}

/** A list that holds a heading and no item of its own. */
function isHeadingWrapper(el: HEl): boolean {
  const tags = el.kids.flatMap((k) => (typeof k === 'string' ? [] : [k.tag]));
  return !tags.includes('li') && tags.some((t) => /^h[1-6]$/.test(t));
}

const posInt = (v: string | undefined, max = 100000): number | undefined => {
  const n = v === undefined ? NaN : parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : undefined;
};

class Reader {
  private out: Block[] = [];
  private open: Open | null = null;
  /** The HTML lists around the walk: their numbering, and whether their first item is still to come. */
  private lists: { style: Style; first: boolean; start?: number }[] = [];
  /** Inside a tag wrapper (isTagWrapper): one inside it is a level again. */
  private inTagWrapper = false;
  /** The last thing was a line break (two in a row make a blank line). */
  private afterBreak = false;

  kids(el: HEl, ctx: Ctx): void {
    for (const k of el.kids) this.node(k, ctx);
  }

  private node(n: HChild, ctx: Ctx): void {
    if (typeof n === 'string') { this.text(n, ctx); return; }
    const tag = n.tag;
    const css = cssOf(n);
    if (ctx.onenote && isToDo(n)) { this.toDo(isTicked(n)); return; }
    if (SKIP.has(tag) || hidden(n, css) || /mso-list:\s*ignore/i.test(n.attrs.style ?? '')) return;
    const c = inside(ctx, n, css);
    if (tag === 'br') { this.lineBreak(); return; }
    if (tag === 'hr') { this.flush(); return; }
    if (tag === 'table') { this.table(n, c); return; }
    // <pre>, and code an editor copies as lines in a monospace block that keeps its spaces (VS Code).
    if (tag === 'pre' || (BLOCK.has(tag) && /^pre(-wrap)?$/.test(css['white-space'] ?? '') && MONO.test(css['font-family'] ?? ''))) { this.pre(n); return; }
    if (tag === 'ul' || tag === 'ol') {
      this.flush();
      // OneNote puts a heading and its list in a <ul> with no item of its own: not a level (it broke the numbering).
      if (c.onenote && isHeadingWrapper(n)) { this.kids(n, c); this.flush(); return; }
      if (c.onenote && !this.inTagWrapper && isTagWrapper(n)) {
        this.inTagWrapper = true;
        this.kids(n, c);
        this.flush();
        this.inTagWrapper = false;
        return;
      }
      this.lists.push({ style: tag === 'ol' ? olStyle(n.attrs.type, css) : 'bullet', first: true, start: posInt(n.attrs.start) });
      this.kids(n, c);
      this.flush();
      this.lists.pop();
      return;
    }
    if (tag === 'li') {
      this.flush();
      const list = this.lists[this.lists.length - 1];
      const ord = posInt(n.attrs.value) ?? (list?.first ? list.start : undefined);
      if (list) list.first = false;
      this.open = { kind: 'li', style: list?.style ?? 'bullet', depth: Math.max(0, this.lists.length - 1), ord, runs: [] };
      this.kids(n, c);
      this.flush();
      return;
    }
    const word = BLOCK.has(tag) || /^h[1-6]$/.test(tag) ? wordItem(n) : null;
    if (word) {
      this.flush();
      const { style, ord } = wordStyle(word.marker, word.level);
      this.open = { kind: 'li', style, depth: word.level - 1, ord, runs: [] };
      this.kids(n, c);
      this.flush();
      return;
    }
    if (/^h[1-6]$/.test(tag)) {
      this.flush();
      this.open = { kind: 'h', level: Number(tag[1]), runs: [] };
      this.kids(n, c);
      this.flush();
      return;
    }
    if (BLOCK.has(tag)) {
      // A paragraph that is the first thing in a list item is the item's own text (Google Docs, Notion).
      if (this.open?.kind === 'li' && !visible(this.open.runs)) { this.kids(n, c); return; }
      this.flush();
      const at = this.out.length;
      this.kids(n, c);
      this.flush();
      // A block that made a line ends it, as a line break does: a block holding only <br> after it is a blank line.
      if (this.out.length > at) this.afterBreak = true;
      return;
    }
    this.kids(n, c);
  }

  private text(s: string, ctx: Ctx): void {
    if (s === '') return;
    if (!this.open) {
      if (!/[^ \t\r\n\f]/.test(s)) return; // white space between blocks
      this.open = { kind: 'p', depth: this.lists.length, runs: [] };
    }
    if (/[^\s]/.test(s)) this.afterBreak = false;
    // A picture's marker (pastedpictures.ts) is no words: marks or a link around it would break its line.
    s.split(PICTURE_MARK).forEach((part, i) => {
      if (part === '') return;
      const r: Run = { text: part };
      if (i % 2 === 0) {
        if (ctx.marks.length) r.marks = ctx.marks;
        if (ctx.href !== undefined) r.href = ctx.href;
        if (ctx.hl !== undefined && ctx.marks.includes('highlight')) r.hl = ctx.hl;
      }
      this.open!.runs.push(r);
    });
  }

  /** The line being gathered (or begun here) is a task. */
  private toDo(ticked: boolean): void {
    this.open ??= { kind: 'p', depth: this.lists.length, runs: [] };
    this.open.box = ticked;
  }

  private lineBreak(): void {
    if (this.open?.kind === 'h') { this.open.runs.push({ text: ' ' }); return; }
    if (this.open && visible(this.open.runs)) { this.flush(); this.afterBreak = true; return; }
    if (this.afterBreak) this.out.push({ type: 'blank' });
    this.afterBreak = true;
    this.open = null;
  }

  /** Ends the line being gathered and keeps it as a block (a line of only no-break spaces is a blank line). */
  flush(): void {
    const o = this.open;
    this.open = null;
    if (!o) return;
    const runs = cleanRuns(o.runs);
    if (runs.length === 0) {
      if (o.kind !== 'li' && o.runs.some((r) => r.text.includes('\u00a0'))) this.out.push({ type: 'blank' });
      return;
    }
    if (o.kind === 'h' && o.box === undefined) {
      // A heading is bold already.
      this.out.push({ type: 'heading', level: o.level, content: tidyRuns(runs.map((r) => ({ ...r, marks: r.marks?.filter((m) => m !== 'bold') }))) });
    } else if (o.kind === 'li' || o.box !== undefined) {
      // A tagged line outside a list is a task too (and a tagged heading: a note's heading cannot have a box).
      const style = o.kind === 'li' ? o.style : 'bullet';
      const b: Block = { type: 'item', style, depth: o.kind === 'h' ? 0 : o.depth, content: runs };
      if (o.box !== undefined) b.checked = o.box;
      // A box character first is a to-do (Forma's own copy writes them so).
      const box = o.box === undefined ? /^([☐☑☒◪])\s+/.exec(runs[0].text) : null;
      if (box) {
        b.checked = box[1] === '☑' || box[1] === '☒';
        if (box[1] === '◪') b.wip = true;
        b.content = tidyRuns([{ ...runs[0], text: runs[0].text.slice(box[0].length) }, ...runs.slice(1)]);
        if (b.content.length === 0) return;
      }
      // The number it starts at: numberItems reads it from where the item came from (as when typed).
      if (o.kind === 'li' && o.ord !== undefined && ORDERED.has(style)) b.src = { raw: '', key: '', ord: o.ord };
      this.out.push(b);
    } else if (o.kind === 'p') {
      this.out.push({ type: 'paragraph', depth: o.depth, content: runs });
    }
  }

  private pre(el: HEl): void {
    this.flush();
    // A chat's code box names the language on the code itself, and has its own head and Copy button around it.
    const marked = mermaidIn(el);
    const text = preText(marked ?? el).replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/^\n/, '').replace(/\s+$/, '');
    // Mermaid keeps its language, so it shows as a diagram (diagram.ts); any other code has none, as before.
    if (text.trim() !== '') this.out.push({ type: 'code', lang: marked || looksMermaid(text) ? 'mermaid' : '', text });
  }

  private table(el: HEl, ctx: Ctx): void {
    const grid = rowsOf(el);
    const caption = el.kids.find((k): k is HEl => typeof k !== 'string' && k.tag === 'caption');
    if (caption) { this.flush(); this.kids(caption, ctx); this.flush(); }
    if (!isDataTable(el, grid)) {
      // A layout: what is in its cells, in order, a line each.
      for (const row of grid) for (const cell of row) {
        const c = cssOf(cell);
        if (hidden(cell, c)) continue;
        this.flush();
        this.kids(cell, inside(ctx, cell, c));
        this.flush();
      }
      return;
    }
    this.flush();
    const t = dataTable(grid, ctx);
    if (t) this.out.push(t);
  }

  /** The blocks, tidied: one blank line at most between blocks and none at the ends, and depths the reader agrees with. */
  finish(): Block[] {
    this.flush();
    const out: Block[] = [];
    for (const b of this.out) {
      if (b.type === 'blank' && (out.length === 0 || out[out.length - 1].type === 'blank')) continue;
      out.push(b);
    }
    while (out.length && out[out.length - 1].type === 'blank') out.pop();
    clampDepths(out);
    for (const b of out) {
      if (b.type === 'paragraph' || b.type === 'heading' || b.type === 'item') b.content = settle(b.content);
      else if (b.type === 'table') b.rows = b.rows.map((r) => r.map(settle));
    }
    return out;
  }
}

/** Runs as the Markdown writer and reader agree on them (a space at the edge of a mark moves outside it). */
const settle = (runs: Run[]): Run[] => readInline(writeInline(runs));

/** Has words (not only spaces). */
const visible = (runs: Run[]): boolean => runs.some((r) => /[^\s]/.test(r.text.replace(/[​-‍⁠﻿­]/g, '')));

/**
 * A line's runs as HTML shows them: white space collapsed (also across runs), the ends trimmed, no-break spaces as
 * spaces, invisible characters gone.
 */
function cleanRuns(runs: Run[]): Run[] {
  const out: Run[] = [];
  let space = true; // at the start, white space is dropped
  for (const r of runs) {
    let t = r.text.replace(/[​-‍⁠﻿­]/g, '').replace(/[ \t\r\n\f]+/g, ' ');
    if (space) t = t.replace(/^ /, '');
    if (t === '') continue;
    space = t.endsWith(' ');
    out.push({ ...r, text: t });
  }
  // Trim the ends, no-break spaces too (they would read as an indent).
  while (out.length && (out[0].text = out[0].text.replace(/^[ \u00a0]+/, '')) === '') out.shift();
  while (out.length && (out[out.length - 1].text = out[out.length - 1].text.replace(/[ \u00a0]+$/, '')) === '') out.pop();
  return tidyRuns(out.map((r) => ({ ...r, text: r.text.replace(/\u00a0/g, ' ') })));
}

/**
 * Lowers depths the Markdown reader could not give back (an indented line reads at most one level deeper than the
 * line above it, and at the top after a heading, table or code block). Lines keep their order.
 */
function clampDepths(blocks: Block[]): void {
  let max = 0;
  for (const b of blocks) {
    if (b.type === 'heading' || b.type === 'table' || b.type === 'code') { max = 0; continue; }
    if (b.type === 'blank') continue;
    if (b.type === 'item' || b.type === 'paragraph' || b.type === 'embed') {
      if (b.depth > max) b.depth = max;
      max = b.type === 'paragraph' && b.depth === 0 ? 1 : b.depth + 1;
    }
  }
}

const MONO = /monospace|consolas|courier|menlo|monaco|mono\b/i;

/** The element in [el] (itself too) that says it holds Mermaid, or null. */
function mermaidIn(el: HEl): HEl | null {
  if (/(^|\s)(language|lang)-mermaid(\s|$)/.test(el.attrs.class ?? '')) return el;
  for (const k of el.kids) {
    const found = typeof k === 'string' ? null : mermaidIn(k);
    if (found) return found;
  }
  return null;
}

/** A <pre>'s text with its line breaks (<br>, and a line of its own for each block inside it). */
function preText(n: HChild): string {
  if (typeof n === 'string') return n;
  if (n.tag === 'br') return '\n';
  if (SKIP.has(n.tag)) return '';
  const inner = n.kids.map(preText).join('');
  return BLOCK.has(n.tag) && !inner.endsWith('\n') ? `${inner}\n` : inner;
}

// ------------------------------------------------------------------ tables

/** The rows of a table (through thead, tbody, tfoot; not those of a table inside it), each its cells. */
function rowsOf(table: HEl): HEl[][] {
  const rows: HEl[][] = [];
  let loose: HEl[] = [];
  const cells = (tr: HEl): HEl[] => tr.kids.filter((k): k is HEl => typeof k !== 'string' && (k.tag === 'td' || k.tag === 'th'));
  const visit = (el: HEl): void => {
    for (const k of el.kids) {
      if (typeof k === 'string') continue;
      if (k.tag === 'tr') rows.push(cells(k));
      else if (k.tag === 'thead' || k.tag === 'tbody' || k.tag === 'tfoot') visit(k);
      else if (k.tag === 'td' || k.tag === 'th') loose.push(k); // cells with no row around them
    }
    if (loose.length) { rows.push(loose); loose = []; }
  };
  visit(table);
  return rows.filter((r) => r.length > 0);
}

const has = (el: HEl, tags: ReadonlySet<string>): boolean =>
  el.kids.some((k) => typeof k !== 'string' && !isToDo(k) && (tags.has(k.tag) || has(k, tags)));

const count = (el: HEl, tags: ReadonlySet<string>): number =>
  el.kids.reduce((n, k) => n + (typeof k === 'string' ? 0 : (tags.has(k.tag) ? 1 : 0) + count(k, tags)), 0);

const NESTED_TABLE = new Set(['table']);
const NOT_SIMPLE = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'pre', 'img', 'form', 'iframe', 'blockquote', 'table']);
const LINES = new Set(['p', 'div', 'br']);

/**
 * OneNote's table that only places containers side by side: its first row is a ruler, empty cells 1px high in 1pt type.
 */
function isPlacement(el: HEl): boolean {
  if (el.tag !== 'table') return false;
  const ruler = rowsOf(el)[0] ?? [];
  return ruler.length > 1 && ruler.every((c) => {
    const css = cssOf(c);
    return css.height === '1px' && css['font-size'] === '1pt' && textContent(c).trim() === '';
  });
}

/**
 * Is this a table of data, or a page's layout? Data: no table inside a cell, and either header cells or at least two
 * columns of short cells (a page's layout has long cells with headings, lists and pictures).
 */
function isDataTable(table: HEl, grid: HEl[][]): boolean {
  const all = grid.flat();
  if (all.length === 0 || isPlacement(table) || all.some((c) => has(c, NESTED_TABLE))) return false;
  const header = all.some((c) => c.tag === 'th') || table.kids.some((k) => typeof k !== 'string' && k.tag === 'thead');
  if (header) return true;
  const cols = Math.max(...grid.map((r) => r.reduce((n, c) => n + (posInt(c.attrs.colspan, 50) || 1), 0)));
  if (cols < 2) return false;
  return all.every((c) => textContent(c).trim().length <= 300 && !has(c, NOT_SIMPLE) && count(c, LINES) <= 4);
}

const alignOf = (el: HEl, css: Css): Align => {
  const a = (css['text-align'] ?? el.attrs.align ?? '').toLowerCase();
  return a === 'left' || a === 'center' || a === 'right' ? a : null;
};

interface Cell { runs: Run[]; align: Align; fill: Fill | null }
const EMPTY: Cell = { runs: [], align: null, fill: null };

/** A data table as a block: cells as one line each (their lines joined by line breaks), spans filled with empty cells. */
function dataTable(grid: HEl[][], ctx: Ctx): Block | null {
  const pending: number[] = []; // rows a cell above still spans, by column
  const rows: Cell[][] = grid.map((tr) => {
    const out: Cell[] = [];
    let col = 0;
    const skipSpanned = (): void => { while ((pending[col] ?? 0) > 0) { pending[col]--; out.push(EMPTY); col++; } };
    for (const td of tr) {
      skipSpanned();
      const css = cssOf(td);
      out.push({ runs: hidden(td, css) ? [] : cellRuns(td, inside(ctx, td, css)), align: alignOf(td, css), fill: nearestFill(bgOf(td, css)) });
      const cs = posInt(td.attrs.colspan, 50) || 1, rs = posInt(td.attrs.rowspan, 500) || 1;
      for (let k = 0; k < cs; k++) {
        if (k > 0) out.push(EMPTY);
        if (rs > 1) pending[col + k] = rs - 1;
      }
      col += cs;
    }
    skipSpanned();
    for (; col < pending.length; col++) if ((pending[col] ?? 0) > 0) { pending[col]--; out.push(EMPTY); }
    return out;
  });
  const cols = Math.max(...rows.map((r) => r.length));
  if (!rows.some((r) => r.some((c) => c.runs.length || c.fill))) return null;
  for (const r of rows) while (r.length < cols) r.push(EMPTY);
  const align = Array.from({ length: cols }, (_, i) => (rows[1] ?? rows[0])[i].align ?? (rows.length > 1 ? null : rows[0][i].align));
  const fill = rows.map((r) => r.map((c) => c.fill));
  return {
    type: 'table', align, rows: rows.map((r) => r.map((c) => c.runs)),
    ...(fill.some((r) => r.some((f) => f !== null)) ? { fill } : {}),
  };
}

/** A cell's content as one line: its own lines joined by line breaks; a list in it keeps its markers as text. */
function cellRuns(td: HEl, ctx: Ctx): Run[] {
  const r = new Reader();
  r.kids(td, ctx);
  const blocks = r.finish();
  const nums = numberItems(blocks);
  const lines: Run[][] = [];
  blocks.forEach((b, i) => {
    if (b.type === 'paragraph' || b.type === 'heading') lines.push(b.content);
    else if (b.type === 'item') {
      // A cell has no task lines: a to-do's box stays as a character.
      const box = b.checked === undefined ? '' : b.checked ? '☑ ' : '☐ ';
      const head = ORDERED.has(b.style) ? `${markFor(nums[i] ?? 1, b.style)}. ${box}` : box || '• ';
      lines.push([{ text: '\t'.repeat(b.depth) + head }, ...b.content]);
    } else if (b.type === 'code') lines.push([{ text: b.text }]);
  });
  const out: Run[] = [];
  lines.forEach((l, i) => { if (i > 0) out.push({ text: '\n' }); out.push(...l); });
  return tidyRuns(out);
}
