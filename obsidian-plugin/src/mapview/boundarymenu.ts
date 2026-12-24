// The dark menu over the selected boundary on a phone (docs/design/boundary-summary.md, B2): Rename and Remove boundary,
// and Cut and Copy of a free frame with what is in it (B4). A desktop has the same on a right-click (mapview/menus.ts).
import { placeMenu, type Rect } from '../menu';
import { COPY, CUT, REMOVE_BOUNDARY, RENAME_BOUNDARY } from '../menuitems';
import type { MapHost } from './host';
import { pill } from './ui';

export class BoundaryMenu {
  private readonly bar: HTMLDivElement;
  /** The buttons that only a free frame has. */
  private readonly ofFree: HTMLButtonElement[] = [];

  /** [at]: where the selected boundary is in the view, in px; null when none is selected or its menu is in the way. [free]: is it a free frame. */
  constructor(private readonly host: MapHost, private readonly at: () => Rect | null, private readonly free: () => boolean) {
    this.bar = pill(host.contentEl, { background: '#222', color: '#fff', padding: '2px 6px', whiteSpace: 'nowrap', display: 'none' });
    this.bar.setAttribute('aria-label', 'Boundary');
    for (const i of [RENAME_BOUNDARY, CUT, COPY, REMOVE_BOUNDARY]) {
      const b = document.createElement('button');
      b.textContent = i.title;
      Object.assign(b.style, { background: 'transparent', boxShadow: 'none', color: '#fff', fontSize: '15px', height: '44px', padding: '0 9px' } as Partial<CSSStyleDeclaration>);
      b.addEventListener('click', () => { host.view.send(i.cmd); this.update(); });
      if (i === CUT || i === COPY) this.ofFree.push(b);
      this.bar.append(b);
    }
  }

  update(): void {
    const h = this.host, r = h.view.typing || h.pressing || h.view.multiMode || h.pageOpen ? null : this.at();
    this.bar.style.display = r ? 'flex' : 'none';
    if (!r) return;
    for (const b of this.ofFree) b.style.display = this.free() ? '' : 'none';
    const { left, top } = placeMenu(r, this.bar.offsetWidth, this.bar.offsetHeight, h.contentEl.clientWidth, h.contentEl.clientHeight, 56, 0, h.lastTapPoint);
    this.bar.style.left = `${left}px`;
    this.bar.style.top = `${top}px`;
  }

  destroy(): void { this.bar.remove(); }
}
