// The search box of a Forma space (Ctrl+F): type words, a list of the notes and Nodes that have them, Enter or a tap
// goes there. Plain DOM in the shared picker (ui/picker.ts), which opens the keyboard on a phone. What is found and in
// which order is src/search/. Design 2026-12-15, docs/design/search.md.

import { openPicker } from '../ui/picker';
import { SearchEntry } from '../search/entries';
import { SearchHit, Span, search, searchAll, termsOf } from '../search/match';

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
  const where = [hit.file === undefined ? '' : baseName(hit.file), hit.trail].filter((x) => x !== '').join(' › ');
  if (where !== '') {
    const trail = el.appendChild(doc.createElement('div'));
    trail.className = 'forma-search-trail';
    trail.textContent = where;
  }
}

/** The last choice of the switch, kept while Obsidian runs (every start begins with this space only). */
let wholeVault = false;

const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** What the box goes to: the note or Node [id], in the open file or in the Forma file [file]. */
export interface SearchTarget { id: string; file?: string }

/**
 * Opens the search box in [doc] over [entries] (the open file). [others] gives the entries of the other Forma files, read
 * once per version of a file: the switch "All Forma files" lists those too after this file's. [onGo] runs (after the box
 * has closed) with where the chosen note or Node is.
 */
export function openSearch(doc: Document, entries: SearchEntry[], others: () => Promise<{ path: string; entries: SearchEntry[] }[]>, onGo: (to: SearchTarget) => void): void {
  openPicker<SearchHit>(doc, {
    placeholder: 'Search',
    className: 'forma-search',
    // (nothing typed lists nothing, so the other files are not read for it)
    suggest: (q) => (wholeVault && termsOf(q).length > 0 ? others().then((files) => searchAll(entries, files, q)) : search(entries, q)),
    extras(el, refresh) {
      const row = el.appendChild(doc.createElement('div'));
      row.className = 'forma-search-scope';
      row.setAttribute('role', 'group');
      const buttons = [['This space', false], ['All Forma files', true]] as const;
      const paint = (): void => buttons.forEach(([, whole], i) => {
        row.children[i].classList.toggle('is-on', whole === wholeVault);
        row.children[i].setAttribute('aria-pressed', String(whole === wholeVault));
      });
      for (const [label, whole] of buttons) {
        const b = row.appendChild(doc.createElement('button'));
        b.type = 'button';
        b.textContent = label;
        for (const ev of ['pointerdown', 'mousedown', 'touchstart']) b.addEventListener(ev, (e) => e.preventDefault()); // the search box keeps the keyboard
        b.addEventListener('click', () => { wholeVault = whole; paint(); refresh(); });
      }
      paint();
    },
    render: (hit, el) => renderHit(doc, hit, el),
    onPick: (hit) => onGo(hit.file === undefined ? { id: hit.id } : { id: hit.id, file: hit.file }),
    empty: 'Nothing found',
  });
}
