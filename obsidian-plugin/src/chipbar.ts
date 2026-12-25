// The filter chips as they stand in a box (docs/design/search-filters-research.md): the chips chosen (a press takes one
// off), a button for each field and Not. The search box (searchbox.ts) and the window of a saved filter (filterbox.ts)
// share it. Plain DOM.

import { type Chip, type ChipKind, chipId, chipText, removeChip } from './search/chips';

export const KIND_TITLES: Record<ChipKind, string> = { tag: 'Tag', priority: 'Priority', status: 'Status', time: 'Time' };

export interface ChipState {
  chips: Chip[];
  /** A field's whole list is shown (its button was pressed). */
  menu: ChipKind | null;
  /** The next chip picked from [menu] is a "not". */
  not: boolean;
}

/**
 * Stops a button from taking the focus from the box's words (a click on a desktop; on a phone the click comes with a mouse
 * press too). Only the mouse press is stopped: a cancelled touch or pointer press gives no click on some phones.
 */
export const keepBox = (b: HTMLElement): void => b.addEventListener('mousedown', (e) => e.preventDefault());

/** Draws [state] in [bar] and keeps it: [changed] after a press. Returns what draws it again. */
export function chipBar(bar: HTMLElement, state: ChipState, changed: () => void): () => void {
  const doc = bar.ownerDocument;
  bar.className = 'forma-search-filters';
  bar.setAttribute('role', 'group');
  const button = (text: string, press: () => void): HTMLButtonElement => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = text;
    keepBox(b);
    b.addEventListener('click', () => { press(); paint(); changed(); });
    return b;
  };
  const fields = (Object.keys(KIND_TITLES) as ChipKind[]).map((kind) => {
    const b = button(KIND_TITLES[kind], () => { state.menu = state.menu === kind ? null : kind; });
    b.dataset.field = kind;
    return b;
  });
  const not = button('Not', () => { state.not = !state.not; });
  not.dataset.field = 'not';
  const on = (b: HTMLElement, is: boolean): void => { b.classList.toggle('is-on', is); b.setAttribute('aria-pressed', String(is)); };
  const paint = (): void => {
    bar.textContent = '';
    for (const chip of state.chips) {
      const b = bar.appendChild(button(chipText(chip), () => { state.chips = removeChip(state.chips, chipId(chip)); }));
      b.className = 'forma-search-chip';
      b.dataset.chip = chipId(chip);
      b.title = 'Remove';
    }
    for (const b of fields) { bar.appendChild(b); on(b, state.menu === b.dataset.field); }
    bar.appendChild(not);
    on(not, state.not);
  };
  paint();
  return paint;
}
