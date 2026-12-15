// The search box of a Forma space (Ctrl+F): type words, a list of the notes and Nodes that have them, Enter or a tap
// goes there. Plain DOM in the shared picker (ui/picker.ts), which opens the keyboard on a phone. What is found and in
// which order is src/search/. Design 2026-12-15, docs/design/search.md.

import { openPicker } from '../ui/picker';
import { SearchEntry } from '../search/entries';
import { SearchHit, Span, search } from '../search/match';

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

/** Fills a result row: the title, the line that matched (when the title does not show it) and where the note or Node is. */
export function renderHit(doc: Document, hit: SearchHit, el: HTMLElement): void {
  el.classList.add('forma-search-row');
  el.dataset.id = hit.id;
  const title = el.appendChild(doc.createElement('div'));
  title.className = 'forma-search-title';
  if (hit.title === '') title.textContent = 'Untitled';
  else appendMarked(doc, title, hit.title, hit.titleMarks);
  if (hit.snippet !== '') {
    const line = el.appendChild(doc.createElement('div'));
    line.className = 'forma-search-line';
    appendMarked(doc, line, hit.snippet, hit.snippetMarks);
  }
  if (hit.trail !== '') {
    const trail = el.appendChild(doc.createElement('div'));
    trail.className = 'forma-search-trail';
    trail.textContent = hit.trail;
  }
}

/** Opens the search box in [doc] over [entries]; [onGo] runs (after the box has closed) with the id of the chosen note or Node. */
export function openSearch(doc: Document, entries: SearchEntry[], onGo: (id: string) => void): void {
  openPicker<SearchHit>(doc, {
    placeholder: 'Search this space',
    className: 'forma-search',
    suggest: (q) => search(entries, q),
    render: (hit, el) => renderHit(doc, hit, el),
    onPick: (hit) => onGo(hit.id),
    empty: 'Nothing found',
  });
}
