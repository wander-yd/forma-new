// Planner marks drawn as SVG: the sun and moon of each half, and the clock's centre mark per mode.

import { ClockMode } from './clock';
import { f } from './svg';

/** Sun and moon colours, shared by every sun/moon mark (clock centre, list, Settings). */
export const HALF_COLOUR = { sun: '#f6bf26', moon: '#c5cae9' } as const;
let halfIds = 0;
/** A filled sun or moon, drawn in a -32..32 box: the inner SVG, to place with a transform. */
export function halfMark(kind: 'sun' | 'moon'): string {
  if (kind === 'sun') {
    const rays = Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a); return `<line x1="${f(17 * c)}" y1="${f(17 * s)}" x2="${f(26 * c)}" y2="${f(26 * s)}"/>`; }).join('');
    return `<circle r="12" fill="${HALF_COLOUR.sun}"/><g stroke="${HALF_COLOUR.sun}" stroke-width="4" stroke-linecap="round">${rays}</g>`;
  }
  const id = `pl-half-moon-${halfIds++}`;
  return `<mask id="${id}"><rect x="-32" y="-32" width="64" height="64" fill="#fff"/><circle cx="11" cy="-9" r="19" fill="#000"/></mask><circle r="24" fill="${HALF_COLOUR.moon}" mask="url(#${id})"/>`;
}
/** A filled sun or moon as a standalone SVG, `px` wide (HTML: the list, Settings). */
export function halfIcon(kind: 'sun' | 'moon', px = 16): string {
  return `<svg class="pl-half-icon" width="${px}" height="${px}" viewBox="-32 -32 64 64" aria-hidden="true">${halfMark(kind)}</svg>`;
}

/** Centre text per mode: the name, and the hours it covers. */
export const CENTRE: Record<ClockMode, [string, string]> = {
  am: ['AM', '00–12'], pm: ['PM', '12–24'], sun: ['☀️', '06–18'], night: ['🌙', '18–06'], '24h': ['24h', 'AM · PM'], '24h-sun': ['24h', '☀️ · 🌙'],
};

/** The centre's mark: 24h modes draw a sun+crescent icon or AM inside PM; others show their name. `r` = centre disc radius. */
export function centreMark(mode: ClockMode, cx: number, cy: number, r: number, fontSize: number): string {
  const s = f(r / 62); // drawn at a 62-radius disc
  if (mode === '24h-sun') return `<g transform="translate(${cx} ${cy}) scale(${s})" pointer-events="none">`
    + `<mask id="pl-moon-cut"><rect x="-60" y="-60" width="120" height="120" fill="#fff"/><circle r="17" fill="#000"/><circle cx="7" cy="-7" r="22" fill="#000"/></mask>`
    + `<circle cx="-6" cy="6" r="30" fill="${HALF_COLOUR.moon}" mask="url(#pl-moon-cut)"/><circle r="14" fill="${HALF_COLOUR.sun}"/>`
    + `<g stroke="${HALF_COLOUR.sun}" stroke-width="3" stroke-linecap="round"><line y1="-19" y2="-26"/><line x1="19" x2="26"/><line x1="13" y1="-13" x2="18" y2="-18"/></g></g>`;
  const txt = (y: number, size: number, t: string) => `<text x="0" y="${y}" font-size="${size}" fill="var(--forma-text-normal)" text-anchor="middle" dominant-baseline="central">${t}</text>`;
  if (mode === '24h') return `<g transform="translate(${cx} ${cy}) scale(${s})" pointer-events="none">${txt(-29, 18, 'PM')}`
    + `<circle cy="8" r="24" fill="none" stroke="var(--forma-text-muted)" stroke-width="1.5"/>${txt(8, 17, 'AM')}</g>`;
  if (mode === 'sun' || mode === 'night') return `<g transform="translate(${cx} ${cy}) scale(${f(r / 45)})" pointer-events="none">${halfMark(mode === 'sun' ? 'sun' : 'moon')}</g>`; // 12h Sun/Moon: the drawn mark, not an emoji
  return `<text x="${cx}" y="${cy}" font-size="${fontSize}" fill="var(--forma-text-normal)" text-anchor="middle" dominant-baseline="central" pointer-events="none">${CENTRE[mode][0]}</text>`;
}
