// Dragging the bottom-right corner or the right or bottom edge of a panel in the map (an in-place board, a Sprint box) to set its width and height,
// in the map's own px. The panel follows the mouse at once (it may grow past its frame until the drop); the caller writes
// the file once, at the drop, as one undo step. Escape, a lost window or a cancelled pointer put it back. A height at or
// under what the content needs is automatic (null).

import { dragResize } from '../ui/resize-drag';

export interface CornerResizeOptions {
  /** Which way the drag changes the panel: both (the corner, default), only the width (the right edge) or only the height (the bottom edge). */
  axis?: 'both' | 'x' | 'y';
  /** Keeps a width in the panel's range. */
  width(n: number): number;
  /** Keeps a set height in the panel's range (default: as it is). */
  height?(n: number): number;
  /** The panel has a set height now (true) or is automatic again (false). */
  sized?(on: boolean): void;
  /** Did it have a set height before the drag (what a cancel gives back to [sized])? */
  wasSized?: boolean;
  /** The width changed while dragging (to follow it with inner sizes). */
  widthChanged?(width: number): void;
  /** The drop, with the new size. Not called when the corner was only clicked. */
  done(size: { width: number; height: number | null }): void;
  /** The drag is over, dropped or not. */
  stopped?(): void;
}

/** Starts the corner drag of panel [el] from the press [down] (the shared drag, ui/resize-drag.ts). Returns a call that cancels it. */
export function dragCorner(down: PointerEvent, el: HTMLElement, o: CornerResizeOptions): () => void {
  const start = { width: el.offsetWidth, height: el.offsetHeight };
  const keep = el.getAttribute('style');
  let result: { width: number; height: number | null } | null = null;
  return dragResize(el.ownerDocument, down, {
    zoom: el.getBoundingClientRect().width / el.offsetWidth || 1,
    move: ({ dx, dy }) => {
      // An edge changes one of the two: the other is left as it is, on the page and in the result.
      const width = o.axis === 'y' ? start.width : o.width(start.width + dx);
      if (o.axis !== 'y') {
        el.style.width = width + 'px';
        o.widthChanged?.(width);
      }
      let height: number | null;
      if (o.axis === 'x') {
        // Whatever the height was (set or automatic) stays; the content may need more room at the new width.
        height = o.wasSized ? start.height : null;
      } else {
        el.style.minHeight = '';
        const natural = el.offsetHeight;
        const wanted = Math.round(start.height + dy);
        height = wanted > natural + 1 ? (o.height ? o.height(wanted) : wanted) : null;
        o.sized?.(height !== null);
        if (height !== null) el.style.minHeight = height + 'px';
      }
      result = { width, height };
    },
    end: ({ commit }) => {
      o.stopped?.();
      if (!result) return;
      if (commit) return o.done(result);
      if (keep === null) el.removeAttribute('style');
      else el.setAttribute('style', keep);
      o.sized?.(!!o.wasSized);
    },
  });
}
