// The main-branch tabs at the top of the space (docs/design/outline-view.md, O1): All, then each branch under the central
// Node, like OneNote's section tabs; a tab shows that branch only. While one Node's branch is shown, its path follows
// (Life › Work › Project A): each step goes there, the first back to all. It floats over the space and never pushes it.
// Desktop and phone (a finger is 44 px). The state is the screen's; this only draws it and reports a click.

import type { FocusBar } from '../space/focus';
import { ensureNoteStyles } from '../note/css';
import type { MapHost } from './host';
import { stopMapEvents } from './ui';

/** Remembered on this device: "off" while the tabs are hidden (they still show while one branch is shown, the way back). */
const KEY = 'forma-branch-tabs';

/** Has the user hidden the tabs on this device? */
export function tabsOff(): boolean {
  try { return localStorage.getItem(KEY) === 'off'; } catch { return false; }
}

export interface BranchTabsDeps {
  /** The tabs and path to draw, or null when there is nothing to choose (no bar). */
  bar(): FocusBar | null;
  /** Show only the branch of Node [id] (null: all). */
  go(id: string | null): void;
  /** Opens file [i] of the files above this one through doors (FocusBar.above; 0: the top one). */
  up?(i: number): void;
  /** The tabs were shown or hidden by the user. */
  changed(): void;
  /** Where the bar goes: px from the top and left of the space (below the format bar, or the round buttons). */
  place(): { top: number; left: number };
}

export class BranchTabs {
  readonly dom: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly path: HTMLElement;
  private key = '';

  constructor(private readonly host: MapHost, private readonly deps: BranchTabsDeps) {
    const doc = host.contentEl.ownerDocument;
    ensureNoteStyles(doc);
    this.dom = doc.createElement('div');
    this.dom.className = 'fn-ftabs' + (host.platform.isPhone ? ' fn-ftabs-phone' : '');
    this.dom.setAttribute('role', 'toolbar');
    this.dom.setAttribute('aria-label', 'Branches');
    this.dom.style.display = 'none';
    stopMapEvents(this.dom);
    this.dom.addEventListener('contextmenu', (e) => e.stopPropagation());
    // A finger sliding along the tab row or the path must scroll it: the map cancels every touchmove it hears (space/gestures
    // keepTouch), which stops a row from scrolling. The bar keeps its touches to itself (Obsidian's side panels do not hear them either).
    for (const t of ['touchstart', 'touchmove']) this.dom.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    this.tabs = doc.createElement('div');
    this.tabs.className = 'fn-ftabs-row';
    this.path = doc.createElement('div');
    this.path.className = 'fn-fpath';
    this.dom.append(this.tabs, this.path);
    host.contentEl.appendChild(this.dom);
  }

  /** Is the bar there now? */
  get shown(): boolean { return this.dom.style.display !== 'none'; }

  /** How many px down the space the bar's lower edge is; 0 when it is not there. */
  get bottom(): number {
    if (!this.shown) return 0;
    return this.dom.offsetTop + this.dom.offsetHeight;
  }

  /** Draws the bar for the state now (it is called after every redraw and move: it only builds again when something changed). */
  update(): void {
    const bar = this.host.view.doc ? this.deps.bar() : null;
    if (!bar) { this.dom.style.display = 'none'; this.key = ''; return; }
    const at = this.deps.place();
    this.dom.style.display = 'flex';
    this.dom.style.top = `${at.top}px`;
    this.dom.style.left = `${at.left}px`;
    const key = JSON.stringify(bar);
    if (key === this.key) return;
    this.key = key;
    this.build(bar);
  }

  private chip(label: string, active: boolean, go: string | null): HTMLButtonElement {
    const b = this.dom.ownerDocument.createElement('button');
    b.type = 'button';
    b.className = 'fn-ftab' + (active ? ' fn-on' : '');
    b.textContent = label;
    b.title = label;
    if (active) b.setAttribute('aria-current', 'true');
    b.addEventListener('click', () => this.deps.go(go));
    return b;
  }

  private build(bar: FocusBar): void {
    const doc = this.dom.ownerDocument;
    this.tabs.replaceChildren(...bar.tabs.map((t) => this.chip(t.id === null ? 'All' : t.label || '…', t.active, t.id)));
    this.tabs.style.display = bar.tabs.length ? '' : 'none';
    const steps: HTMLElement[] = [];
    // The files above this one through doors (map-levels.md, LV2): each a step up, in the same path.
    (bar.above ?? []).forEach((a, i) => {
      if (i > 0) { const sep = doc.createElement('span'); sep.className = 'fn-fsep'; sep.textContent = '›'; steps.push(sep); }
      const step = doc.createElement('button');
      step.type = 'button';
      step.className = 'fn-fstep fn-fup';
      step.textContent = a.label || '…';
      step.title = a.label;
      step.addEventListener('click', () => this.deps.up?.(i));
      steps.push(step);
    });
    const lead = steps.length;
    bar.path.forEach((p, i) => {
      if (i > 0 || lead > 0) { const sep = doc.createElement('span'); sep.className = 'fn-fsep'; sep.textContent = '›'; steps.push(sep); }
      const last = i === bar.path.length - 1;
      const step = this.chip(p.label || '…', false, p.id);
      step.className = 'fn-fstep';
      if (last) { step.disabled = true; step.setAttribute('aria-current', 'location'); }
      steps.push(step);
    });
    this.path.replaceChildren(...steps);
    this.path.style.display = steps.length ? 'flex' : 'none';
    // The chosen tab is in sight (only the row scrolls: scrollIntoView could move the space's own box).
    const on = this.tabs.querySelector<HTMLElement>('.fn-on');
    if (on) {
      const row = this.tabs.getBoundingClientRect(), r = on.getBoundingClientRect();
      if (r.left < row.left) this.tabs.scrollLeft -= row.left - r.left + 8;
      else if (r.right > row.right) this.tabs.scrollLeft += r.right - row.right + 8;
    }
  }

  /** The command "Show / hide branch tabs". */
  toggle(): void {
    try { localStorage.setItem(KEY, tabsOff() ? 'on' : 'off'); } catch { /* no storage: it lasts until the view closes */ }
    this.deps.changed();
  }

  destroy(): void { this.dom.remove(); }
}
