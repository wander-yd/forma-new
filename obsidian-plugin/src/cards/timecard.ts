// One small card of the time levels (a year to a week, and the tasks of a day: planner/levelscreen.ts): the Node's title
// with a tick, its priority, the time words the column needs, the pin of a Sprint, its progress and the Node it is under.
import type { SprintCard } from '../sprint/cards';
import type { Status } from '../board/model';
import type { TimeMark } from '../whenmarks';
import { button, part } from './dom';
import { noteIcon, priorityBadge, progressText, timeBadge } from './badges';
import { noteOf } from '../note';
import { drawTitle } from './title';

/** What the card shows besides the Node itself (planner/levels.ts works it out for the page it stands on). */
export interface TimeCardLook {
  card: SprintCard;
  time: TimeMark | null;
  pinned: boolean;
  ticks: boolean;
  shadow: boolean;
}

/**
 * Draws [look] in [parent]. The card carries its Node's id in data-tcard (one folded into a note has no Node: it is only
 * shown). [tick]: the tick was clicked, on a Node that shows [status] now. [add]: it has a + that adds it.
 */
export function drawTimeCard(parent: HTMLElement, look: TimeCardLook, colours: string[], tick: (id: string, status: Status) => void, add?: (id: string) => void): HTMLElement {
  const { card: c } = look, id = c.topic.id;
  const el = part(parent, 'fs-card ft-card');
  el.style.setProperty('--fs-color', c.area >= 0 ? colours[c.area % colours.length] : '#929ba9');
  if (c.folded) el.dataset.folded = '';
  else { el.dataset.tcard = id; el.setAttribute('role', 'button'); }
  el.dataset.status = c.status;
  if (look.shadow) el.dataset.shadow = '';
  const top = part(el, 'fs-cardtop');
  if (look.ticks) {
    const b = button(top, '', () => tick(id, c.status));
    b.className = 'fs-subtick';
    b.dataset.shows = '';
    part(b, 'fs-subdot').dataset.state = c.status;
    b.setAttribute('role', 'checkbox');
    b.setAttribute('aria-checked', String(c.status === 'done'));
    b.setAttribute('aria-label', c.title);
    b.title = c.status === 'done' ? 'Done. Click for Backlog' : 'Click to mark Done';
  }
  const title = part(top, 'fs-title');
  drawTitle(title, c.written ?? c.title, true);
  title.title = c.title;
  if (!c.folded && !look.shadow && noteOf(c.topic).trim() !== '') noteIcon(top, id, 'fs-noteicon');
  if (add) {
    const plus = button(top, '+', () => add(id));
    plus.className = 'fs-plus';
    plus.setAttribute('aria-label', `Add ${c.title}`);
  }
  const foot = part(el, 'fs-foot');
  if (look.shadow) { if (look.time) part(foot, 'ft-goes', look.time.text); return el; }
  if (look.pinned) part(foot, 'fb-pin').title = 'In the Sprint';
  if (c.priority) priorityBadge(foot, c.priority);
  if (look.time) timeBadge(foot, look.time, 'ft-when');
  const above = c.path.split(' › ').pop() ?? '';
  const where = [c.progress ? progressText(c.progress) : '', above].filter(Boolean).join(' · ');
  if (where) part(foot, 'fs-path', where).title = c.path;
  if (!foot.firstChild) foot.remove();
  return el;
}
