// Icons for the web version: puts a Lucide icon (by the name Obsidian uses) into an element, as Obsidian's setIcon does.
// The drawings are in icons-data.ts (only the ones Forma uses).

import type { IconFn } from '../src/core/platform';
import { ICON_PATHS } from './icons-data';

const SVG = 'http://www.w3.org/2000/svg';

/** Replaces the children of [el] with the icon [name] (it takes the text colour and the size the page's CSS gives .svg-icon). A name not in the list leaves the element empty. */
export const setIcon: IconFn = (el, name) => {
  el.replaceChildren();
  el.dataset.icon = name;
  const inner = ICON_PATHS[name];
  if (inner === undefined) return;
  const svg = el.ownerDocument.createElementNS(SVG, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: `svg-icon lucide-${name}`, 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  svg.innerHTML = inner; // fixed drawings from icons-data.ts, never page text
  el.appendChild(svg);
};
