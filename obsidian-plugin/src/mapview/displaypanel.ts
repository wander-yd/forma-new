// The Display panel of the top bar (docs/design/top-bar-display.md section 5, HD2): what this tab shows of the file. Hide Done
// is its first item; the filters come with HD3. It opens under the Display button (a desktop) or as a sheet from the bottom
// (a phone: rows of 48 px). The options are the tab's, never the file's. Plain DOM over the space; the map hears none of it.

import { type LookOptions, NO_LOOK, lookCount } from '../space/hide';
import { stopMapEvents } from './ui';

export interface DisplayPanelDeps {
  /** The options on now. */
  look(): LookOptions;
  /** Sets them (the map is drawn again; the panel is redrawn after). */
  set(o: LookOptions): void;
  /** How many Nodes the options hide now. */
  hidden(): number;
}

export class DisplayPanel {
  private dom: HTMLElement | null = null;
  private body: HTMLElement | null = null;
  private anchor: HTMLElement | null = null;
  private off: (() => void) | null = null;
  /** What the rows were drawn from: they are drawn again only when it changes (a hover or a press on a row is not lost). */
  private drawn = '';

  constructor(private readonly parent: HTMLElement, private readonly phone: boolean, private readonly deps: DisplayPanelDeps) {}

  get isOpen(): boolean { return this.dom !== null; }

  /** The Display button: opens the panel, or closes it when it is open. [keyboard]: it was pressed with Enter or Space. */
  toggle(anchor: HTMLElement, keyboard = false): void {
    if (this.isOpen) this.close(); else this.open(anchor, keyboard);
  }

  open(anchor: HTMLElement, keyboard = false): void {
    this.close();
    const doc = this.parent.ownerDocument;
    const panel = doc.createElement('div');
    panel.className = this.phone ? 'fn-psheet fn-dpanel-sheet' : 'fn-dpanel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Display');
    stopMapEvents(panel);
    for (const t of ['keydown', 'keyup', 'keypress', 'contextmenu', 'wheel', 'touchstart', 'touchmove']) panel.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    this.body = panel;
    this.drawn = '';
    this.fill();
    anchor.setAttribute('aria-expanded', 'true');
    this.anchor = anchor;
    if (this.phone) {
      const back = doc.createElement('div');
      back.className = 'fn-psback';
      stopMapEvents(back);
      for (const t of ['touchstart', 'touchmove', 'wheel', 'contextmenu']) back.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
      // A tap on the dark part closes it, if the press began there too.
      let armed = false;
      back.addEventListener('pointerdown', (e) => { armed = e.target === back; });
      back.addEventListener('click', (e) => { const mine = armed && e.target === back; armed = false; if (mine) this.close(); });
      back.appendChild(panel);
      this.parent.appendChild(back);
      this.dom = back;
    } else {
      this.parent.appendChild(panel);
      this.dom = panel;
      this.place();
    }
    // Esc closes it when the key is for this space (not for another pane's note being typed in).
    const esc = (e: KeyboardEvent): void => {
      const t = e.target as Node | null;
      if (e.key !== 'Escape' || (t && t !== doc.body && !this.parent.contains(t))) return;
      e.preventDefault();
      e.stopPropagation();
      this.close();
    };
    // A press outside the panel (and not on the button, which toggles) closes it, as a menu's does.
    const away = (e: Event): void => {
      const t = e.target as Node | null;
      if (t && (panel.contains(t) || anchor.contains(t))) return;
      this.close();
    };
    doc.addEventListener('keydown', esc, true);
    if (!this.phone) doc.addEventListener('pointerdown', away, true);
    this.off = () => { doc.removeEventListener('keydown', esc, true); doc.removeEventListener('pointerdown', away, true); };
    if (keyboard) panel.querySelector<HTMLElement>('.fn-drow')?.focus({ preventScroll: true });
  }

  /** The options changed (here, or by the command): the rows say so. */
  refresh(): void {
    if (!this.body) return;
    // The button is gone (the options went off and the user had turned the bar off): the panel goes with it.
    if (this.anchor && !this.anchor.isConnected || this.anchor?.offsetParent === null) { this.close(); return; }
    this.fill();
    if (!this.phone) this.place(); // the window may have changed its size
  }

  close(): void {
    // Focus inside the panel goes back to the button that opened it.
    const doc = this.parent.ownerDocument;
    const back = this.dom && this.anchor && this.dom.contains(doc.activeElement) ? this.anchor : null;
    this.off?.();
    this.off = null;
    this.anchor?.removeAttribute('aria-expanded');
    this.anchor = null;
    this.dom?.remove();
    this.dom = null;
    this.body = null;
    back?.focus({ preventScroll: true });
  }

  /** Under the button, at its right edge, inside the space. */
  private place(): void {
    const panel = this.dom, a = this.anchor;
    if (!panel || !a) return;
    const host = this.parent.getBoundingClientRect(), r = a.getBoundingClientRect();
    panel.style.top = `${Math.round(r.bottom - host.top + 2)}px`;
    panel.style.right = `${Math.max(4, Math.round(host.right - r.right))}px`;
  }

  private fill(): void {
    const panel = this.body;
    if (!panel) return;
    const doc = this.parent.ownerDocument;
    const look = this.deps.look(), n = this.deps.hidden();
    const key = JSON.stringify([look, n]);
    if (key === this.drawn && panel.firstChild) return;
    this.drawn = key;
    const head = doc.createElement('div');
    head.className = 'fn-dhead';
    const title = doc.createElement('span');
    title.className = 'fn-dtitle';
    title.textContent = 'Display';
    const scope = doc.createElement('span');
    scope.className = 'fn-dscope';
    scope.textContent = 'this tab only';
    head.append(title, scope);
    const row = doc.createElement('button');
    row.type = 'button';
    row.className = 'fn-drow';
    row.setAttribute('role', 'switch');
    row.setAttribute('aria-checked', String(look.hideDone));
    row.dataset.option = 'hide-done';
    const words = doc.createElement('span');
    words.className = 'fn-dwords';
    words.textContent = 'Hide Done';
    const detail = doc.createElement('span');
    detail.className = 'fn-ddetail';
    detail.textContent = look.hideDone ? `${n} hidden` : '';
    const sw = doc.createElement('span');
    sw.className = 'fn-dswitch' + (look.hideDone ? ' fn-on' : '');
    sw.setAttribute('aria-hidden', 'true');
    row.append(words, detail, sw);
    row.addEventListener('click', () => { this.deps.set({ ...this.deps.look(), hideDone: !this.deps.look().hideDone }); this.refresh(); });
    const reset = doc.createElement('button');
    reset.type = 'button';
    reset.className = 'fn-dreset';
    reset.textContent = 'Reset all';
    reset.dataset.option = 'reset';
    reset.disabled = lookCount(look) === 0;
    reset.addEventListener('click', () => { this.deps.set(NO_LOOK); this.refresh(); });
    panel.replaceChildren(head, row, reset);
  }
}
