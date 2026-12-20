// The main-branch tabs at the top of the space (docs/design/outline-view.md, O1): All, then each branch under the central
// Node, like OneNote's section tabs; a tab shows that branch only. While one Node's branch is shown, its path follows
// (Life › Work › Project A): each step goes there, the first back to all. It floats over the space and never pushes it.
// Desktop and phone (a finger is 44 px). The state is the screen's; this only draws it and reports a click.

import type { BarItem } from '../space/focus';
import { DropItem, PathStep, SheetSection, collapseCount, wayUp } from '../space/pathbar';
import { HOLD_SLOP, longPress, LongPress } from '../ui/long-press';
import { ensureNoteStyles } from '../note/css';
import type { MapHost } from './host';
import { stopMapEvents } from './ui';

/** The width kept for the "…" of a folded path (px). */
const DOTS_WIDTH = 48; // the button and the › after it

/** Remembered on this device: "off" while the tabs are hidden (they still show while one branch is shown, the way back). */
const KEY = 'forma-branch-tabs';

/** Has the user hidden the tabs on this device? */
export function tabsOff(): boolean {
  try { return localStorage.getItem(KEY) === 'off'; } catch { return false; }
}

/** What the bar draws: the tabs, and the path under them (src/space/pathbar.ts). */
export interface PathBar { tabs: BarItem[]; path: PathStep[] }

/** What the phone's bar needs of its sheet (mapview/pathsheet.ts). */
export interface PathSheetPort {
  readonly isOpen: boolean;
  open(sections: SheetSection[]): void;
  close(): void;
}

/** What the bar needs of the list a › opens. */
export interface PathListPort {
  readonly isOpen: boolean;
  open(anchor: HTMLElement, items: DropItem[], pick: (id: string) => void): void;
  close(): void;
}

export interface BranchTabsDeps {
  /** The tabs and path to draw, or null when there is nothing to choose (no bar). */
  bar(): PathBar | null;
  /** Show only the branch of Node [id] (null: all). */
  go(id: string | null): void;
  /** Opens file [i] of the files above this one through doors (PathStep.file; 0: the top one). */
  up?(i: number): void;
  /** The ↑ button: one level up (docs/design/path-bar.md). */
  levelUp?(): void;
  /** What the › after [step] lists, and which of them the path goes through. */
  inside?(step: PathStep): DropItem[];
  /** The list a › opens (mapview/pathmenu.ts; made by the screen, since map modules do not import each other). */
  menu: PathListPort;
  /** The phone's sheet (mapview/pathsheet.ts). */
  sheet?: PathSheetPort;
  /** Who else is at the level of the path's last step (the phone's sheet lists them). */
  beside?(): DropItem[];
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
  private pathShape = '';
  private readonly menu: PathListPort;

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
    this.menu = deps.menu;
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
    const key = `${JSON.stringify(bar)}|${this.dom.clientWidth}`; // the width folds a long path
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

  private build(bar: PathBar): void {
    const doc = this.dom.ownerDocument;
    this.menu.close();
    this.deps.sheet?.close();
    this.tabs.replaceChildren(...bar.tabs.map((t) => this.chip(t.id === null ? 'All' : t.label || '…', t.active, t.id)));
    this.tabs.style.display = bar.tabs.length ? '' : 'none';
    const desktop = !this.host.platform.isPhone;
    const el = (tag: string, cls: string, text = ''): HTMLButtonElement => {
      const e = doc.createElement(tag) as HTMLButtonElement;
      e.className = cls;
      if (text) e.textContent = text;
      return e;
    };
    // The ↑ button leads the path (desktop; the phone's row is PB2): one level up, and from the top of a file, the file above.
    const lead: HTMLElement[] = [];
    if (bar.path.length > 0 && this.deps.levelUp) {
      const up = el('button', 'fn-fgoup', '↑');
      up.type = 'button';
      up.title = 'Up one level (Alt+↑)';
      up.setAttribute('aria-label', 'Up one level');
      if (desktop) up.addEventListener('click', () => this.deps.levelUp?.());
      else this.phoneUp(up, bar.path);
      lead.push(up);
    }
    // Each step is a button that goes there, and (desktop) a › that lists what is inside it.
    const groups = bar.path.map((p, i) => {
      const last = i === bar.path.length - 1;
      const els: HTMLElement[] = [];
      const step = p.kind === 'file' ? el('button', 'fn-fstep fn-fup', p.label || '…') : this.chip(p.label || '…', false, p.id);
      step.type = 'button';
      step.title = p.label;
      if (p.kind === 'file') step.addEventListener('click', () => this.deps.up?.(p.file ?? 0));
      else step.className = 'fn-fstep';
      if (last) {
        step.setAttribute('aria-current', 'location');
        // On a phone the last step is the way to its list: what is inside, and who else is at its level.
        if (!desktop && this.deps.sheet && ((p.inside ?? 0) > 0 || (p.beside ?? 0) > 1)) {
          step.classList.add('fn-fpull');
          step.setAttribute('aria-haspopup', 'menu');
          step.addEventListener('click', () => this.pull(p));
        } else step.disabled = true;
      }
      els.push(step);
      if (desktop && this.deps.inside && (p.inside ?? 0) > 0) {
        const more = el('button', 'fn-fdrop', '›');
        more.type = 'button';
        more.title = `Inside ${p.label || 'this'}`;
        more.setAttribute('aria-label', `List what is inside ${p.label || 'this'}`);
        more.setAttribute('aria-haspopup', 'menu');
        more.addEventListener('click', () => this.dropdown(more, p));
        els.push(more);
      } else if (!last) els.push(el('span', 'fn-fsep', '›'));
      return els;
    });
    const was = this.path.scrollLeft;
    this.path.replaceChildren(...lead, ...groups.flat());
    this.path.style.display = groups.length ? 'flex' : 'none';
    if (desktop && groups.length > 2) this.fold(bar.path, groups, lead);
    // A phone's path scrolls sideways; its last step is always in sight (↑ stays at the left: it is sticky).
    // Only when the path or the width changed: the tabs changing alone must not undo a finger's own scroll.
    const shape = `${bar.path.map((p) => `${p.kind}:${p.id}:${p.label}`).join('|')}|${this.path.clientWidth}`;
    if (!desktop) { this.path.scrollLeft = shape === this.pathShape ? was : this.path.scrollWidth; this.pathShape = shape; }
    // The chosen tab is in sight (only the row scrolls: scrollIntoView could move the space's own box).
    const on = this.tabs.querySelector<HTMLElement>('.fn-on');
    if (on) {
      const row = this.tabs.getBoundingClientRect(), r = on.getBoundingClientRect();
      if (r.left < row.left) this.tabs.scrollLeft -= row.left - r.left + 8;
      else if (r.right > row.right) this.tabs.scrollLeft += r.right - row.right + 8;
    }
  }

  /** A path wider than the bar: the steps after the first fold into one "…" (Finder's way); it lists them, and goes to one. */
  private fold(path: PathStep[], groups: HTMLElement[][], lead: HTMLElement[]): void {
    const doc = this.dom.ownerDocument;
    const room = this.path.clientWidth - lead.reduce((w, e) => w + e.offsetWidth, 0);
    const widths = groups.map((g) => g.reduce((w, e) => w + e.offsetWidth, 0) + 2);
    const hide = collapseCount(widths, room, DOTS_WIDTH);
    if (hide === 0) return;
    const more = doc.createElement('button');
    more.type = 'button';
    more.className = 'fn-fstep fn-fdots';
    more.textContent = '…';
    more.title = 'The steps in between';
    more.setAttribute('aria-haspopup', 'menu');
    more.addEventListener('click', () => this.listSteps(more, path, 1, hide));
    const sep = doc.createElement('span');
    sep.className = 'fn-fsep';
    sep.textContent = '›';
    for (let i = 1; i <= hide; i++) for (const e of groups[i]) e.remove();
    groups[0][groups[0].length - 1].after(more, sep);
  }

  /** The list of steps [from]..[to] of the path (the ones folded into "…"); a choice goes there. */
  private listSteps(anchor: HTMLElement, path: PathStep[], from: number, to: number): void {
    if (this.menu.isOpen) { this.menu.close(); return; }
    const items = path.slice(from, to + 1).map((p, i) => ({ id: String(from + i), label: p.label, detail: '' }));
    this.menu.open(anchor, items, (id) => {
      const p = path[Number(id)];
      if (!p) return;
      if (p.kind === 'file') this.deps.up?.(p.file ?? 0); else this.deps.go(p.id);
    });
  }

  /** A phone: ↑ goes one level up; a long press (300 ms, 8 px: src/ui/long-press.ts) lists the levels above, shown when the finger lifts. */
  private phoneUp(btn: HTMLButtonElement, path: PathStep[]): void {
    const win = btn.ownerDocument.defaultView;
    if (!win) return;
    const timers = { set: (fn: () => void, ms: number) => win.setTimeout(fn, ms), clear: (h: unknown) => win.clearTimeout(h as number) };
    let press: LongPress | null = null;
    let held = false;
    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      held = false;
      from = { x: e.clientX, y: e.clientY };
      press?.cancel();
      press = path.length > 1 ? longPress({ x: e.clientX, y: e.clientY }, { timers, fire: () => { held = true; btn.classList.add('fn-held'); } }) : null;
    });
    let from = { x: 0, y: 0 };
    btn.addEventListener('pointermove', (e) => {
      press?.move(e.clientX, e.clientY);
      // Held, then dragged away: not a choice any more.
      if (held && Math.hypot(e.clientX - from.x, e.clientY - from.y) > HOLD_SLOP) { held = false; btn.classList.remove('fn-held'); }
    });
    btn.addEventListener('pointercancel', () => { press?.cancel(); press = null; held = false; btn.classList.remove('fn-held'); });
    btn.addEventListener('pointerup', () => {
      press?.end();
      press = null;
      btn.classList.remove('fn-held');
      // Opened a moment after the lift, not in it: the click that ends this press goes to whatever is under the finger then, and must meet the ↑ button, not the sheet.
      if (held) win.setTimeout(() => this.deps.sheet?.open([{ title: 'Up to', items: wayUp(path), pick: (id) => this.pickStep(path, Number(id)) }]), 0);
    });
    btn.addEventListener('contextmenu', (e) => e.preventDefault()); // a long press must not open the browser's menu
    btn.addEventListener('click', () => { if (held) { held = false; return; } this.deps.levelUp?.(); });
  }

  /** A phone: the last step's sheet: what is inside it, and who else is at its level. */
  private pull(step: PathStep): void {
    const sheet = this.deps.sheet;
    if (!sheet) return;
    if (sheet.isOpen) { sheet.close(); return; }
    sheet.open([
      { title: 'Inside', items: this.deps.inside?.(step) ?? [], pick: (id) => this.deps.go(id) },
      { title: 'Same level', items: this.deps.beside?.() ?? [], pick: (id) => this.deps.go(id) },
    ]);
  }

  /** A choice from the way up: the step [i] of the path, as a tap on it does. */
  private pickStep(path: PathStep[], i: number): void {
    const p = path[i];
    if (!p) return;
    if (p.kind === 'file') this.deps.up?.(p.file ?? 0); else this.deps.go(p.id);
  }

  /** The list after [step]: what is inside that level; a choice shows it alone. */
  private dropdown(anchor: HTMLElement, step: PathStep): void {
    if (this.menu.isOpen) { this.menu.close(); return; }
    this.menu.open(anchor, this.deps.inside?.(step) ?? [], (id) => this.deps.go(id));
  }

  /** The command "Show / hide branch tabs". */
  toggle(): void {
    try { localStorage.setItem(KEY, tabsOff() ? 'on' : 'off'); } catch { /* no storage: it lasts until the view closes */ }
    this.deps.changed();
  }

  destroy(): void { this.menu.close(); this.deps.sheet?.close(); this.dom.remove(); }
}
