// What a board card and a Sprint card both show the same way.
import type { Priority } from '../board/priority';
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

/** Progress of a Node with child tasks, as "2/5". */
export const progressText = (p: { done: number; total: number }): string => `${p.done}/${p.total}`;
