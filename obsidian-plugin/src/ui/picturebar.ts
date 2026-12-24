// The row of buttons over a selected picture on a desktop (design picture-tools.md): it looks like the small bar beside
// selected words (fn-sel-bar) and lies over the pane, so its size does not follow the zoom. Over the picture, under it
// when there is no room (note/barplace.ts). A press on it never takes the focus from what is typed. This file is only
// the bar: what the buttons do is the caller's (note/picture-tools.ts in a note box).

import { barPosition } from '../note/barplace';
import type { IconFn } from '../core/platform';
import { MORE_HEAD } from '../menuitems';

/** One button. [icon]: its Lucide name. */
export interface BarItem { id: string; label: string; icon: string; run(): void }

/** Where the picture is, in the pane's own px. */
export interface BarTarget { left: number; top: number; right: number; bottom: number }

export class PictureBar {
  readonly dom: HTMLElement;
  private readonly row: HTMLElement;
  private readonly more: HTMLElement;
  private moreButton: HTMLButtonElement | null = null;
  /** The ids the bar was built for: the same ones are not built again (a redraw places it at every step). */
  private built = '';
  private iconsDrawn = false;
  private items: BarItem[] = [];
  private moreItems: BarItem[] = [];

  constructor(private readonly doc: Document) {
    this.dom = doc.createElement('div');
    this.dom.className = 'fn-sel-bar fn-pic-bar';
    this.dom.setAttribute('role', 'toolbar');
    this.dom.setAttribute('aria-label', 'Picture');
    this.dom.hidden = true;
    // The map under the bar never sees a press on it; what is typed keeps the focus.
    this.dom.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.dom.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
    this.dom.addEventListener('dblclick', (e) => e.stopPropagation());
    this.dom.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); });
    this.row = doc.createElement('div');
    this.row.className = 'fn-pic-row';
    this.more = doc.createElement('div');
    this.more.className = 'fn-pic-more';
    this.more.setAttribute('role', 'menu');
    this.more.hidden = true;
    this.dom.append(this.row, this.more);
  }

  get shown(): boolean { return !this.dom.hidden; }

  /**
   * The bar with [items], and [moreItems] under its ⋯, over [target] in [host]. [inset]: px at the pane's top that
   * something covers (the format bar). Without [icon] (a test) the buttons show their words only.
   */
  show(items: BarItem[], moreItems: BarItem[], host: HTMLElement, target: BarTarget, inset: number, icon?: IconFn): void {
    this.items = items;
    this.moreItems = moreItems;
    const key = `${items.map((i) => i.id).join()}|${moreItems.map((i) => i.id).join()}`;
    if (this.dom.parentElement !== host) host.appendChild(this.dom);
    if (key !== this.built || (icon && !this.iconsDrawn)) { this.build(icon); this.built = key; }
    this.dom.hidden = false;
    const at = barPosition({ ...target, top: target.top - inset, bottom: target.bottom - inset, oneLine: true },
      { w: this.dom.offsetWidth, h: this.dom.offsetHeight }, { w: host.clientWidth, h: host.clientHeight - inset });
    this.dom.style.left = `${at.left}px`;
    this.dom.style.top = `${at.top + inset}px`;
    this.placeMore(host);
  }

  hide(): void {
    this.closeMore();
    this.dom.hidden = true;
  }

  /** Closes the ⋯ list; true if it was open. */
  closeMore(): boolean {
    const was = !this.more.hidden;
    this.more.hidden = true;
    this.moreButton?.setAttribute('aria-expanded', 'false');
    return was;
  }

  destroy(): void { this.dom.remove(); }

  private button(item: { id: string; label: string; icon: string }, icon: IconFn | undefined, words: boolean): HTMLButtonElement {
    const b = this.doc.createElement('button');
    b.type = 'button';
    b.tabIndex = -1;
    b.title = item.label;
    b.setAttribute('aria-label', item.label);
    b.dataset.pic = item.id;
    if (icon) {
      const i = this.doc.createElement('span');
      i.className = 'fn-pic-icon';
      icon(i, item.icon);
      b.appendChild(i);
    }
    if (words) b.appendChild(this.doc.createTextNode(item.label));
    else if (!icon) b.appendChild(this.doc.createTextNode('⋯'));
    return b;
  }

  private build(icon: IconFn | undefined): void {
    this.iconsDrawn = !!icon;
    this.row.replaceChildren();
    this.more.replaceChildren();
    this.more.hidden = true;
    this.moreButton = null;
    // A button asks for its item by id at the press: the items given last are the ones that act.
    const press = (list: () => BarItem[], id: string) => (): void => { this.closeMore(); list().find((i) => i.id === id)?.run(); };
    for (const item of this.items) {
      const b = this.button(item, icon, true);
      b.addEventListener('click', press(() => this.items, item.id));
      this.row.appendChild(b);
    }
    if (!this.moreItems.length) return;
    const dots = this.button({ id: 'more', label: MORE_HEAD.title, icon: MORE_HEAD.icon }, icon, false);
    dots.setAttribute('aria-haspopup', 'true');
    dots.setAttribute('aria-expanded', 'false');
    dots.addEventListener('click', () => {
      this.more.hidden = !this.more.hidden;
      dots.setAttribute('aria-expanded', String(!this.more.hidden));
      const host = this.dom.parentElement;
      if (host) this.placeMore(host);
    });
    this.moreButton = dots;
    this.row.appendChild(dots);
    for (const item of this.moreItems) {
      const b = this.button(item, icon, true);
      b.setAttribute('role', 'menuitem');
      b.addEventListener('click', press(() => this.moreItems, item.id));
      this.more.appendChild(b);
    }
  }

  /** The ⋯ list hangs under the bar's right end, above it when the pane has no room below, and stays inside the pane. */
  private placeMore(host: HTMLElement): void {
    if (this.more.hidden) return;
    const below = host.clientHeight - this.dom.offsetTop - this.dom.offsetHeight;
    this.more.classList.toggle('fn-above', below < this.more.offsetHeight + 6);
    const min = 4 - this.dom.offsetLeft, max = host.clientWidth - this.dom.offsetLeft - this.more.offsetWidth - 4;
    this.more.style.left = `${Math.max(min, Math.min(max, this.dom.offsetWidth - this.more.offsetWidth))}px`;
  }
}
