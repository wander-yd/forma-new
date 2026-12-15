// A note as HTML for other apps (copy out, design 2026-12-11): real headings, lists that nest, tables with their cell
// colours as solid colours, and bold, italic, links. OneNote, Word and Google Docs paste it formatted; the Markdown
// text goes on the clipboard beside it for Obsidian and Forma itself.
//
// It is plain semantic HTML with no classes (the canvas's HTML is html.ts, styled by Forma's own CSS, which other
// apps do not have). The outer element carries data-forma, so a paste back into Forma takes the exact Markdown text
// instead (pasted.ts).

import { baseName, fileKind } from '../attach/embed';
import type { ClipPictures } from '../attach/clippicture';
import { Block, Mark, Run, headFor, numberItems } from './markdown';
import { isPlainNumber } from './levels';
import { ORDERED, Style } from './source';
import { fillSolid } from './fill';
import { safeHref } from './html';

const TAG: Record<Mark, string> = { bold: 'strong', italic: 'em', strike: 's', highlight: 'mark', underline: 'u', code: 'code' };
const MARK_ORDER: Mark[] = ['bold', 'italic', 'strike', 'highlight', 'underline', 'code'];
const OL_TYPE: Partial<Record<Style, string>> = { num: '1', alpha: 'a', ALPHA: 'A', roman: 'i', ROMAN: 'I' };

/** The type of a list that is plain numbers ("1.") at nesting [depth], as OneNote shows it (levels.ts): 1, a, i, then again. */
const LEVEL_TYPE = ['1', 'a', 'i', '1', 'a', 'i', '1', '1'];

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (s: string): string => esc(s).replace(/"/g, '&quot;');

/** Runs as inline HTML: marks nested in a fixed order, a link around them, line breaks as <br>. */
function inline(runs: Run[]): string {
  return runs.map((r) => {
    let s = esc(r.text).replace(/\n/g, '<br>');
    const marks = MARK_ORDER.filter((m) => r.marks?.includes(m));
    for (let i = marks.length - 1; i >= 0; i--) s = `<${TAG[marks[i]]}>${s}</${TAG[marks[i]]}>`;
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

/**
 * The note's blocks (markdown.ts) as HTML, inside one element marked data-forma. With [pictures] a picture embed becomes
 * the picture itself (an <img> with the file inside), so it travels to the other app; one it cannot read stays a name.
 */
export function blocksToHtml(blocks: Block[], pictures?: ClipPictures): string {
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
      out += inItem ? `<p style="margin-left:${b.depth * 24}px">${inline(b.content)}</p>` : block(b, pictures);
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
    const box = b.checked === undefined ? '' : b.checked ? '☑ ' : '☐ ';
    out += `<li>${box}${inline(b.content)}`;
  });
  closeTo(0);
  return `<div data-forma="1">${out}</div>`;
}

function block(b: Block, pictures?: ClipPictures): string {
  switch (b.type) {
    case 'blank': return '<p>&nbsp;</p>';
    case 'paragraph': return b.depth > 0 ? `<p style="margin-left:${b.depth * 24}px">${inline(b.content)}</p>` : `<p>${inline(b.content)}</p>`;
    case 'heading': return `<h${b.level}>${inline(b.content)}</h${b.level}>`;
    case 'code': return `<pre><code>${esc(b.text)}</code></pre>`;
    case 'embed': {
      const pic = pictures && fileKind(b.target) === 'image' ? pictures(b.target) : null;
      if (!pic) return `<p>📎 ${esc(b.alias ?? baseName(b.target))}</p>`;
      const size = (b.width ? ` width="${b.width}"` : '') + (b.width && b.height ? ` height="${b.height}"` : '');
      return `<p${b.depth > 0 ? ` style="margin-left:${b.depth * 24}px"` : ''}><img src="${attr(pic.src)}" alt="${attr(b.alias ?? baseName(b.target))}"${size}></p>`;
    }
    case 'table': return table(b);
    case 'item': return ''; // lists are built by blocksToHtml
  }
}
