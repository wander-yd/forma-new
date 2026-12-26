// A diagram full screen: in the picture viewer (pictureview.ts), so it is zoomed, moved and closed as a picture is.

import { PictureViewer } from './pictureview';

/** Opens [svg] (a diagram drawn in a note or the editor) over the view that [from] is in. */
export function openDiagram(from: Element, svg: Element): void {
  const host = from.closest<HTMLElement>('.view-content') ?? from.ownerDocument.body;
  new PictureViewer(host).openDiagram(svg);
}
