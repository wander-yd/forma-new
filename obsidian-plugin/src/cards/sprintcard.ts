// One Sprint card as drawn by the Sprint box (mapview/sprintboxes.ts): its title, priority, path, Progress and carried count, with the colour of its area.
import type { SprintCard } from '../sprint/cards';
import type { SprintRecord } from '../sprint/end';
import { button, part } from './dom';
import { priorityBadge, progressText } from './badges';

/**
 * Draws card [c] in [parent]. A card of the Sprint carries its Node's id in data-scard; a card that can be added
 * ([add] given) carries it in data-cand and has a + that adds it.
 */
export function drawSprintCard(parent: HTMLElement, c: SprintCard, colours: string[], add?: () => void): HTMLElement {
  const card = part(parent, add ? 'fs-card fs-cand' : 'fs-card');
  card.style.setProperty('--fs-color', c.area >= 0 ? colours[c.area % colours.length] : '#929ba9');
  // A card folded into a note has no Node to select, drag or open: it is shown, and End Sprint moves it.
  if (c.folded) card.dataset.folded = '';
  else card.dataset[add ? 'cand' : 'scard'] = c.topic.id;
  card.dataset.status = c.status;
  if (!add && !c.folded) card.setAttribute('role', 'button');
  const top = part(card, 'fs-cardtop');
  part(top, 'fs-title', c.title);
  if (add) {
    const plus = button(top, '+', add);
    plus.className = 'fs-plus';
    plus.setAttribute('aria-label', 'Add ' + c.title);
    plus.title = 'Add to Sprint';
  }
  const foot = part(card, 'fs-foot');
  if (c.priority) priorityBadge(foot, c.priority);
  const where = [c.path, c.progress ? progressText(c.progress) : ''].filter(Boolean).join(' · ');
  if (where) part(foot, 'fs-path', where).title = c.path;
  if (c.carried > 0) part(foot, 'fs-carried', `carried ${c.carried}×`);
  return card;
}

/** What an ended Sprint held when it ended, read only: done, kept, moved on, back to Backlog, and its note. */
export function drawSprintRecord(parent: HTMLElement, r: SprintRecord, cls = 'fs-record'): HTMLElement {
  const box = part(parent, cls);
  const section = (name: string, kind: string, items: string[]): void => {
    if (items.length === 0) return;
    const sec = part(box, 'fs-rec');
    sec.dataset.rec = kind;
    part(sec, 'fs-rec-title', name);
    for (const t of items) part(sec, 'fs-rec-item', t);
  };
  section('Done', 'done', r.done);
  section('Not done, kept here', 'kept', r.kept);
  section('Moved to the next Sprint', 'next', r.moved.filter((m) => m.to === 'next').map((m) => m.title));
  section('Back to Backlog', 'backlog', r.moved.filter((m) => m.to === 'backlog').map((m) => m.title));
  if (r.sprint.note) { const n = part(box, 'fs-rec'); n.dataset.rec = 'note'; part(n, 'fs-rec-title', 'Note'); part(n, 'fs-rec-note', r.sprint.note); }
  if (r.total === 0) part(box, 'fs-rec-empty', 'No cards were in this Sprint.');
  return box;
}
