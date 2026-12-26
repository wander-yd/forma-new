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

import { embedNode } from '../attach/markup';
import { type Attached, type Pictures, shownKey } from '../attach/shown';
import { diagramKey, drawDiagram, isDiagramLang } from './diagram';
import { Block, Mark, Run, headFor, numberItems, readMarkdown } from './markdown';
import { hlAttrs } from './syntax/highlight';
import { wikiOf } from './wikilink';
import { isPlainNumber, levelMark } from './levels';
import { tableLayout } from './tablesize';
import { safeHref } from './href';
import { type HNode, el, pad } from './htree';

const MARK_TAG: Record<Mark, string> = { bold: 'strong', italic: 'em', strike: 's', highlight: 'mark', underline: 'u', code: 'code' };
const MARK_ORDER: Mark[] = ['bold', 'italic', 'strike', 'highlight', 'underline', 'code'];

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
export const lineKids = (runs: Run[]): HNode[] => {
  const kids = inline(runs);
  return kids.length ? kids : [el('br', [])];
};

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

/** A diagram block: its drawing, or its code, with a line under it when there is something to say. One element, as every block is. */
export function diagramNode(code: string): HNode {
  const d = drawDiagram(code);
  if ('svg' in d) return { tag: 'div', attrs: { class: 'fn-diagram' }, kids: [], svg: d.svg };
  const pre = el('pre', [el('code', code === '' ? [] : [code])], { class: 'fn-code' });
  return d.message === undefined ? pre : el('div', [pre, el('div', [d.message], { class: 'fn-diagram-why' })], { class: 'fn-diagram-bad' });
}

function block(blocks: Block[], i: number, nums: (number | null)[], pics?: Pictures, pages?: boolean): HNode {
  const b = blocks[i];
  switch (b.type) {
    case 'paragraph': return el('p', lineKids(b.content), { class: 'fn-p', ...pad(b.depth) });
    case 'heading': return el(`h${b.level}`, lineKids(b.content), { class: 'fn-h' });
    case 'blank': return el('p', [el('br', [])], { class: 'fn-p' });
    case 'embed': return embedNode(b, pics, undefined, pages);
    case 'code': return isDiagramLang(b.lang) ? diagramNode(b.text) : el('pre', [el('code', b.text === '' ? [] : [b.text])], { class: 'fn-code' });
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

/** Note text (title first) as the tree the canvas draws. [pages]: PDF lines may show their pages (attach/markup.ts). */
export function noteTree(text: string, pics?: Pictures, pages?: boolean): HNode {
  const { blocks } = readMarkdown(text);
  const nums = numberItems(blocks);
  const kids = blocks.map((_, i) => block(blocks, i, nums, pics, pages));
  return el('div', kids.length ? kids : [el('p', [el('br', [])], { class: 'fn-p' })], { class: 'fn-note' });
}

/**
 * What besides its text decides how a note is drawn and measured: which of its attachments the vault has, the sizes
 * learned for the pictures with none stored, and whether its diagrams can be drawn. '' for a note with neither (most of
 * them: no parsing).
 */
export function pictureKey(text: string, pics: Pictures | undefined): string {
  return diagramKey(text) + (pics && text.includes('![[') ? shownKey(fileEmbeds(text), pics) : '');
}

const embedCache = new Map<string, Attached[]>();

/** The attachment lines of a note, kept by text (the layout asks on every redraw). */
function fileEmbeds(text: string): Attached[] {
  let list = embedCache.get(text);
  if (!list) {
    list = readMarkdown(text).blocks.filter((b) => b.type === 'embed');
    if (embedCache.size >= 500) embedCache.clear();
    embedCache.set(text, list);
  }
  return list;
}
