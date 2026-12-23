// The small bar beside selected words on the desktop (design highlight-colours.md, H2; OneNote's mini toolbar): B, I, U, S,
// the highlight with its colours, bullets, numbering and clear formatting. It shows when words are selected (after the
// mouse is let go, or at once with Shift+arrows), over the words or under them when there is no room, and goes when the
// selection does. A press on it never takes the focus from the note, so the command sees the words as they were.
// What each button does is pm/format.ts and pm/selection-tools.ts; where the bar goes is barplace.ts.

import { closeHistory } from 'prosemirror-history';
import { EditorView } from 'prosemirror-view';
import { Fill, isFill } from './fill';
import { highlightGrid } from './palette';
import { SELECTION_BUTTONS, topButton, topFormatAt } from './pm/topbar';
import { barWanted, clearFormat, highlightColourAt, highlightValueAt, lastHighlight, rememberHighlight, setHighlight } from './pm/selection-tools';
import { barPosition, Rect } from './barplace';
import { sideFor } from '../ui/popup';
import type { IconFn } from '../core/platform';

const TIP_MORE = 'Highlight colours';

export class SelectionBar {
  readonly dom: HTMLElement;
  private host: HTMLElement | null = null;
  /** Px at the top of the pane that the bar at the top of the space covers: the bar never goes under it. */
  private inset = 0;
  /** The mouse button is down in the note: the selection is still being made, the bar waits. */
  private dragging = false;
  /** Tab just moved the caret (into a table cell, which selects the cell's words): not a choice of words, no bar until something else is done. */
  private afterTab = false;
  /** The selection the bar was last drawn for. */
  private shownFrom = -1;
  private shownTo = -1;
  private lit: { el: HTMLButtonElement; on: () => boolean }[] = [];
  /** Each button with the icon it draws (the top bar's), set once the map gives the icon function. */
  private icons: { el: HTMLElement; name: string }[] = [];
  private iconsDrawn = false;
  private swatch!: HTMLElement;
  private more!: HTMLButtonElement;
  private palette: HTMLElement;
  private readonly up = (): void => {
    if (!this.dragging) return;
    this.dragging = false;
    // The editor reads the new selection from the page just after the button goes up.
    this.view.dom.ownerDocument.defaultView?.setTimeout(() => this.update(), 0);
  };

  /** [enabled]: false on a phone (its format bar is above the keyboard) and wherever no host is given to place it. */
  /** [lines] false (a Node's title, which has no lists): no bullets or numbering. */
  constructor(private view: EditorView, private enabled: boolean, private avoid?: () => HTMLElement | null, lines = true) {
    const doc = view.dom.ownerDocument;
    this.dom = doc.createElement('div');
    this.dom.className = 'fn-sel-bar';
    this.dom.setAttribute('role', 'toolbar');
    this.dom.setAttribute('aria-label', 'Format selection');
    this.dom.hidden = true;
    // The map under the bar never sees a press on it; the note keeps the focus.
    this.dom.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.dom.addEventListener('mousedown', (e) => e.preventDefault());

    const button = (text: string, label: string, id: string): HTMLButtonElement => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.textContent = text;
      b.title = label;
      b.setAttribute('aria-label', label);
      b.dataset.sel = id;
      this.dom.appendChild(b);
      return b;
    };
    const command = (c: typeof clearFormat) => (): void => { c(view.state, view.dispatch, view); };
    // Every button but the colours arrow is the top bar's own (pm/topbar.ts): its tip, its command, when it lights up, and the icon drawn by setIcons.
    for (const id of SELECTION_BUTTONS) {
      if (id === 'colours') {
        this.more = button('▾', TIP_MORE, 'colours');
        this.more.setAttribute('aria-haspopup', 'true');
        this.more.setAttribute('aria-expanded', 'false');
        this.more.addEventListener('click', () => { if (this.palette.hidden) this.openPalette(); else this.closePalette(); });
        continue;
      }
      if ((id === 'bullet' || id === 'num') && !lines) continue;
      const t = topButton(id);
      const b = button(t.label.charAt(0).toUpperCase(), t.label, id);
      b.addEventListener('click', () => { command(t.run!)(); this.done(); });
      if (t.on) this.lit.push({ el: b, on: () => !!t.on!(topFormatAt(view.state)) });
      this.icons.push({ el: b, name: t.icon });
      if (id === 'highlight') {
        this.swatch = doc.createElement('span');
        this.swatch.className = 'fn-sw';
        b.appendChild(this.swatch);
      }
    }

    this.palette = doc.createElement('div');
    this.palette.className = 'fn-sel-palette';
    this.palette.hidden = true;
    this.palette.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    this.dom.appendChild(this.palette);

    view.dom.addEventListener('pointerdown', (e) => {
      this.closePalette();
      this.afterTab = false;
      if ((e as PointerEvent).button === 0) this.dragging = true;
      this.update();
    });
    // A selection made with the keyboard shows the bar at once; a mouse press that never came back up does not hold it.
    // (A bare Shift or Ctrl pressed during a drag is not the end of it.)
    view.dom.addEventListener('keydown', (e) => {
      if (/^(Shift|Control|Alt|Meta)$/.test(e.key)) return;
      this.dragging = false;
      this.afterTab = e.key === 'Tab';
    }, true); // before the editor's own key handling
    doc.addEventListener('pointerup', this.up, true);
    doc.addEventListener('pointercancel', this.up, true);
  }

  /** After a button: back to the words, the bar lit for them. */
  private done(): void {
    this.view.dispatch(closeHistory(this.view.state.tr));
    this.view.focus();
    this.update();
  }

  private openPalette(): void {
    const doc = this.dom.ownerDocument;
    const now = highlightColourAt(this.view.state);
    this.palette.replaceChildren();
    const pick = (f: Fill | null): void => {
      if (f) rememberHighlight(f);
      setHighlight(f)(this.view.state, this.view.dispatch, this.view);
      this.closePalette();
      this.done();
    };
    const grid = highlightGrid(doc, now, pick);
    this.palette.appendChild(grid);
    this.palette.hidden = false;
    this.more.setAttribute('aria-expanded', 'true');
    // Under the bar, above it when the bar has no room below.
    const room = (this.host?.clientHeight ?? 0) - this.dom.offsetTop - this.dom.offsetHeight;
    this.palette.classList.toggle('fn-above', sideFor('below', this.palette.offsetHeight + 6, { above: this.dom.offsetTop, below: room }, 'roomier') === 'above');
    const right = this.host ? this.host.clientWidth - this.dom.offsetLeft - this.more.offsetLeft - this.palette.offsetWidth - 4 : 0;
    this.palette.style.left = Math.min(this.more.offsetLeft, this.more.offsetLeft + right) + 'px';
  }

  /** Closes the colours; true if they were open. */
  closePalette(): boolean {
    const was = !this.palette.hidden;
    this.palette.hidden = true;
    this.more.setAttribute('aria-expanded', 'false');
    return was;
  }

  /** The pane the bar lives in (the map's), set by the map each time the note is placed. [inset]: px at its top the format bar covers. */
  place(host: HTMLElement, inset = 0, icon?: IconFn): void {
    if (icon) this.setIcons(icon);
    this.host = host;
    this.inset = inset;
    if (this.dom.parentElement !== host) host.appendChild(this.dom);
    this.update();
  }

  /** Draws the buttons' icons, the same Lucide names the top bar uses; without the function (a test) the buttons keep their first letter. Once. */
  private setIcons(icon: IconFn): void {
    if (this.iconsDrawn) return;
    this.iconsDrawn = true;
    for (const { el, name } of this.icons) {
      const sw = el.querySelector('.fn-sw');
      el.textContent = ''; // the first letter goes, whatever the icon function does to children
      icon(el, name);
      if (sw) el.appendChild(sw);
    }
  }

  /** Shows, hides and moves the bar for the selection as it is now, and lights its buttons. */
  update(): void {
    const view = this.view;
    const host = this.host;
    const want = this.enabled && host !== null && !this.dragging && !this.afterTab && !view.isDestroyed && barWanted(view.state);
    if (!want || !host) return this.hide();
    let box;
    try {
      const { from, to } = view.state.selection;
      const a = view.coordsAtPos(from, 1);
      const b = view.coordsAtPos(to, -1);
      const at = host.getBoundingClientRect();
      // The pane below the format bar is the pane as far as the placing goes.
      box = {
        left: Math.min(a.left, b.left) - at.left,
        right: Math.max(a.right, b.right) - at.left,
        top: Math.min(a.top, b.top) - at.top - this.inset,
        bottom: Math.max(a.bottom, b.bottom) - at.top - this.inset,
        oneLine: Math.abs(a.top - b.top) < 4,
      };
      if (!box.oneLine) box.left = a.left - at.left;
    } catch {
      return this.hide(); // the words are not drawn (yet)
    }
    // The words are scrolled out of the pane: no bar at the edge pointing at nothing.
    if (box.bottom < 0 || box.top > host.clientHeight - this.inset) return this.hide();
    this.dom.hidden = false;
    // The words changed (the arrow keys moved the selection): the colours were for the old ones.
    const { from, to } = view.state.selection;
    if (from !== this.shownFrom || to !== this.shownTo) this.closePalette();
    this.shownFrom = from;
    this.shownTo = to;
    for (const l of this.lit) {
      const on = l.on();
      l.el.classList.toggle('fn-on', on);
      l.el.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    const last = lastHighlight() ?? 'yellow';
    // The colour of the words; a pasted colour (not in the palette) is shown as it is.
    const now = highlightValueAt(view.state) ?? last;
    if (isFill(now)) { this.swatch.dataset.fill = now; this.swatch.style.background = ''; }
    else { delete this.swatch.dataset.fill; this.swatch.style.background = now; }
    // In the pane's own coordinates, like the box.
    let avoid: Rect | null = null;
    const other = this.avoid?.();
    if (other && other.parentElement === host && !other.hidden) avoid = { left: other.offsetLeft, right: other.offsetLeft + other.offsetWidth, top: other.offsetTop - this.inset, bottom: other.offsetTop + other.offsetHeight - this.inset };
    const p = barPosition(box, { w: this.dom.offsetWidth, h: this.dom.offsetHeight }, { w: host.clientWidth, h: host.clientHeight - this.inset }, avoid);
    this.dom.style.left = `${p.left}px`;
    this.dom.style.top = `${p.top + this.inset}px`;
  }

  private hide(): void {
    this.closePalette();
    this.dom.hidden = true;
  }

  destroy(): void {
    const doc = this.view.dom.ownerDocument;
    doc.removeEventListener('pointerup', this.up, true);
    doc.removeEventListener('pointercancel', this.up, true);
    this.dom.remove();
  }
}
