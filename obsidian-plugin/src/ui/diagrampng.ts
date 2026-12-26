// A diagram as the picture Copy puts on the clipboard: its drawing with the colours it has on screen, on their
// background, three times its size so it stays sharp. Needs the page (computed colours, a canvas).

import { NO_CROP } from '../attach/crop';
import { canvasBlob, pictureCanvas } from '../pictureclip';

/** The colours and font the drawing takes from the page (css.ts): written onto the copy, which stands alone. */
const FROM_PAGE = ['bg', 'fg', 'muted', 'line', 'surface', 'surface-alt', 'border', 'accent', 'font'].map((n) => `--pele-${n}`);
/** Room around the drawing, in its own px. */
const EDGE = 8;
const SCALE = 3;
/** The most pixels a canvas may hold everywhere (an iPhone's limit). */
const MOST_PX = 16_000_000;

/** [svg], a diagram's drawing on screen, as a PNG; null when it cannot be made. */
export async function diagramPng(svg: SVGSVGElement): Promise<Blob | null> {
  const [, , w, h] = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
  if (!(w > 0) || !(h > 0)) return null;
  const page = svg.ownerDocument.defaultView!.getComputedStyle(svg);
  const copy = svg.cloneNode(true) as SVGSVGElement;
  for (const name of FROM_PAGE) {
    const value = page.getPropertyValue(name).trim();
    if (value) copy.style.setProperty(name, value);
  }
  copy.style.removeProperty('max-width');
  copy.style.removeProperty('height');
  const full = { x: -EDGE, y: -EDGE, width: w + 2 * EDGE, height: h + 2 * EDGE };
  copy.setAttribute('viewBox', `${full.x} ${full.y} ${full.width} ${full.height}`);
  copy.setAttribute('width', String(full.width));
  copy.setAttribute('height', String(full.height));
  const back = svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'rect');
  for (const [name, value] of Object.entries(full)) back.setAttribute(name, String(value));
  back.setAttribute('fill', page.getPropertyValue('--pele-bg').trim() || '#ffffff');
  copy.insertBefore(back, copy.firstChild);
  const scale = Math.min(SCALE, Math.sqrt(MOST_PX / (full.width * full.height)));
  const bytes = new TextEncoder().encode(new XMLSerializer().serializeToString(copy));
  const canvas = await pictureCanvas(bytes, 'image/svg+xml', NO_CROP, (s) => ({ w: Math.floor(s.w * scale), h: Math.floor(s.h * scale) }));
  return canvas && canvasBlob(canvas, 'image/png');
}
