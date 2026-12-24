// How big things on the map are, before they are drawn (R7e): a Node's title wrapped and sized, a table written in a
// title, and the note being typed in, measured from its editor. space/render.ts lays the map out with these.

import { DOC, NOTE, WHEN_MARK, withNumbers, withTimes, type Measure, type MeasureNote, type MeasureTags, type TitlePicture } from '../layout';
import { numberLabels } from '../note';
import { timeMarks } from '../whenmarks';
import { dayOf } from '../core/days';
import type { RawTopic } from '../xmind';
import { TAG, layoutTagRow } from '../tagrow';
import { FRAME } from '../treeframes';
import { DEFAULT_WRAP, wordsWidth, wrapLines, wrapWithTails } from '../wrap';
import { readMarkdown } from '../note/markdown';
import type { Check } from '../note/titletext';
import { hasFiles, isRich, titleKey, titleWords } from '../note/titlehtml';
import type { Pictures } from '../attach/shown';
import { sizedPicturesWidth, sizedTablesWidth } from '../note/tablesize';
import { font } from './font';
import { docName } from '../dockey';
import type { Editing } from './editing';

type Size = { w: number; h: number };

/** What measuring asks of the notes drawn with their formatting (mapview/noterender.ts is what the view gives). */
export interface MeasuredNotes {
  /** A note's text measured as drawn. */
  readonly measure: MeasureNote;
  /** Formatted size of [text] at [customWidth] (a table written in a title is measured like a note). */
  size(text: string, customWidth: number | undefined): Size;
  /** The titles with something to draw (note/titlehtml.ts), measured together, in one layout of the page. */
  titles(items: readonly TitleAsk[]): TitleSize[];
  /** The debug report keeps why a size was taken. */
  record(reason: string, text: string, size: Size, other?: Size): void;
}

/** A title to draw formatted: its text, the Node's level, its to-do's box, and the width set for the Node (absent: as wide as it needs). */
export interface TitleAsk { text: string; depth: number; check?: Check; customWidth?: number; asNote?: true; /** The .md the title is unfolded from: its files are looked for from there. */ from?: string }

/** What is drawn of a title, inside the Node's padding: its size, and where its pictures are. */
export interface TitleSize extends Size { pictures: TitlePicture[] }

export interface MeasureSurface {
  /** The 2D context text widths are read from. */
  ctx: CanvasRenderingContext2D;
  notes: MeasuredNotes;
  /** The Node or note being typed in, with its text so far (space/editing.ts). */
  preview: () => Readonly<{ id: string; text: string; table?: boolean; title?: boolean; asNote?: true }> | null;
  /** The open note editor, null when none is open on the map. */
  editor: () => Editing['editor'];
  /** The map's zoom: the typed note is measured as the zoomed editor shows it. */
  scale: () => number;
  /** The vault's pictures, for the ones written among the words of a title; without it every title is words only. */
  pictures?: Pictures & { of?(path: string): Pictures };
  /** The .md that holds the title of each Node that is in one, by the Node's id. */
  titleFiles?: () => ReadonlyMap<string, string>;
  /** What is known of note box [id] that shows an .md: the file is not there, and whether all of a long text is shown. */
  docBox?: (id: string) => { gone: boolean; all: boolean };
  /** Are the labels of Nodes' times shown (the tab's Display panel)? Absent: they are. */
  times?: () => boolean;
  /** The words shown in grey in a page's empty title (the file's name, src/page.ts): measured in its place. */
  hint?: () => string;
}

/** A kept size handed out: the list of lines is the caller's own (the pictures are only read). */
function copyOf(size: Sized): Sized {
  return size.lines ? { ...size, lines: [...size.lines] } : { ...size };
}

/**
 * How many Node titles' sizes are kept: two generations of this many (the newer one, and the one before it). A map with
 * more titles than one generation holds measures part of them again on each redraw (no worse than before V4a).
 */
const KEEP = 10_000;

type Sized = ReturnType<Measure>;

/** Is a table written in title [text]? */
function hasTable(text: string): boolean {
  return text.includes('\n') && text.includes('|') && text.includes('-') && readMarkdown(text).blocks.some((b) => b.type === 'table');
}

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
   * The width of each word of the plain titles measured, one set for each depth (V4b): a title breaks into lines by adding
   * up the words' widths instead of measuring the line so far at every word. Cleared with the sizes.
   */
  private words = new Map<number, Map<string, number>>();

  /** The words of the titles at [depth], made when first asked for. */
  private wordsOf(depth: number): Map<string, number> {
    let memo = this.words.get(depth);
    if (!memo) this.words.set(depth, (memo = new Map()));
    return memo;
  }

  /**
   * While a layout runs ([together]): the formatted titles it asked for that are not measured yet, by their key (null: no
   * such layout, each is measured when asked for), and what they measured to when it runs again.
   */
  private waiting: Map<string, TitleAsk> | null = null;
  private asked = 0;
  private batch: ReadonlyMap<string, Sized> | null = null;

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
    }, this.wordsOf(depth));
  }

  /** The room the number [text] takes before the words of a title at [depth] (layout.ts withNumbers), its gap included. */
  numberWidth(depth: number, text: string): number {
    const f = font(depth), ctx = this.s.ctx;
    ctx.font = `400 ${f.size}px sans-serif`;
    return Math.ceil(ctx.measureText(text).width + f.size * 0.4);
  }

  /** How wide the name of a boundary is (src/treeframes.ts FRAME). */
  readonly boundaryName = (name: string): number => {
    this.s.ctx.font = `600 ${FRAME.size}px sans-serif`;
    return this.s.ctx.measureText(name).width;
  };

  /**
   * How the titles of the file [root] are measured for a layout: with room for the numbers of its numbered lists and
   * for the labels of its Nodes' times.
   * Numbers are counted over the whole file, so a hidden or unshown sibling keeps its number.
   */
  titles(root: RawTopic): Measure {
    const labels = numberLabels(root);
    const numbered = labels.size ? withNumbers(this.title, labels, (depth, text) => this.numberWidth(depth, text)) : this.title;
    const times = this.s.times?.() === false ? null : timeMarks(root, dayOf());
    return times?.size ? withTimes(numbered, times, (text) => this.timeWidth(text)) : numbered;
  }

  /** The width of a time label's pill. */
  private timeWidth(text: string): number {
    const ctx = this.s.ctx;
    ctx.font = `500 ${WHEN_MARK.size}px sans-serif`;
    return Math.ceil(ctx.measureText(text).width) + 2 * WHEN_MARK.padX;
  }

  /** Is the .md that [id] shows known not to be there? */
  fileGone(id: string): boolean { return this.s.docBox?.(id).gone === true; }

  /** A note measured as drawn (the finished note). One that shows an .md: see docNote. */
  readonly note: MeasureNote = (text, width, id, doc) => (doc ? this.docNote(text, width, id, doc) : this.s.notes.measure(text, width, id));

  /**
   * A note box that shows an .md (EM3): as any note, but a text taller than DOC.maxH is cut off with Show all under it (or
   * is shown whole, with Show less). While the text is not there: the file's name, and what can be done when it is gone.
   */
  private docNote(text: string, width: number | undefined, id: string | undefined, doc: { file: string; open: boolean }): ReturnType<MeasureNote> {
    const known = id === undefined ? undefined : this.s.docBox?.(id);
    if (!doc.open) {
      const w = Math.max(DOC.emptyMinW, width ?? DOC.emptyW), lineH = NOTE.size * NOTE.lineH, ctx = this.s.ctx;
      ctx.font = `400 ${NOTE.size}px sans-serif`;
      const wrap = (s: string): string[] => wrapLines(s, w - 2 * NOTE.padX, (x) => ctx.measureText(x).width);
      // (Under the name: words that an older Forma let someone type there.)
      const lines = [`${docName(doc.file)}.md`, ...text.split('\n').slice(1), ...(known?.gone ? ['Cannot find this file'] : [])].flatMap(wrap);
      const textH = lines.length * lineH;
      return { w, h: textH + 2 * NOTE.padY + (known?.gone ? DOC.row : 0), lines, doc: { file: doc.file, state: known?.gone ? 'gone' : 'wait', textH, ...(known?.gone ? { row: 'choose' as const } : {}) } };
    }
    const m = this.s.notes.measure(text, width, id, doc);
    if (m.h <= DOC.maxH) return { ...m, doc: { file: doc.file, state: 'open' } };
    const all = known?.all === true, h = all ? m.h + DOC.row : DOC.maxH;
    return { ...m, h, doc: { file: doc.file, state: 'open', row: all ? 'less' : 'more', textH: h - DOC.row - 2 * NOTE.padY } };
  }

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
   * measured once for the same text, depth, width, check box and files (which of them the vault has, and the pictures'
   * own shapes, which arrive when they have loaded). Not kept: the title being typed in (its size is the editor's or the
   * text as typed) and a table (the notes keep theirs).
   */
  readonly title: Measure = (text, depth, customWidth, id, check, asNote) => {
    // An empty page title shows the file's name in grey: the box, its line and the place to click fit those words.
    const hint = depth < 0 && text.trim() === '' ? this.s.hint?.() : undefined;
    if (hint) return this.title(hint, depth, customWidth, id, check);
    const typing = this.s.preview();
    if (typing && (typing.id === id || typing.text === text)) return this.measureTitle(text, depth, customWidth, id, check, asNote);
    const from = this.fileOfTitle(text, id);
    const files = from === undefined ? this.s.pictures : this.s.pictures?.of?.(from);
    const key = `${from === undefined ? '' : `${from}\u0001`}${depth}${asNote ? 'n' : ''}\u0001${customWidth ?? ''}\u0001${check ?? ''}\u0001${titleKey(text, files)}\u0001${text}`;
    const known = this.kept.get(key) ?? this.older.get(key) ?? this.batch?.get(key);
    if (known) {
      if (!this.kept.has(key)) this.keep(key, known);
      return copyOf(known);
    }
    const ask = this.formatted(text, depth, customWidth, check, asNote, from);
    // The first new one of a layout is measured at once (one edit: one title); more of them wait for each other.
    if (ask && this.waiting && this.asked++ > 0) {
      this.waiting.set(key, ask);
      return { w: 1, h: 1, lines: [] };
    }
    const size = ask ? this.asDrawn(ask, this.s.notes.titles([ask])[0]) : this.measureTitle(text, depth, customWidth, id, check, asNote);
    if (!size.tableTitle) this.keep(key, size);
    return copyOf(size);
  };

  private laying = false;
  private files: ReadonlyMap<string, string> | null = null;

  /**
   * Runs the layout [lay] so that the formatted titles not measured yet are measured together: measuring one makes the
   * browser lay out the page, and a map just opened may have thousands. When some were left for this, [lay] runs a second
   * time with their sizes.
   */
  together<T>(lay: () => T): T {
    if (this.waiting) return lay();
    this.laying = true;
    try { return this.laidTogether(lay); } finally { this.laying = false; this.files = null; }
  }

  private laidTogether<T>(lay: () => T): T {
    const waiting = this.waiting = new Map<string, TitleAsk>();
    this.asked = 0;
    let first: T;
    try { first = lay(); } finally { this.waiting = null; }
    if (waiting.size === 0) return first;
    const keys = [...waiting.keys()], asks = [...waiting.values()];
    const sizes = this.s.notes.titles(asks);
    const batch = new Map(keys.map((k, i) => [k, this.asDrawn(asks[i], sizes[i])]));
    for (const [k, size] of batch) this.keep(k, size);
    this.batch = batch;
    try { return lay(); } finally { this.batch = null; }
  }

  private keep(key: string, size: Sized): void {
    if (this.kept.size >= KEEP) { this.older = this.kept; this.kept = new Map(); }
    this.kept.set(key, size);
  }

  private measureTitle(text: string, depth: number, customWidth: number | undefined, id: string | undefined, check: Check | undefined, asNote?: boolean): Sized {
    // A table in a Node's title typed in the note editor (desktop) is measured from that editor, like a note being typed.
    const own = this.s.preview();
    if (own?.table && own.id === id) return { ...this.typed(text, customWidth, id), lines: [], tableTitle: true };
    // Keep ordinary titles on the SVG path. A title editor is still a plain
    // textarea, so give it the space for the actual Markdown while open.
    if (this.s.preview()?.id !== id && hasTable(text)) {
      return { ...this.s.notes.size(text, customWidth), lines: [], tableTitle: true };
    }
    // The title being typed is the text as typed (a plain text box shows the symbols); a saved one is measured as drawn.
    if (this.s.preview()?.id !== id) {
      const ask = this.formatted(text, depth, customWidth, check, asNote, this.fileOfTitle(text, id));
      if (ask) return this.asDrawn(ask, this.s.notes.titles([ask])[0]);
      // A page's title is plain words, whatever is written in it; a file named there too (nothing else would show it).
      if (depth < 0) text = titleWords(text, check, false).join('\n');
    }
    const f = font(depth);
    const ctx = this.s.ctx;
    ctx.font = `${f.weight} ${f.size}px sans-serif`;
    const widthOf = (s: string): number => ctx.measureText(s).width;
    const maxText = customWidth !== undefined ? Math.max(1, customWidth - 2 * f.padX) : DEFAULT_WRAP;
    // A space just typed shows at once, at the end of any of its lines (only in the title being typed, not in saved ones).
    const wrapped = this.s.preview()?.text === text ? wrapWithTails(text, maxText, widthOf) : null;
    const lines = wrapped?.lines ?? wrapLines(text, maxText, widthOf, this.wordsOf(depth));
    const widths = wrapped?.widths ?? lines.map(widthOf);
    const natural = Math.ceil(Math.max(...widths, widthOf(' '))) + 2 * f.padX;
    const sized = { w: customWidth ?? natural, h: lines.length * f.size * 1.3 + 2 * f.padY, lines };
    // A title typed in the note editor (desktop, A2) shows its words formatted: the box is what the editor shows.
    return own?.title && own.id === id ? this.typedTitle(sized, depth, customWidth, widthOf(' '), own.asNote) : sized;
  }

  /**
   * The Node title being typed in the note editor, measured from the editor (its words are formatted there, so the
   * text with its symbols would be too wide): the same wrap width as a drawn title, the Node's own padding.
   */
  private typedTitle(sized: { w: number; h: number; lines: string[] }, depth: number, customWidth: number | undefined, space: number, asNote?: true): { w: number; h: number; lines: string[] } {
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
      const held = asNote ? Math.max(sizedTablesWidth(editor.view.dom), sizedPicturesWidth(editor.view.dom, zoom)) + 2 * f.padX : 0;
      const w = Math.max(customWidth ?? Math.ceil(Math.max(r.width / zoom, space)) + 2 * f.padX, held);
      return { ...sized, w, h: Math.ceil(r.height / zoom) + 2 * f.padY };
    } finally {
      Object.assign(wrap.style, previous);
    }
  }

  /**
   * What to ask the notes for a title with something to draw (bold, a link, a to-do's box, a picture, a video;
   * note/titlehtml.ts), or null for one that draws as it is typed, a page's title (plain words) and a table.
   */
  private formatted(text: string, depth: number, customWidth: number | undefined, check: Check | undefined, asNote?: boolean, from?: string): TitleAsk | null {
    if (depth < 0 || !(asNote || isRich(text, check, !!this.s.pictures)) || hasTable(text)) return null;
    return { text, depth, ...(asNote ? { asNote: true as const } : {}), ...(check !== undefined ? { check } : {}), ...(customWidth !== undefined ? { customWidth } : {}), ...(from !== undefined ? { from } : {}) };
  }

  /** The .md whose files title [text] of Node [id] shows; asked only where a file is written in it. */
  private fileOfTitle(text: string, id: string | undefined): string | undefined {
    if (id === undefined || !this.s.pictures || !text.includes('![[')) return undefined;
    // Within one layout the map does not change: it is walked once, not once a title.
    const files = this.laying ? this.files ??= this.s.titleFiles?.() ?? null : this.s.titleFiles?.();
    return files?.get(id);
  }

  /** The Node around what is drawn of its title. */
  private asDrawn(ask: TitleAsk, drawn: TitleSize): Sized {
    const f = font(ask.depth), files = !!this.s.pictures;
    return {
      // (Drawn as a note: a sized picture wider than the set width widens the Node, as it widens a note box.)
      w: ask.asNote ? Math.max(ask.customWidth ?? 0, drawn.w + 2 * f.padX) : ask.customWidth ?? drawn.w + 2 * f.padX, h: drawn.h + 2 * f.padY,
      lines: titleWords(ask.text, ask.check, files),
      rich: {
        w: drawn.w, h: drawn.h,
        ...(ask.customWidth !== undefined ? { width: ask.customWidth } : {}),
        ...(ask.check !== undefined ? { check: ask.check } : {}),
        ...(ask.asNote ? { asNote: ask.asNote } : {}),
        ...(ask.from !== undefined ? { from: ask.from } : {}),
        ...(files && hasFiles(ask.text) ? { files: true as const } : {}),
      },
      ...(drawn.pictures.length ? { pictures: drawn.pictures } : {}),
    };
  }

  /**
   * The note being typed in, measured from the editor itself (what it really shows), not from the drawn note it
   * should look like: the two can lay their text out a little differently (a theme's rules for lists, a font that
   * loaded later), and a box measured from the drawn note then leaves the last lines outside it. Trailing spaces
   * count too: Markdown discards them, the editor shows them. Same width limits and zoom as the finished note.
   */
  readonly typed: MeasureNote = (text, width, id, doc) => {
    // (All of it is shown while it is typed in.)
    const drawn = { ...this.s.notes.measure(text, width, id, doc), ...(doc ? { doc: { file: doc.file, state: 'open' as const } } : {}) };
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
