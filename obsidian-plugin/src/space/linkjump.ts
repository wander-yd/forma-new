// Following a link inside a file: where the map goes, how the target flashes, and the way back. Design 2026-12-14,
// docs/design/internal-links.md. No state of the view here: the view asks for the numbers and does the moving.

import type { Pan, Rect } from './viewport';

/** How far from the edge a target taller or wider than the view starts, in px. */
const MARGIN = 24;

/**
 * The pan and zoom that bring [box] (map units) to the middle of a view [view] (px). Zoomed out further than 100% the
 * zoom goes to 100% so the note can be read; zoomed in already it stays. A box that does not fit starts at the edge,
 * so its first line is what shows.
 */
export function centreOn(box: Rect, view: { w: number; h: number }, scale: number): Pan {
  const s = scale < 1 ? 1 : scale;
  const place = (at: number, size: number, room: number): number =>
    (size * s > room - 2 * MARGIN ? MARGIN - at * s : room / 2 - (at + size / 2) * s);
  return { tx: place(box.x, box.w, view.w), ty: place(box.y, box.h, view.h), scale: s };
}

/** Where the map was before each jump, newest last; it keeps the last [limit] only. */
export class BackStack<T> {
  private items: T[] = [];
  constructor(private readonly limit = 50) {}
  get size(): number { return this.items.length; }
  push(item: T): void {
    this.items.push(item);
    if (this.items.length > this.limit) this.items.shift();
  }
  pop(): T | undefined { return this.items.pop(); }
  clear(): void { this.items = []; }
}
