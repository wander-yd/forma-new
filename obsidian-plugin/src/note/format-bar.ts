// The phone's format bar (P2, docs/design/phone-notes.md section 2): one row of buttons right above the keyboard,
// swiped sideways for more. What each button does and when it lights up is pm/format.ts; this is the row itself.
// A press never takes the focus from the note, so the keyboard stays up and the command sees the caret where it was.

import { EditorView } from 'prosemirror-view';
import { FORMAT_BUTTONS, formatAt } from './pm/format';
import { calcNote } from './pm/formulas';
import { FILLS, Fill, fillLabel } from './fill';
import { highlightColourAt, highlightValueAt, lastHighlight, rememberHighlight, setHighlight } from './pm/selection-tools';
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
  /** The colours (▾): a row above the bar, made when first opened. */
  private row: HTMLElement | null = null;
  private swatch: HTMLElement | null = null;
  /** "3 counted, 1 skipped", over the bar while the caret is in a formula's cell (made when first needed). */
  private calc: HTMLElement | null = null;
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
        else if (b.id === 'colours') this.toggleColours();
        else if (b.id === 'link') actions.link?.();
        else if (b.id === 'table') actions.table?.();
        else if (b.pick) actions.attach?.(b.pick);
        if (b.id !== 'link') view.focus();
        this.update();
      });
      if (b.id === 'highlight') {
        // The colour 🖍 uses now, as a dot on the button.
        this.swatch = doc.createElement('span');
        this.swatch.className = 'fn-sw';
        el.appendChild(this.swatch);
      }
      if (b.id === 'colours') el.setAttribute('aria-expanded', 'false');
      this.dom.appendChild(el);
      this.buttons.push({ el, on: b.on });
    }
    this.update();
  }

  /** ▾: opens the colour row above the bar, or closes it. */
  private toggleColours(): void {
    if (this.row && !this.row.hidden) return this.closeColours();
    const doc = this.view.dom.ownerDocument;
    if (!this.row) {
      this.row = doc.createElement('div');
      this.row.className = 'fn-hl-row';
      this.row.setAttribute('role', 'group');
      this.row.setAttribute('aria-label', 'Highlight colours');
      const pick = (f: Fill | null): void => {
        if (f) rememberHighlight(f);
        setHighlight(f)(this.view.state, this.view.dispatch, this.view);
        this.closeColours();
        this.view.focus();
        this.update();
      };
      for (const f of FILLS) {
        const b = doc.createElement('button');
        b.type = 'button';
        b.tabIndex = -1;
        b.className = 'fn-hl-sw fn-sw';
        b.dataset.fill = f;
        b.setAttribute('aria-label', fillLabel(f));
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => pick(f));
        this.row.appendChild(b);
      }
      const none = doc.createElement('button');
      none.type = 'button';
      none.tabIndex = -1;
      none.className = 'fn-hl-none';
      none.textContent = 'No colour';
      none.addEventListener('mousedown', (e) => e.preventDefault());
      none.addEventListener('click', () => pick(null));
      this.row.appendChild(none);
    }
    for (const b of this.row.querySelectorAll<HTMLElement>('.fn-hl-sw')) b.classList.toggle('fn-on', b.dataset.fill === highlightColourAt(this.view.state));
    this.dom.before(this.row);
    this.row.hidden = false;
    this.setExpanded(true);
  }

  closeColours(): void {
    if (this.row) this.row.hidden = true;
    this.setExpanded(false);
  }

  private setExpanded(on: boolean): void {
    this.dom.querySelector('[data-format="colours"]')?.setAttribute('aria-expanded', on ? 'true' : 'false');
  }

  /** Takes the colour row away with the bar (the row sits beside the bar, not in it). */
  destroy(): void {
    this.calc?.remove();
    this.calc = null;
    this.row?.remove();
    this.row = null;
    this.dom.remove();
  }

  /** Lights the buttons for what is on at the caret. */
  update(): void {
    const f = formatAt(this.view.state);
    for (const b of this.buttons) {
      const on = !!b.on?.(f);
      b.el.classList.toggle('fn-on', on);
      b.el.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (this.swatch) {
      const now = highlightValueAt(this.view.state) ?? lastHighlight() ?? 'yellow';
      if (FILLS.includes(now as Fill)) { this.swatch.dataset.fill = now; this.swatch.style.background = ''; }
      else { delete this.swatch.dataset.fill; this.swatch.style.background = now; }
    }
    if (this.row && !this.row.hidden) {
      const now = highlightColourAt(this.view.state);
      for (const b of this.row.querySelectorAll<HTMLElement>('.fn-hl-sw')) b.classList.toggle('fn-on', b.dataset.fill === now);
    }
    const h = this.buttons.find((b) => b.el.dataset.format === 'heading');
    if (h) h.el.textContent = f.heading > 0 ? `H${f.heading}` : 'H';
    this.showCalc();
  }

  /** How many cells the caret's formula counted and skipped (pm/formulas.ts), over the bar, taking no room of its own. */
  private showCalc(): void {
    const note = this.dom.parentElement ? calcNote(this.view.state) : null;
    if (note === null) { this.calc?.remove(); return; }
    if (!this.calc) {
      this.calc = this.view.dom.ownerDocument.createElement('div');
      this.calc.className = 'fn-page-calc';
      this.calc.setAttribute('role', 'status');
      this.calc.appendChild(this.view.dom.ownerDocument.createElement('span'));
    }
    this.calc.firstElementChild!.textContent = note;
    if (!this.calc.isConnected) this.dom.before(this.calc);
  }
}
