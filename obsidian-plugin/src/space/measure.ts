// How big things on the map are, before they are drawn (R7e): a Node's title wrapped and sized, a table written in a
// title, and the note being typed in, measured from its editor. space/render.ts lays the map out with these.

import { NOTE, type Measure, type MeasureNote, type TitleSpan } from '../layout';
import { DEFAULT_WRAP, trailingSpaceWidth, wrapLines } from '../wrap';
import { inlineText, readMarkdown, tidyRuns, type Run } from '../note/markdown';
import { CHECK_GLYPH, lineRuns, titleRuns, type Check } from '../note/titletext';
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
  preview: () => Readonly<{ id: string; text: string; table?: boolean }> | null;
  /** The open note editor, null when none is open on the map. */
  editor: () => Editing['editor'];
  /** The map's zoom: the typed note is measured as the zoomed editor shows it. */
  scale: () => number;
}

export class Measuring {
  constructor(private readonly s: MeasureSurface) {}

  /** A note measured as drawn (the finished note). */
  get note(): MeasureNote { return this.s.notes.measure; }

  /** Box size and wrapped lines: 300 px of text by default, or the topic's customWidth (Xmind). */
  readonly title: Measure = (text, depth, customWidth, id, check) => {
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
    const lines = wrapLines(text, maxText, widthOf);
    const widths = lines.map(widthOf);
    // A space just typed shows at once (only in the title being typed, not in saved ones).
    if (this.s.preview()?.text === text) widths[widths.length - 1] += trailingSpaceWidth(text, widthOf);
    const natural = Math.ceil(Math.max(...widths, widthOf(' '))) + 2 * f.padX;
    return { w: customWidth ?? natural, h: lines.length * f.size * 1.3 + 2 * f.padY, lines };
  };

  /**
   * A title with formatting to draw (bold, italic, a link, a to-do's box; note/titletext.ts): the lines are the words
   * it shows, and each line comes with its pieces and where they start. Null for a title that draws as it is typed.
   * Lines break by the widest look the paragraph has, so a line never runs past the wrap width; a paragraph with a
   * bold word or some `code` breaks a little earlier in its plain words.
   */
  private formatted(text: string, depth: number, customWidth: number | undefined, check: Check | undefined): ReturnType<Measure> | null {
    const paras = text.split('\n');
    const read = paras.map(titleRuns);
    if (check === undefined && read.every((r) => r === null)) return null;
    const paragraphs: Run[][] = paras.map((p, i) => read[i] ?? [{ text: p }]);
    if (check !== undefined) paragraphs[0] = tidyRuns([{ text: `${CHECK_GLYPH[check]} ` }, ...paragraphs[0]]);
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
    for (const runs of paragraphs) {
      // A line is broken by the widest look the paragraph has (its bold, its fixed-width), so no piece runs past the wrap.
      const looks = [...new Set(runs.map((r) => `${r.marks?.includes('bold') ? 'b' : ''}${r.marks?.includes('italic') ? 'i' : ''}${r.marks?.includes('code') ? 'c' : ''}`))]
        .map((k) => [...(k.includes('b') ? ['bold'] : []), ...(k.includes('i') ? ['italic'] : []), ...(k.includes('c') ? ['code'] : [])]);
      const wrapped = wrapLines(inlineText(runs), maxText, (s) => Math.max(...looks.map((marks) => widthIn(s, marks))));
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
      });
    }
    const natural = Math.ceil(Math.max(...widths, widthIn(' '))) + 2 * f.padX;
    return { w: customWidth ?? natural, h: lines.length * f.size * 1.3 + 2 * f.padY, lines, spans };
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
