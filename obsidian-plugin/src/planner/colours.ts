// Day Planner colours: Google Calendar's palette, the five category slots (names and colours the user picks),
// how a colour is shown on the face, and the empty-slot look. Shared by both faces, the list and Settings.

import { Category, Day, Template, hourCategory, quarterCategory } from './model';

/**
 * Google Calendar's event colours (name, its colorId, hex), so a block synced from or to Google keeps its colour.
 * Settings shows SHORT_PALETTE first and the rest under "More colours".
 */
export const GOOGLE_COLOURS = [
  { name: 'Tomato', id: '11', hex: '#d50000' },
  { name: 'Flamingo', id: '4', hex: '#e67c73' },
  { name: 'Tangerine', id: '6', hex: '#f4511e' },
  { name: 'Banana', id: '5', hex: '#f6bf26' },
  { name: 'Sage', id: '2', hex: '#33b679' },
  { name: 'Basil', id: '10', hex: '#0b8043' },
  { name: 'Peacock', id: '7', hex: '#039be5' },
  { name: 'Blueberry', id: '9', hex: '#3f51b5' },
  { name: 'Lavender', id: '1', hex: '#7986cb' },
  { name: 'Grape', id: '3', hex: '#8e24aa' },
  { name: 'Graphite', id: '8', hex: '#616161' },
] as const;
export const PALETTE: string[] = GOOGLE_COLOURS.map((g) => g.hex);
export const SHORT_PALETTE = ['#7986cb', '#e67c73', '#f6bf26', '#33b679', '#616161']; // the softer one of each hue; the bright ones are under More colours
export const CATEGORY_COLOR: Record<Category, string> = {
  sleep: '#039be5', // Peacock
  personal: '#8e24aa', // Grape
  routine: '#f6bf26', // Banana
  work: '#33b679', // Sage
  relax: '#616161', // Graphite
};

/** The Google colour closest to `hex` (old saved colours move to it). */
export function nearestGoogle(hex: string): string {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [r, g, b] = rgb(hex.toLowerCase());
  let best = PALETTE[0], d = Infinity;
  for (const p of PALETTE) { const [R, G, B] = rgb(p); const e = (r - R) ** 2 + (g - G) ** 2 + (b - B) ** 2; if (e < d) { d = e; best = p; } }
  return best;
}
export const CATEGORY_NAME: Record<Category, string> = { sleep: 'Sleep', personal: 'Personal', routine: 'Routine', work: 'Work', relax: 'Relax' };
export type CategoryStyle = { name: string; colour: string };
/** The user's names and colours for the five category slots (the day files keep the slot ids). */
export function setCategoryStyles(styles: Partial<Record<Category, CategoryStyle>>): void {
  for (const c of Object.keys(CATEGORY_NAME) as Category[]) {
    const s = styles[c];
    if (s?.name?.trim()) CATEGORY_NAME[c] = s.name.trim();
    if (s?.colour && /^#[0-9a-f]{6}$/i.test(s.colour)) CATEGORY_COLOR[c] = PALETTE.includes(s.colour.toLowerCase()) ? s.colour.toLowerCase() : nearestGoogle(s.colour); // older palettes: the nearest Google colour
  }
}
export const NONE_COLOUR = '#38383c'; // darker than Graphite (#616161); empty slots are drawn hollow, see EMPTY_LINE
/** The thin outline of an empty (hollow) slot. */
export const EMPTY_LINE = '#6b6b72'; // keep in step with --pl-empty-line in styles.css (HTML boxes)
/** The dash of an empty slot's outline. */
export const EMPTY_DASH = '4 3';
/** SVG outline attributes of an empty slot: `dash` null = a solid thin line. */
export const emptyStroke = (width = 1.5, dash: string | null = EMPTY_DASH): string =>
  `stroke="${EMPTY_LINE}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}`;

/** How a Google colour is drawn here: toned down (70% of it over the empty-slot grey) so the face is calm. Sync keeps the Google id. */
export function shown(hex: string): string {
  const a = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), b = [1, 3, 5].map((i) => parseInt(NONE_COLOUR.slice(i, i + 2), 16));
  return '#' + a.map((v, i) => Math.round(v * 0.7 + b[i] * 0.3).toString(16).padStart(2, '0')).join('');
}
export const colourOf = (c: Category | null): string => (c ? shown(CATEGORY_COLOR[c]) : NONE_COLOUR);

/** The colours a Quarter's three hours show (what the Hours view paints), in time order. */
export const quarterColours = (day: Day, template: Template, start: number): string[] =>
  [0, 1, 2].map((k) => colourOf(hourCategory(day, template, start + k)));

/**
 * One rule for a Quarter's colour, used by the clock, the square and the list: when its three hours show one colour that is
 * the Quarter's colour, otherwise the hours' three colours split side by side (`bands`) and `base` is the Quarter's own.
 */
export function quarterTint(day: Day, template: Template, start: number): { base: string; bands: string[] } {
  const bands = quarterColours(day, template, start);
  const own = colourOf(quarterCategory(day, template, start));
  return { base: bands.length && new Set(bands).size === 1 ? bands[0] : own, bands };
}
