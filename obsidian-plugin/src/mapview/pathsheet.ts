// The phone's list for the path bar (docs/design/path-bar.md, PB2): a sheet from the bottom of the space with rows a finger
// can hit (48 px). Tapping the last step of the path lists what is inside it and who else is at its level; a long press on ↑
// lists the levels above. A tap on the dark part outside, or Esc, closes it. Plain DOM over the space; the map hears none of it.

import type { SheetSection } from '../space/pathbar';
import { stopMapEvents } from './ui';

export class PathSheet {
  private dom: HTMLElement | null = null;
  private off: (() => void) | null = null;

  constructor(private readonly parent: HTMLElement) {}

  get isOpen(): boolean { return this.dom !== null; }

  open(sections: SheetSection[]): void {
    this.close();
    const doc = this.parent.ownerDocument;
    const back = doc.createElement('div');
    back.className = 'fn-psback';
    stopMapEvents(back);
    for (const t of ['touchstart', 'touchmove', 'wheel', 'contextmenu']) back.addEventListener(t, (e) => { e.stopPropagation(); }, { passive: true });
    const sheet = doc.createElement('div');
    sheet.className = 'fn-psheet';
    sheet.setAttribute('role', 'menu');
    for (const s of sections) {
      if (s.items.length === 0) continue;
      const head = doc.createElement('div');
      head.className = 'fn-pshead';
      head.textContent = s.title;
      sheet.appendChild(head);
      for (const item of s.items) {
        const b = doc.createElement('button');
        b.type = 'button';
        b.className = 'fn-psrow';
        b.setAttribute('role', 'menuitem');
        if (item.current) b.setAttribute('aria-current', 'true');
        const words = doc.createElement('span');
        words.className = 'fn-pwords';
        words.textContent = item.label || '…';
        b.appendChild(words);
        if (item.detail) { const d = doc.createElement('span'); d.className = 'fn-pdetail'; d.textContent = item.detail; b.appendChild(d); }
        b.addEventListener('click', (e) => { e.stopPropagation(); this.close(); s.pick(item.id); });
        sheet.appendChild(b);
      }
    }
    if (!sheet.firstChild) { const e = doc.createElement('div'); e.className = 'fn-pdetail fn-pnone'; e.textContent = 'Nothing'; sheet.appendChild(e); }
    back.appendChild(sheet);
    // A tap on the dark part closes it, if the press began there too: the click that ends the long press which opened the
    // sheet may arrive after it, over the ↑ button, and has no press of its own on the sheet.
    let armed = false;
    back.addEventListener('pointerdown', (e) => { armed = e.target === back; });
    back.addEventListener('click', (e) => { const mine = armed && e.target === back; armed = false; if (mine) this.close(); });
    this.parent.appendChild(back);
    this.dom = back;
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); } };
    doc.addEventListener('keydown', esc, true);
    this.off = () => doc.removeEventListener('keydown', esc, true);
    sheet.querySelector<HTMLElement>('[aria-current]')?.scrollIntoView?.({ block: 'nearest' });
  }

  close(): void {
    this.off?.();
    this.off = null;
    this.dom?.remove();
    this.dom = null;
  }
}
