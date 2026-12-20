// How big things on the map are, before they are drawn (R7e): a Node's title wrapped and sized, a table written in a
// title, and the note being typed in, measured from its editor. space/render.ts lays the map out with these.

import { NOTE, type Measure, type MeasureNote, type MeasureTags, type TitlePicture, type TitleSpan } from '../layout';
import { TAG, layoutTagRow } from '../tagrow';
import { DEFAULT_WRAP, wordsWidth, wrapLines, wrapLooks, wrapWithTails } from '../wrap';
import { inlineText, readMarkdown, tidyRuns, type Run } from '../note/markdown';
import { CHECK_GLYPH, lineRuns, titlePieces, titleRuns, type Check, type TitlePiece } from '../note/titletext';
import type { Pictures } from '../note/html';
import { sizedPicturesWidth, sizedTablesWidth } from '../note/tablesize';
import { font, spanFont } from './font';
import type { Editing } from './editing';

type Size = { w: number; h: number };

/** What measuring asks of the notes drawn with their formatting (mapview/noterender.ts is what the view gives). */
export interface MeasuredNotes {
  /** A note's text measured as drawn. */
  readonly measure: MeasureNote;
  /** Formatted size of [text] at [customWidth] (a table written in a title is measured like a note). */
  size(text: string, customWidth: number | undefined): Size;
  /** The debug report keeps why a size was taken. */
  record(reason: string, text: string, size: Size, other?: Size): void;
}

export interface MeasureSurface {
  /** The 2D context text widths are read from. */
  ctx: CanvasRenderingContext2D;
  notes: MeasuredNotes;
  /** The Node or note being typed in, with its text so far (space/editing.ts). */
  preview: () => Readonly<{ id: string; text: string; table?: boolean; title?: boolean }> | null;
  /** The open note editor, null when none is open on the map. */
  editor: () => Editing['editor'];
  /** The map's zoom: the typed note is measured as the zoomed editor shows it. */
  scale: () => number;
  /** The vault's pictures, for the ones written among the words of a title; without it every title is words only. */
  pictures?: Pictures;
  /** The words shown in grey in a page's empty title (the file's name, src/page.ts): measured in its place. */
  hint?: () => string;
}

/** A kept size handed out: the list of lines is the caller's own (the spans, pictures and rows are only read). */
function copyOf(size: Sized): Sized {
  return size.lines ? { ...size, lines: [...size.lines] } : { ...size };
}

/** The space between the rows of a title that holds pictures (px). */
const ROW_GAP = 4;
/** The shape of a picture whose line has no size and whose file has not loaded yet. */
const PLACEHOLDER: Size = { w: 200, h: 150 };

/**
 * How many Node titles' sizes are kept: two generations of this many (the newer one, and the one before it). A map with
 * more titles than one generation holds measures part of them again on each redraw (no worse than before V4a).
 */
const KEEP = 10_000;

type Sized = ReturnType<Measure>;

export class Measuring {
  constructor(private readonly s: MeasureSurface) {}

  /**
   * The size each saved title measured to (V4a), so a redraw after one edit measures only the Node that changed. Two
   * generations: a title is looked for in the newer, then the older (and moves to the newer); when the newer is full
   * the older is let go, so the memory stays within 2 x KEEP titles however long the page is open.
   */
  private kept = new Map<string, Sized>();
  private older = new Map<string, Sized>();

  /**
   * The width of each word of the titles measured, one set for each look a title is drawn in (V4b): a title breaks into
   * lines by adding up the words' widths instead of measuring the line so far at every word. Cleared with the sizes.
   */
  private words = new Map<string, Map<string, number>>();

  /** The words of one look ([key] says which: the depth and the marks), made when first asked for. */
  private wordsOf(key: string): Map<string, number> {
    let memo = this.words.get(key);
    if (!memo) this.words.set(key, (memo = new Map()));
    return memo;
  }

  /** How many titles are kept (for the tests). */
  get cached(): number { return this.kept.size + this.older.size; }

  /** The page's fonts or theme changed: every kept size is out of date (the notes do the same, mapview/noterender.ts). */
  reset(): void {
    this.kept = new Map();
    this.older = new Map();
    this.words = new Map();
  }

  /**
   * About how wide [line] of a plain title at [depth] is: its words added up from the same memo the wrapping fills, so a
   * line laid out a moment ago reads no text width (V4c: the grey bar drawn for words too small to read).
   */
  lineWidth(depth: number, line: string): number {
    const f = font(depth), ctx = this.s.ctx;
    let set = false;
    return wordsWidth(line, (s) => {
      if (!set) { ctx.font = `${f.weight} ${f.size}px sans-serif`; set = true; }
      return ctx.measureText(s).width;
    }, this.wordsOf(`${depth}`));
  }

  /** A note measured as drawn (the finished note). */
  get note(): MeasureNote { return this.s.notes.measure; }

  /**
   * The row of tag chips (design 2026-12-15, tags T2): under a Node's title, at the foot of a note box. The box grows by the
   * row, and a Node with no set width to the row's width (never past the wrap width).
   */
  readonly tags: MeasureTags = (names, kind, size, customWidth) => {
    // Most boxes have no tags: no row, and the canvas font is not set (setting it costs, for every box on every redraw; Q8).
    if (names.length === 0) return null;
    const f =kind === 'note' ? { padX: NOTE.padX, padY: NOTE.padY } : font(kind);
    const ctx = this.s.ctx;
    ctx.font = `500 ${TAG.size}px sans-serif`;
    const fixed = kind === 'note' || customWidth !== undefined;
    const room = kind === 'note' ? size.w : customWidth ?? DEFAULT_WRAP + 2 * f.padX;
    const row = layoutTagRow(names, (s) => ctx.measureText(s).width, Math.max(0, room - 2 * f.padX));
    if (!row) return null;
    return {
      w: fixed ? size.w : Math.max(size.w, Math.ceil(row.w) + 2 * f.padX),
      h: size.h + TAG.above + TAG.h,
      row: { chips: row.chips.map((c) => ({ ...c, x: c.x + f.padX })), y: size.h - f.padY + TAG.above, h: TAG.h },
    };
  };

  /**
   * Box size and wrapped lines: 300 px of text by default, or the topic's customWidth (Xmind). A saved title is
   * measured once for the same text, depth, width and check box. Not kept: the title being typed in (its size is the
   * editor's or the text as typed), a table (the notes keep theirs) and a title with a picture (the picture's own shape
   * arrives when its file has loaded).
   */
  readonly title: Measure = (text, depth, customWidth, id, check) => {
    // An empty page title shows the file's name in grey: the box, its line and the place to click fit those words.
    const hint = depth < 0 && text.trim() === '' ? this.s.hint?.() : undefined;
    if (hint) return this.title(hint, depth, customWidth, id, check);
    const typing = this.s.preview();
    if (typing && (typing.id === id || typing.text === text)) return this.measureTitle(text, depth, customWidth, id, check);
    const key = `${depth}\u0001${customWidth ?? ''}\u0001${check ?? ''}\u0001${text}`;
    const known = this.kept.get(key) ?? this.older.get(key);
    if (known) {
      if (!this.kept.has(key)) this.keep(key, known);
      return copyOf(known);
    }
    const size = this.measureTitle(text, depth, customWidth, id, check);
    if (!size.tableTitle && !size.pictures) this.keep(key, size);
    return copyOf(size);
  };

  private keep(key: string, size: Sized): void {
    if (this.kept.size >= KEEP) { this.older = this.kept; this.kept = new Map(); }
    this.kept.set(key, size);
  }

  private measureTitle(text: string, depth: number, customWidth: number | undefined, id: string | undefined, check: Check | undefined): Sized {
    // A table in a Node's title typed in the note editor (desktop) is measured from that editor, like a note being typed.
    const own = this.s.preview();
    if (own?.table && own.id === id) return { ...this.typed(text, customWidth, id), lines: [], tableTitle: true };
    // Keep ordinary titles on the SVG path. A title editor is still a plain
    // textarea, so give it the space for the actual Markdown while open.
    if (text.includes('\n') && text.includes('|') && text.includes('-') &&
        this.s.preview()?.id !== id &&
        readMarkdown(text).blocks.some((b) => b.type === 'table')) {
      return { ...this.s.notes.size(text, customWidth), lines: [], tableTitle: true };
    }
    // The title being typed is the text as typed (a plain text box shows the symbols); a saved one is measured as drawn.
    const formatted = this.s.preview()?.id === id ? null : this.formatted(text, depth, customWidth, check);
    if (formatted) return formatted;
    const f = font(depth);
    const ctx = this.s.ctx;
    ctx.font = `${f.weight} ${f.size}px sans-serif`;
    const widthOf = (s: string): number => ctx.measureText(s).width;
    const maxText = customWidth !== undefined ? Math.max(1, customWidth - 2 * f.padX) : DEFAULT_WRAP;
    // A space just typed shows at once, at the end of any of its lines (only in the title being typed, not in saved ones).
    const wrapped = this.s.preview()?.text === text ? wrapWithTails(text, maxText, widthOf) : null;
    const lines = wrapped?.lines ?? wrapLines(text, maxText, widthOf, this.wordsOf(`${depth}`));
    const widths = wrapped?.widths ?? lines.map(widthOf);
    const natural = Math.ceil(Math.max(...widths, widthOf(' '))) + 2 * f.padX;
    const sized = { w: customWidth ?? natural, h: lines.length * f.size * 1.3 + 2 * f.padY, lines };
    // A title typed in the note editor (desktop, A2) shows its words formatted: the box is what the editor shows.
    return own?.title && own.id === id ? this.typedTitle(sized, depth, customWidth, widthOf(' ')) : sized;
  }

  /**
   * The Node title being typed in the note editor, measured from the editor (its words are formatted there, so the
   * text with its symbols would be too wide): the same wrap width as a drawn title, the Node's own padding.
   */
  private typedTitle(sized: { w: number; h: number; lines: string[] }, depth: number, customWidth: number | undefined, space: number): { w: number; h: number; lines: string[] } {
    const editor = this.s.editor();
    if (!editor) return sized;
    const f = font(depth);
    const wrap = editor.dom;
    const previous = { width: wrap.style.width, maxWidth: wrap.style.maxWidth };
    try {
      if (customWidth !== undefined) wrap.style.width = `${Math.max(1, customWidth - 2 * f.padX)}px`;
      else Object.assign(wrap.style, { width: 'max-content', maxWidth: `${DEFAULT_WRAP}px` });
      const r = editor.view.dom.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return sized; // the pane is hidden: nothing to measure
      const zoom = wrap.style.transform ? this.s.scale() : 1;
      const w = customWidth ?? Math.ceil(Math.max(r.width / zoom, space)) + 2 * f.padX;
      return { ...sized, w, h: Math.ceil(r.height / zoom) + 2 * f.padY };
    } finally {
      Object.assign(wrap.style, previous);
    }
  }

  /**
   * A title with formatting to draw (bold, italic, a link, a to-do's box; note/titletext.ts): the lines are the words
   * it shows, and each line comes with its pieces and where they start. Null for a title that draws as it is typed.
   * Lines break by the widest look the paragraph has, so a line never runs past the wrap width; a paragraph with a
   * bold word or some `code` breaks a little earlier in its plain words.
   */
  private formatted(text: string, depth: number, customWidth: number | undefined, check: Check | undefined): ReturnType<Measure> | null {
    const paras = text.split('\n');
    const pics = this.s.pictures;
    // A picture written among the words (a title that is only a picture, unmarked, counts too): its line is cut at it.
    const pieces = paras.map((p) => (pics ? titlePieces(p) : null));
    const read = paras.map((p, i) => (pieces[i] ? null : titleRuns(p)));
    if (check === undefined && read.every((r) => r === null) && pieces.every((p) => p === null)) return null;
    const f = font(depth);
    const ctx = this.s.ctx;
    const widthIn = (s: string, marks?: readonly string[]): number => {
      const sf = spanFont(depth, marks);
      ctx.font = `${sf.style} ${sf.weight} ${f.size}px ${sf.family}`;
      return ctx.measureText(s).width;
    };
    const maxText = customWidth !== undefined ? Math.max(1, customWidth - 2 * f.padX) : DEFAULT_WRAP;
    const lines: string[] = [];
    const spans: TitleSpan[][] = [];
    const widths: number[] = [];
    const rowY: number[] = [];
    const pictures: TitlePicture[] = [];
    const rowH = f.size * 1.3;
    let y = 0;
    let lastPicture = false;
    /** Starts a row [h] high under the rows so far; a gap is left where a picture meets another row. */
    const row = (h: number, picture: boolean): number => {
      const at = y === 0 ? 0 : y + (picture || lastPicture ? ROW_GAP : 0);
      y = at + h;
      lastPicture = picture;
      return at;
    };
    /** The words of one run of text, wrapped and placed. */
    const words = (runs: Run[]): void => {
      // A line is broken by the widest look the paragraph has (its bold, its fixed-width), so no piece runs past the wrap.
      const looks = [...new Set(runs.map((r) => `${r.marks?.includes('bold') ? 'b' : ''}${r.marks?.includes('italic') ? 'i' : ''}${r.marks?.includes('code') ? 'c' : ''}`))]
        .map((k) => [...(k.includes('b') ? ['bold'] : []), ...(k.includes('i') ? ['italic'] : []), ...(k.includes('c') ? ['code'] : [])]);
      const wrapped = wrapLooks(inlineText(runs), maxText, looks.map((marks) => (s: string) => widthIn(s, marks)), looks.map((marks) => this.wordsOf(`${depth}:${marks.join('+')}`)));
      lineRuns(runs, wrapped).forEach((pieces, i) => {
        // A piece is placed by where its words start: the spaces at its edges only move it (SVG text drops them).
        let x = 0;
        const line: TitleSpan[] = [];
        for (const r of pieces) {
          const [, lead, core] = /^(\s*)([\s\S]*?)\s*$/.exec(r.text)!;
          if (core !== '') {
            line.push({
              text: core, ...(r.marks?.length ? { marks: r.marks } : {}), ...(r.href !== undefined ? { href: r.href } : {}),
              ...(r.hl !== undefined ? { hl: r.hl } : {}),
              x: x + (lead ? widthIn(lead, r.marks) : 0), w: widthIn(core, r.marks),
            });
          }
          x += widthIn(r.text, r.marks);
        }
        lines.push(wrapped[i]);
        spans.push(line);
        widths.push(x);
        rowY.push(row(rowH, false));
      });
    };
    paras.forEach((p, n) => {
      const parts: TitlePiece[] = pieces[n] ?? [{ text: p }];
      // The to-do's box goes before the first words (before a first picture, in a row of its own).
      if (n === 0 && check !== undefined) {
        if (!('text' in parts[0])) parts.unshift({ text: '' });
      }
      parts.forEach((part, k) => {
        if ('picture' in part) {
          const size = this.pictureSize(part.picture, maxText);
          pictures.push({ target: part.picture.target, x: 0, y: row(size.h, true), ...size, ...(this.guessed(part.picture) ? { guess: true as const } : {}) });
          widths.push(size.w);
          return;
        }
        // Words next to a picture lose the spaces there; a piece with none left has no row (the box of a to-do keeps one).
        let mine = part.text;
        if (pieces[n]) {
          if (k > 0) mine = mine.trimStart();
          if (k < parts.length - 1) mine = mine.trimEnd();
        }
        const glyph = n === 0 && k === 0 && check !== undefined;
        if (mine === '' && !glyph) { if (!pieces[n]) words([{ text: '' }]); return; }
        const runs: Run[] = pieces[n] ? (titleRuns(mine) ?? [{ text: mine }]) : (read[n] ?? [{ text: mine }]);
        words(glyph ? tidyRuns([{ text: `${CHECK_GLYPH[check!]} ` }, ...runs]) : runs);
      });
    });
    const natural = Math.ceil(Math.max(...widths, widthIn(' '))) + 2 * f.padX;
    return {
      w: customWidth ?? natural, h: y + 2 * f.padY, lines, spans,
      ...(pictures.length ? { pictures, rowY } : {}),
    };
  }

  /** Is the size of picture [e] a guess (no size in its line, and the file has not loaded)? */
  private guessed(e: { target: string; width?: number; height?: number }): boolean {
    return (e.width === undefined || e.height === undefined) && !this.s.pictures?.natural(e.target);
  }

  /** The size to draw picture [e] at: its line's (a width alone keeps the shape), else the file's, else a placeholder; never wider than [max]. */
  private pictureSize(e: { target: string; width?: number; height?: number }, max: number): Size {
    const n = this.s.pictures?.natural(e.target) ?? null;
    let w: number, h: number;
    if (e.width !== undefined && e.height !== undefined) ({ w, h } = { w: e.width, h: e.height });
    else if (e.width !== undefined) { const r = n ? n.h / n.w : PLACEHOLDER.h / PLACEHOLDER.w; w = e.width; h = Math.max(1, Math.round(w * r)); }
    else ({ w, h } = n ?? PLACEHOLDER);
    if (w > max) { h = Math.max(1, Math.round((h * max) / w)); w = max; }
    return { w, h };
  }

  /**
   * The note being typed in, measured from the editor itself (what it really shows), not from the drawn note it
   * should look like: the two can lay their text out a little differently (a theme's rules for lists, a font that
   * loaded later), and a box measured from the drawn note then leaves the last lines outside it. Trailing spaces
   * count too: Markdown discards them, the editor shows them. Same width limits and zoom as the finished note.
   */
  readonly typed: MeasureNote = (text, width, id) => {
    const drawn = this.note(text, width, id);
    const editor = this.s.editor();
    if (!editor || id !== this.s.preview()?.id) return drawn; // only the note being typed in has this editor
    const wrap = editor.dom;
    const previous = wrap.style.width;
    if (width === undefined) wrap.classList.add('fn-sizing');
    try {
      if (width === undefined) wrap.style.width = 'max-content';
      else wrap.style.width = Math.max(NOTE.minW, width) - 2 * NOTE.padX + 'px';
      const r = editor.view.dom.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return drawn; // the pane is hidden: nothing to measure
      const zoom = wrap.style.transform ? this.s.scale() : 1;
      const w = Math.max(NOTE.minW, width === undefined ? Math.ceil(r.width / zoom) + 2 * NOTE.padX : Math.max(width, sizedTablesWidth(editor.view.dom) + 2 * NOTE.padX, sizedPicturesWidth(editor.view.dom, zoom) + 2 * NOTE.padX));
      const h = Math.ceil(r.height / zoom) + 2 * NOTE.padY;
      if (Math.abs(w - drawn.w) > 1 || Math.abs(h - drawn.h) > 1) this.s.notes.record('typed: editor differs from drawn', text, { w, h }, drawn);
      return { ...drawn, w, h };
    } finally {
      wrap.style.width = previous;
      wrap.classList.remove('fn-sizing');
    }
  };
}
