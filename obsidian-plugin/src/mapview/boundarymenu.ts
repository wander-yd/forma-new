// The dark menu over the selected boundary on a phone (docs/design/boundary-summary.md, B2): Rename and Remove boundary,
// Cut and Copy of a free frame with what is in it (B4), and its ⋮ (fold, colour, fit: B5). A desktop has the same on a
// right-click (mapview/menus.ts).
import { placeMenu, type Rect } from '../menu';
import { COPY, CUT, REMOVE_BOUNDARY, RENAME_BOUNDARY } from '../menuitems';
import type { Command } from '../viewhost';
import type { MapHost } from './host';
import { pill } from './ui';

export class BoundaryMenu {
  private readonly bar: HTMLDivElement;
  /** The buttons that only a free frame has. */
  private readonly ofFree: HTMLButtonElement[] = [];

  private readonly more: HTMLButtonElement;

  /** [at]: where the selected boundary is in the view, in px; null when none is selected or its menu is in the way. [free]: is it a free frame; [connects]: can a connector start from it (a frame of a damaged file has no name of its own): what is under ⋮ otherwise. */
  constructor(private readonly host: MapHost, private readonly at: () => Rect | null, private readonly free: () => boolean, private readonly connects: () => boolean) {
    // (Five buttons with the ⋮ are wider than a narrow phone: they go on a second row there.)
    this.bar = pill(host.contentEl, { background: '#222', color: '#fff', padding: '2px 6px', whiteSpace: 'nowrap', display: 'none', flexWrap: 'wrap', justifyContent: 'center', width: 'max-content', maxWidth: 'calc(100% - 16px)', borderRadius: '24px' });
    this.bar.setAttribute('aria-label', 'Boundary');
    const button = (label: string, send: (e: MouseEvent) => Command): HTMLButtonElement => {
      const b = document.createElement('button');
      b.textContent = label;
      Object.assign(b.style, { background: 'transparent', boxShadow: 'none', color: '#fff', fontSize: '15px', height: '44px', padding: '0 9px' } as Partial<CSSStyleDeclaration>);
      b.addEventListener('click', (e) => { host.view.send(send(e)); this.update(); });
      this.bar.append(b);
      return b;
    };
    for (const i of [RENAME_BOUNDARY, CUT, COPY, REMOVE_BOUNDARY]) {
      const b = button(i.title, () => i.cmd);
      if (i === CUT || i === COPY) this.ofFree.push(b);
    }
    this.more = button('⋮', (event) => ({ do: 'more', event }));
  }

  update(): void {
    const h = this.host, r = h.view.typing || h.pressing || h.view.multiMode || h.pageOpen || h.connecting ? null : this.at();
    this.bar.style.display = r ? 'flex' : 'none';
    if (!r) return;
    for (const b of this.ofFree) b.style.display = this.free() ? '' : 'none';
    this.more.style.display = this.free() || this.connects() ? '' : 'none';
    const { left, top } = placeMenu(r, this.bar.offsetWidth, this.bar.offsetHeight, h.contentEl.clientWidth, h.contentEl.clientHeight, 56, 0, h.lastTapPoint);
    this.bar.style.left = `${left}px`;
    this.bar.style.top = `${top}px`;
  }

  destroy(): void { this.bar.remove(); }
}
