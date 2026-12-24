// Corner pins: a board that gets taller or shorter (a lane folded, a card opened) keeps its top-left corner, like a
// note box. The layout moved the board; the map it sits in is shifted back on screen by as much, so the tree and the
// view stay as they are. The shifts are for this session only: nothing is written to the file.
//
// This is the other way a thing's place on screen changes without the user moving it, besides the viewport
// (src/space/viewport.ts), so it has one owner too (refactor R7a). No DOM: boxes in, boxes out.

import { type Box, hangsFrom } from '../layout';

/** What a pin needs of a drawn box: who it is, what it hangs from, and where it is. */
export interface PinBox { id: string; parentId: string | null; sum?: Box['sum']; x: number; y: number }

export class CornerPins {
  /** How far each map (by its top box) is shifted. */
  private readonly shifts = new Map<string, { x: number; y: number }>();
  /** The sheets the shifts were made for. */
  private sheets: unknown = null;

  /**
   * Box [id] should be seen with its corner at [x, y], where it was before the layout moved it: the map that holds it
   * is shifted by the difference, on top of any shift it has. [boxes]: the boxes as drawn now. True when a shift was
   * made, so the map must be drawn again.
   */
  hold(boxes: readonly PinBox[], id: string, x: number, y: number): boolean {
    const now = boxes.find((b) => b.id === id);
    if (!now) return false;
    const dx = x - now.x, dy = y - now.y;
    if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) return false;
    const top = topOf(new Map(boxes.map((b) => [b.id, b])), now).id;
    const was = this.shifts.get(top) ?? { x: 0, y: 0 };
    this.shifts.set(top, { x: was.x + dx, y: was.y + dy });
    return true;
  }

  /**
   * Shifts the freshly laid out [boxes] in place. [sheets]: the document's sheets, to notice that undo or redo swapped
   * in others: the layout is what it was then, so every shift goes.
   */
  apply(boxes: PinBox[], sheets: unknown): void {
    if (sheets !== this.sheets) { this.shifts.clear(); this.sheets = sheets; }
    if (!this.shifts.size) return;
    const byId = new Map(boxes.map((b) => [b.id, b]));
    for (const b of boxes) {
      const shift = this.shifts.get(topOf(byId, b).id);
      if (shift) { b.x += shift.x; b.y += shift.y; }
    }
  }

  /** No map is shifted: apply moves nothing. */
  get empty(): boolean { return this.shifts.size === 0; }

  /** The map whose top box is [id] has its place in the file now (it was dragged, or became a note): its shift goes. Was there one? */
  drop(id: string): boolean { return this.shifts.delete(id); }

  /** Another file, or none. */
  clear(): void { this.shifts.clear(); }
}

/** The box at the top of the map that holds [b]. */
function topOf<T extends PinBox>(byId: ReadonlyMap<string, T>, b: T): T {
  let top = b;
  for (let up = hangsFrom(top); up && byId.has(up); up = hangsFrom(top)) top = byId.get(up)!;
  return top;
}
