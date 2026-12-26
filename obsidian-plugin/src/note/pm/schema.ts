// The note editor's document structure (ProseMirror schema). Design 2026-12-11, step 3.
//
// It mirrors markdown.ts's blocks one to one, so a note goes in and comes back out without loss: one line is one
// block (paragraph, heading, list item), plus tables, code blocks and embed lines. Lists are flat, like the Markdown:
// an item has a depth and a style, not a parent list, so Tab and Shift+Tab only change a number.
//
// Every block carries [src], the lines it was read from (markdown.ts BlockSrc): a block nobody edited is written
// back byte for byte, and an edited one keeps its list's marker and indent.
//
// [lid]: the id a link to the line uses (syntax/lineid.ts); never in the DOM.
//
// The DOM is the canvas's (html.ts, css.ts classes), so the note looks the same while it is edited.

import { DOMOutputSpec, Mark, Node, Schema } from 'prosemirror-model';
import { tableNodes } from 'prosemirror-tables';
import { fillFromDom } from '../fill';
import { parseFormula } from '../syntax/formula';
import { DEPTH_PX } from '../htree';
import { wikiOf } from '../wikilink';
import { hlAttrs, hlOf } from '../syntax/highlight';
import { tableLayout } from '../tablesize';

const depthStyle = (depth: number): Record<string, string> => (depth > 0 ? { style: `padding-left:${depth * DEPTH_PX}px` } : {});

const cell = tableNodes({
  tableGroup: 'block',
  cellContent: 'inline*',
  cellAttributes: {
    // The cell's colour (fill.ts), by name: the canvas draws it from data-fill.
    fill: {
      default: null,
      getFromDOM: (dom) => fillFromDom((dom as HTMLElement).getAttribute('data-fill')),
      setDOMAttr: (value, attrs) => { if (value) attrs['data-fill'] = value as string; },
    },
    // The formula whose answer the cell's words are (calc.ts), and the answer it last wrote there: words that differ
    // from it were typed by someone, and the cell is then no formula any more (formulas.ts).
    formula: {
      default: null,
      getFromDOM: (dom) => {
        const f = (dom as HTMLElement).getAttribute('data-formula');
        return f !== null && parseFormula(f) ? f : null;
      },
      setDOMAttr: (value, attrs) => { if (value) attrs['data-formula'] = value as string; },
    },
    shown: {
      default: null,
      getFromDOM: (dom) => (dom as HTMLElement).getAttribute('data-shown'),
      setDOMAttr: (value, attrs) => { if (value !== null) attrs['data-shown'] = value as string; },
    },
    align: {
      default: null,
      getFromDOM: (dom) => (dom as HTMLElement).style.textAlign || null,
      setDOMAttr: (value, attrs) => { if (value) attrs.style = `${(attrs.style as string | undefined) ?? ''}text-align:${value as string};`; },
    },
  },
});

/** The minimum height a pasted row asks for (style="height:48px"), in whole px, or null. */
const rowHeightOf = (dom: HTMLElement): number | null => {
  const m = /(?:^|;)\s*height:\s*(\d+(?:\.\d+)?)px/.exec(dom.getAttribute('style') ?? '');
  return m ? Math.round(Number(m[1])) : null;
};

/** A table's column widths (its header cells'). */
const headerWidths = (table: Node): (number | null)[] => {
  const out: (number | null)[] = [];
  table.firstChild?.forEach((c) => { out.push((c.attrs.colwidth as number[] | null)?.[0] ?? null); });
  return out;
};

export const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: {
      group: 'block',
      content: 'inline*',
      attrs: { depth: { default: 0 }, src: { default: null }, lid: { default: null } },
      parseDOM: [{ tag: 'p' }],
      toDOM: (n): DOMOutputSpec => ['p', { class: 'fn-p', ...depthStyle(n.attrs.depth as number) }, 0],
    },
    heading: {
      group: 'block',
      content: 'inline*',
      defining: true,
      attrs: { level: { default: 1 }, src: { default: null }, lid: { default: null } },
      parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({ tag: `h${level}`, attrs: { level } })),
      toDOM: (n): DOMOutputSpec => [`h${n.attrs.level as number}`, { class: 'fn-h' }, 0],
    },
    /** A list item. [style]: markdown.ts Style; [checked]: null, or a to-do's box; [wip]: an unticked box that is "[/]". Its marker is drawn by the editor. */
    item: {
      group: 'block',
      content: 'inline*',
      defining: true,
      attrs: { style: { default: 'bullet' }, depth: { default: 0 }, checked: { default: null }, wip: { default: false }, src: { default: null }, lid: { default: null } },
      parseDOM: [{ tag: 'li' }],
      toDOM: (n): DOMOutputSpec => ['div', { class: 'fn-li', ...depthStyle(n.attrs.depth as number) },
        ['span', { class: 'fn-mark', contenteditable: 'false' }], ['div', { class: 'fn-c' }, 0]],
    },
    code_block: {
      group: 'block',
      content: 'text*',
      marks: '',
      code: true,
      defining: true,
      attrs: { lang: { default: '' }, src: { default: null } },
      parseDOM: [{ tag: 'pre', preserveWhitespace: 'full' }],
      toDOM: (): DOMOutputSpec => ['pre', { class: 'fn-code' }, ['code', 0]],
    },
    /** A line that is only an attachment (![[file]]): shown as its name, kept as it is. */
    embed: {
      group: 'block',
      atom: true,
      selectable: true,
      // A picture can be picked up with the mouse and dropped between lines (a move: one undo step).
      draggable: true,
      attrs: { target: {}, alias: { default: null }, width: { default: null }, height: { default: null }, crop: { default: null }, depth: { default: 0 }, src: { default: null }, lid: { default: null } },
      toDOM: (n): DOMOutputSpec => ['p', { class: 'fn-p fn-embed', ...depthStyle(n.attrs.depth as number) },
        `📎 ${(n.attrs.alias as string | null) ?? (n.attrs.target as string).split('/').pop()}`],
    },
    table: {
      ...cell.table,
      attrs: { src: { default: null } },
      // The editor draws its own (sizing.ts); this is the one used to copy to other apps: its widths as a column group.
      toDOM: (n): DOMOutputSpec => {
        const layout = tableLayout(headerWidths(n));
        const cols: DOMOutputSpec[] = layout ? [['colgroup', ...layout.cols.map((w): DOMOutputSpec => (w === null ? ['col'] : ['col', { style: `width:${w}px` }]))]] : [];
        return ['div', { class: layout ? 'fn-tw fn-sized' : 'fn-tw' },
          ['table', layout ? { class: 'fn-table fn-sized', style: layout.style } : { class: 'fn-table' }, ...cols, ['tbody', 0]]];
      },
    },
    // A cell is a textblock here (one Markdown line): no gap cursor between cells, only around the table.
    // [height]: the row's minimum height in px (a marker in its first cell in the Markdown).
    table_row: {
      ...cell.table_row,
      allowGapCursor: false,
      attrs: { height: { default: null } },
      parseDOM: [{ tag: 'tr', getAttrs: (d) => ({ height: rowHeightOf(d as HTMLElement) }) }],
      toDOM: (n): DOMOutputSpec => (n.attrs.height ? ['tr', { style: `height:${n.attrs.height as number}px` }, 0] : ['tr', 0]),
    },
    table_cell: cell.table_cell,
    table_header: cell.table_header,
    text: { group: 'inline' },
    /**
     * A file written among the words of a Node's title (refactor step 5): drawn as it is on the map while the title is
     * typed in. [raw]: how it was written. Only the title editor makes these; in a note box such a line stays words.
     */
    inline_embed: {
      group: 'inline',
      inline: true,
      atom: true,
      selectable: true,
      draggable: true,
      attrs: { target: {}, alias: { default: null }, width: { default: null }, height: { default: null }, crop: { default: null }, raw: { default: null } },
      toDOM: (n): DOMOutputSpec => ['span', { class: 'fn-embed' }, `📎 ${(n.attrs.alias as string | null) ?? (n.attrs.target as string).split('/').pop()}`],
    },
    hard_break: {
      group: 'inline',
      inline: true,
      selectable: false,
      parseDOM: [{ tag: 'br' }],
      toDOM: (): DOMOutputSpec => ['br'],
    },
  },
  // Outer first, as html.ts nests them: a link around its text, then bold, italic, strike, highlight, underline, code.
  marks: {
    link: {
      attrs: { href: {} },
      inclusive: false,
      parseDOM: [{ tag: 'a[data-href]', getAttrs: (d) => ({ href: (d as HTMLElement).getAttribute('data-href') }) }],
      // data-href, never href: the browser never follows it (html.ts safeHref).
      toDOM: (m: Mark): DOMOutputSpec => ['a', { class: wikiOf(m.attrs.href as string) === null ? 'fn-a' : 'fn-a fn-wiki', 'data-href': m.attrs.href as string }, 0],
    },
    bold: { parseDOM: [{ tag: 'strong' }, { tag: 'b' }], toDOM: (): DOMOutputSpec => ['strong', 0] },
    italic: { parseDOM: [{ tag: 'em' }, { tag: 'i' }], toDOM: (): DOMOutputSpec => ['em', 0] },
    strike: { parseDOM: [{ tag: 's' }, { tag: 'del' }], toDOM: (): DOMOutputSpec => ['s', 0] },
    // hl: the colour (syntax/highlight.ts), null for the plain highlight. Two colours are two marks; one replaces the other.
    highlight: {
      attrs: { hl: { default: null } },
      parseDOM: [{ tag: 'mark', getAttrs: (d) => ({ hl: hlOf((d as HTMLElement).getAttribute('data-hl')) ?? null }) }],
      toDOM: (m: Mark): DOMOutputSpec => (m.attrs.hl ? ['mark', hlAttrs(m.attrs.hl as string), 0] : ['mark', 0]),
    },
    underline: { parseDOM: [{ tag: 'u' }], toDOM: (): DOMOutputSpec => ['u', 0] },
    code: { parseDOM: [{ tag: 'code' }], toDOM: (): DOMOutputSpec => ['code', 0] },
  },
});

export const nodes = schema.nodes;
export const marks = schema.marks;

/** Blocks that a list depth applies to (Tab / Shift+Tab move them). */
export const hasDepth = (n: Node): boolean => n.type === nodes.paragraph || n.type === nodes.item || n.type === nodes.embed;
