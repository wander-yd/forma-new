// The New Sprint window: a name, a start and an end day (this week, Monday to Sunday, to begin with) and a one-line goal.
// A Sprint is made in the master map; the window only asks, and [onSubmit] says whether it worked (src/sprint/model.ts).

import { openDialog } from '../ui/dialog';
import type { NewSprint } from './model';

export interface SprintDialogOptions {
  /** The days to start with, YYYY-MM-DD (this week). */
  start: string;
  end: string;
  /** The name that is used when the box is left empty, shown as the hint. */
  namePlaceholder: string;
  /** Makes the Sprint; returns the reason to show when it could not be made, or null when it was. */
  onSubmit: (input: NewSprint) => string | null;
}

/** Opens the window in [doc] (the page of the map it belongs to). */
export function openSprintDialog(doc: Document, opts: SprintDialogOptions): void {
  const dialog = openDialog(doc, { className: 'forma-sprint' });
  const el = dialog.el;
  const title = el.appendChild(doc.createElement('h3'));
  title.textContent = 'New Sprint';
  const field = (label: string, type: string, value: string, placeholder = ''): HTMLInputElement => {
    const row = el.appendChild(doc.createElement('label'));
    row.className = 'forma-sprint-row';
    const text = row.appendChild(doc.createElement('span'));
    text.textContent = label;
    const input = row.appendChild(doc.createElement('input'));
    input.type = type;
    input.value = value;
    input.placeholder = placeholder;
    return input;
  };
  const name = field('Name', 'text', '', opts.namePlaceholder);
  const start = field('Start', 'date', opts.start);
  const end = field('End', 'date', opts.end);
  const goal = field('Goal', 'text', '', 'One line, can stay empty');
  const message = el.appendChild(doc.createElement('div'));
  message.className = 'forma-sprint-message';
  message.setAttribute('role', 'alert');
  const buttons = el.appendChild(doc.createElement('div'));
  buttons.className = 'forma-sprint-buttons';
  const make = buttons.appendChild(doc.createElement('button'));
  make.textContent = 'Create';
  make.classList.add('mod-cta');
  const submit = (): void => {
    const error = opts.onSubmit({ name: name.value, start: start.value, end: end.value, goal: goal.value });
    if (error) message.textContent = error;
    else dialog.close();
  };
  make.addEventListener('click', submit);
  el.addEventListener('keydown', (e) => {
    // Enter that ends an IME composition (Chinese, Japanese…) is not a submit.
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && (e.target as Element | null)?.tagName === 'INPUT') { e.preventDefault(); submit(); }
  });
  doc.defaultView?.setTimeout(() => name.focus(), 0);
}
