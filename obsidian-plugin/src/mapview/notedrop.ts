// An .md dragged from the app's own file list and dropped on the space is shown there in a note box, where it was let go
// (docs/design/embedded-markdown.md, EM5; what the drag carries: ScreenShell.draggedNotes). Files from outside the app are
// attachtool.ts. What is typed in keeps its own drop.

import { sheetPoint } from '../attach/place';
import type { MapHost, Point } from './host';

export class NoteDrop {
  constructor(private readonly host: MapHost, dragged: () => string[], add: (paths: string[], at: Point) => void) {
    /** The notes of the drag that is over the map; none when it is not for this. */
    const notes = (e: DragEvent): string[] => {
      const t = e.target as Node | null; // instanceOf, not instanceof: a node of a pop-out window has that window's own classes
      // (closest: a picture inside the editor is not editable itself, but the drop on it is still the editor's.)
      if (!host.view.doc || (t?.instanceOf(Element) && t.closest('[contenteditable="true"], textarea, input'))) return [];
      return dragged();
    };
    const hover = (e: DragEvent): void => {
      if (notes(e).length === 0) return;
      e.preventDefault(); // allow the drop
      e.stopPropagation(); // Obsidian would otherwise offer to open the file in this tab
      // (A drop is refused when this asks for more than the drag allows.)
      const can = e.dataTransfer?.effectAllowed ?? '';
      if (e.dataTransfer) e.dataTransfer.dropEffect = /copy|all|uninitialized/i.test(can) ? 'copy' : /link/i.test(can) ? 'link' : 'move';
    };
    host.contentEl.addEventListener('dragenter', hover);
    host.contentEl.addEventListener('dragover', hover);
    host.contentEl.addEventListener('drop', (e) => {
      const paths = notes(e);
      if (paths.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      const r = host.svg.getBoundingClientRect();
      const at = sheetPoint(host.boxes, host, { x: e.clientX - r.left, y: e.clientY - r.top });
      if (host.view.typing) host.view.send({ do: 'done-editing' });
      add(paths, at);
    });
  }
}
