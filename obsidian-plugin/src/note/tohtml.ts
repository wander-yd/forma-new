// A note as HTML for other apps (copy out, design 2026-12-11): real headings, lists that nest, tables with their cell
// colours as solid colours, and bold, italic, links. OneNote, Word and Google Docs paste it formatted; the Markdown
// text goes on the clipboard beside it for Obsidian and Forma itself.
//
// It is plain semantic HTML with no classes (the canvas's HTML is html.ts, styled by Forma's own CSS, which other
// apps do not have). The outer element carries data-forma, so a paste back into Forma takes the exact Markdown text
// instead (pasted.ts).

import { baseName, fileKind } from '../attach/embed';
import { Block, Mark, Run, headFor, numberItems } from './markdown';
import { isPlainNumber } from './levels';
import { ORDERED, Style } from './source';
import { fillSolid } from './fill';
import { safeHref } from './href';
import { hlCopyAttrs } from './syntax/highlight';
import { type Stored, pictureSize } from '../attach/size';
import type { Crop } from '../attach/crop';

const TAG: Record<Mark, string> = { bold: 'strong', italic: 'em', strike: 's', highlight: 'mark', underline: 'u', code: 'code' };
const MARK_ORDER: Mark[] = ['bold', 'italic', 'strike', 'highlight', 'underline', 'code'];
const OL_TYPE: Partial<Record<Style, string>> = { num: '1', alpha: 'a', ALPHA: 'A', roman: 'i', ROMAN: 'I' };

/** The type of a list that is plain numbers ("1.") at nesting [depth], as OneNote shows it (levels.ts): 1, a, i, then again. */
const LEVEL_TYPE = ['1', 'a', 'i', '1', 'a', 'i', '1', '1'];

/** A picture ready for another app: its bytes as a data address (a file path means nothing outside the vault), and its own size. */
export interface OutPicture { src: string; w?: number; h?: number }

/**
 * The size to give a picture on the page: both numbers its line stores, else the width it stores with the file's shape,
 * else the file's own size at most 300 wide (as a new picture is stored). Null when nothing says (the app picks).
 */
export function outSize(e: Stored, natural: { w?: number; h?: number } | undefined): { w: number; h?: number } | null {
  const n = natural?.w && natural.h ? { w: natural.w, h: natural.h } : null;
  // A cropped line's size is the whole picture's; the picture copied is already cut, so its own shape is the part's.
  const c = e.crop;
  const width = c && e.width !== undefined ? Math.max(1, Math.round(e.width * (1 - c.l - c.r))) : e.width;
  const height = c && e.height !== undefined ? Math.max(1, Math.round(e.height * (1 - c.t - c.b))) : e.height;
  if (n || (width !== undefined && height !== undefined)) return pictureSize({ width, height }, n, 'space');
  return width !== undefined ? { w: width, h: undefined } : null;
}

/** One picture as an element (the file's name when [pic] is null: the vault has no such file or it could not be read). */
export function pictureHtml(e: Stored & { target: string; alias?: string }, pic: OutPicture | null): string {
  const name = e.alias ?? baseName(e.target);
  if (!pic) return `📎 ${esc(name)}`;
  const size = outSize(e, pic);
  return `<img src="${attr(pic.src)}" alt="${attr(name)}"${size ? ` width="${size.w}"${size.h !== undefined ? ` height="${size.h}"` : ''}` : ''}>`;
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (s: string): string => esc(s).replace(/"/g, '&quot;');

/** Runs as inline HTML: marks nested in a fixed order, a link around them, line breaks as <br>. */
export function inline(runs: Run[]): string {
  return runs.map((r) => {
    let s = esc(r.text).replace(/\n/g, '<br>');
    const marks = MARK_ORDER.filter((m) => r.marks?.includes(m));
    for (let i = marks.length - 1; i >= 0; i--) {
      const style = marks[i] === 'highlight' && r.hl !== undefined
        ? Object.entries(hlCopyAttrs(r.hl)).map(([k, v]) => ` ${k}="${v}"`).join('') : '';
      s = `<${TAG[marks[i]]}${style}>${s}</${TAG[marks[i]]}>`;
    }
    const href = r.href === undefined ? null : safeHref(r.href);
    return href === null ? s : `<a href="${attr(href)}">${s}</a>`;
  }).join('');
}

const CELL = 'border:1px solid #999;padding:2px 6px;vertical-align:top;';

function table(b: Extract<Block, { type: 'table' }>): string {
  const rows = b.rows.map((row, ri) => {
    const tag = ri === 0 ? 'th' : 'td';
    const cells = row.map((c, ci) => {
      const a = b.align[ci];
      const f = b.fill?.[ri]?.[ci];
      const style = CELL + (a ? `text-align:${a};` : '') + (f ? `background-color:${fillSolid(f)};` : '');
      return `<${tag} style="${style}">${inline(c)}</${tag}>`;
    });
    return `<tr>${cells.join('')}</tr>`;
  });
  return `<table style="border-collapse:collapse">${rows.join('')}</table>`;
}

/** What a picture line shows on another app's page: the picture for a target (cut as [crop] says) the copy could read, else null. */
export type OutPictures = (target: string, crop?: Crop) => OutPicture | null;

/**
 * [inner] inside one element marked data-forma that carries [written], the text as Forma has it: a paste back into Forma
 * reads that (pasted.ts ownText), while the plain text beside it is the words only (share.ts).
 */
export function withOwnText(inner: string, written: string): string {
  return `<div data-forma="1" data-forma-text="${attr(written)}">${inner}</div>`;
}

/** The note's blocks (markdown.ts) as HTML, inside one element marked data-forma. */
export function blocksToHtml(blocks: Block[], pics?: OutPictures): string {
  return `<div data-forma="1">${blocksToInner(blocks, pics)}</div>`;
}

/** The note's blocks as HTML, with no wrapper: [pics] says which pictures to put in (without it a picture is its name). */
export function blocksToInner(blocks: Block[], pics?: OutPictures): string {
  const nums = numberItems(blocks);
  let out = '';
  // The open lists, outermost first; each has an open <li>.
  const lists: { tag: 'ul' | 'ol'; style: Style }[] = [];
  const closeTo = (n: number): void => {
    while (lists.length > n) out += `</li></${lists.pop()!.tag}>`;
  };
  blocks.forEach((b, i) => {
    if (b.type !== 'item') {
      // An indented paragraph under a list item stays inside it, so the list goes on nested after it.
      const inItem = b.type === 'paragraph' && b.depth > 0 && lists.length > 0;
      closeTo(inItem ? Math.min(b.depth, lists.length) : 0);
      out += inItem ? `<p style="margin-left:${b.depth * 24}px">${inline(b.content)}</p>` : block(b, pics);
      return;
    }
    const depth = Math.min(b.depth, lists.length);
    const tag = ORDERED.has(b.style) ? 'ol' : 'ul';
    closeTo(depth + 1);
    const same = lists[depth];
    if (same && (same.tag !== tag || (tag === 'ol' && same.style !== b.style))) closeTo(depth);
    if (lists.length === depth + 1) out += '</li>';
    else {
      const n = nums[i];
      out += tag === 'ol' ? `<ol type="${b.style === 'num' && isPlainNumber(headFor(blocks, i, n).trim()) ? LEVEL_TYPE[depth % 8] : OL_TYPE[b.style]}"${n !== null && n !== 1 ? ` start="${n}"` : ''}>` : '<ul>';
      lists.push({ tag, style: b.style });
    }
    const box = b.checked === undefined ? '' : b.checked ? '☑ ' : b.wip ? '◪ ' : '☐ ';
    out += `<li>${box}${inline(b.content)}`;
  });
  closeTo(0);
  return out;
}

function block(b: Block, pics?: OutPictures): string {
  switch (b.type) {
    case 'blank': return '<p>&nbsp;</p>';
    case 'paragraph': return b.depth > 0 ? `<p style="margin-left:${b.depth * 24}px">${inline(b.content)}</p>` : `<p>${inline(b.content)}</p>`;
    case 'heading': return `<h${b.level}>${inline(b.content)}</h${b.level}>`;
    case 'code': return `<pre><code>${esc(b.text)}</code></pre>`;
    case 'embed': return `<p>${pictureHtml(b, fileKind(b.target) === 'image' && pics ? pics(b.target, b.crop) : null)}</p>`;
    case 'table': return table(b);
    case 'item': return ''; // lists are built by blocksToHtml
  }
}
