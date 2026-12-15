// The End Sprint window (S3): what was done, then for each card that is not done where it goes (the next Sprint, Backlog, or
// stay in this Sprint as a record), an optional note, and "Start Sprint N" when none is made ahead. The window only asks;
// [onSubmit] ends the Sprint (src/sprint/end.ts) and says whether it worked.

import { Modal } from 'obsidian';
import type { App } from 'obsidian';
import type { EndInput, EndPlan, Destination } from '../sprint/end';
import { rangeText } from '../sprint/cards';
import { STATUS_TITLES } from '../board/model';

export interface EndSprintOptions {
  plan: EndPlan;
  /** Ends the Sprint; returns the reason to show when it could not be ended, or null when it was. */
  onSubmit: (input: EndInput) => string | null;
}

export class EndSprintModal extends Modal {
  constructor(app: App, private opts: EndSprintOptions) { super(app); }

  onOpen(): void {
    const { plan } = this.opts;
    const el = this.contentEl;
    el.empty?.();
    el.classList.add('forma-endsprint');
    const add = (parent: HTMLElement, tag: string, cls: string, text = ''): HTMLElement => {
      const e = parent.appendChild(document.createElement(tag));
      e.className = cls;
      e.textContent = text;
      return e;
    };
    add(el, 'h3', 'fe-title', `End ${plan.sprint.name}`);
    add(el, 'div', 'fe-sub', [rangeText(plan.sprint), plan.sprint.goal ? `Goal: ${plan.sprint.goal}` : ''].filter(Boolean).join(' · '));
    const total = plan.done.length + plan.notDone.length;
    add(el, 'div', 'fe-done', `Done: ${plan.done.length} of ${total} ✓ (they stay in ${plan.sprint.name}'s record)`);
    if (plan.done.length) add(el, 'div', 'fe-donelist', plan.done.map((c) => c.title).join(' · '));

    const choices: Record<string, Destination> = {};
    const hasNext = !!plan.next;
    let startNext = true;
    const rows: { id: string; seg: HTMLElement }[] = [];
    // "Next Sprint" needs a Sprint to go to: the one made ahead, or the one "Start" makes.
    const canNext = (): boolean => hasNext || startNext;
    const effective = (id: string): Destination => (choices[id] === 'next' && !canNext() ? 'backlog' : choices[id]);
    const paint = (): void => {
      for (const { id, seg } of rows) {
        const now = effective(id);
        seg.querySelectorAll('button').forEach((b) => {
          const choice = (b as HTMLElement).dataset.choice as Destination;
          b.setAttribute('aria-pressed', String(choice === now));
          (b as HTMLButtonElement).disabled = choice === 'next' && !canNext();
        });
      }
    };

    if (plan.notDone.length === 0) {
      add(el, 'div', 'fe-ask', 'Everything is done.');
    } else {
      add(el, 'div', 'fe-ask', `Not done: ${plan.notDone.length}. Where does each one go?`);
      const list = add(el, 'div', 'fe-list');
      for (const c of plan.notDone) {
        choices[c.topic.id] = 'next';
        const row = add(list, 'div', 'fe-row');
        row.dataset.card = c.topic.id;
        const label = add(row, 'div', 'fe-card');
        add(label, 'span', 'fe-cardtitle', c.title);
        const meta = [STATUS_TITLES[c.status], c.progress ? `${c.progress.done}/${c.progress.total}` : ''].filter(Boolean).join(' · ');
        add(label, 'span', 'fe-meta', meta);
        if (c.carried > 0) add(label, 'span', 'fe-carried', `carried ${c.carried}×`);
        const seg = add(row, 'div', 'fe-seg');
        seg.setAttribute('role', 'group');
        rows.push({ id: c.topic.id, seg });
        for (const [choice, text] of [['next', 'Next Sprint'], ['backlog', 'Backlog'], ['keep', `Keep in ${plan.sprint.name}`]] as [Destination, string][]) {
          const b = add(seg, 'button', 'fe-choice', text) as HTMLButtonElement;
          b.type = 'button';
          b.dataset.choice = choice;
          b.addEventListener('click', () => { choices[c.topic.id] = choice; paint(); });
        }
      }
    }

    add(el, 'div', 'fe-notelabel', 'Note (optional)');
    const note = add(el, 'textarea', 'fe-note') as HTMLTextAreaElement;
    note.rows = 2;
    const message = add(el, 'div', 'fe-message');
    message.setAttribute('role', 'alert');
    const footer = add(el, 'div', 'fe-footer');
    let start: HTMLInputElement | null = null;
    if (!hasNext) {
      const label = add(footer, 'label', 'fe-start');
      start = label.appendChild(document.createElement('input'));
      start.type = 'checkbox';
      start.checked = true;
      add(label, 'span', '', `Start ${plan.following.name}: ${rangeText(plan.following)}`);
      start.addEventListener('change', () => { startNext = start!.checked; paint(); });
    } else {
      add(footer, 'span', 'fe-start', `${plan.next!.name} starts now.`);
    }
    const buttons = add(footer, 'div', 'fe-buttons');
    const cancel = add(buttons, 'button', 'fe-cancel', 'Cancel') as HTMLButtonElement;
    cancel.addEventListener('click', () => this.close());
    const end = add(buttons, 'button', 'fe-end mod-cta', 'End Sprint') as HTMLButtonElement;
    end.addEventListener('click', () => {
      const final: Record<string, Destination> = {};
      for (const { id } of rows) final[id] = effective(id);
      const error = this.opts.onSubmit({ choices: final, note: note.value, startNext: !hasNext && startNext });
      if (error) message.textContent = error;
      else this.close();
    });
    paint();
    // Focus on the note, not on End Sprint: a stray Enter must not end the Sprint.
    window.setTimeout(() => note.focus(), 0);
  }

  onClose(): void { this.contentEl.empty?.(); }
}
