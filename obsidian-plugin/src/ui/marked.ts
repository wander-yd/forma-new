// Matched letters marked in a row of a search list (the search box, Quick switch).

import type { Span } from '../search/match';

/** Puts [text] in [parent], the stretches [spans] in <mark>. */
export function appendMarked(doc: Document, parent: HTMLElement, text: string, spans: Span[]): void {
  let at = 0;
  for (const [from, to] of spans) {
    if (from > at) parent.appendChild(doc.createTextNode(text.slice(at, from)));
    parent.appendChild(doc.createElement('mark')).textContent = text.slice(from, to);
    at = to;
  }
  if (at < text.length) parent.appendChild(doc.createTextNode(text.slice(at)));
}
