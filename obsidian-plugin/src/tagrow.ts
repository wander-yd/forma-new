// The row of tag chips under a Node's title or at the foot of a note box (design 2026-12-15, docs/design/tags.md, T2):
// which chips fit in the width there is, and how big the row is. One row only; what does not fit is one "+N" chip. Pure
// calculation: the caller gives the width of a text, so no page is needed.

/** The chip's own size in px (the map's scale). */
export const TAG = { size: 11, h: 16, padX: 6, gap: 4, above: 3 };

/** One chip as laid out: [name] the tag it stands for (null: the "+N" chip), [x] from the left edge of the row. */
export interface TagChip {
  name: string | null;
  text: string;
  x: number;
  w: number;
}

/** A row of chips. [y]: from the top of the box it is in; [x] of every chip is from the box's left edge. */
export interface TagRowBox {
  chips: TagChip[];
  y: number;
  h: number;
}

/** A chip's width for [text]. */
const chipW = (text: string, widthOf: (s: string) => number): number => Math.ceil(widthOf(text)) + 2 * TAG.padX;

/** [name] cut to fit [room] px with an ellipsis (at least one character stays). */
function cut(name: string, room: number, widthOf: (s: string) => number): string {
  const chars = [...name];
  for (let n = chars.length - 1; n > 0; n--) {
    const t = chars.slice(0, n).join('') + '…';
    if (chipW(t, widthOf) <= room) return t;
  }
  return chars[0] + '…';
}

/**
 * The chips of [names] in a row at most [maxW] wide: as many as fit, then "+N" for the rest. A first chip wider than the
 * row is cut. The chips start at x = 0. Null when there is no tag.
 */
export function layoutTagRow(names: string[], widthOf: (s: string) => number, maxW: number): { chips: TagChip[]; w: number } | null {
  if (names.length === 0) return null;
  const widths = names.map((n) => chipW(n, widthOf));
  const total = (k: number): number => {
    let w = widths.slice(0, k).reduce((a, b) => a + b, 0) + TAG.gap * (k - 1);
    if (k < names.length) w += TAG.gap + chipW(`+${names.length - k}`, widthOf);
    return w;
  };
  let k = names.length;
  while (k > 1 && total(k) > maxW) k--;
  const chips: TagChip[] = [];
  let x = 0;
  const more = k < names.length ? chipW(`+${names.length - k}`, widthOf) + TAG.gap : 0;
  names.slice(0, k).forEach((name, i) => {
    let text = name, w = widths[i];
    // A chip alone that is wider than the row is cut, keeping room for "+N".
    if (k === 1 && x + w + more > maxW) { text = cut(name, Math.max(maxW - more, 2 * TAG.padX + 8), widthOf); w = chipW(text, widthOf); }
    chips.push({ name, text, x, w });
    x += w + TAG.gap;
  });
  if (k < names.length) {
    const text = `+${names.length - k}`;
    chips.push({ name: null, text, x, w: chipW(text, widthOf) });
    x += chipW(text, widthOf) + TAG.gap;
  }
  return { chips, w: x - TAG.gap };
}
