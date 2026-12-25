// A small row of what was picked from "#waiting", "!1" and a time's words while a note, a card or a phone's note page is
// typed in: the words left the text, so the chips say they are kept (docs/design/typing-tags-priority.md, I3). The note box on the map
// has its own chips (the map draws them); this is for the editors that float over a card or fill the phone's page.

import { tagColour } from '../tags';
import type { Picks } from '../tokenpick';

export interface PickChips { el: HTMLElement; set(picks: Picks): void }

export function pickChips(doc: Document): PickChips {
  const el = doc.createElement('div');
  el.className = 'forma-picks fm-tags';
  el.style.display = 'none';
  return {
    el,
    set: (picks) => {
      el.textContent = '';
      for (const name of picks.tags) {
        const chip = el.appendChild(doc.createElement('span'));
        chip.className = 'fm-tag';
        chip.dataset.tag = name;
        chip.dataset.fill = tagColour(name);
        chip.textContent = name;
      }
      if (picks.priority !== undefined && picks.priority > 0) {
        const chip = el.appendChild(doc.createElement('span'));
        chip.className = 'fm-tag';
        chip.dataset.priority = String(picks.priority);
        chip.textContent = `P${picks.priority}`;
      }
      if (picks.time) {
        const chip = el.appendChild(doc.createElement('span'));
        chip.className = 'fm-tag';
        chip.dataset.time = '';
        chip.textContent = picks.time.label;
      }
      el.style.display = el.childElementCount > 0 ? '' : 'none';
    },
  };
}
