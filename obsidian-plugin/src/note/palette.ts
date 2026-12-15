// The colours of the highlight, as a grid of swatches with "No colour" under it (design highlight-colours.md): the eight
// fill colours of a table cell. Shared by the small bar beside selected words and the bar at the top of the space; each
// puts the grid in a menu of its own. Only the grid: what a pick does is the caller's.

import { FILLS, Fill, fillLabel } from './fill';

/** The grid for [doc]. [now] is the colour the words have (marked); [pick] gets the colour chosen, null for No colour. */
export function highlightGrid(doc: Document, now: Fill | null, pick: (f: Fill | null) => void): HTMLElement {
  const grid = doc.createElement('div');
  grid.className = 'fn-palette';
  for (const f of FILLS) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.tabIndex = -1;
    b.className = f === now ? 'fn-sw fn-on' : 'fn-sw';
    b.dataset.fill = f;
    b.title = fillLabel(f);
    b.setAttribute('aria-label', fillLabel(f));
    b.addEventListener('click', () => pick(f));
    grid.appendChild(b);
  }
  const none = doc.createElement('button');
  none.type = 'button';
  none.tabIndex = -1;
  none.className = 'fn-none';
  none.textContent = 'No colour';
  none.addEventListener('click', () => pick(null));
  grid.appendChild(none);
  return grid;
}
