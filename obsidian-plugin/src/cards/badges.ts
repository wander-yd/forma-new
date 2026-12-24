// What a board card and a Sprint card both show the same way.
import type { Priority } from '../board/priority';
import type { TimeMark } from '../whenmarks';
import { part } from './dom';
import { tagColour } from '../tags';

/** The most tag chips a card shows; the rest is one "+N" chip (the whole list is in its hover). */
export const CARD_TAGS = 3;
/** The most a subtask row shows (the rows are narrow). */
export const SUB_TAGS = 2;

/**
 * The tags [names] of a card as chips in a row of their own (design 2026-12-15, tags T2): each tinted by its name's colour
 * (data-fill, styles.css), at most [limit] (3 on a card) and then "+N". Nothing is added when there is no tag.
 */
export function tagChips(parent: HTMLElement, names: string[], cls: string, limit = CARD_TAGS): HTMLElement | null {
  if (names.length === 0) return null;
  const row = part(parent, cls + ' fm-tags');
  row.title = names.join(', ');
  for (const name of names.slice(0, limit)) {
    const chip = part(row, 'fm-tag', name);
    chip.dataset.tag = name;
    chip.dataset.fill = tagColour(name);
  }
  if (names.length > limit) part(row, 'fm-tag fm-tag-more', `+${names.length - limit}`);
  return row;
}

/** "P1" to "P3" in the priority's colour. [cls]: the card's own class for it, before the shared ones. */
export function priorityBadge(parent: HTMLElement, priority: Priority, cls = ''): HTMLElement {
  return part(parent, (cls ? cls + ' ' : '') + 'fb-priority fb-p' + priority, 'P' + priority);
}

/** A Node's time ("Aug W2"), red when it runs outside the time of the Node above (data-late, styles.css). [cls]: the card's own class. */
export function timeBadge(parent: HTMLElement, mark: TimeMark, cls: string): HTMLElement {
  const el = part(parent, cls + ' fm-when', mark.text);
  if (mark.late) {
    el.dataset.late = '';
    el.title = 'Outside the time of the Node above';
  }
  return el;
}

/** Progress of a Node with child tasks, as "2/5". */
export const progressText = (p: { done: number; total: number }): string => `${p.done}/${p.total}`;

const SVG_NS = 'http://www.w3.org/2000/svg';
const NOTE_PATHS = ['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z', 'M14 2v4a2 2 0 0 0 2 2h4', 'M10 9H8', 'M16 13H8', 'M16 17H8'];

/**
 * The page icon of a card or task whose note is not shown on it (design note-preview.md, NP1b): the same icon as a map Node
 * wears, at the end of the title row. [id] is the Node's id (data-note-icon): resting the mouse on the icon opens the
 * note window (screen/notewindow.ts reads it); a phone's list shows it as a mark only (its menu has Show note). [cls]: the card's own class.
 */
export function noteIcon(parent: HTMLElement, id: string, cls: string): HTMLElement {
  const doc = parent.ownerDocument;
  const el = doc.createElement('span');
  el.className = cls + ' fm-noteicon';
  el.dataset.noteIcon = id;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'Has a note');
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const d of NOTE_PATHS) {
    const path = doc.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  el.appendChild(svg);
  return parent.appendChild(el);
}
