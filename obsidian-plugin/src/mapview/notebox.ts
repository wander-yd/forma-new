// The note box on the map (OneNote's): plain text with no box, a grey highlight when selected, and a grip bar on
// top to drag it by. How a note is measured, drawn and hit, and where the caret goes when it is clicked.
// Plain functions: the view passes in what they need.

import { Box, MeasureNote, NOTE, expandTabs } from '../layout';
import { noteLook } from '../notelook';
import { gripHeight, handleAt, HANDLE_R } from '../space/objects/notegeometry';
import { trailingSpaceWidth, wrapLines } from '../wrap';
import type { Status } from '../board/model';

const SVG = 'http://www.w3.org/2000/svg';

/** A note's text: 13 px, wrapped at 300 px or its own width, each line's indent kept. [ctx] measures text. */
export function noteMeasurer(ctx: CanvasRenderingContext2D): MeasureNote {
  // Each word measured once, however many notes and lines use it (V4b, src/wrap.ts); the font here is the same for every note.
  const words = new Map<string, number>();
  return (text, customWidth) => {
    ctx.font = `400 ${NOTE.size}px sans-serif`;
    const widthOf = (x: string): number => ctx.measureText(x).width;
    const width = customWidth === undefined ? undefined : Math.max(customWidth, NOTE.minW);
    const maxText = (width ?? 300 + 2 * NOTE.padX) - 2 * NOTE.padX;
    // wrapLines drops leading spaces, so each line's indent is put back by hand
    // (and kept on its wrapped lines), so nested lists still read as nested.
    // The indent never takes more than 40 % of the line, so a narrow note still
    // has room for its words.
    const lines: string[] = [];
    for (const raw of expandTabs(text).split('\n')) {
      let pad = /^ */.exec(raw)![0];
      while (pad !== '' && widthOf(pad) > maxText * 0.4) pad = pad.slice(1);
      const body = wrapLines(raw.trimStart(), Math.max(NOTE.size, maxText - widthOf(pad)), widthOf, words);
      lines.push(...body.map((l) => (l === '' ? '' : pad + l)));
    }
    const widths = lines.map(widthOf);
    // A space just typed shows at once, as far as the wrap width (the caret stays inside the box).
    const tail = trailingSpaceWidth(expandTabs(text), widthOf);
    widths[widths.length - 1] = Math.min(widths[widths.length - 1] + tail, Math.max(widths[widths.length - 1], maxText));
    const natural = Math.ceil(Math.max(...widths)) + 2 * NOTE.padX;
    return {
      w: width ?? Math.max(NOTE.minW, natural),
      h: lines.length * NOTE.size * NOTE.lineH + 2 * NOTE.padY,
      lines,
    };
  };
}

export interface NoteDraw {
  selected: boolean;
  hovered: boolean;
  /** Its editor is open: the text is the editor's, so none is drawn. */
  editing: boolean;
  /** Its text drawn with its formatting (mapview/noterender.ts). */
  content?: SVGElement;
  grip: boolean;
  /** The round width handle (a selected note on a phone). */
  handle: boolean;
  scale: number;
  mobile: boolean;
  /** The note was a board (Kanban 6b): its Progress then, as a small mark by its top-right corner. */
  progress?: { done: number; total: number } | null;
  /** The note was a board (Kanban 6c): a status mark by each card line, [y] px below the text's top. */
  marks?: LineMark[];
}

/** A status mark by one line of a note: where its first line is (px below the top of the text), and its status. */
export interface LineMark { y: number; h: number; status: Status }

/**
 * Draws note [b] into [g], styling its [rect] and adding its formatted text [content]. Selected, it gets a grey
 * highlight (no outline) and a top bar with a grip.
 */
export function drawNote(g: SVGGElement, rect: SVGRectElement, b: Box, o: NoteDraw): void {
  const look = noteLook(o.selected, o.hovered);
  rect.setAttribute('rx', '2');
  rect.setAttribute('fill', look.fill); // highlight (OneNote); also takes taps
  rect.setAttribute('stroke', look.stroke);
  rect.removeAttribute('stroke-width');
  if (!o.editing && o.content) g.appendChild(o.content);
  if (o.progress) drawProgress(g, b, o.progress);
  if (o.marks?.length && !o.editing) drawMarks(g, b, o.marks);
  if (o.handle) {
    const c = handleAt(b);
    const dot = activeDocument.createElementNS(SVG, 'circle');
    dot.dataset.forma = 'note-handle';
    dot.setAttribute('cx', `${c.x}`);
    dot.setAttribute('cy', `${c.y}`);
    dot.setAttribute('r', `${HANDLE_R / o.scale}`);
    dot.setAttribute('fill', '#2f80ed');
    dot.setAttribute('stroke', '#fff');
    dot.setAttribute('stroke-width', `${1.5 / o.scale}`);
    g.appendChild(dot);
  }
  if (!o.grip) return;
  // The grip: a strip along the top edge; drag it to move the note.
  const gh = gripHeight(o.scale, o.mobile);
  const grip = activeDocument.createElementNS(SVG, 'rect');
  grip.setAttribute('x', `${b.x}`);
  grip.setAttribute('y', `${b.y - gh}`);
  grip.setAttribute('width', `${b.w}`);
  grip.setAttribute('height', `${gh}`);
  grip.setAttribute('fill', look.barFill);
  g.appendChild(grip);
  for (const dx of [-1, 0, 1]) {
    const dot = activeDocument.createElementNS(SVG, 'circle');
    dot.setAttribute('cx', `${b.x + b.w / 2 + dx * 6 / o.scale}`);
    dot.setAttribute('cy', `${b.y - gh / 2}`);
    dot.setAttribute('r', `${1.5 / o.scale}`);
    dot.setAttribute('fill', 'var(--forma-text-muted)');
    g.appendChild(dot);
  }
  // Small left / right arrows at the bar's right end, like OneNote's.
  const u = 1 / o.scale, ay = b.y - gh / 2, ax = b.x + b.w - 12 * u;
  for (const [x, dir] of [[ax, -1], [ax + 7 * u, 1]] as const) {
    const tri = activeDocument.createElementNS(SVG, 'path');
    tri.setAttribute('d', `M${x - dir * 2 * u},${ay - 3 * u} L${x + dir * 2 * u},${ay} L${x - dir * 2 * u},${ay + 3 * u} Z`);
    tri.setAttribute('fill', 'var(--forma-text-muted)');
    g.appendChild(tri);
  }
}

/**
 * The mark of a note that was a board: "▦ 3/5" in a small pill just right of its top-right corner, so the grip and
 * the text stay clear. It grows and shrinks with the map, like the note.
 */
function drawProgress(g: SVGGElement, b: Box, p: { done: number; total: number }): void {
  const mark = activeDocument.createElementNS(SVG, 'g');
  mark.dataset.forma = 'note-progress';
  const label = `▦ ${p.done}/${p.total}`;
  const w = 12 + label.length * 6.4, h = 18, x = b.x + b.w + 6, y = b.y;
  const pill = activeDocument.createElementNS(SVG, 'rect');
  pill.setAttribute('x', `${x}`);
  pill.setAttribute('y', `${y}`);
  pill.setAttribute('width', `${w}`);
  pill.setAttribute('height', `${h}`);
  pill.setAttribute('rx', `${h / 2}`);
  pill.setAttribute('fill', p.done === p.total ? '#e3f4e8' : 'var(--forma-background-secondary)');
  pill.setAttribute('stroke', p.done === p.total ? '#3a9b5c' : 'var(--forma-background-modifier-border)');
  mark.appendChild(pill);
  const text = activeDocument.createElementNS(SVG, 'text');
  text.setAttribute('x', `${x + w / 2}`);
  text.setAttribute('y', `${y + h / 2 + 4}`);
  text.setAttribute('text-anchor', 'middle');
  text.setAttribute('font-size', '11');
  text.setAttribute('font-family', 'sans-serif');
  text.setAttribute('fill', 'var(--forma-text-muted)');
  text.textContent = label;
  mark.appendChild(text);
  const tip = activeDocument.createElementNS(SVG, 'title');
  tip.textContent = `Kanban: ${p.done} of ${p.total} done when this became a note. Right-click > Turn into Kanban opens the board again.`;
  mark.appendChild(tip);
  g.appendChild(mark);
}

/** The colours of a status mark: grey ring Backlog, amber half WIP, green Done (as the board's status dots). */
const MARK_COLOURS: Record<Status, string> = { backlog: '#8a8f98', wip: '#e8a317', done: '#3a9b5c' };

/**
 * A small status mark just left of each card line of a note that was a board (Kanban 6c; display only: nothing is
 * written). It sits in the note's left padding, so the text keeps its place and the box its size.
 */
function drawMarks(g: SVGGElement, b: Box, marks: LineMark[]): void {
  const r = 2.7, cx = b.x + NOTE.padX / 2 - 0.3;
  for (const m of marks) {
    const cy = b.y + NOTE.padY + m.y + m.h / 2;
    const dot = activeDocument.createElementNS(SVG, 'g');
    dot.dataset.forma = 'line-mark';
    dot.dataset.status = m.status;
    const ring = activeDocument.createElementNS(SVG, 'circle');
    ring.setAttribute('cx', `${cx}`);
    ring.setAttribute('cy', `${cy}`);
    ring.setAttribute('r', `${r}`);
    ring.setAttribute('fill', m.status === 'done' ? MARK_COLOURS.done : 'none');
    ring.setAttribute('stroke', MARK_COLOURS[m.status]);
    ring.setAttribute('stroke-width', '1.2');
    dot.appendChild(ring);
    if (m.status === 'wip') {
      // The left half filled.
      const half = activeDocument.createElementNS(SVG, 'path');
      half.setAttribute('d', `M${cx},${cy - r} A${r},${r} 0 0 0 ${cx},${cy + r} Z`);
      half.setAttribute('fill', MARK_COLOURS.wip);
      dot.appendChild(half);
    }
    const tip = activeDocument.createElementNS(SVG, 'title');
    tip.textContent = m.status === 'done' ? 'Done' : m.status === 'wip' ? 'WIP' : 'Backlog';
    dot.appendChild(tip);
    g.appendChild(dot);
  }
}
