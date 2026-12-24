// The row "Properties (3)" at the foot of a note box, Node or board that shows an .md with properties
// (docs/design/embedded-markdown.md, EM6). A press on it opens the window that shows and changes them (ui/propsdialog.ts);
// it is tapped through the note box's own way, as the page mark is (space/objects/notes.ts tapAt).

import { PROPS_ROW, type Box } from '../layout';

const SVG = 'http://www.w3.org/2000/svg';

/** How many properties box [b] has a row for. */
export const propsIn = (b: Pick<Box, 'doc' | 'docMark'>): number => (b.doc ?? b.docMark)?.props ?? 0;

/**
 * Adds the row to [g], when [b] has one. [tap]: it can be pressed. [finger]: the zoom of a phone whose one selected box
 * this is (the area a finger hits is then 44 px on the screen), else 0. [ink]: the colour of the words.
 */
export function drawPropsRow(g: SVGElement, b: Box, tap: boolean, finger: number, ink = 'var(--forma-text-muted)'): void {
  const n = propsIn(b);
  if (!n) return;
  const page = g.ownerDocument;
  const add = (to: Element, name: string, attrs: Record<string, string | number>): SVGElement => {
    const el = page.createElementNS(SVG, name) as SVGElement;
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, `${v}`);
    to.appendChild(el);
    return el;
  };
  const top = b.y + b.h - PROPS_ROW.h;
  const row = add(g, 'g', {});
  row.dataset.forma = 'props-row';
  if (tap) {
    Object.assign(row.dataset, { forma: 'note-doc', id: b.id, act: 'props' });
    row.style.cursor = 'pointer';
    add(row, 'title', {}).textContent = 'Show and change the properties of the file';
    add(row, 'rect', { x: b.x, y: top, width: b.w, height: finger ? Math.max(PROPS_ROW.h, 44 / finger) : PROPS_ROW.h, fill: 'transparent' });
  }
  add(row, 'line', { x1: b.x + 6, x2: b.x + b.w - 6, y1: top + 2, y2: top + 2, stroke: ink, 'stroke-width': 1, opacity: 0.25 });
  add(row, 'text', { x: b.x + 8, y: top + PROPS_ROW.h / 2 + 5, 'font-size': 12, 'font-family': 'sans-serif', fill: ink, 'pointer-events': 'none' }).textContent = `Properties (${n})`;
}
