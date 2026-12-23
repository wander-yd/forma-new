// The top bar over the space (docs/design/top-bar-display.md, TB1): ⌂ › the path down to what is looked at, the level row (a
// button for each thing inside the last step: a click goes in), and a Display button (a placeholder until HD2). One row, on
// a desktop and on a phone (a finger is 44 px; the phone has no level row: its last step opens the list). It floats over the
// space and never pushes it. The state is the screen's; this only draws it and reports a click.

import { DropItem, PathStep, SheetSection, collapseCount, fitCount } from '../space/pathbar';
import { ensureNoteStyles } from '../note/css';
import type { MapHost } from './host';
import { stopMapEvents } from './ui';
import { MORE_HEAD } from '../menuitems';

/** The width kept for the "…" of a folded path (px). */
const DOTS_WIDTH = 48; // the button and the › after it
/** The width kept for the "+N" at the end of the level row (px), and the gap between its buttons. */
const PLUS_WIDTH = 48;
const LEVEL_GAP = 4;

/** Remembered on this device: "off" while the bar is hidden (it still shows while a look is chosen, the way back). */
const KEY = 'forma-branch-tabs';

/** Has the user hidden the bar on this device? */
export function tabsOff(): boolean {
  try { return localStorage.getItem(KEY) === 'off'; } catch { return false; }
}

/** What the bar draws: the path and the level row (src/space/pathbar.ts). */
export interface PathBar { levels: DropItem[]; path: PathStep[] }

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
  /** The path and level row to draw, or null when there is no bar. */
  bar(): PathBar | null;
  /** Show only the branch of Node [id] (null: all). */
  go(id: string | null): void;
  /** What the › after [step] lists, and which of them the path goes through. */
  inside?(step: PathStep): DropItem[];
  /** The list a › opens (mapview/pathmenu.ts; made by the screen, since map modules do not import each other). */
  menu: PathListPort;
  /** The phone's sheet (mapview/pathsheet.ts). */
  sheet?: PathSheetPort;
  /** Who else is at the level of the path's last step (its ▾ and the phone's sheet list them). */
  beside?(): DropItem[];
  /** The Display button was pressed: opens or closes the panel under [anchor]. */
  display?(anchor: HTMLElement, keyboard: boolean): void;
  /** How many Display options are on (the number on the button; 0: none). */
  options?(): number;
  /** The bar was shown or hidden by the user. */
  changed(): void;
  /** Where the bar goes: px from the top and left of the space (below the format bar, or the round buttons). */
  place(): { top: number; left: number };
}

export class BranchTabs {
  readonly dom: HTMLElement;
  private readonly levels: HTMLElement;
  private readonly path: HTMLElement;
  private readonly display: HTMLButtonElement;
  private key = '';
  /** The number shown on the Display button. */
  private count = -1;
  private pathShape = '';
  private readonly menu: PathListPort;

  constructor(private readonly host: MapHost, private readonly deps: BranchTabsDeps) {
    const doc = host.contentEl.ownerDocument;
    ensureNoteStyles(doc);
    this.dom = doc.createElement('div');
    this.dom.className = 'fn-ftabs' + (host.platform.isPhone ? ' fn-ftabs-phone' : '');
    this.dom.setAttribute('role', 'toolbar');
    this.dom.setAttribute('aria-label', 'Levels');
    this.dom.style.display = 'none';
    stopMapEvents(this.dom);
    this.dom.addEventListener('contextmenu', (e) => e.stopPropagation());
    // A finger sliding along the path must scroll it: the map cancels every touchmove it hears (space/gestures
    // keepTouch), which stops a row from scrolling. The bar keeps its touches to itself (Obsidian's side panels do not hear them either).
    for (const t of ['touchstart', 'touchmove']) this.dom.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    this.path = doc.createElement('div');
    this.path.className = 'fn-fpath';
    this.levels = doc.createElement('div');
    this.levels.className = 'fn-flevels';
    this.display = doc.createElement('button');
    this.display.type = 'button';
    this.display.className = 'fn-fdisplay';
    this.display.textContent = host.platform.isPhone ? '☰' : 'Display';
    this.display.title = 'Display';
    this.display.setAttribute('aria-label', 'Display');
    if (deps.display) this.display.addEventListener('click', (e) => deps.display?.(this.display, e.detail === 0)); else this.display.disabled = true;
    this.dom.append(this.path, this.levels, this.display);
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
    this.paintDisplay(this.deps.options?.() ?? 0);
    const key = `${JSON.stringify(bar)}|${this.dom.clientWidth}`; // the width folds a long path
    if (key === this.key) return;
    this.key = key;
    this.build(bar);
  }

  /** The Display button says how many options are on (Todoist's way): a number, or on a phone a dot. */
  private paintDisplay(n: number): void {
    if (n === this.count) return;
    this.count = n;
    const phone = this.host.platform.isPhone;
    const b = this.display;
    b.textContent = phone ? '☰' : 'Display';
    if (n > 0) {
      const c = this.dom.ownerDocument.createElement('span');
      c.className = 'fn-fcount';
      c.textContent = phone ? '' : String(n);
      b.appendChild(c);
    }
    const label = n > 0 ? `Display, ${n} on` : 'Display';
    b.setAttribute('aria-label', label);
    b.title = label;
    b.dataset.on = String(n);
  }

  private chip(item: DropItem): HTMLButtonElement {
    const b = this.dom.ownerDocument.createElement('button');
    b.type = 'button';
    b.className = 'fn-ftab';
    b.textContent = item.label || '…';
    b.title = item.label;
    if (item.kind && item.kind !== 'node') b.dataset.kind = item.kind; // a small mark in front: a note, board or Sprint
    b.addEventListener('click', () => this.deps.go(item.id));
    return b;
  }

  private build(bar: PathBar): void {
    const doc = this.dom.ownerDocument;
    this.menu.close();
    this.deps.sheet?.close();
    const desktop = !this.host.platform.isPhone;
    const el = (tag: string, cls: string, text = ''): HTMLButtonElement => {
      const e = doc.createElement(tag) as HTMLButtonElement;
      e.className = cls;
      if (text) e.textContent = text;
      return e;
    };
    // Each step is a button that goes there, and (desktop) a › that lists what is inside it. The last one is the level you
    // are in: its ▾ lists who else is at that level (what is inside it is the level row).
    const groups = bar.path.map((p, i) => {
      const last = i === bar.path.length - 1;
      const els: HTMLElement[] = [];
      const step = el('button', 'fn-fstep' + (i === 0 ? ' fn-fhome' : ''), p.label || '…');
      step.type = 'button';
      step.title = i === 0 ? 'All' : p.label;
      if (i === 0) step.setAttribute('aria-label', 'All');
      if (!last) step.addEventListener('click', () => this.deps.go(p.id));
      if (last) {
        step.setAttribute('aria-current', 'location');
        const beside = (p.beside ?? 0) > 1 && i > 0;
        if (desktop && beside && this.deps.beside) {
          step.classList.add('fn-fpull');
          step.setAttribute('aria-haspopup', 'menu');
          step.addEventListener('click', () => this.sameMenu(step));
        } else if (!desktop && this.deps.sheet && ((p.inside ?? 0) > 0 || beside)) {
          // On a phone the last step is the way to its list: what is inside, and who else is at its level. ⌂ alone does it too.
          step.classList.add('fn-fpull');
          step.setAttribute('aria-haspopup', 'menu');
          step.addEventListener('click', () => this.pull(p));
        } else step.disabled = true;
      }
      els.push(step);
      // The › after ⌂ also lists what the level row leaves out (pictures and files), so it shows when ⌂ is the last step too.
      const hiddenAtHome = i === 0 && last && (p.inside ?? 0) > bar.levels.length;
      if ((!last || hiddenAtHome) && desktop && this.deps.inside && (p.inside ?? 0) > 0) {
        const more = el('button', 'fn-fdrop', '›');
        more.type = 'button';
        more.title = `Inside ${i === 0 ? 'All' : p.label || 'this'}`;
        more.setAttribute('aria-label', `List what is inside ${i === 0 ? 'All' : p.label || 'this'}`);
        more.setAttribute('aria-haspopup', 'menu');
        more.addEventListener('click', () => this.dropdown(more, p));
        els.push(more);
      } else if (!last) els.push(el('span', 'fn-fsep', '›'));
      return els;
    });
    const was = this.path.scrollLeft;
    this.path.replaceChildren(...groups.flat());
    this.path.style.display = groups.length ? 'flex' : 'none';
    if (desktop && groups.length > 2) this.fold(bar.path, groups);
    // A phone's path scrolls sideways; its last step is always in sight (⌂ stays at the left: it is sticky).
    // Only when the path or the width changed: the level row changing alone must not undo a finger's own scroll.
    const shape = `${bar.path.map((p) => `${p.kind}:${p.id}:${p.label}`).join('|')}|${this.path.clientWidth}`;
    if (!desktop) { this.path.scrollLeft = shape === this.pathShape ? was : this.path.scrollWidth; this.pathShape = shape; }
    // The level row (desktop only; the phone's last step opens the same list).
    const chips = bar.levels.map((x) => this.chip(x));
    this.levels.replaceChildren(...chips);
    this.levels.style.display = desktop && chips.length ? 'flex' : 'none';
    if (desktop) this.fitLevels(bar.levels, chips);
  }

  /** More buttons than the row has room for: the ones that do not fit go into one "+N" that lists them. */
  private fitLevels(items: DropItem[], chips: HTMLButtonElement[]): void {
    const room = this.levels.clientWidth;
    if (room <= 0 || chips.length === 0) return;
    const fit = fitCount(chips.map((c) => c.offsetWidth), LEVEL_GAP, room, PLUS_WIDTH);
    if (fit >= chips.length) return;
    for (let i = fit; i < chips.length; i++) chips[i].remove();
    const hidden = items.slice(fit);
    const more = this.dom.ownerDocument.createElement('button');
    more.type = 'button';
    more.className = 'fn-ftab fn-fplus';
    more.textContent = `+${hidden.length}`;
    more.title = MORE_HEAD.title;
    more.setAttribute('aria-haspopup', 'menu');
    more.addEventListener('click', () => {
      if (this.menu.isOpen) { this.menu.close(); return; }
      this.menu.open(more, hidden, (id) => this.deps.go(id));
    });
    this.levels.appendChild(more);
  }

  /** A path wider than the bar: the steps after the first fold into one "…" (Finder's way); it lists them, and goes to one. */
  private fold(path: PathStep[], groups: HTMLElement[][]): void {
    const doc = this.dom.ownerDocument;
    const room = this.path.clientWidth;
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
      if (p) this.deps.go(p.id);
    });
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

  /** The ▾ of the last step: who else is at its level; a choice goes there. */
  private sameMenu(anchor: HTMLElement): void {
    if (this.menu.isOpen) { this.menu.close(); return; }
    this.menu.open(anchor, this.deps.beside?.() ?? [], (id) => this.deps.go(id));
  }

  /** The list after [step]: what is inside that level; a choice shows it alone. */
  private dropdown(anchor: HTMLElement, step: PathStep): void {
    if (this.menu.isOpen) { this.menu.close(); return; }
    this.menu.open(anchor, this.deps.inside?.(step) ?? [], (id) => this.deps.go(id));
  }

  /** The command "Show / hide top bar". */
  toggle(): void {
    try { localStorage.setItem(KEY, tabsOff() ? 'on' : 'off'); } catch { /* no storage: it lasts until the view closes */ }
    this.deps.changed();
  }

  destroy(): void { this.menu.close(); this.deps.sheet?.close(); this.dom.remove(); }
}
