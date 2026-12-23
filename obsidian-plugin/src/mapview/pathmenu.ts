// The list a › of the path bar opens (docs/design/path-bar.md, PB1): what is inside that level, under the › it came from.
// A filter box on top when there are more than ten (VS Code's way); arrow keys, Enter and Esc work; a click outside closes
// it. Plain DOM over the space; the map hears none of its keys or presses.

import type { DropItem } from '../space/pathbar';
import { stopMapEvents } from './ui';
import { keepIn } from '../ui/popup';

/** More than this many lines and a filter box shows. */
export const FILTER_FROM = 10;

export class PathMenu {
  private dom: HTMLElement | null = null;
  private off: (() => void) | null = null;

  constructor(private readonly parent: HTMLElement) {}

  get isOpen(): boolean { return this.dom !== null; }

  /** Opens the list under [anchor]; [pick] runs with the chosen item's id. */
  open(anchor: HTMLElement, items: DropItem[], pick: (id: string) => void, hint = 'Filter'): void {
    this.close();
    const doc = this.parent.ownerDocument;
    const menu = doc.createElement('div');
    menu.className = 'fn-pmenu';
    menu.setAttribute('role', 'menu');
    stopMapEvents(menu);
    for (const t of ['keydown', 'keyup', 'keypress', 'paste', 'copy', 'cut', 'contextmenu', 'wheel', 'touchstart', 'touchmove']) menu.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    const input = items.length > FILTER_FROM ? doc.createElement('input') : null;
    if (input) { input.type = 'text'; input.placeholder = hint; input.className = 'fn-pfilter'; menu.appendChild(input); }
    const list = doc.createElement('div');
    list.className = 'fn-plist';
    menu.appendChild(list);
    let shown: DropItem[] = items;
    let at = Math.max(0, items.findIndex((x) => x.current));
    const choose = (item: DropItem | undefined): void => { if (!item) return; this.close(); pick(item.id); };
    const draw = (): void => {
      const held = !input && menu.contains(doc.activeElement); // the line that has the focus is built again
      list.replaceChildren(...shown.map((item, i) => {
        const b = doc.createElement('button');
        b.type = 'button';
        b.className = 'fn-pitem' + (i === at ? ' fn-on' : '');
        b.setAttribute('role', 'menuitem');
        if (item.current) b.setAttribute('aria-current', 'true');
        const words = doc.createElement('span');
        words.className = 'fn-pwords';
        words.textContent = item.label || '…';
        b.appendChild(words);
        if (item.detail) { const d = doc.createElement('span'); d.className = 'fn-pdetail'; d.textContent = item.detail; b.appendChild(d); }
        b.title = item.label;
        b.addEventListener('click', () => choose(item));
        return b;
      }));
      if (shown.length === 0) { const e = doc.createElement('div'); e.className = 'fn-pdetail fn-pnone'; e.textContent = 'Nothing'; list.appendChild(e); }
      const line = list.children[at] as HTMLElement | undefined;
      if (held) line?.focus?.({ preventScroll: true });
      line?.scrollIntoView?.({ block: 'nearest' });
    };
    const move = (by: number): void => { if (shown.length > 0) { at = (at + by + shown.length) % shown.length; draw(); } };
    menu.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); choose(shown[at]); }
    });
    input?.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      shown = q === '' ? items : items.filter((x) => x.label.toLowerCase().includes(q));
      at = 0;
      draw();
    });
    // Tab out of the list closes it.
    menu.addEventListener('focusout', (e) => { const to = e.relatedTarget as Node | null; if (to && !menu.contains(to) && !anchor.contains(to)) this.close(); });
    draw();
    this.parent.appendChild(menu);
    this.dom = menu;
    // Under the › it came from, kept inside the space.
    const base = this.parent.getBoundingClientRect(), a = anchor.getBoundingClientRect();
    menu.style.top = `${Math.round(a.bottom - base.top)}px`;
    menu.style.left = `${keepIn(Math.round(a.left - base.left), menu.offsetWidth, Math.round(base.width), 0, 4)}px`;
    // A press outside closes it (the press itself still does what it does).
    const outside = (e: Event): void => { if (!menu.contains(e.target as Node) && !anchor.contains(e.target as Node)) this.close(); };
    // Esc closes it wherever the focus is (Tab can leave the list); the map does not hear that Esc.
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); if (anchor.isConnected) anchor.focus?.({ preventScroll: true }); } };
    doc.addEventListener('pointerdown', outside, true);
    doc.addEventListener('keydown', esc, true);
    this.off = () => { doc.removeEventListener('pointerdown', outside, true); doc.removeEventListener('keydown', esc, true); };
    (input ?? (list.children[at] as HTMLElement | undefined))?.focus?.({ preventScroll: true });
  }

  close(): void {
    this.off?.();
    this.off = null;
    this.dom?.remove();
    this.dom = null;
  }
}
