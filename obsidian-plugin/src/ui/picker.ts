// A search box in a dialog, with no Obsidian in it: type to narrow a list, arrow keys and Enter (or a tap) to pick one.
// Opens the keyboard on a phone (the input gets focus). What the list holds and in which order is the caller's:
// [suggest] returns the rows for the text typed so far.

import { openDialog } from './dialog';

export interface PickerOptions<T> {
  placeholder: string;
  /** An extra class name for the box (its own look). */
  className?: string;
  /** The rows for [query] (called with '' first). */
  suggest(query: string): T[];
  /** Fills the row element for [item]. */
  render(item: T, el: HTMLElement): void;
  onPick(item: T): void;
  /** What to say when something was typed and no row fits (nothing is said when this is left out). */
  empty?: string;
  /** Runs once when the box has closed, whether a row was picked or not. */
  onClose?(): void;
}

/** Opens the search box in [doc]. The dialog closes before [onPick] runs. */
export function openPicker<T>(doc: Document, opts: PickerOptions<T>): void {
  let picking = false;
  const dialog = openDialog(doc, { className: ['forma-picker', opts.className].filter(Boolean).join(' '), onClose: () => { if (!picking) opts.onClose?.(); } });
  const input = dialog.el.appendChild(doc.createElement('input'));
  input.type = 'text';
  input.className = 'forma-picker-input';
  input.placeholder = opts.placeholder;
  input.setAttribute('role', 'combobox');
  const list = dialog.el.appendChild(doc.createElement('div'));
  list.className = 'forma-picker-list';
  list.setAttribute('role', 'listbox');
  let rows: T[] = [];
  let at = 0;
  const paint = (): void => {
    list.querySelectorAll('.forma-picker-row').forEach((r, i) => {
      r.classList.toggle('is-selected', i === at);
      r.setAttribute('aria-selected', String(i === at));
    });
    (list.children[at] as HTMLElement | undefined)?.scrollIntoView?.({ block: 'nearest' });
  };
  const fill = (): void => {
    rows = opts.suggest(input.value);
    at = 0;
    list.textContent = '';
    rows.forEach((item, i) => {
      const row = list.appendChild(doc.createElement('div'));
      row.className = 'forma-picker-row';
      row.setAttribute('role', 'option');
      opts.render(item, row);
      row.addEventListener('click', () => pick(i));
      row.addEventListener('mousemove', () => { if (at !== i) { at = i; paint(); } });
    });
    if (rows.length === 0 && opts.empty && input.value.trim() !== '') {
      const none = list.appendChild(doc.createElement('div'));
      none.className = 'forma-picker-empty';
      none.textContent = opts.empty;
    }
    paint();
  };
  const pick = (i: number): void => {
    const item = rows[i];
    if (item === undefined) return;
    picking = true;
    dialog.close();
    try { opts.onPick(item); } finally { opts.onClose?.(); }
  };
  input.addEventListener('input', fill);
  input.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); at = Math.max(0, Math.min(rows.length - 1, at + 1)); paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(0, at - 1); paint(); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(at); }
  });
  fill();
  input.focus();
}
