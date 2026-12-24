// The phone's sheet for the time of a Node (docs/design/planner-levels.md §5, step A2): a sheet from the bottom of the space,
// like the path bar's (mapview/pathsheet.ts, whose look it takes), holding the picker (ui/whenpicker.ts). A tap on the dark
// part outside, or Esc, closes it. Plain DOM over the space; the map hears none of it.

import { ensureNoteStyles } from '../note/css';
import { drawWhenPicker, type WhenPickerOptions } from '../ui/whenpicker';
import { stopMapEvents } from './ui';

export class WhenSheet {
  private dom: HTMLElement | null = null;
  private off: (() => void) | null = null;

  constructor(private readonly parent: HTMLElement) {}

  open(title: string, options: WhenPickerOptions): void {
    this.close();
    const doc = this.parent.ownerDocument;
    ensureNoteStyles(doc); // (the sheet's look is there: the Daywheel tab may be open with no map beside it)
    const back = doc.createElement('div');
    back.className = 'fn-psback fn-whenback';
    stopMapEvents(back);
    for (const t of ['touchstart', 'touchmove', 'wheel', 'contextmenu']) back.addEventListener(t, (e) => { e.stopPropagation(); }, { passive: true });
    // Keys typed in the date fields stay in the sheet: the map's shortcuts must not act behind it.
    back.addEventListener('keydown', (e) => e.stopPropagation());
    const sheet = back.appendChild(doc.createElement('div'));
    sheet.className = 'fn-psheet fn-whensheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', title);
    const head = sheet.appendChild(doc.createElement('div'));
    head.className = 'fn-pshead';
    head.textContent = title;
    drawWhenPicker(sheet, { ...options, pick: (when) => { this.close(); options.pick(when); } });
    // As the path sheet: only a press that began on the dark part closes it (not the end of the press that opened it).
    let armed = false;
    back.addEventListener('pointerdown', (e) => { armed = e.target === back; });
    back.addEventListener('click', (e) => { const mine = armed && e.target === back; armed = false; if (mine) this.close(); });
    this.parent.appendChild(back);
    this.dom = back;
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); } };
    doc.addEventListener('keydown', esc, true);
    this.off = () => doc.removeEventListener('keydown', esc, true);
  }

  close(): void {
    this.off?.();
    this.off = null;
    this.dom?.remove();
    this.dom = null;
  }
}
