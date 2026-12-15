// The colours a table cell can be filled with (design 2026-12-14). A cell's fill is stored by name, as a marker at
// the start of the cell's text (`<!--bg:yellow-->`, markdown.ts), so each theme and app picks its own shade.
//
// On the canvas a fill is a see-through tint of the colour, so the cell takes the page's own background (light or
// dark theme) and the text keeps its normal colour. Copied out to another app it is a solid pastel of the same hue.

export const FILLS = ['yellow', 'orange', 'red', 'pink', 'purple', 'blue', 'green', 'gray'] as const;
export type Fill = typeof FILLS[number];

/** The colour each name stands for (strong; the tint and the pastel are made from it, and a pasted colour is matched to it). */
export const BASE: Record<Fill, [number, number, number]> = {
  yellow: [255, 200, 0], orange: [255, 140, 0], red: [235, 80, 80], pink: [235, 100, 170],
  purple: [150, 100, 230], blue: [50, 130, 240], green: [50, 170, 90], gray: [130, 130, 130],
};

const TINT = 0.3;

export const isFill = (s: string): s is Fill => (FILLS as readonly string[]).includes(s);

/** A colour read from pasted or dropped HTML (data-fill): only a palette name counts, anything else is no colour. */
export const fillFromDom = (v: string | null): Fill | null => (v !== null && isFill(v) ? v : null);

/** The colour on white, as a hex colour: for a table copied to an app that has its own page colour (Word, OneNote). */
export function fillSolid(f: Fill): string {
  return `#${BASE[f].map((c) => Math.round(255 * (1 - TINT) + c * TINT).toString(16).padStart(2, '0')).join('')}`;
}

/** What a colour is called in the palette ("Yellow"). */
export const fillLabel = (f: Fill): string => f[0].toUpperCase() + f.slice(1);

/** The styles of filled cells on the canvas and in the editor, and of the palette's swatches (added to NOTE_CSS). */
export function fillCss(): string {
  return FILLS.map((f) => `.fn-note .fn-table :is(th,td)[data-fill="${f}"], .fn-sw[data-fill="${f}"] { background: rgba(${BASE[f].join(',')}, ${TINT}); }`).join('\n');
}
