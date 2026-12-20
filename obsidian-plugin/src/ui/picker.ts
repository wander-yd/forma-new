// A search box in a dialog, with no Obsidian in it: type to narrow a list, arrow keys and Enter (or a tap) to pick one.
// Opens the keyboard on a phone (the input gets focus). What the list holds and in which order is the caller's:
// [suggest] returns the rows for the text typed so far.

import { openDialog } from './dialog';

export interface PickerOptions<T> {
  placeholder: string;
  /** An extra class name for the box (its own look). */
  className?: string;
  /** The rows for [query] (called with '' first). A promise: the list shows them when they come, the newest ask wins. */
  suggest(query: string): T[] | Promise<T[]>;
  /** Controls between the search box and the list; [refresh] asks for the rows again (a switch changed what [suggest] gives); [input] is the box. */
  extras?(el: HTMLElement, refresh: () => void, input: HTMLInputElement): void;
  /** Fills the row element for [item]. */
  render(item: T, el: HTMLElement): void;
  onPick(item: T): void;
  /** The box stays open after a pick (a list of things to tick): the text is cleared and the rows are asked for again. A function says it per row. */
  stays?: boolean | ((item: T) => boolean);
  /** What the box holds after a pick that stays (its words are cleared when this is left out); runs after [onPick]. */
  afterPick?(item: T, text: string): string;
  /** What to say when something was typed and no row fits (nothing is said when this is left out). */
  empty?: string;
  /** True when something besides the typed text asks for rows (a chosen filter), so [empty] is said for an empty box too. */
  active?(): boolean;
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
  if (opts.extras) {
    const extra = dialog.el.appendChild(doc.createElement('div'));
    extra.className = 'forma-picker-extras';
    opts.extras(extra, () => fill(), input);
  }
  const list = dialog.el.appendChild(doc.createElement('div'));
  list.className = 'forma-picker-list';
  list.setAttribute('role', 'listbox');
  let rows: T[] = [];
  let at = 0;
  const paint = (scroll = true): void => {
    list.querySelectorAll('.forma-picker-row').forEach((r, i) => {
      r.classList.toggle('is-selected', i === at);
      r.setAttribute('aria-selected', String(i === at));
    });
    // A list just filled starts at the top with the first row selected: nothing to scroll to, and asking makes the page lay out again (Q7).
    if (scroll) (list.children[at] as HTMLElement | undefined)?.scrollIntoView?.({ block: 'nearest' });
  };
  const show = (found: T[]): void => {
    rows = found;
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
    if (rows.length === 0 && opts.empty && (input.value.trim() !== '' || opts.active?.())) {
      const none = list.appendChild(doc.createElement('div'));
      none.className = 'forma-picker-empty';
      none.textContent = opts.empty;
    }
    paint(false);
  };
  let asked = 0;
  const fill = (): void => {
    const mine = ++asked;
    const found = opts.suggest(input.value);
    if (Array.isArray(found)) { list.classList.remove('is-busy'); show(found); return; }
    list.classList.add('is-busy'); // the rows of the last ask stay, dimmed, until these come
    void found.then((r) => { if (mine === asked) { list.classList.remove('is-busy'); show(r); } }, () => { if (mine === asked) { list.classList.remove('is-busy'); show([]); } });
  };
  const pick = (i: number): void => {
    const item = rows[i];
    if (item === undefined || list.classList.contains('is-busy')) return; // rows still on show are for an older ask
    if (typeof opts.stays === 'function' ? opts.stays(item) : opts.stays) {
      opts.onPick(item);
      input.value = opts.afterPick ? opts.afterPick(item, input.value) : '';
      fill();
      input.focus();
      return;
    }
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
