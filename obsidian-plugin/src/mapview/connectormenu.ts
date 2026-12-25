// What a connector (a line between two things) shows over the map besides itself (docs/design/connectors.md, C3): a
// phone's dark menu at the selected one, and the strip at the top while Connect to… waits for a press.
import { placeMenu } from '../menu';
import { ARROW_HEAD, COLOUR_HEAD, CONNECTOR_TEXT, REMOVE_CONNECTOR } from '../menuitems';
import type { Command } from '../viewhost';
import type { MapHost, Point } from './host';
import { pill } from './ui';

const DARK: Partial<CSSStyleDeclaration> = { background: '#222', color: '#fff', whiteSpace: 'nowrap', display: 'none' };

function button(bar: HTMLElement, label: string, run: (e: MouseEvent) => void): HTMLButtonElement {
  const b = bar.ownerDocument.createElement('button');
  b.textContent = label;
  Object.assign(b.style, { background: 'transparent', boxShadow: 'none', color: '#fff', fontSize: '15px', height: '44px', padding: '0 12px' } as Partial<CSSStyleDeclaration>);
  b.addEventListener('click', run);
  bar.append(b);
  return b;
}

/** A phone's menu of the selected line: Text, Arrow, Colour, Remove and ⋮. A desktop has the same on a right-click (mapview/menus.ts). */
export class ConnectorMenu {
  private readonly bar: HTMLDivElement;
  /** Those for one line only, not for several drawn as one. */
  private readonly single: HTMLButtonElement[];

  /** [at]: where the line was touched, in the view; null when none is selected or in sight. [count]: so many lines it stands for. */
  constructor(private readonly host: MapHost, private readonly at: () => Point | null, private readonly count: () => number) {
    this.bar = pill(host.contentEl, { ...DARK, padding: '2px 6px' });
    this.bar.setAttribute('aria-label', 'Connector');
    const send = (cmd: Command): void => { host.view.send(cmd); this.update(); };
    const menu = (of: 'arrows' | 'colours') => (event: MouseEvent): void => send({ do: 'connector-menu', of, event });
    this.single = [
      button(this.bar, CONNECTOR_TEXT.title, () => send(CONNECTOR_TEXT.cmd!)),
      button(this.bar, ARROW_HEAD.title, menu('arrows')),
      button(this.bar, COLOUR_HEAD.title, menu('colours')),
      button(this.bar, 'Remove', () => send(REMOVE_CONNECTOR.cmd!)),
    ];
    button(this.bar, '⋮', (event) => send({ do: 'more', event }));
  }

  update(): void {
    const h = this.host, p = h.view.typing || h.pressing || h.pageOpen ? null : this.at();
    this.bar.style.display = p ? 'flex' : 'none';
    if (!p) return;
    for (const b of this.single) b.style.display = this.count() > 1 ? 'none' : '';
    const { left, top } = placeMenu({ x: p.x, y: p.y - 14, w: 0, h: 28 }, this.bar.offsetWidth, this.bar.offsetHeight, h.contentEl.clientWidth, h.contentEl.clientHeight, 56);
    this.bar.style.left = `${left}px`;
    this.bar.style.top = `${top}px`;
  }

  destroy(): void { this.bar.remove(); }
}

/** "Tap what to connect to" and Cancel, at the top of the space while Connect to… waits. */
export class ConnectStrip {
  private readonly bar: HTMLDivElement;

  /** [waiting]: is it; [top]: px at the top that the bars cover. */
  constructor(host: MapHost, private readonly waiting: () => boolean, private readonly top: () => number, stop: () => void) {
    this.bar = pill(host.contentEl, { ...DARK, padding: '0 6px 0 18px', left: '50%', transform: 'translateX(-50%)' });
    this.bar.classList.add('forma-connect-strip');
    const words = this.bar.ownerDocument.createElement('span');
    words.textContent = `${host.platform.isPhone ? 'Tap' : 'Click'} what to connect to`;
    Object.assign(words.style, { fontSize: '15px' });
    this.bar.append(words);
    button(this.bar, 'Cancel', stop).style.fontWeight = '600';
  }

  update(): void {
    const on = this.waiting();
    this.bar.style.display = on ? 'flex' : 'none';
    if (on) this.bar.style.top = `${Math.max(56, this.top() + 10)}px`;
  }

  destroy(): void { this.bar.remove(); }
}
