// A note's text read as Markdown, and written back (the note editor's format, design 2026-12-11).
//
// A note stays plain text in the file (title + Xmind plain note, model.ts); this reads that text as blocks with
// formatting, so the canvas can show tables, headings, bold and lists without their symbols, and writes it back.
//
// What it reads (one line is one block, like OneNote's paragraphs; a table or a code block takes several lines):
// - # to ###### headings, paragraphs, blank lines;
// - list items with every marker parse.ts knows (- * + • o § 1. 1) (1) a. i. A. I.), - [ ] / - [/] (WIP) / - [x] checkboxes;
//   depth comes from the indent, relative to the lines above (markers.ts);
// - GFM pipe tables (header, delimiter row with :--- alignment, rows; \| and <br> in cells); ``` code blocks;
// - inline: **bold** __bold__ *italic* _italic_ ~~strike~~ ==highlight== <u>underline</u> `code` [link](url), [[note]] and
//   [[#^id|text]] (links to a note, wikilink.ts),
//   backslash escapes, and <b> <i> <s> <mark> <strong> <em> <del> tags; a highlight's colour is a <mark> tag's class or
//   style (syntax/highlight.ts).
//
// The promise (markdown.test.ts): a note nobody edited is written back byte for byte, and an edit rewrites only the
// lines it touched (plus numbered items whose number changed), keeping each list's own markers and indents. Every
// block keeps the lines it came from (src), the same idea as the map's formaSrc (source.ts).

import { baseName } from '../attach/embed';
import { calcTable, runsText, withResult } from './calc';
import { Fill } from './fill';
import { ORDERED, Style, markFor, ordinalOf } from './source';
import { EMPTY_ITEM, indentOf, indentStrOf, itemMarker, lettersAreRoman } from './markers';
import { wikiHref, wikiOf } from './wikilink';
import { Embed, parseEmbedLine, writeEmbedLine } from './syntax/embed';
import { linkAt as wikiAt, plainWikiHead, writeLink } from './syntax/link';
import { readMarks, writeMarks, escapeMarkWords } from './syntax/marks';
import { MARK_OPEN, hlFromAttrs, hlOf, hlOpen } from './syntax/highlight';
import { codeClose, codeEnd, escapeBars, unescapeBars } from './syntax/scan';
import { splitLineId, withLineId } from './syntax/lineid';
import { barOutsideCode, escapeRowBars, hasBar, rowCells } from './syntax/table';

export type Mark = 'bold' | 'italic' | 'strike' | 'highlight' | 'underline' | 'code';

/** The order marks are kept in (and opened in when written). */
const MARK_ORDER: Mark[] = ['bold', 'italic', 'strike', 'highlight', 'underline', 'code'];

/** A piece of text with one formatting. A line break inside a table cell is "\n". */
export interface Run {
  text: string;
  marks?: Mark[];
  href?: string;
  /** A highlight's colour (only with the highlight mark): a palette name or "#rrggbb"; none is the plain highlight. */
  hl?: string;
}

export type Align = 'left' | 'center' | 'right' | null;

/** Where a block came from: its lines as typed, and what they meant then (to tell whether it was edited). */
export interface BlockSrc {
  raw: string;
  key: string;
  depth?: number;
  /** Indent as typed; for items also the marker as typed ("a) ", "• "), the checkbox, the style and number. */
  indent?: string;
  head?: string;
  box?: string;
  style?: Style;
  ord?: number;
  /** The number a numbered item showed when read. */
  shown?: number;
  level?: number;
}

export type Block = (
  | { type: 'paragraph'; depth: number; content: Run[] }
  | { type: 'heading'; level: number; content: Run[] }
  /** [checked]: a to-do's box, ticked or not; [wip]: its box is "[/]" (then [checked] is false). */
  | { type: 'item'; style: Style; depth: number; checked?: boolean; wip?: true; content: Run[] }
  /**
   * rows[0] is the header row; every row has one cell per column. [fill]: each cell's colour, only when one has any.
   * [widths]: each column's width in px (a marker in its header cell); [heights]: each row's minimum height in px (a
   * marker in its first cell). Each only when something is set; null = automatic. [formulas]: the formula whose
   * answer a cell's words are (calc.ts), only when a cell has one.
   */
  | { type: 'table'; align: Align[]; rows: Run[][][]; fill?: (Fill | null)[][]; widths?: (number | null)[]; heights?: (number | null)[]; formulas?: (string | null)[][] }
  | { type: 'code'; lang: string; text: string }
  /** A line that is only an embed: ![[file|300x200]] (an image, video, PDF or any file in the vault). */
  | ({ type: 'embed'; depth: number } & Embed)
  | { type: 'blank' }
) & {
  /** The id a link to this line uses (" ^id" at the end of the line; not on a table, a code block or a blank line). Last in key order. */
  lid?: string;
  src?: BlockSrc;
};

export interface MdDoc {
  blocks: Block[];
  /** The text it was read from, and what it meant then. */
  source?: string;
  key?: string;
}

const noSrc = (k: string, v: unknown): unknown => (k === 'src' ? undefined : v);
/** What a block (or blocks) means, without where it came from: equal keys, nothing was edited. */
export const keyOf = (b: Block | Block[]): string => JSON.stringify(b, noSrc);

// ------------------------------------------------------------------ blocks

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
// "# Title": closing #s go only after a space, so "# Learn C#" keeps its #.
const HEADING = /^(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/; // "##" alone is an empty heading
// A checkbox after the marker; "- [ ]" with nothing after it is an empty to-do.
const BOX = /^\[[ xX/]\](?:\s+|$)/;
// Letters past z (aa., ab.): only right after the letter before them, so "No. 5" stays text.
const LONG_LETTERS = /^([a-z]{2,3}|[A-Z]{2,3})([.)])\s+/;

/** A table row's cells (syntax/table.ts), each with its markers kept in front of its words. */
function splitCells(line: string): string[] {
  return rowCells(line).map((cell) => {
    // The markers (colour, width, height) come first, before the spaces and tabs that are the cell's text.
    const { lead, rest: c } = readMarks(cell);
    // Spaces pad a pipe cell. Leading tabs on its first list item carry depth.
    const tabs = /^ *(\t+)/.exec(c)?.[1];
    const value = c.trim();
    if (!tabs) return lead + value;
    // Inspect the visible first line just as the editor does. Its bullet
    // may be marked up (for example **• item**) or followed by a hard break.
    const first = inlineText(cellRuns(value)).split('\n', 1)[0];
    return lead + (itemMarker(first) || first === '•' ? tabs + value : value);
  });
}

const DELIM_CELL = /^:?-+:?$/;
function delimiterRow(line: string | undefined, cols: number): Align[] | null {
  if (line === undefined || !line.includes('|')) return null;
  const cells = splitCells(line);
  if (cells.length !== cols || !cells.every((c) => DELIM_CELL.test(c))) return null;
  return cells.map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : null));
}

const cellRuns = (cell: string): Run[] => readInline(unescapeBars(cell));

/** Reads note text as blocks. Each block keeps its lines, so an unedited one is written back as it was. */
export function readMarkdown(text: string): MdDoc {
  const lines = text.split('\n');
  const blocks: Block[] = [];
  // The indents (columns) of the open list levels; a deeper indent is one level down (markers.ts).
  let stack: number[] = [];
  // The last item at each level, to tell "i." after "h." (a letter) from "i." (a roman one).
  let levels: ({ style: Style; ordinal: number } | undefined)[] = [];
  const peekDepth = (cols: number): number => {
    const st = [...stack];
    while (st.length && st[st.length - 1] > cols) st.pop();
    return !st.length || st[st.length - 1] < cols ? st.length : st.length - 1;
  };
  const depthFor = (cols: number): number => {
    while (stack.length && stack[stack.length - 1] > cols) stack.pop();
    if (!stack.length || stack[stack.length - 1] < cols) stack.push(cols);
    return stack.length - 1;
  };
  const reset = (to: number[]): void => { stack = to; levels = []; };
  const add = (b: Block, raw: string[], src: Omit<BlockSrc, 'raw' | 'key'> = {}): void => {
    b.src = { raw: raw.join('\n'), key: keyOf(b), ...src };
    blocks.push(b);
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const clean = line.replace(/[​-‍⁠﻿]/g, '');
    if (clean.trim() === '') { add({ type: 'blank' }, [line]); continue; }

    const fence = FENCE.exec(clean);
    if (fence && !(fence[1][0] === '`' && fence[2].includes('`'))) {
      const close = new RegExp(`^ {0,3}${fence[1][0] === '`' ? '`' : '~'}{${fence[1].length},}\\s*$`);
      let j = i + 1;
      while (j < lines.length && !close.test(lines[j])) j++;
      add({ type: 'code', lang: fence[2].trim(), text: lines.slice(i + 1, j).join('\n') }, lines.slice(i, Math.min(j + 1, lines.length)));
      i = j;
      reset([]);
      continue;
    }

    if (hasBar(clean)) {
      const header = splitCells(clean);
      const align = delimiterRow(lines[i + 1], header.length);
      if (align) {
        let j = i + 2;
        // Rows go on to a blank line or a line with no pipe, or where the next table starts.
        while (j < lines.length && lines[j].trim() !== '' && barOutsideCode(lines[j]) && !delimiterRow(lines[j + 1], splitCells(lines[j]).length)) j++;
        const width = (cells: string[]): string[] => [...cells.slice(0, header.length), ...Array<string>(Math.max(0, header.length - cells.length)).fill('')];
        const cells = [header, ...lines.slice(i + 2, j).map((l) => width(splitCells(l)))].map((r, ri) => r.map((c, ci) => readMarks(c, ri, ci)));
        const rows = cells.map((r) => r.map(({ rest }) => cellRuns(rest)));
        const fill = cells.map((r) => r.map(({ marks }) => marks.fill));
        const widths = cells[0].map(({ marks }) => marks.w);
        const heights = cells.map((r) => r[0]?.marks.h ?? null);
        // A formula's cell says what it comes to now, whatever was stored (another program may have changed a number).
        // The lines stay as written until the table is edited.
        let formulas: (string | null)[][] | null = null;
        if (cells.some((r) => r.some(({ marks }) => marks.f !== undefined))) {
          const results = calcTable(rows.map((r) => r.map(runsText)), cells.map((r) => r.map(({ marks }) => marks.f ?? null)));
          formulas = results.map((r, ri) => r.map((res, ci) => (res ? cells[ri][ci].marks.f ?? null : null)));
          results.forEach((r, ri) => r.forEach((res, ci) => { if (res) rows[ri][ci] = withResult(rows[ri][ci], res.text); }));
        }
        add({
          type: 'table', align, rows,
          ...(fill.some((r) => r.some((f) => f !== null)) ? { fill } : {}),
          ...(widths.some((w) => w !== null) ? { widths } : {}),
          ...(heights.some((h) => h !== null) ? { heights } : {}),
          ...(formulas?.some((r) => r.some((f) => f !== null)) ? { formulas } : {}),
        }, lines.slice(i, j));
        i = j - 1;
        reset([]);
        continue;
      }
    }

    const indentStr = indentStrOf(clean);
    const cols = indentOf(clean);
    // A line's id (" ^k3x9ab", links.ts) is not part of its words; it is put back when the line is rebuilt.
    const { text: s, lid } = splitLineId(clean.slice(indentStr.length).replace(/\s+$/, ''));
    const withId = <B extends Block>(b: B): B => { if (lid !== null) b.lid = lid; return b; };

    const h = HEADING.exec(s);
    if (h && cols < 4) {
      const head = /^#{1,6}\s+/.exec(s)?.[0] ?? `${h[1]} `;
      add(withId({ type: 'heading', level: h[1].length, content: readInline(h[2] ?? '') }), [line], { indent: indentStr, head, level: h[1].length });
      reset([]);
      continue;
    }

    // Right under a table the writer escapes bars (escapeRowBars): ![[pic.png\|300x200]] reads the same.
    const embed = parseEmbedLine(s);
    if (embed) {
      let depth = 0;
      if (cols > 0) depth = depthFor(cols);
      else reset([0]);
      add(withId({ type: 'embed', depth, ...embed }), [line], { depth, indent: indentStr });
      continue;
    }

    // A bare marker ("2.", "-") is an empty item, as in CommonMark.
    const bare = EMPTY_ITEM.test(s);
    let m = itemMarker(bare ? `${s} ` : s);
    const long = m ? null : LONG_LETTERS.exec(s);
    if (long) {
      const style: Style = long[1] === long[1].toLowerCase() ? 'alpha' : 'ALPHA';
      const prev = levels[peekDepth(cols)];
      if (prev?.style === style && prev.ordinal === ordinalOf(long[1], style) - 1) m = { style, len: long[0].length, mark: long[1] };
    }
    if (m) {
      const depth = depthFor(cols);
      levels.length = depth + 1;
      let style = m.style;
      if (m.mark !== undefined && lettersAreRoman(m.mark, style, levels[depth])) style = style === 'alpha' ? 'roman' : 'ROMAN';
      const ord = m.mark !== undefined ? ordinalOf(m.mark, style) : undefined;
      levels[depth] = { style, ordinal: ord ?? 0 };
      const rest = bare ? '' : s.slice(m.len);
      const box = BOX.exec(rest)?.[0];
      const b: Block = { type: 'item', style, depth, content: readInline(box ? rest.slice(box.length) : rest) };
      if (box) b.checked = /x/i.test(box);
      if (box?.[1] === '/') b.wip = true;
      withId(b);
      add(b, [line], { depth, indent: indentStr, head: bare ? `${s} ` : s.slice(0, m.len), box, style, ord });
      continue;
    }

    let depth = 0;
    if (cols > 0) depth = depthFor(cols);
    else reset([0]);
    add(withId({ type: 'paragraph', depth, content: readInline(s) }), [line], { depth, indent: indentStr });
  }
  // The number each item showed when read: an item is rewritten only when that changes.
  numberItems(blocks).forEach((n, i) => { if (n !== null) blocks[i].src!.shown = n; });
  return { blocks, source: text, key: keyOf(blocks) };
}

/**
 * The number each numbered item shows (null for other blocks). A list counts on from its first item's number, at
 * each level; a heading, table, code block or a line at the margin ends it. Blank lines do not.
 */
export function numberItems(blocks: Block[]): (number | null)[] {
  let levels: ({ style: Style; n: number } | undefined)[] = [];
  return blocks.map((b) => {
    if (b.type === 'heading' || b.type === 'table' || b.type === 'code') { levels = []; return null; }
    if (b.type === 'blank') return null;
    if (b.type === 'paragraph' || b.type === 'embed') {
      if (b.depth === 0 && (b.type === 'embed' || b.content.length)) levels = [];
      else levels.length = Math.min(levels.length, b.depth);
      return null;
    }
    levels.length = b.depth + 1;
    const prev = levels[b.depth];
    if (!ORDERED.has(b.style)) { levels[b.depth] = { style: b.style, n: 0 }; return null; }
    const n = prev && prev.style === b.style ? prev.n + 1 : (b.src?.ord ?? 1);
    levels[b.depth] = { style: b.style, n };
    return n;
  });
}

/** The indent for a rebuilt line at [depth]: its own, else one used at that depth above, else tabs. */
function indentFor(blocks: Block[], i: number, depth: number): string {
  const own = blocks[i].src;
  if (own?.indent !== undefined && own.depth === depth) return own.indent;
  for (let j = i - 1; j >= 0; j--) {
    const s = blocks[j].src;
    if (s?.indent !== undefined && s.depth === depth) return s.indent;
  }
  return '\t'.repeat(depth);
}

const ORDERED_HEAD = /^(\(?)(?:[0-9]+|[a-zA-Z]+)([.)])(\s*)$/;

/** The marker for item [i]: the shape it was typed with (or its list's), with its number now. */
export function headFor(blocks: Block[], i: number, n: number | null): string {
  const b = blocks[i] as Extract<Block, { type: 'item' }>;
  let shape: string | undefined;
  if (b.src?.style === b.style) shape = b.src.head;
  for (let j = i - 1; shape === undefined && j >= 0; j--) {
    const o = blocks[j];
    if (o.type !== 'item' || o.depth < b.depth) { if (o.type !== 'blank' && o.type !== 'paragraph') break; continue; }
    if (o.depth === b.depth && o.style === b.style && o.src?.style === o.style) shape = o.src.head;
  }
  if (!ORDERED.has(b.style)) return shape ?? (b.style === 'bullet2' ? '◦ ' : b.style === 'bullet3' ? '▪ ' : '- ');
  const mark = markFor(n ?? 1, b.style);
  const m = shape === undefined ? null : ORDERED_HEAD.exec(shape);
  return m ? `${m[1]}${mark}${m[2]}${m[3] || ' '}` : `${mark}. `;
}

/**
 * Escapes the start of a line of text that would otherwise read as a heading, list item or code fence. A line that
 * starts with a bullet that has no escape (• – o§ and a tab) reads back as a list item, as typing it would make one.
 */
function escapeStart(s: string): string {
  if (s.includes('|') && splitCells(s).every((c) => DELIM_CELL.test(c))) return s.replace('-', '\\-'); // a table's delimiter row
  if (/^#{1,6}(\s|$)/.test(s) || /^(`{3,}|~{3,})/.test(s) || /^[-*+](\s|$)/.test(s)) return `\\${s}`;
  const m = itemMarker(s) ?? (EMPTY_ITEM.test(s) ? itemMarker(`${s} `) : null);
  if (m?.mark !== undefined) return s.replace(/^(\(?)([0-9a-zA-Z]+)/, (_, open: string, mark: string) => (open ? `\\(${mark}` : `${mark}\\`));
  return s;
}

function writeTable(b: Extract<Block, { type: 'table' }>): string {
  const row = (cells: Run[][], r: number): string => `| ${cells.map((c, i) =>
    writeMarks(b.fill?.[r]?.[i] ?? null, r === 0 ? b.widths?.[i] ?? null : null, i === 0 ? b.heights?.[r] ?? null : null, b.formulas?.[r]?.[i] ?? null) + escapeMarkWords(writeInline(c, { cell: true }))).join(' | ')} |`;
  const delim = b.align.map((a) => (a === 'left' ? ':---' : a === 'right' ? '---:' : a === 'center' ? ':---:' : '---'));
  return [row(b.rows[0] ?? [], 0), `| ${delim.join(' | ')} |`, ...b.rows.slice(1).map((cells, r) => row(cells, r + 1))].join('\n');
}

/** What stands in a to-do's brackets, or null for a line with no box. */
function boxMark(b: { checked?: boolean; wip?: true }): string | null {
  return b.checked === undefined ? null : b.checked ? 'x' : b.wip ? '/' : ' ';
}

function writeBlock(blocks: Block[], i: number, nums: (number | null)[]): string {
  const b = blocks[i];
  switch (b.type) {
    case 'blank':
      return b.src?.raw ?? '';
    case 'paragraph':
      return b.content.length ? indentFor(blocks, i, b.depth) + withLineId(escapeStart(writeInline(b.content)), b.lid) : '';
    case 'heading': {
      const head = b.src?.level === b.level && b.src.head ? (b.src.indent ?? '') + b.src.head : `${'#'.repeat(b.level)} `;
      // A heading's own text ending in " #" would read as closing #s.
      return withLineId(head + writeInline(b.content).replace(/(\s)(#+)$/, '$1\\$2'), b.lid);
    }
    case 'item': {
      // The box as typed ("[X]" stays) while it says the same.
      const mark = boxMark(b);
      const box = mark === null ? '' : b.src?.box?.[1].toLowerCase() === mark ? b.src.box : `[${mark}] `;
      let text = writeInline(b.content);
      if (!box && BOX.test(text)) text = `\\${text}`;
      return withLineId(indentFor(blocks, i, b.depth) + headFor(blocks, i, nums[i]) + box + text, b.lid);
    }
    case 'table':
      return writeTable(b);
    case 'embed':
      return withLineId(indentFor(blocks, i, b.depth) + writeEmbedLine(b), b.lid);
    case 'code': {
      let fence = '```';
      while (b.text.includes(fence)) fence += '`';
      return b.text === '' ? `${fence}${b.lang}\n${fence}` : `${fence}${b.lang}\n${b.text}\n${fence}`;
    }
  }
}

/**
 * The note text for [doc]. Unedited, it is the text it was read from; else each unedited block keeps its lines and
 * only edited, new and renumbered ones are rebuilt. [fresh]: rebuild every line (tests).
 */
export function writeMarkdown(doc: MdDoc, opts: { fresh?: boolean } = {}): string {
  if (!opts.fresh && doc.source !== undefined && keyOf(doc.blocks) === doc.key) return doc.source;
  const nums = numberItems(doc.blocks);
  return doc.blocks.map((b, i) => {
    const s = b.src;
    const renumbered = b.type === 'item' && ORDERED.has(b.style) && s?.shown !== nums[i];
    const out = !opts.fresh && s && keyOf(b) === s.key && !renumbered ? s.raw : writeBlock(doc.blocks, i, nums);
    // A line right under a table with a pipe in it would read as one more row (also an old line that moved up).
    if (doc.blocks[i - 1]?.type !== 'table' || b.type === 'table') return out;
    const nl = out.indexOf('\n');
    return nl < 0 ? escapeRowBars(out) : escapeRowBars(out.slice(0, nl)) + out.slice(nl);
  }).join('\n');
}

/** A note's text without any formatting symbols: list numbers and bullets stay, table cells split by tabs. */
export function plainText(doc: MdDoc, words: (runs: Run[]) => string = inlineText): string {
  const nums = numberItems(doc.blocks);
  return doc.blocks.map((b, i) => {
    switch (b.type) {
      case 'blank': return '';
      case 'paragraph': return '\t'.repeat(b.depth) + words(b.content);
      case 'heading': return words(b.content);
      case 'item': {
        const head = ORDERED.has(b.style) ? `${markFor(nums[i] ?? 1, b.style)}. ` : '- ';
        const mark = boxMark(b);
        const box = mark === null ? '' : `[${mark}] `;
        return '\t'.repeat(b.depth) + head + box + words(b.content);
      }
      case 'table': return b.rows.map((r) => r.map((c) => words(c).replace(/\n/g, ' ')).join('\t')).join('\n');
      case 'code': return b.text;
      case 'embed': return '\t'.repeat(b.depth) + (b.alias ?? baseName(b.target));
    }
  }).join('\n');
}

// ------------------------------------------------------------------ inline

type Tok =
  | { k: 'text'; s: string }
  /** A run of * _ ~ = or an HTML tag (<u>, </b>, ...), not matched yet. */
  | { k: 'delim'; ch: string; n: number; open: boolean; close: boolean; lit: string; hl?: string }
  /** A matched pair, a code span or a link. */
  | { k: 'span'; mark?: Mark; href?: string; hl?: string; kids: Tok[] };

const ESCAPABLE = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/;
const TAGS: Record<string, Mark> = { u: 'underline', b: 'bold', strong: 'bold', i: 'italic', em: 'italic', s: 'strike', del: 'strike', mark: 'highlight' };
const TAG = /^<(\/?)(u|b|strong|i|em|s|del|mark)>/i;
const BR = /^<br\s*\/?>/i;
const isSpace = (c: string | undefined): boolean => c === undefined || /\s/.test(c);
const isPunct = (c: string | undefined): boolean => c !== undefined && /[\p{P}\p{S}]/u.test(c);

/** The end of the link "[text](url)" starting at [i] ("[" ), with its text and url; null if it is not one. */
function linkAt(s: string, i: number): { end: number; inner: string; href: string } | null {
  let depth = 0;
  let j = i + 1;
  for (; j < s.length; j++) {
    if (s[j] === '\\') { j++; continue; }
    if (s[j] === '`') { j = codeEnd(s, j) - 1; continue; } // brackets inside code do not count
    if (s[j] === '[') depth++;
    else if (s[j] === ']') { if (depth === 0) break; depth--; }
  }
  if (j >= s.length) return null;
  const dest = destAt(s, j + 1);
  return dest && { end: dest.end, inner: s.slice(i + 1, j), href: dest.href };
}

/** The address "(url)" or "(<url>)" that starts at [at] ("("): where it ends (after the ")") and the address; else null. */
function destAt(s: string, at: number): { end: number; href: string } | null {
  if (s[at] !== '(') return null;
  let k = at + 1;
  let href: string;
  if (s[k] === '<') {
    let close = k + 1;
    for (; close < s.length && s[close] !== '>'; close++) if (s[close] === '\\') close++;
    if (close >= s.length || s[close + 1] !== ')') return null;
    href = s.slice(k + 1, close).replace(/\\(.)/g, '$1');
    k = close + 1;
  } else {
    let parens = 0;
    const start = k;
    for (; k < s.length; k++) {
      const c = s[k];
      if (c === '\\' && k + 1 < s.length) { k++; continue; }
      if (/\s/.test(c)) return null;
      if (c === '(') parens++;
      else if (c === ')') { if (parens === 0) break; parens--; }
    }
    if (k >= s.length) return null;
    href = s.slice(start, k).replace(/\\(.)/g, '$1');
  }
  return { end: k + 1, href };
}

/** May a bare address start after [c] (the character before it; none: the start of the text)? */
const bareStart = (c: string | undefined): boolean => isSpace(c) || /[(（\u3000-\u303f\uff00-\uffef]/.test(c!);

/** A bare web address that starts at [i] ("http://" or "https://"), without the punctuation that ends a sentence; else null. */
export function bareUrlAt(s: string, i: number): string | null {
  const m = /^https?:\/\/[^\s<>\u3000-\u303f\uff00-\uffef]+/i.exec(s.slice(i));
  if (!m) return null;
  let u = m[0];
  for (;;) {
    const last = u[u.length - 1];
    const open = last === ')' && (u.match(/\(/g) ?? []).length >= (u.match(/\)/g) ?? []).length;
    if (/[.,;:!?'"]/.test(last) || (last === ')' && !open)) u = u.slice(0, -1);
    else break;
  }
  return /^https?:\/\/[^/?#\s]+/i.test(u) ? u : null;
}

/**
 * A link that an earlier paste left as plain words around a link: `[[Name]]([https://u](https://u))` or the same with
 * the brackets escaped with backslashes. Read as one link to the address, text Name; end is after the last ")".
 */
function brokenWikiAt(s: string, i: number): { end: number; name: string; href: string } | null {
  const m = plainWikiHead(s, i);
  if (!m) return null;
  const at = m.end;
  if (s[at] === '[') {
    const inner = linkAt(s, at);
    if (!inner || s[inner.end] !== ')' || !/^(https?|mailto|obsidian):/i.test(inner.href)) return null;
    if (inner.inner.replace(/\\(.)/g, '$1') !== inner.href) return null; // other words in the link are not an old paste
    return { end: inner.end + 1, name: m.name, href: inner.href };
  }
  const url = bareUrlAt(s, at);
  if (!url || url.includes('\\') || s[at + url.length] !== ')') return null;
  return { end: at + url.length + 1, name: m.name, href: url };
}

function tokenize(s: string): Tok[] {
  const toks: Tok[] = [];
  let buf = '';
  const flush = (): void => { if (buf) toks.push({ k: 'text', s: buf }); buf = ''; };
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if ((c === '\\' || c === '[') && s[i - 1] !== '!') {
      const broken = s[i + 1] === '[' || s[i + 1] === '\\' ? brokenWikiAt(s, i) : null;
      if (broken) {
        flush();
        toks.push({ k: 'span', href: broken.href, kids: [{ k: 'text', s: broken.name }] });
        i = broken.end;
        continue;
      }
    }
    if (c === '\\' && i + 1 < s.length && ESCAPABLE.test(s[i + 1])) { buf += s[i + 1]; i += 2; continue; }
    if (c === '`') {
      let n = 1;
      while (s[i + n] === '`') n++;
      const close = codeClose(s, i, n);
      if (close < 0) { buf += '`'.repeat(n); i += n; continue; }
      let code = s.slice(i + n, close);
      if (code.length > 1 && code.startsWith(' ') && code.endsWith(' ') && code.trim() !== '') code = code.slice(1, -1);
      flush();
      toks.push({ k: 'span', mark: 'code', kids: [{ k: 'text', s: code }] });
      i = close + n;
      continue;
    }
    if (c === '<') {
      const br = BR.exec(s.slice(i));
      if (br) { buf += '\n'; i += br[0].length; continue; }
      const open = MARK_OPEN.exec(s.slice(i));
      const colour = open?.[1] !== undefined ? hlFromAttrs(open[1]) : null;
      if (open && colour !== null) {
        // <mark class="hl-blue"> or <mark style="background: #fff">: a highlight with its colour; </mark> closes it.
        // Any other <mark ...> stays text (its attributes would be lost when the line is written again).
        flush();
        toks.push({ k: 'delim', ch: '<highlight', n: 1, open: true, close: false, lit: open[0], ...colour });
        i += open[0].length;
        continue;
      }
      const tag = TAG.exec(s.slice(i));
      if (tag) {
        flush();
        toks.push({ k: 'delim', ch: `<${TAGS[tag[2].toLowerCase()]}`, n: 1, open: !tag[1], close: !!tag[1], lit: tag[0] });
        i += tag[0].length;
        continue;
      }
    }
    if ((c === 'h' || c === 'H') && bareStart(s[i - 1])) {
      const url = bareUrlAt(s, i);
      if (url) {
        flush();
        toks.push({ k: 'span', href: url, kids: [{ k: 'text', s: url }] });
        i += url.length;
        continue;
      }
    }
    if (c === '[' && s[i - 1] !== '!') {
      const wiki = wikiAt(s, i);
      if (wiki) {
        flush();
        // [[Name]](https://url): the address wins, as one link with the name as its text.
        const dest = destAt(s, wiki.end);
        const web = dest && /^(https?|mailto|obsidian):/i.test(dest.href) ? dest : null;
        toks.push({ k: 'span', href: web ? web.href : wikiHref(wiki.target), kids: [{ k: 'text', s: wiki.text || wiki.target }] });
        i = web ? web.end : wiki.end;
        continue;
      }
    }
    if (c === '[') {
      const link = linkAt(s, i);
      if (link) {
        flush();
        toks.push({ k: 'span', href: link.href, kids: emphasis(tokenize(link.inner)) });
        i = link.end;
        continue;
      }
    }
    if (c === '*' || c === '_' || c === '~' || c === '=') {
      let n = 1;
      while (s[i + n] === c) n++;
      const prev = s[i - 1];
      const next = s[i + n];
      if ((c === '~' || c === '=') && n !== 2) { buf += c.repeat(n); i += n; continue; }
      const left = !isSpace(next) && (!isPunct(next) || isSpace(prev) || isPunct(prev));
      const right = !isSpace(prev) && (!isPunct(prev) || isSpace(next) || isPunct(next));
      const open = c === '_' ? left && (!right || isPunct(prev)) : left;
      const close = c === '_' ? right && (!left || isPunct(next)) : right;
      flush();
      toks.push({ k: 'delim', ch: c, n, open, close, lit: c.repeat(n) });
      i += n;
      continue;
    }
    buf += c;
    i++;
  }
  flush();
  return toks;
}

const literal = (t: Tok): Tok => (t.k === 'delim' ? { k: 'text', s: t.ch.startsWith('<') ? t.lit : t.ch.repeat(t.n) } : t);

/** Matches openers and closers (CommonMark's "process emphasis", simplified) into marked spans. */
function emphasis(toks: Tok[]): Tok[] {
  for (let j = 0; j < toks.length; j++) {
    const c = toks[j];
    if (c.k !== 'delim' || !c.close) continue;
    for (let i = j - 1; i >= 0; i--) {
      const o = toks[i];
      if (o.k !== 'delim' || o.ch !== c.ch || !o.open) continue;
      const star = c.ch === '*' || c.ch === '_';
      // The "rule of 3": ***a** is not a match.
      if (star && (o.close || c.open) && (o.n + c.n) % 3 === 0 && !(o.n % 3 === 0 && c.n % 3 === 0)) continue;
      const use = star ? (o.n >= 2 && c.n >= 2 ? 2 : 1) : c.ch.startsWith('<') ? 1 : 2;
      const mark: Mark = c.ch.startsWith('<') ? (c.ch.slice(1) as Mark) : c.ch === '~' ? 'strike' : c.ch === '=' ? 'highlight' : use === 2 ? 'bold' : 'italic';
      const span: Tok = { k: 'span', mark, ...(o.hl !== undefined ? { hl: o.hl } : {}), kids: toks.slice(i + 1, j).map(literal) };
      o.n -= use;
      c.n -= use;
      if (c.ch.startsWith('<')) { o.n = 0; c.n = 0; }
      const repl: Tok[] = [...(o.n > 0 ? [o] : []), span, ...(c.n > 0 ? [c] : [])];
      toks.splice(i, j - i + 1, ...repl);
      j = i + (o.n > 0 ? 1 : 0); // the span; the loop goes on with the closer if it has more left
      break;
    }
  }
  return toks;
}

function sameFormat(a: Run, b: Run): boolean {
  return a.href === b.href && (a.marks ?? []).join() === (b.marks ?? []).join() && a.hl === b.hl;
}

function run(text: string, marks: Mark[], href: string | undefined, hl?: string): Run {
  const r: Run = { text };
  const m = MARK_ORDER.filter((x) => marks.includes(x));
  if (m.length) r.marks = m;
  if (href !== undefined) r.href = href;
  const colour = m.includes('highlight') ? hlOf(hl) : undefined;
  if (colour !== undefined) r.hl = colour;
  return r;
}

/** Joins neighbours with the same formatting and drops empty runs (marks in their fixed order). */
export function tidyRuns(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of runs) {
    if (r.text === '') continue;
    const last = out[out.length - 1];
    if (last && sameFormat(last, r)) last.text += r.text;
    else out.push(run(r.text, r.marks ?? [], r.href, r.hl));
  }
  return out;
}

function flatten(toks: Tok[], marks: Mark[], href: string | undefined, hl: string | undefined, out: Run[]): void {
  for (const t of toks) {
    if (t.k === 'text') out.push(run(t.s, marks, href, hl));
    else if (t.k === 'delim') out.push(run((literal(t) as { s: string }).s, marks, href, hl));
    else flatten(t.kids, t.mark ? [...marks, t.mark] : marks, t.href ?? href, t.mark === 'highlight' ? t.hl : hl, out);
  }
}

/** One line of Markdown as runs of formatted text. */
export function readInline(s: string): Run[] {
  const out: Run[] = [];
  flatten(emphasis(tokenize(s)), [], undefined, undefined, out);
  return tidyRuns(out);
}

/** The text of runs, without formatting. */
export function inlineText(runs: Run[]): string {
  return runs.map((r) => r.text).join('');
}

const MD_WRAP: Record<Exclude<Mark, 'code'>, [string, string]> = {
  bold: ['**', '**'], italic: ['*', '*'], strike: ['~~', '~~'], highlight: ['==', '=='], underline: ['<u>', '</u>'],
};
const TAG_WRAP: Record<Exclude<Mark, 'code'>, [string, string]> = {
  bold: ['<b>', '</b>'], italic: ['<i>', '</i>'], strike: ['<s>', '</s>'], highlight: ['<mark>', '</mark>'], underline: ['<u>', '</u>'],
};

/**
 * Spaces where a mark starts or ends move outside it ("**x **" does not read as bold), so a space at the edge of a
 * formatted run loses the marks its neighbour does not share.
 */
function spacesOut(runs: Run[]): Run[] {
  const src = tidyRuns(runs);
  const out: Run[] = [];
  src.forEach((r, i) => {
    if (!r.marks?.length || r.marks.includes('code')) { out.push(r); return; }
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(r.text)!;
    // A highlight is shared only with a neighbour of the same colour.
    const shared = (o: Run | undefined): Mark[] => r.marks!.filter((x) => o?.marks?.includes(x) && (x !== 'highlight' || o.hl === r.hl));
    out.push(run(m[1], shared(src[i - 1]), r.href, r.hl), { ...r, text: m[2] }, run(m[3], shared(src[i + 1]), r.href, r.hl));
  });
  return tidyRuns(out);
}

function codeSpan(text: string): string {
  let longest = 0;
  for (const m of text.match(/`+/g) ?? []) longest = Math.max(longest, m.length);
  const fence = '`'.repeat(longest + 1);
  const pad = text.startsWith('`') || text.endsWith('`') || (text.startsWith(' ') && text.endsWith(' ') && text.trim() !== '') ? ' ' : '';
  return fence + pad + text + pad + fence;
}

function build(runs: Run[], escape: boolean, tags: boolean): string {
  const wrap = tags ? TAG_WRAP : MD_WRAP;
  const esc = (t: string): string => {
    const s = escape ? t.replace(/[\\`*_[\]<=~]/g, '\\$&') : t;
    return s.replace(/\n/g, '<br>');
  };
  let out = '';
  const stack: string[] = []; // 'L' + href for a link, 'H' + colour for a coloured highlight, else a mark
  const href = (h: string): string => (/[\s()<>\\]/.test(h) ? `<${h.replace(/[\\<>]/g, '\\$&')}>` : h);
  const close = (id: string): string => (id.startsWith('L') ? `](${href(id.slice(1))})` : id.startsWith('H') ? '</mark>' : wrap[id as Exclude<Mark, 'code'>][1]);
  const open = (id: string): string => (id.startsWith('L') ? '[' : id.startsWith('H') ? hlOpen(id.slice(1)) : wrap[id as Exclude<Mark, 'code'>][0]);
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i];
    const wiki = wikiOf(r.href);
    if (wiki !== null) {
      // A link to a note: [[target|text]] in one piece (the form has no room for marks, so none are written).
      let text = r.text;
      while (i + 1 < runs.length && runs[i + 1].href === r.href) text += runs[++i].text;
      while (stack.length) out += close(stack.pop()!);
      out += writeLink(wiki, text);
      continue;
    }
    const want = [...(r.href !== undefined ? [`L${r.href}`] : []),
      ...(r.marks ?? []).filter((m) => m !== 'code').map((m) => (m === 'highlight' && r.hl !== undefined ? `H${r.hl}` : m))];
    // Keep what is open and still wanted (up to the first that is not), close the rest, open what is missing.
    let k = 0;
    while (k < stack.length && want.includes(stack[k])) k++;
    while (stack.length > k) out += close(stack.pop()!);
    for (const id of want) if (!stack.includes(id)) { out += open(id); stack.push(id); }
    out += r.marks?.includes('code') ? codeSpan(r.text) : esc(r.text);
  }
  while (stack.length) out += close(stack.pop()!);
  return out;
}

/**
 * Runs as one line of Markdown: as plain as it can be, escaped only where the text would otherwise read as
 * formatting, and with HTML tags where Markdown markers cannot say it. [cell]: for a table cell (| and line breaks).
 */
export function writeInline(runs: Run[], opts: { cell?: boolean } = {}): string {
  // A link to a note keeps no marks (see build).
  const want = spacesOut(runs.map((r) => (wikiOf(r.href) !== null && r.marks ? { text: r.text, href: r.href } : r)));
  const target = JSON.stringify(want);
  let out = '';
  for (const [escape, tags] of [[false, false], [true, false], [true, true]] as const) {
    out = build(want, escape, tags);
    if (JSON.stringify(readInline(out)) === target) break;
  }
  return opts.cell ? escapeBars(out) : out;
}
