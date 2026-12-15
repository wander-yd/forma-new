// A highlight's colour in a note's text (docs/design/highlight-colours.md).
//
// - `==words==`: the plain highlight, the theme's own colour (Obsidian's), as before.
// - `<mark class="hl-blue">words</mark>`: a colour picked in Forma, by its palette name (fill.ts), so each theme
//   decides the shade. Yellow is the plain highlight.
// - `<mark style="background: #ffffff">words</mark>`: a colour pasted from another app, kept as it was (owner,
//   2026-12-15: "white counts too, don't change it"). Obsidian's Highlightr plugin writes the same form.
//
// A coloured highlight is a tag, never `==`: two colours side by side would write "====", which reads wrong.
// A colour (Run.hl) is a palette name or "#rrggbb"; none is the plain highlight.

import { BASE, Fill, fillSolid, isFill } from '../fill';

/** The opening tag `<mark ...>` with its attributes (any letter case). */
export const MARK_OPEN = /^<mark(\s[^<>]*)?>/i;

const TINT = 0.35;

/** "#abc", "#aabbcc", "#aabbccdd" as "#aabbcc"; null if it is not a hex colour. */
export function hexColour(v: string): string | null {
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(v.trim())?.[1];
  if (!h) return null;
  return `#${(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6)).toLowerCase()}`;
}

/** A colour as Run.hl keeps it: yellow (the plain highlight's palette name) and anything unknown are none. */
export function hlOf(v: string | null | undefined): string | undefined {
  if (!v) return undefined;
  if (isFill(v)) return v === 'yellow' ? undefined : v;
  return hexColour(v) ?? undefined;
}

/** The colour a `<mark ...>` tag's attributes say: class="hl-NAME" or a hex background in its style. */
export function hlFromAttrs(attrs: string | undefined): string | undefined {
  if (!attrs) return undefined;
  const cls = /\bclass\s*=\s*["']([^"']*)["']/i.exec(attrs)?.[1];
  const name = cls?.split(/\s+/).map((c) => /^hl-([a-z]+)$/.exec(c)?.[1]).find((n) => n !== undefined && isFill(n));
  if (name) return hlOf(name);
  const style = /\bstyle\s*=\s*["']([^"']*)["']/i.exec(attrs)?.[1];
  const bg = style && /background(?:-color)?\s*:\s*(#[0-9a-f]+)/i.exec(style)?.[1];
  return bg ? hlOf(bg) : undefined;
}

/** The opening tag for a colour, as written in the note. */
export function hlOpen(hl: string): string {
  return isFill(hl) ? `<mark class="hl-${hl}">` : `<mark style="background: ${hl}">`;
}

function rgbOf(hl: string): [number, number, number] | null {
  if (isFill(hl)) return BASE[hl];
  const h = hexColour(hl);
  return h ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number] : null;
}

/** The see-through colour behind highlighted words on the Forma space and in the editor (light and dark themes). */
export function hlFill(hl: string): string {
  const c = rgbOf(hl) ?? BASE.yellow;
  return `rgba(${c.join(',')},${TINT})`;
}

/** A highlight's attributes on the Forma space and in the editor: its colour (data-hl) and its see-through background. */
export function hlAttrs(hl: string): Record<string, string> {
  return { 'data-hl': hl, style: `background-color:${hlFill(hl)}` };
}

/** The solid colour for other apps (copy out): a palette colour's pastel, a pasted colour as it was. */
export function hlSolid(hl: string): string {
  return isFill(hl) ? fillSolid(hl as Fill) : hexColour(hl) ?? fillSolid('yellow');
}
