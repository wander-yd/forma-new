// The window of a saved filter of the Tasks tab (docs/design/todoist-style.md §4, TD6): a name and the chips of the search
// box. It makes a new one (the + beside Filters, or Save as filter in the search box) and edits one. Plain DOM in the
// shared dialog, the same on a computer and a phone.

import { openDialog } from '../ui/dialog';
import { type Chip, addChip, chipId, chipText, valuesOf } from '../search/chips';
import { type ChipState, KIND_TITLES, chipBar, keepBox } from '../chipbar';

export interface FilterBox {
  title: string;
  name: string;
  chips: readonly Chip[];
  /** The tags of all files, as written (the same one may come often). */
  tags(): Promise<string[]>;
  /** Save was pressed, with at least one chip; an empty name is the chips' words. */
  save(name: string, chips: Chip[]): void;
}

export function openFilterBox(doc: Document, o: FilterBox): void {
  const dialog = openDialog(doc, { className: 'forma-filterbox' });
  const el = dialog.el;
  el.appendChild(doc.createElement('h3')).textContent = o.title;
  const name = el.appendChild(doc.createElement('input'));
  name.type = 'text';
  name.value = o.name;
  name.className = 'forma-filterbox-name';
  name.setAttribute('aria-label', 'Name');
  const state: ChipState = { chips: [...o.chips], menu: null, not: false };
  let tags: string[] = [];
  const bar = el.appendChild(doc.createElement('div'));
  const values = el.appendChild(doc.createElement('div'));
  values.className = 'forma-filterbox-values';
  const foot = el.appendChild(doc.createElement('div'));
  foot.className = 'forma-filterbox-foot';
  const button = (text: string, press: () => void): HTMLButtonElement => {
    const b = foot.appendChild(doc.createElement('button'));
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', press);
    return b;
  };
  button('Cancel', () => dialog.close());
  const words = (): string => state.chips.map(chipText).join(' ');
  const save = (): void => {
    if (state.chips.length === 0) return;
    dialog.close();
    o.save(name.value.trim() || words(), state.chips);
  };
  const ok = button('Save', save);
  ok.className = 'mod-cta';
  const uses = () => [...new Map(tags.map((t) => [t.toLowerCase(), t])).entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, t]) => ({ key, name: t, count: 0 }));
  const paint = (): void => {
    name.placeholder = words() || 'Name';
    ok.disabled = state.chips.length === 0;
    values.textContent = '';
    if (state.menu === null) return;
    const offers = valuesOf(state.menu, state.menu === 'tag' ? uses() : [], state.chips, state.not);
    for (const chip of offers) {
      const b = values.appendChild(doc.createElement('button'));
      b.type = 'button';
      b.textContent = chipText(chip);
      b.dataset.chip = chipId(chip);
      keepBox(b);
      b.addEventListener('click', () => {
        state.chips = addChip(state.chips, chip);
        state.menu = null;
        state.not = false;
        paintBar();
        paint();
      });
    }
    if (offers.length === 0) values.textContent = state.menu === 'tag' && tags.length === 0 ? 'No tags yet' : `Every ${KIND_TITLES[state.menu]} is chosen`;
  };
  const paintBar = chipBar(bar, state, paint);
  name.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    save();
  });
  paint();
  // (A new one is named first; with chips already chosen only Save is left.)
  name.focus();
  void o.tags().then((found) => { tags = found; paint(); }, () => {});
}
