// A Node's text by its depth in the map: the size, weight and padding it is measured, drawn and edited with
// (a page's title, the central Node, a main branch, the rest). Was in view.ts; the drawing and the title editor (space/editing.ts) share it.

export function font(depth: number): { size: number; weight: number; padX: number; padY: number } {
  // A page's title (layout.ts PAGE_DEPTH): large plain words at the top left, no box around them (OneNote's page title).
  if (depth < 0) return { size: 28, weight: 400, padX: 0, padY: 0 };
  if (depth === 0) return { size: 22, weight: 700, padX: 18, padY: 12 };
  if (depth === 1) return { size: 16, weight: 600, padX: 12, padY: 8 };
  return { size: 13, weight: 400, padX: 6, padY: 4 };
}

/** How a piece of a formatted title is written: bold and italic marks, and `code` in a fixed-width font. */
export function spanFont(depth: number, marks: readonly string[] | undefined): { weight: number; style: 'normal' | 'italic'; family: string } {
  const f = font(depth);
  return {
    weight: marks?.includes('bold') ? Math.max(f.weight, 700) : f.weight,
    style: marks?.includes('italic') ? 'italic' : 'normal',
    family: marks?.includes('code') ? 'monospace' : 'sans-serif',
  };
}
