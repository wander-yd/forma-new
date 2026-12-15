// Small SVG / text helpers shared by the planner faces, the list and Settings.

/** A number rounded to 2 decimals, as SVG coordinates are written. */
export const f = (n: number) => (Math.round(n * 100) / 100).toString();

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const hh = (h: number) => String(h % 24).padStart(2, '0'); // 24–29 = tomorrow 00–05

/** A done Quarter: dark diagonal hatching over its colour. `HATCH_DEFS` goes once per SVG, `hatch(d)` over a shape. */
export const HATCH_DEFS = '<defs><pattern id="pl-hatch" width="20" height="20" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="20" stroke="#000" stroke-opacity="0.45" stroke-width="6"/></pattern></defs>';

/** Text split into at most `lines` lines of about `width` characters (by words when it can); "…" if cut. */
export function wrap(text: string, width: number, lines: number): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest && out.length < lines) {
    const cs = [...rest];
    if (cs.length <= width) { out.push(rest); rest = ''; break; }
    let cut = cs.slice(0, width + 1).join('').lastIndexOf(' ');
    if (cut <= 0) cut = cs.slice(0, width).join('').length;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest && out.length) { const last = [...out[out.length - 1]]; out[out.length - 1] = last.slice(0, Math.max(1, width - 1)).join('') + '…'; }
  return out;
}

/**
 * The biggest font size (max → min) at which `text` fits `width` units in at most `lines` lines and `height` units.
 * About 0.55 em per character; at `min` it wraps with "…" if it still does not fit.
 */
export function fitText(text: string, width: number, lines: number, max: number, min: number, height = Infinity): { size: number; lines: string[] } {
  for (let size = max; size >= min; size--) {
    const per = Math.max(1, Math.floor(width / (size * 0.55)));
    const ls = wrap(text, per, lines);
    const cut = ls.length > 0 && ls[ls.length - 1].endsWith('…') && !text.trim().endsWith('…');
    if (!cut && ls.length * size * 1.2 <= height) return { size, lines: ls };
  }
  return { size: min, lines: wrap(text, Math.max(1, Math.floor(width / (min * 0.55))), lines) };
}
