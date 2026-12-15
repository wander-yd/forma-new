// What a board card and a Sprint card both show the same way.
import type { Priority } from '../board/priority';
import { part } from './dom';

/** "P1" to "P3" in the priority's colour. [cls]: the card's own class for it, before the shared ones. */
export function priorityBadge(parent: HTMLElement, priority: Priority, cls = ''): HTMLElement {
  return part(parent, (cls ? cls + ' ' : '') + 'fb-priority fb-p' + priority, 'P' + priority);
}

/** Progress of a Node with child tasks, as "2/5". */
export const progressText = (p: { done: number; total: number }): string => `${p.done}/${p.total}`;
