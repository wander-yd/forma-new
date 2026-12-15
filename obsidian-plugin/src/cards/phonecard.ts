// One Sprint card as the phone's list draws it (Sprint module M5, docs/design/phone-notes.md section 7): a row at least
// 44 px high with a tick on the left, the title (two lines at most) and one small tag on the right. The colour bar of its
// area is kept. The box (mapview/sprintboxes.ts) listens for the clicks; this only draws.
import type { SprintCard } from '../sprint/cards';
import { phoneTag } from '../sprint/phonelist';
import { part } from './dom';

/**
 * Draws card [c] in [parent]. It carries its Node's id in data-scard, like the desktop's card. [tick]: a Node that takes a
 * status has the tick (a note box and a card folded into a note have none).
 */
export function drawPhoneCard(parent: HTMLElement, c: SprintCard, colours: string[], tick: boolean): HTMLElement {
  const card = part(parent, 'fsp-card');
  card.style.setProperty('--fs-color', c.area >= 0 ? colours[c.area % colours.length] : '#929ba9');
  if (c.folded) card.dataset.folded = '';
  else card.dataset.scard = c.topic.id;
  card.dataset.status = c.status;
  if (tick && !c.folded) {
    const done = c.status === 'done';
    const box = card.ownerDocument.createElement('button');
    box.type = 'button';
    box.className = 'fsp-tick';
    box.dataset.tick = c.topic.id;
    box.setAttribute('aria-pressed', String(done));
    box.setAttribute('aria-label', (done ? 'Not done: ' : 'Done: ') + c.title);
    box.textContent = done ? '✓' : '';
    card.appendChild(box);
  }
  part(card, 'fsp-title', c.title);
  const tag = phoneTag(c);
  if (tag) part(card, 'fsp-tag', tag);
  return card;
}
