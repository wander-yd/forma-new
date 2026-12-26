// Words dragged out of a book (books/reader.ts) and dropped on the space become a note box of their own, where they were
// let go, with their link back (docs/design/read-books.md §3). What is typed in keeps its own drop (note/editor.ts).

import { sheetPoint } from '../attach/place';
import { QUOTE_TYPE } from '../books/spot';
import type { MapHost, Point } from './host';

export class QuoteDrop {
  constructor(host: MapHost, add: (words: string, at: Point) => void) {
    const ours = (e: DragEvent): boolean => {
      const t = e.target as Node | null; // instanceOf, not instanceof: a node of a pop-out window has that window's own classes
      if (!host.view.doc || (t?.instanceOf(Element) && t.closest('[contenteditable="true"], textarea, input'))) return false;
      return !!e.dataTransfer?.types.includes(QUOTE_TYPE);
    };
    const hover = (e: DragEvent): void => {
      if (!ours(e)) return;
      e.preventDefault(); // allow the drop
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    };
    host.contentEl.addEventListener('dragenter', hover);
    host.contentEl.addEventListener('dragover', hover);
    host.contentEl.addEventListener('drop', (e) => {
      if (!ours(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const words = e.dataTransfer!.getData(QUOTE_TYPE);
      if (words === '') return;
      const r = host.svg.getBoundingClientRect();
      const at = sheetPoint(host.boxes, host, { x: e.clientX - r.left, y: e.clientY - r.top });
      if (host.view.typing) host.view.send({ do: 'done-editing' });
      add(words, at);
    });
  }
}
