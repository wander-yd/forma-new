// The "Add cards" column of a Sprint box (docs/design/sprint-module.md, M2) and of the time levels (planner/levelscreen.ts):
// the cards that can be added, found with a filter bar (P1 / P2 / P3, area, not done) and, in a Sprint box, a find line, each
// with a +. A Sprint box lists them in groups by priority, each with its own Add. Plain DOM: it reads the sheet and reports
// what the person picked; the box owns the filter, the groups and what adding does.
import type { RawSheet } from '../xmind';
import { type Priority, PRIORITIES } from '../board/priority';
import { type CandidateFilter, type SprintCard, areaChoices, toggledPriority, usableFilter } from '../sprint/cards';
import { priorityBadge } from './badges';
import { button, part } from './dom';

/** The column's width and the gap between it and the columns of the box: what Add cards adds to the box's width. */
export const ADD_COLUMN = { width: 260, gap: 14 };
export const ADD_EXTRA = ADD_COLUMN.width + ADD_COLUMN.gap;
/** The most the list is as tall as before it scrolls. */
const LIST_HEIGHT = 480;

/** A group of the list as drawn: its name, how many cards it holds, and what its Add takes. */
export interface AddGroup {
  priority: Priority;
  name: string;
  cards: SprintCard[];
  add: string[];
  /** Its cards show; a folded group is one line and offers no Add (nothing is added unseen). */
  open: boolean;
  /** A click on its name folds or opens it; left out: it cannot be folded. */
  toggle?(): void;
}

export interface AddCardsEffects {
  /** The cards to list with [filter]. */
  cards(filter: CandidateFilter): SprintCard[];
  /** Draws [cards] in [list], each with a + that gives its id to [add]. */
  list(list: HTMLElement, cards: SprintCard[], add: (ids: string[]) => void): void;
  /** The cards in groups, each under its name with its own Add; left out: one plain list. */
  groups?(cards: SprintCard[]): AddGroup[];
  /** Draws the find line in [parent]; left out: there is none. */
  find?(parent: HTMLElement): void;
  /** The filter changed (the box keeps it for this session and draws again). */
  filter(next: CandidateFilter): void;
  /** Add Nodes [ids]. */
  add(ids: string[]): void;
}

/** Draws the column in [parent]; returns it, with its list. */
export function drawAddCards(parent: HTMLElement, sheet: RawSheet, filter: CandidateFilter, fx: AddCardsEffects): { side: HTMLElement; list: HTMLElement } {
  const side = part(parent, 'fsb-side');
  side.style.width = ADD_COLUMN.width + 'px';
  part(side, 'fs-sidetitle', 'Add cards');
  fx.find?.(side);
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

  const found = fx.cards(f);
  const line = part(side, 'fs-found');
  part(line, 'fs-count', found.length === 1 ? '1 card' : `${found.length} cards`).dataset.count = String(found.length);
  const list = part(side, 'fs-list fsb-list');
  list.style.maxHeight = LIST_HEIGHT + 'px';
  if (!fx.groups) fx.list(list, found, fx.add);
  else for (const g of fx.groups(found)) drawGroup(list, g, fx);
  return { side, list };
}

function drawGroup(list: HTMLElement, g: AddGroup, fx: AddCardsEffects): void {
  const head = part(list, 'fsb-group');
  head.dataset.group = String(g.priority);
  const title = g.toggle ? button(head, '', g.toggle) : part(head, '');
  title.className = 'fsb-grouptitle';
  if (g.toggle) title.setAttribute('aria-expanded', String(g.open));
  if (g.priority) priorityBadge(title, g.priority);
  part(title, 'fsb-groupname', g.name);
  part(title, 'fsb-groupcount', String(g.cards.length));
  if (g.toggle) part(title, 'fsb-grouparrow', g.open ? '▾' : '▸');
  if (!g.open) return;
  if (g.add.length > 0) {
    const all = button(head, `Add ${g.add.length}`, () => fx.add(g.add));
    all.className = 'fsb-groupadd';
    all.setAttribute('aria-label', `Add ${g.add.length} from ${g.name}`);
  }
  fx.list(list, g.cards, fx.add);
}
