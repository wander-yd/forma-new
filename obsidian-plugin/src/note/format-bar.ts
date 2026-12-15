// The phone's format bar (P2, docs/design/phone-notes.md section 2): one row of buttons right above the keyboard,
// swiped sideways for more. What each button does and when it lights up is pm/format.ts; this is the row itself.
// A press never takes the focus from the note, so the keyboard stays up and the command sees the caret where it was.

import { EditorView } from 'prosemirror-view';
import { FORMAT_BUTTONS, formatAt } from './pm/format';
import type { PickKind } from '../ui/pick-files';

export interface FormatBarActions {
  /** 🔗: the link box. */
  link?(): void;
  /** ▦: a table at the caret, or the table's menu when the caret is in one. */
  table?(): void;
  /** 📷 🖼 📎: the phone's camera, gallery or file picker; what is chosen goes in at the caret. Without it the three buttons are not on the bar. */
  attach?(kind: PickKind): void;
}

export class FormatBar {
  readonly dom: HTMLElement;
  private buttons: { el: HTMLButtonElement; on?: (f: ReturnType<typeof formatAt>) => boolean }[] = [];

  /** [ids]: only these buttons (the quick capture's short bar); all of them when left out. */
  constructor(private view: EditorView, actions: FormatBarActions, ids?: readonly string[]) {
    const doc = view.dom.ownerDocument;
    this.dom = doc.createElement('div');
    this.dom.className = 'fn-page-fmt';
    this.dom.setAttribute('aria-label', 'Format');
    for (const b of FORMAT_BUTTONS) {
      if (b.pick && !actions.attach) continue;
      if (ids && !ids.includes(b.id)) continue;
      const el = doc.createElement('button');
      el.type = 'button';
      el.tabIndex = -1;
      el.className = 'fn-page-btn fn-fmt';
      el.dataset.format = b.id;
      el.textContent = b.text;
      el.setAttribute('aria-label', b.label);
      // The editor keeps the focus (and the phone its keyboard): a press on a button never moves it.
      el.addEventListener('mousedown', (e) => e.preventDefault());
      el.addEventListener('click', () => {
        if (b.run) b.run(view.state, view.dispatch, view);
        else if (b.id === 'link') actions.link?.();
        else if (b.id === 'table') actions.table?.();
        else if (b.pick) actions.attach?.(b.pick);
        if (b.id !== 'link') view.focus();
        this.update();
      });
      this.dom.appendChild(el);
      this.buttons.push({ el, on: b.on });
    }
    this.update();
  }

  /** Lights the buttons for what is on at the caret. */
  update(): void {
    const f = formatAt(this.view.state);
    for (const b of this.buttons) {
      const on = !!b.on?.(f);
      b.el.classList.toggle('fn-on', on);
      b.el.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    const h = this.buttons.find((b) => b.el.dataset.format === 'heading');
    if (h) h.el.textContent = f.heading > 0 ? `H${f.heading}` : 'H';
  }
}
