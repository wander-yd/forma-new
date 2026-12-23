// The handles a picked picture shows on the map: four corners with a mouse, one round handle at the right edge with a
// finger, and the frame around it (dashed around several). One look for a free picture or video, a group of them, and
// the pictures of a Node's title. What a drag of one does to the size is resize.ts; who listens is the caller.

import type { Grip, Rect } from './resize';

const SVG = 'http://www.w3.org/2000/svg';
export const BLUE = '#2f80ed';
/** Screen px: a visible handle, and the touch area around it (8 px around with a mouse, 22 px with a finger: 44 across). */
const DOT_R = 5, HIT_R_MOUSE = 8, HIT_R_TOUCH = 22, PHONE_DOT_R = 7;

export const GRIP_CURSOR: Record<Grip, string> = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', e: 'ew-resize' };

/** The handles a picture has on this device. */
export const gripsFor = (phone: boolean): Grip[] => (phone ? ['e'] : ['nw', 'ne', 'sw', 'se']);

/** Where handle [at] sits on rectangle [r]. */
export function gripAt(at: Grip, r: Rect): [number, number] {
  if (at === 'e') return [r.x + r.w, r.y + r.h / 2];
  return [r.x + (at.endsWith('e') ? r.w : 0), r.y + (at.startsWith('s') ? r.h : 0)];
}

/** Puts handle or bar [el], drawn around 0,0, at [x], [y]. */
export function moveTo(el: Element, [x, y]: [number, number]): void {
  el.setAttribute('transform', `translate(${x},${y})`);
}

/** A handle's own group: [hit] takes the press, [mark] is what shows. [name]: its data-forma. */
export function handleGroup(name: string, at: string, cursor: string, hit: SVGElement, mark: SVGElement): SVGGElement {
  const h = hit.ownerDocument.createElementNS(SVG, 'g');
  h.dataset.forma = name;
  h.dataset.grip = at;
  h.style.cursor = cursor;
  hit.setAttribute('fill', 'transparent');
  mark.setAttribute('pointer-events', 'none');
  h.append(hit, mark);
  return h;
}

/** The round handle [grip], the same size on screen at every zoom ([scale]). */
export function roundHandle(doc: Document, name: string, grip: Grip, scale: number, phone: boolean): SVGGElement {
  const hit = doc.createElementNS(SVG, 'circle'), dot = doc.createElementNS(SVG, 'circle');
  dot.setAttribute('r', `${(phone ? PHONE_DOT_R : DOT_R) / scale}`);
  dot.setAttribute('fill', phone ? BLUE : '#fff');
  dot.setAttribute('stroke', phone ? '#fff' : BLUE);
  dot.setAttribute('stroke-width', `${(phone ? 1.5 : 2) / scale}`);
  hit.setAttribute('r', `${(phone ? HIT_R_TOUCH : HIT_R_MOUSE) / scale}`);
  return handleGroup(name, grip, GRIP_CURSOR[grip], hit, dot);
}

/** The blue frame around what is picked: a line, or thinner and dashed around [several]. */
export function pickFrame(doc: Document, name: string, scale: number, several: boolean): SVGRectElement {
  const frame = doc.createElementNS(SVG, 'rect');
  frame.dataset.forma = name;
  frame.setAttribute('fill', 'none');
  frame.setAttribute('pointer-events', 'none');
  frame.setAttribute('stroke', BLUE);
  frame.setAttribute('stroke-width', `${(several ? 1 : 2) / scale}`);
  if (several) frame.setAttribute('stroke-dasharray', `${4 / scale} ${3 / scale}`);
  return frame;
}
