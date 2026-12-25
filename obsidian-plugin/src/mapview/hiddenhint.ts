// The hints at the bottom left of the space, each drawn only while it has something to say, one above the other: what Hide
// Done and the Display filters hide ("6 Done hidden · Show", docs/design/top-bar-display.md section 5; a click turns the
// options off, so everything is back), and that the space is shared (docs/design/share-link.md §9.5; a click opens the
// Share window). Plain DOM over the space; the state is the screen's, this only draws it and reports a click.

import { ensureNoteStyles } from '../note/css';
import type { MapHost } from './host';
import { stopMapEvents } from './ui';

export interface CornerHintDeps {
  /** What the hint says ("6 Done hidden"), or '' while there is nothing to say. */
  text(): string;
  /** What a click does, in words, and a short word for it behind the text. */
  tip: string;
  word?: string;
  /** The hint was clicked. */
  press(): void;
}

/** The place the hints of one space stand in. */
export function hintCorner(host: MapHost): HTMLElement {
  const doc = host.contentEl.ownerDocument, corner = host.contentEl.appendChild(doc.createElement('div'));
  ensureNoteStyles(doc);
  corner.className = 'fn-corner';
  corner.style.bottom = `calc(${host.liftBottom} + 16px)`;
  return corner;
}

export class CornerHint {
  readonly dom: HTMLButtonElement;
  private said = '';

  constructor(corner: HTMLElement, private readonly deps: CornerHintDeps) {
    this.dom = corner.ownerDocument.createElement('button');
    this.dom.type = 'button';
    this.dom.className = 'fn-hidhint';
    this.dom.style.display = 'none';
    stopMapEvents(this.dom);
    for (const t of ['touchstart', 'touchmove', 'contextmenu']) this.dom.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    this.dom.addEventListener('click', () => this.deps.press());
    corner.appendChild(this.dom);
  }

  /** Is it there now? */
  get shown(): boolean { return this.dom.style.display !== 'none'; }

  /** Shows or hides it for the state now (called after every draw). */
  update(): void {
    const text = this.deps.text();
    if (text === this.said) return;
    this.said = text;
    this.dom.style.display = text ? 'flex' : 'none';
    this.dom.textContent = text && this.deps.word ? `${text} · ${this.deps.word}` : text;
    this.dom.title = this.deps.tip;
    this.dom.setAttribute('aria-label', text ? `${text}. ${this.deps.tip}` : '');
  }
}
