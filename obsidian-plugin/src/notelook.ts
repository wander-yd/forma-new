/** How a note box looks (OneNote's): a translucent grey highlight over the box, never an outline. */
export interface NoteLook { fill: string; stroke: string; barFill: string; }

export function noteLook(selected: boolean, hovered: boolean): NoteLook {
  return {
    // The box is transparent, so selection is a highlight over it (OneNote), not an outline.
    fill: selected ? 'rgba(128,128,128,0.28)' : hovered ? 'rgba(128,128,128,0.10)' : 'transparent',
    stroke: 'transparent',
    barFill: selected ? 'rgba(128,128,128,0.45)' : 'rgba(128,128,128,0.25)',
  };
}

/** Screen pixels the note editor is wider than the wrapped text, so it never wraps sooner than the drawn note; any more lets a word move up a line when the note is clicked. */
export const EDITOR_WRAP_SLACK = 1;

export interface CharRect { i: number; left: number; width: number; top: number; bottom: number; }

/**
 * Where the caret goes for a click at (x, y), given each character's box on screen (OneNote: where you
 * click). The row nearest the click is used; on it, the caret goes before the first letter whose middle is
 * right of the click, else at the row's end. A click above or below all rows goes to the nearest row.
 */
export function caretFromRects(text: string, rects: CharRect[], x: number, y: number): number | null {
  if (rects.length === 0) return null;
  const gap = (r: CharRect): number => (y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0);
  const best = Math.min(...rects.map(gap));
  const row = rects.filter((r) => gap(r) <= best + 0.5);
  // The same row only: rects of one line share a top (within a pixel).
  const top = row[0].top;
  const line = row.filter((r) => Math.abs(r.top - top) < 1);
  for (const r of line) {
    if (text[r.i] === '\n') return r.i;
    if (x < r.left + r.width / 2) return r.i;
  }
  const last = line[line.length - 1];
  return text[last.i] === '\n' ? last.i : last.i + 1;
}
