// The corner hint of Hide Done and the Display filters (docs/design/top-bar-display.md section 5): at the bottom left of the
// space, "6 Done hidden · Show"; a click turns the options off, so everything is back. Drawn only while something is hidden.
// Plain DOM over the space; the state is the screen's, this only draws it and reports a click.

import { ensureNoteStyles } from '../note/css';
import type { MapHost } from './host';
import { stopMapEvents } from './ui';

export interface HiddenHintDeps {
  /** What the hint says ("6 Done hidden"), or '' while nothing is hidden. */
  text(): string;
  /** The hint was clicked: show it all again. */
  show(): void;
}

export class HiddenHint {
  readonly dom: HTMLButtonElement;
  private said = '';

  constructor(host: MapHost, private readonly deps: HiddenHintDeps) {
    const doc = host.contentEl.ownerDocument;
    ensureNoteStyles(doc);
    this.dom = doc.createElement('button');
    this.dom.type = 'button';
    this.dom.className = 'fn-hidhint';
    this.dom.style.display = 'none';
    this.dom.style.bottom = `calc(${host.liftBottom} + 16px)`;
    stopMapEvents(this.dom);
    for (const t of ['touchstart', 'touchmove', 'contextmenu']) this.dom.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    this.dom.addEventListener('click', () => this.deps.show());
    host.contentEl.appendChild(this.dom);
  }

  /** Is it there now? */
  get shown(): boolean { return this.dom.style.display !== 'none'; }

  /** Shows or hides it for the state now (called after every draw). */
  update(): void {
    const text = this.deps.text();
    if (text === this.said) return;
    this.said = text;
    this.dom.style.display = text ? 'flex' : 'none';
    this.dom.textContent = text ? `${text} · Show` : '';
    this.dom.title = 'Show them again';
    this.dom.setAttribute('aria-label', text ? `${text}. Show them again` : '');
  }

  destroy(): void { this.dom.remove(); }
}
