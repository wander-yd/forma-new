// The "Add cards" column of a Sprint box (docs/design/sprint-module.md, M2): the cards that can be added to the Sprint,
// found with a find line and a filter bar (P1 / P2 / P3, area, not done), each with a + and an Add all. Plain DOM: it reads the sheet
// and reports what the person picked; the box owns the filter and the pins.
import type { RawSheet } from '../xmind';
import { type Priority, PRIORITIES } from '../board/priority';
import { type CandidateFilter, areaChoices, candidates, toggledPriority, usableFilter } from '../sprint/cards';
import { type FindTerm, findCards } from '../sprint/find';
import { button, part } from './dom';
import { drawSprintCard } from './sprintcard';

/** The column's width and the gap between it and the columns of the box: what Add cards adds to the box's width. */
export const ADD_COLUMN = { width: 260, gap: 14 };
export const ADD_EXTRA = ADD_COLUMN.width + ADD_COLUMN.gap;
/** The most the list is as tall as before it scrolls. */
const LIST_HEIGHT = 480;

export interface AddCardsEffects {
  colours: string[];
  /** The words typed in the column's find line: only the cards that have them are listed. */
  terms: FindTerm[];
  /** Draws the find line in [parent]. */
  find(parent: HTMLElement): void;
  /** The filter changed (the box keeps it for this session and draws again). */
  filter(next: CandidateFilter): void;
  /** Pin Nodes [ids] to the Sprint. */
  add(ids: string[]): void;
}

/** Draws the column in [parent]; returns it, with its list. */
export function drawAddCards(parent: HTMLElement, sheet: RawSheet, sprintId: string, filter: CandidateFilter, fx: AddCardsEffects): { side: HTMLElement; list: HTMLElement } {
  const side = part(parent, 'fsb-side');
  side.style.width = ADD_COLUMN.width + 'px';
  part(side, 'fs-sidetitle', 'Add cards');
  fx.find(side);
  const bar = part(side, 'fs-filter');
  const f = usableFilter(sheet, filter);
  for (const p of PRIORITIES) {
    const chip = button(bar, 'P' + p, () => fx.filter(toggledPriority(f, p as Priority)));
    chip.className = 'fs-chip';
    chip.dataset.filter = 'p' + p;
    chip.setAttribute('aria-pressed', String(f.priorities.includes(p)));
  }
  const pick = parent.ownerDocument.createElement('select');
  pick.className = 'fs-area';
  pick.setAttribute('aria-label', 'Area');
  for (const [id, title] of [['', 'All areas'], ...areaChoices(sheet).map((a) => [a.id, a.title])]) {
    const option = pick.appendChild(parent.ownerDocument.createElement('option'));
    option.value = id;
    option.textContent = title;
  }
  pick.value = f.area ?? '';
  pick.addEventListener('change', () => fx.filter({ ...f, area: pick.value || null }));
  bar.appendChild(pick);
  const notDone = button(bar, 'Not done', () => fx.filter({ ...f, notDone: !f.notDone }));
  notDone.className = 'fs-chip';
  notDone.dataset.filter = 'notdone';
  notDone.setAttribute('aria-pressed', String(f.notDone));

  const found = findCards(candidates(sheet, sprintId, f), fx.terms);
  const line = part(side, 'fs-found');
  part(line, 'fs-count', found.length === 1 ? '1 card' : `${found.length} cards`).dataset.count = String(found.length);
  if (found.length > 0) button(line, `Add all ${found.length}`, () => fx.add(found.map((c) => c.topic.id))).className = 'fs-all';
  const list = part(side, 'fs-list fsb-list');
  list.style.maxHeight = LIST_HEIGHT + 'px';
  for (const card of found) drawSprintCard(list, card, fx.colours, () => fx.add([card.topic.id]));
  return { side, list };
}
