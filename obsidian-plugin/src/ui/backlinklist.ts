// The list of who links to a place (design 2026-12-15, docs/design/internal-links.md, "Backlinks"): each place that
// links in, grouped as this space, other Forma files, Obsidian notes; its title in bold, where it is in small type,
// and the sentence the link is in with the link's words in bold. The DOM only; the view says what a tap does.

import type { Backlink } from '../note/backlinks';
import { keepIn } from './popup';

const el = <K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = doc.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const fileName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** The group a backlink is listed under. */
function groupOf(b: Backlink): string {
  return b.kind === 'here' ? 'This space' : b.kind === 'forma' ? fileName(b.path) : 'Notes';
}

/** The list for [items] (in order: this space, other Forma files, notes); [open] is called with the one that was chosen. */
export function backlinkList(doc: Document, items: Backlink[], open: (b: Backlink) => void): HTMLElement {
  const list = el(doc, 'div', 'fn-bl-list');
  list.setAttribute('role', 'list');
  let group = '';
  for (const b of items) {
    const g = groupOf(b);
    if (g !== group) { group = g; list.appendChild(el(doc, 'div', 'fn-bl-group', g)); }
    const row = el(doc, 'div', 'fn-bl-item');
    row.setAttribute('role', 'listitem');
    row.tabIndex = 0;
    row.append(el(doc, 'div', 'fn-bl-title', b.title));
    const where = b.kind === 'note' ? b.trail : b.trail;
    if (where !== '') row.appendChild(el(doc, 'div', 'fn-bl-where', where));
    if (b.line !== undefined) row.appendChild(el(doc, 'div', 'fn-bl-where', `→ ${b.line}`));
    if (b.snippet) {
      const s = el(doc, 'div', 'fn-bl-snippet');
      const { text, from, to } = b.snippet;
      s.append(text.slice(0, from), el(doc, 'b', undefined, text.slice(from, to)), text.slice(to));
      row.appendChild(s);
    }
    row.addEventListener('click', () => open(b));
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); open(b); } });
    list.appendChild(row);
  }
  return list;
}

/** Nothing on the map under the panel hears what is done on it (its own clicks still work). */
export function isolate(box: HTMLElement): void {
  for (const t of ['pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'mousedown', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'click', 'dblclick', 'wheel', 'contextmenu']) {
    box.addEventListener(t, (e) => e.stopPropagation());
  }
}

/** A small panel beside a rectangle [near] (px of the page), over everything, closed by a press elsewhere or Escape. */
export function backlinkPopover(doc: Document, parent: HTMLElement, near: { left: number; top: number; right: number; bottom: number }, items: Backlink[], open: (b: Backlink) => void, close: () => void): () => void {
  const box = el(doc, 'div', 'fn-bl-pop');
  box.dataset.forma = 'backlink-list';
  box.append(el(doc, 'div', 'fn-bl-head', items.length === 1 ? 'Linked from 1 place' : `Linked from ${items.length} places`), backlinkList(doc, items, (b) => { shut(); open(b); }));
  isolate(box);
  const p = parent.getBoundingClientRect();
  // (The panel is not drawn yet: 300 by 260 is the room it is given.)
  Object.assign(box.style, { left: `${keepIn(near.right - p.left + 6, 300, p.width, 4, 0)}px`, top: `${keepIn(near.top - p.top, 260, p.height, 4, 0)}px` });
  parent.appendChild(box);
  const away = (e: Event): void => { if (!box.contains(e.target as Node)) shut(); };
  const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } };
  const off = (): void => { doc.removeEventListener('pointerdown', away, true); doc.removeEventListener('keydown', esc, true); };
  let shut_ = false;
  const shut = (): void => { if (shut_) return; shut_ = true; off(); box.remove(); close(); };
  // After this click, so the click that opened the panel does not close it.
  doc.defaultView?.setTimeout(() => { doc.addEventListener('pointerdown', away, true); doc.addEventListener('keydown', esc, true); }, 0);
  return shut;
}
