// The End Sprint window (S3): what was done, then for each card that is not done where it goes (the next Sprint, Backlog, or
// stay in this Sprint as a record), the P2 Nodes with a tick each (none ticked), an optional note, and "Start Sprint N" when none is made ahead. The window only asks;
// [onSubmit] ends the Sprint (src/sprint/end.ts) and says whether it worked.

import type { Dialogs } from '../core/platform';
import type { EndInput, EndPlan, Destination } from './end';
import { rangeText } from './cards';
import { priorityBadge } from '../cards/badges';
import { STATUS_TITLES } from '../board/model';

export interface EndSprintDialogOptions {
  plan: EndPlan;
  /** Ends the Sprint; returns the reason to show when it could not be ended, or null when it was. */
  onSubmit: (input: EndInput) => string | null;
}

/** Opens the window through [dialogs] (the page of the map it belongs to). */
export function openEndSprintDialog(dialogs: Dialogs, opts: EndSprintDialogOptions): void {
  void dialogs.open({ build: (el, close) => build(el, close, opts) });
}

function build(el: HTMLElement, close: () => void, opts: EndSprintDialogOptions): void {
  const doc = el.ownerDocument;
  el.classList.add('forma-endsprint');
  const { plan } = opts;
  const add = (parent: HTMLElement, tag: string, cls: string, text = ''): HTMLElement => {
    const e = parent.appendChild(doc.createElement(tag));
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
  // The P2 Nodes to tick: shown only while there is a Sprint for them to go to.
  const ticks: { id: string; box: HTMLInputElement }[] = [];
  let p2: HTMLElement | null = null;
  const paint = (): void => {
    if (p2) p2.hidden = !canNext();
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

  if (plan.p2.length) {
    const into = plan.next?.name ?? plan.following.name;
    p2 = add(el, 'div', 'fe-p2');
    add(p2, 'div', 'fe-ask', `P2, planned for the next Sprint: ${plan.p2.length}. Bring into ${into}?`);
    const list = add(p2, 'div', 'fe-list');
    for (const c of plan.p2) {
      const row = add(list, 'label', 'fe-row fe-p2row');
      row.dataset.p2 = c.topic.id;
      const box = row.appendChild(doc.createElement('input'));
      box.type = 'checkbox';
      ticks.push({ id: c.topic.id, box });
      const label = add(row, 'div', 'fe-card');
      add(label, 'span', 'fe-cardtitle', c.title);
      if (c.path) add(label, 'span', 'fe-meta', c.path);
      const becomes = add(row, 'span', 'fe-becomes');
      priorityBadge(becomes, 2);
      add(becomes, 'span', '', '→');
      priorityBadge(becomes, 1);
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
    start = label.appendChild(doc.createElement('input'));
    start.type = 'checkbox';
    start.checked = true;
    add(label, 'span', '', `Start ${plan.following.name}: ${rangeText(plan.following)}`);
    start.addEventListener('change', () => { startNext = start!.checked; paint(); });
  } else {
    add(footer, 'span', 'fe-start', `${plan.next!.name} starts now.`);
  }
  const buttons = add(footer, 'div', 'fe-buttons');
  const cancel = add(buttons, 'button', 'fe-cancel', 'Cancel') as HTMLButtonElement;
  cancel.addEventListener('click', () => close());
  const end = add(buttons, 'button', 'fe-end mod-cta', 'End Sprint') as HTMLButtonElement;
  end.addEventListener('click', () => {
    const final: Record<string, Destination> = {};
    for (const { id } of rows) final[id] = effective(id);
    const bring = canNext() ? ticks.filter((t) => t.box.checked).map((t) => t.id) : [];
    const error = opts.onSubmit({ choices: final, note: note.value, startNext: !hasNext && startNext, bring });
    if (error) message.textContent = error;
    else close();
  });
  paint();
  // Focus on the note, not on End Sprint: a stray Enter must not end the Sprint.
  doc.defaultView?.setTimeout(() => note.focus(), 0);
}
