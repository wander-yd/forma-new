// Note text <-> the editor's document. Both ways go through markdown.ts's blocks, so the editor reads what the canvas
// shows, and an unedited note (or block) is written back exactly as it was typed.

import { Fragment, Mark as PMMark, Node, Slice } from 'prosemirror-model';
import { Align, Block, BlockSrc, MdDoc, Mark, Run, keyOf, readInline, readMarkdown, tidyRuns, writeInline, writeMarkdown } from '../markdown';
import { type Embed, parseEmbedLine, writeEmbedLine } from '../syntax/embed';
import { isTitleFile, marked, shownIn, standIn } from '../titletext';
import { Fill } from '../fill';
import { calcTable, runsText, withResult } from '../calc';
import { formulaSource, isSourceOf } from '../syntax/formula';
import { marks, nodes, schema } from './schema';
import { sizesOf } from './sizes';

const MARKS: Mark[] = ['bold', 'italic', 'strike', 'highlight', 'underline', 'code'];
const BLANK_KEY = keyOf({ type: 'blank' });

// ------------------------------------------------------------------ text -> editor

/** Runs as inline nodes: text with marks, and a line break (a table cell's "\n") as a hard break. */
export function inlineNodes(runs: Run[]): Node[] {
  const out: Node[] = [];
  for (const r of runs) {
    const ms: PMMark[] = [];
    if (r.href !== undefined) ms.push(marks.link.create({ href: r.href }));
    for (const m of r.marks ?? []) ms.push(marks[m].create(m === 'highlight' && r.hl !== undefined ? { hl: r.hl } : null));
    r.text.split('\n').forEach((part, i) => {
      if (i > 0) out.push(nodes.hard_break.create(null, null, ms));
      if (part !== '') out.push(schema.text(part, ms));
    });
  }
  return out;
}

const widthAttr = (w: number | null | undefined): number[] | null => (w ? [w] : null);

function blockNode(b: Block): Node {
  const src = b.src ?? null;
  const lid = b.lid ?? null;
  switch (b.type) {
    case 'blank': return nodes.paragraph.create({ depth: 0, src });
    case 'paragraph': return nodes.paragraph.create({ depth: b.depth, src, lid }, inlineNodes(b.content));
    case 'heading': return nodes.heading.create({ level: b.level, src, lid }, inlineNodes(b.content));
    case 'item': return nodes.item.create({ style: b.style, depth: b.depth, checked: b.checked ?? null, wip: b.wip ?? false, src, lid }, inlineNodes(b.content));
    case 'code': return nodes.code_block.create({ lang: b.lang, src }, b.text ? schema.text(b.text) : null);
    case 'embed': return nodes.embed.create({ target: b.target, alias: b.alias ?? null, width: b.width ?? null, height: b.height ?? null, crop: b.crop ?? null, depth: b.depth, src, lid });
    case 'table': {
      const rows = b.rows.map((row, ri) => nodes.table_row.create(b.heights?.[ri] ? { height: b.heights[ri] } : null, row.map((c, ci) => {
        const formula = b.formulas?.[ri]?.[ci] ?? null;
        // A formula's cell holds the formula as typed; what it comes to is shown over it (formulas.ts).
        return (ri === 0 ? nodes.table_header : nodes.table_cell).create({
          align: b.align[ci] ?? null, fill: b.fill?.[ri]?.[ci] ?? null, colwidth: widthAttr(b.widths?.[ci]),
          formula, shown: formula === null ? null : runsText(c),
        }, inlineNodes(formula === null ? c : withResult(c, formulaSource(formula))));
      })));
      return nodes.table.create({ src }, rows);
    }
  }
}

/** Blocks as the editor's top-level nodes. */
export const blockNodes = (blocks: Block[]): Node[] => blocks.map(blockNode);

/** A note's text as an editor document, and what it was read from (to write it back unchanged). */
export function docFromText(text: string): { doc: Node; md: MdDoc } {
  const md = readMarkdown(text);
  return { doc: nodes.doc.create(null, blockNodes(md.blocks)), md };
}

/**
 * A Node's title in the editor (design node-title-editing.md, A2): one line of words per line. A line that starts
 * like a list, a heading or a quote stays words, as the map draws it; a line that is only a picture is the picture.
 * The text it was read from is kept, so an unedited title is written back as it was.
 */
export function titleDocFromText(text: string): { doc: Node; md: MdDoc } {
  return { doc: nodes.doc.create(null, text.split('\n').map(titleLine)), md: { blocks: [], source: text } };
}

/**
 * One line of a title in the editor: a file alone on its line is a block of its own, anything else a line of words, with
 * the files written among them shown where they are (as the map draws them). It keeps the line as written (src), so a
 * line nobody changed is written back byte for byte (titleTextOf).
 */
export function titleLine(line: string): Node {
  const whole = parseEmbedLine(line);
  if (whole !== null && isTitleFile(whole.target)) {
    const [file] = blockNodes(readMarkdown(line).blocks);
    if (file) return file;
  }
  return nodes.paragraph.create({ src: { raw: line, key: '' } }, titleInline(line));
}

/** The words of a title line as inline nodes, each file the map draws among them as a node of its own. */
export function titleInline(line: string): Node[] {
  const found = shownIn(line);
  const plain = (): Node[] => inlineNodes(readInline(line));
  if (found.length === 0) return plain();
  const mark = standIn(line), out: Node[] = [];
  let n = 0;
  for (const node of inlineNodes(readInline(marked(line, found, mark)))) {
    if (!node.isText) { out.push(node); continue; }
    node.text!.split(mark).forEach((part, i) => {
      if (i > 0) {
        const at = found[n++];
        if (at) out.push(fileNode(at.embed, line.slice(at.start, at.end), node.marks));
      }
      if (part !== '') out.push(schema.text(part, node.marks));
    });
  }
  // A file written where it is no words of the line (the address of a link): the line stays as typed.
  return n === found.length ? out : plain();
}

const fileNode = (e: Embed, raw: string, ms: readonly PMMark[]): Node =>
  nodes.inline_embed.create({ target: e.target, alias: e.alias ?? null, width: e.width ?? null, height: e.height ?? null, crop: e.crop ?? null, raw }, null, ms);

/** What an attachment node says (a line of its own, or one among a title's words). */
export function embedOf(n: Node): Embed {
  const e: Embed = { target: n.attrs.target as string };
  if (n.attrs.alias !== null) e.alias = n.attrs.alias as string;
  if (n.attrs.width !== null) e.width = n.attrs.width as number;
  if (n.attrs.height !== null) e.height = n.attrs.height as number;
  if (n.attrs.crop !== null) e.crop = n.attrs.crop as Embed['crop'];
  return e;
}

/** How an attachment node is written: as it was read, unless it changed since (a new size). */
export function embedText(n: Node): string {
  const e = embedOf(n);
  const written = writeEmbedLine(e);
  const raw = n.attrs.raw as string | null | undefined;
  const read = raw ? parseEmbedLine(raw) : null;
  return read && writeEmbedLine(read) === written ? raw! : written;
}

/**
 * What was dropped into a Node's title (A2) as lines of words: each line of it (a paragraph, a list line, a heading, a
 * table cell) is one line with its marks and links; a picture stays a picture. No list, heading or table comes in.
 */
export function titleSliceOf(slice: Slice): Slice {
  if (slice.content.firstChild?.isInline) return slice; // a few words, no block around them: they go in as they are
  const lines: Node[] = [];
  slice.content.descendants((n) => {
    // A picture keeps what it shows; a note's line id, indent and written form stay behind (a title has none).
    if (n.type === nodes.embed) { lines.push(nodes.embed.create({ ...n.attrs, lid: null, depth: 0, src: null })); return false; }
    if (n.isTextblock) { lines.push(nodes.paragraph.create(null, n.type === nodes.code_block ? (n.textContent ? schema.text(n.textContent) : null) : n.content)); return false; }
    return true;
  });
  const content = Fragment.from(lines);
  const open = (n: Node | null) => (n?.isTextblock ? 1 : 0);
  return new Slice(content, open(content.firstChild), open(content.lastChild));
}

/** Text pasted into a Node's title (A2): lines of words, as typed into the title (a list or a heading stays its words). */
export function titleSliceFromText(text: string): Slice {
  const content = titleDocFromText(text.replace(/\r\n?/g, '\n').replace(/\n+$/, '')).doc.content;
  const open = (n: Node | null): number => (n?.isTextblock ? 1 : 0);
  return new Slice(content, open(content.firstChild), open(content.lastChild));
}

/**
 * The title for the editor's document: each line's words as plain as they can be written (no escape at a line's start,
 * which only a note needs). Anything else a paste brought in (a list, a table) is written as a note would write it.
 */
export function titleTextOf(doc: Node): string {
  const lines: string[] = [];
  doc.forEach((n) => {
    // A line as it was read (its escapes `\\#` and HTML too): it is written back as it was.
    const raw = (n.attrs.src as BlockSrc | null)?.raw;
    if (raw !== undefined && titleLine(raw).eq(n)) { lines.push(raw); return; }
    // A changed line is written as it reads in the editor (an escape it had, like `\\#`, is not kept).
    if (n.type === nodes.paragraph) { lines.push(titleWords(n)); return; }
    const b = blockOf(n);
    lines.push(b.type === 'blank' ? '' : writeMarkdown({ blocks: [b] }));
  });
  return lines.join('\n');
}

/**
 * A changed line of a title, written. Its files are written last, so that signs escaped in the words (\\*) never reach
 * into a file's name.
 */
function titleWords(n: Node): string {
  const files: Node[] = [];
  n.forEach((c) => { if (c.type === nodes.inline_embed) files.push(c); });
  if (files.length === 0) return writeInline(runsOf(n));
  const mark = standIn(n.textContent + files.map(embedText).join(''));
  const parts = writeInline(runsOf(n, mark)).split(mark);
  return parts.map((p, i) => (i < files.length ? p + embedText(files[i]) : p)).join('');
}

// ------------------------------------------------------------------ editor -> text

/**
 * Inline content as runs (marks in markdown.ts's order; a hard break is "\n" with the marks around it). A file among the
 * words is its ![[...]], or [file] in its place.
 */
export function runsOf(n: Node, file?: string): Run[] {
  const runs: Run[] = [];
  n.forEach((c) => {
    const text = c.type === nodes.hard_break ? '\n' : c.type === nodes.inline_embed ? file ?? embedText(c) : c.isText ? c.text ?? '' : '';
    const r: Run = { text };
    const ms = MARKS.filter((m) => c.marks.some((x) => x.type === marks[m]));
    if (ms.length) r.marks = ms;
    const link = c.marks.find((x) => x.type === marks.link);
    if (link) r.href = link.attrs.href as string;
    const hl = c.marks.find((x) => x.type === marks.highlight)?.attrs.hl as string | null | undefined;
    if (hl) r.hl = hl;
    runs.push(r);
  });
  return tidyRuns(runs);
}

/** A cell of a table in the editor, and what its formula comes to now. */
export interface FormulaCell {
  row: number;
  col: number;
  /** Where it starts, from the table's start. */
  offset: number;
  runs: Run[];
  /** Null: no formula, or other words than it typed there, which end it. */
  formula: string | null;
  answer: string | null;
  /** For the five words: the numbers that went in, and the cells with something else in them. */
  counted: number;
  skipped: number;
}

/** The cells of [table], each formula worked out from the words there now. */
export function formulaCells(table: Node): FormulaCell[][] {
  const rows: FormulaCell[][] = [];
  table.forEach((row, rowOffset, r) => {
    const cells: FormulaCell[] = [];
    row.forEach((c, offset, col) => {
      const runs = runsOf(c), formula = c.attrs.formula as string | null;
      cells.push({ row: r, col, offset: rowOffset + offset + 2, runs, formula: formula !== null && isSourceOf(runsText(runs), formula) ? formula : null, answer: null, counted: 0, skipped: 0 });
    });
    rows.push(cells);
  });
  if (rows.some((r) => r.some((c) => c.formula !== null))) {
    // A formula's cell has no words of its own to add up or to keep: its answer goes there.
    const results = calcTable(rows.map((r) => r.map((c) => (c.formula === null ? runsText(c.runs) : ''))), rows.map((r) => r.map((c) => c.formula)));
    for (const row of rows) {
      for (const c of row) {
        const result = results[c.row][c.col];
        if (result) Object.assign(c, { answer: result.text, counted: result.counted, skipped: result.skipped });
        else c.formula = null;
      }
    }
  }
  return rows;
}

/** The same nodes, every formula's cell holding the answer it shows and no formula: what goes to other places. */
export function answered(content: Fragment): Fragment {
  const out: Node[] = [];
  content.forEach((n) => {
    if (n.type === nodes.table_cell || n.type === nodes.table_header) {
      const shown = n.attrs.shown as string | null;
      out.push(n.attrs.formula === null || shown === null ? n
        : n.type.create({ ...n.attrs, formula: null, shown: null }, inlineNodes(withResult(runsOf(n), shown)), n.marks));
    } else out.push(n.isTextblock || n.isLeaf ? n : n.copy(answered(n.content)));
  });
  return Fragment.fromArray(out);
}

const srcOf = (n: Node): BlockSrc | undefined => (n.attrs.src as BlockSrc | null) ?? undefined;

/** A block with its line id and src (if it has them). Keys go in readMarkdown's order (the id last), so an unedited block keeps its key. */
function withSrc<B extends Block>(b: B, src: BlockSrc | undefined, lid?: unknown): B {
  if (typeof lid === 'string') b.lid = lid;
  if (src) b.src = src;
  return b;
}

/** One top-level node as a block. */
export function blockOf(n: Node): Block {
  const src = srcOf(n);
  switch (n.type) {
    case nodes.heading: return withSrc({ type: 'heading', level: n.attrs.level as number, content: runsOf(n) }, src, n.attrs.lid);
    case nodes.item: {
      const b: Block = { type: 'item', style: n.attrs.style as never, depth: n.attrs.depth as number, content: runsOf(n) };
      if (n.attrs.checked !== null) b.checked = n.attrs.checked as boolean;
      if (n.attrs.checked === false && n.attrs.wip) b.wip = true;
      return withSrc(b, src, n.attrs.lid);
    }
    case nodes.code_block: return withSrc({ type: 'code', lang: n.attrs.lang as string, text: n.textContent }, src);
    case nodes.embed: {
      const b: Block = { type: 'embed', depth: n.attrs.depth as number, target: n.attrs.target as string };
      if (n.attrs.alias !== null) b.alias = n.attrs.alias as string;
      if (n.attrs.width !== null) b.width = n.attrs.width as number;
      if (n.attrs.height !== null) b.height = n.attrs.height as number;
      if (n.attrs.crop !== null) b.crop = n.attrs.crop as Embed['crop'];
      return withSrc(b, src, n.attrs.lid);
    }
    case nodes.table: {
      const rows: Run[][][] = [];
      const align: Align[] = [];
      const fill: (Fill | null)[][] = [];
      const formulas: (string | null)[][] = [];
      const read = formulaCells(n);
      n.forEach((row, _, ri) => {
        const cells: Run[][] = [];
        const colours: (Fill | null)[] = [];
        row.forEach((c, __, ci) => {
          const cell = read[ri][ci];
          cells.push(cell.answer === null ? cell.runs : withResult(cell.runs, cell.answer));
          colours.push((c.attrs.fill as Fill | null) ?? null);
          if (ri === 0) align[ci] = (c.attrs.align as Align) ?? null;
        });
        rows.push(cells);
        fill.push(colours);
        formulas.push(read[ri].map((c) => c.formula));
      });
      // Every row has one cell per column (a pipe table can't say less).
      const cols = rows[0]?.length ?? 0;
      for (const r of rows) while (r.length < cols) r.push([]);
      for (const r of fill) while (r.length < cols) r.push(null);
      for (const r of formulas) while (r.length < cols) r.push(null);
      const coloured = fill.some((r) => r.some((f) => f !== null));
      const sizes = sizesOf(n);
      const pad = (a: (number | null)[], len: number): (number | null)[] => Array.from({ length: len }, (_, i) => a[i] ?? null);
      return withSrc({
        type: 'table', align: align.slice(0, cols), rows: rows.map((r) => r.slice(0, cols)),
        ...(coloured ? { fill: fill.map((r) => r.slice(0, cols)) } : {}),
        ...(sizes.widths.some((w) => w !== null) ? { widths: pad(sizes.widths, cols) } : {}),
        ...(sizes.heights.some((h) => h !== null) ? { heights: sizes.heights } : {}),
        ...(formulas.some((r) => r.some((f) => f !== null)) ? { formulas: formulas.map((r) => r.slice(0, cols)) } : {}),
      }, src);
    }
    default: {
      const content = runsOf(n);
      // An empty line is a blank line, as readMarkdown reads it; it keeps its src only if it was one.
      if (content.length === 0) return withSrc({ type: 'blank' }, src?.key === BLANK_KEY ? src : undefined);
      return withSrc({ type: 'paragraph', depth: n.attrs.depth as number, content }, src, n.attrs.lid);
    }
  }
}

/** The editor's document as blocks. */
export function blocksOf(doc: Node | Fragment): Block[] {
  const out: Block[] = [];
  doc.forEach((n) => { out.push(blockOf(n)); });
  return out;
}

/** The note text for the editor's document. [md]: what it was read from; nothing edited gives that text back. */
export function textOf(doc: Node, md?: MdDoc): string {
  return writeMarkdown({ blocks: blocksOf(doc), source: md?.source, key: md?.key });
}

// ------------------------------------------------------------------ clipboard

/** Text pasted into the editor, read as Markdown (ChatGPT's copy is Markdown; the editor's own copy too). */
export function sliceFromText(text: string, inCell: boolean): Slice {
  const clean = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  // A table cell holds one line: the lines are joined. One line is only its words, except an attachment line (a cut
  // picture), which is a block of its own, put between lines rather than into the words around the caret.
  if (inCell || (!clean.includes('\n') && parseEmbedLine(clean) === null)) {
    const runs = readInline(inCell ? clean.replace(/\n+/g, ' ') : clean);
    return new Slice(Fragment.from(nodes.paragraph.create(null, inlineNodes(runs))), 1, 1);
  }
  const blocks = readMarkdown(clean).blocks.map((b) => { delete b.src; return b; });
  const content = blockNodes(blocks);
  const open = (n: Node | undefined): number => (n?.isTextblock ? 1 : 0);
  return new Slice(Fragment.fromArray(content), open(content[0]), open(content[content.length - 1]));
}

const same = (markdown: string): string => markdown;

/**
 * A copied part of a note as Markdown (the editor's own paste reads it back with its formatting). A part of one line
 * (or of one table cell) is only its words; whole lines keep their markers, headings and tables. [keepIds]: a cut.
 * [asInline], [asText]: what to make of the Markdown of a few words and of whole lines (share.ts for other apps). Text
 * copied out of a code block is neither: it is returned as it is.
 */
export function textFromSlice(slice: Slice, keepIds = false, asInline = same, asText = same): string {
  let content = slice.content;
  let openStart = slice.openStart, openEnd = slice.openEnd;
  // Part of a table (selected cells, or cut into from the middle) goes as the values it shows: its formulas would add
  // up other cells there than here. (A drag over every cell is the table itself, opened 1 deep; a text selection that
  // starts inside one is opened 3 deep.)
  const top = content.firstChild;
  if (top && (top.type === nodes.table_cell || top.type === nodes.table_header || top.type === nodes.table_row || (top.type === nodes.table && openStart > 1))) content = answered(content);
  // A copy keeps the nodes around the selection (an item, a table, a row, a cell): go in while there is only one.
  while (content.childCount === 1 && openStart > 0 && openEnd > 0 && !content.firstChild!.isTextblock) {
    content = content.firstChild!.content;
    openStart--;
    openEnd--;
  }
  // Selected table cells copy as rows or cells (prosemirror-tables): one cell is its words, more are a small table.
  const first = content.firstChild?.type;
  if (first === nodes.table_cell || first === nodes.table_header) {
    if (content.childCount === 1) return asInline(writeInline(runsOf(content.firstChild!)));
    content = Fragment.from(nodes.table_row.create(null, content));
  }
  if (content.firstChild?.type === nodes.table_row) content = Fragment.from(nodes.table.create(null, content));
  const only = content.childCount === 1 ? content.firstChild! : null;
  if (only?.isTextblock && openStart > 0 && openEnd > 0) return only.type.spec.code ? only.textContent : asInline(writeInline(runsOf(only)));
  // Inline content alone: one line's words.
  if (content.firstChild?.isInline) return asInline(writeInline(runsOf(nodes.paragraph.create(null, content))));
  // A copy carries no line ids (the lines would have them twice); a cut does, so its links follow the lines to where they are pasted.
  const blocks = blocksOf(content).map((b) => { delete b.src; if (!keepIds) delete b.lid; return b; });
  return asText(writeMarkdown({ blocks }));
}
