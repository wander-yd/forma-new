// The row of tabs on top of the app's window (docs/design/standalone-app.md, step A2), with the button of the file list on
// the left and of the outline on the right. It draws what it is given; what the tabs are is tabs.ts.

import { setIcon } from '../icons';

export interface ShownTab { id: number; title: string; /** What resting the mouse on it says (the file's path). */ tip: string; front: boolean }

export interface TabBarHost {
  show(id: number): void;
  close(id: number): void;
  add(): void;
  menu(id: number, at: MouseEvent): void;
  toggleList(): void;
  toggleOutline(): void;
}

export class TabBar {
  private readonly doc: Document;
  private readonly strip: HTMLElement;
  private readonly listButton: HTMLElement;
  private readonly outlineButton: HTMLElement;

  constructor(bar: HTMLElement, private readonly host: TabBarHost) {
    this.doc = bar.ownerDocument;
    bar.replaceChildren();
    this.listButton = bar.appendChild(this.button('fw-tool fw-list-btn', 'files', 'File list', () => host.toggleList()));
    this.strip = bar.appendChild(this.doc.createElement('div'));
    this.strip.className = 'fw-tabs';
    this.strip.setAttribute('role', 'tablist');
    bar.appendChild(this.button('fw-tool fw-add-tab', 'plus', 'New tab (Ctrl+T)', () => host.add()));
    bar.appendChild(this.doc.createElement('div')).className = 'fw-fill';
    this.outlineButton = bar.appendChild(this.button('fw-tool fw-outline-btn', 'list-tree', 'Outline', () => host.toggleOutline()));
  }

  private button(cls: string, icon: string, label: string, run: () => void): HTMLButtonElement {
    const b = this.doc.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.title = label;
    b.setAttribute('aria-label', label);
    const i = b.appendChild(this.doc.createElement('span'));
    i.className = 'fw-row-icon';
    setIcon(i, icon);
    b.addEventListener('click', run);
    return b;
  }

  render(tabs: ShownTab[], listOpen: boolean, outlineOpen: boolean): void {
    this.listButton.setAttribute('aria-pressed', String(listOpen));
    this.outlineButton.setAttribute('aria-pressed', String(outlineOpen));
    this.strip.replaceChildren(...tabs.map((t) => {
      const tab = this.doc.createElement('div');
      tab.className = t.front ? 'fw-tab is-front' : 'fw-tab';
      tab.dataset.id = String(t.id);
      tab.title = t.tip;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(t.front));
      const name = tab.appendChild(this.doc.createElement('span'));
      name.className = 'fw-row-text';
      name.textContent = t.title;
      const x = tab.appendChild(this.button('fw-tab-x', 'x', 'Close tab (Ctrl+W)', () => {}));
      x.addEventListener('click', (e) => { e.stopPropagation(); this.host.close(t.id); });
      tab.addEventListener('mousedown', (e) => e.preventDefault()); // (the keys stay where they are; no autoscroll by the middle button)
      tab.addEventListener('click', () => this.host.show(t.id));
      tab.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); this.host.close(t.id); } });
      tab.addEventListener('contextmenu', (e) => { e.preventDefault(); this.host.menu(t.id, e); });
      return tab;
    }));
    this.strip.querySelector('.is-front')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}
