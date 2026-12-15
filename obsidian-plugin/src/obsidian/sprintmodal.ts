// The New Sprint window: a name, a start and an end day (this week, Monday to Sunday, to begin with) and a one-line goal.
// A Sprint is made in the master map; the window only asks, and [onSubmit] says whether it worked (src/sprint/model.ts).

import { Modal } from 'obsidian';
import type { App } from 'obsidian';
import type { NewSprint } from '../sprint/model';

export interface SprintModalOptions {
  /** The days to start with, YYYY-MM-DD (this week). */
  start: string;
  end: string;
  /** The name that is used when the box is left empty, shown as the hint. */
  namePlaceholder: string;
  /** Makes the Sprint; returns the reason to show when it could not be made, or null when it was. */
  onSubmit: (input: NewSprint) => string | null;
}

export class SprintModal extends Modal {
  constructor(app: App, private opts: SprintModalOptions) { super(app); }

  onOpen(): void {
    const el = this.contentEl;
    el.empty?.();
    el.classList.add('forma-sprint');
    const title = el.appendChild(document.createElement('h3'));
    title.textContent = 'New Sprint';
    const field = (label: string, type: string, value: string, placeholder = ''): HTMLInputElement => {
      const row = el.appendChild(document.createElement('label'));
      row.className = 'forma-sprint-row';
      const text = row.appendChild(document.createElement('span'));
      text.textContent = label;
      const input = row.appendChild(document.createElement('input'));
      input.type = type;
      input.value = value;
      input.placeholder = placeholder;
      return input;
    };
    const name = field('Name', 'text', '', this.opts.namePlaceholder);
    const start = field('Start', 'date', this.opts.start);
    const end = field('End', 'date', this.opts.end);
    const goal = field('Goal', 'text', '', 'One line, can stay empty');
    const message = el.appendChild(document.createElement('div'));
    message.className = 'forma-sprint-message';
    message.setAttribute('role', 'alert');
    const buttons = el.appendChild(document.createElement('div'));
    buttons.className = 'forma-sprint-buttons';
    const make = buttons.appendChild(document.createElement('button'));
    make.textContent = 'Create';
    make.classList.add('mod-cta');
    const submit = (): void => {
      const error = this.opts.onSubmit({ name: name.value, start: start.value, end: end.value, goal: goal.value });
      if (error) message.textContent = error;
      else this.close();
    };
    make.addEventListener('click', submit);
    el.addEventListener('keydown', (e) => {
      // Enter that ends an IME composition (Chinese, Japanese…) is not a submit.
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter' && (e.target as Node | null)?.instanceOf(HTMLInputElement)) { e.preventDefault(); submit(); }
    });
    window.setTimeout(() => name.focus(), 0);
  }

  onClose(): void { this.contentEl.empty?.(); }
}
