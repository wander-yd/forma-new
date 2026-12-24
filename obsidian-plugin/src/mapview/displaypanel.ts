// The Display panel of the top bar (docs/design/top-bar-display.md section 5, HD2): what this tab shows of the file. Hide Done
// is its first item; the filters come with HD3. It opens under the Display button (a desktop) or as a sheet from the bottom
// (a phone: rows of 48 px). The options are the tab's, never the file's. Plain DOM over the space; the map hears none of it.

import { type LookOptions, NO_LOOK, lookCount } from '../space/hide';
import { filtering } from '../search/match';
import { FILTER_KINDS, FILTER_TITLES, type FilterKind, PRIORITY_CHOICES, chosen, filterSummary, priorityTitle, tagChoices, togglePriority, toggleStatus, toggleTag } from '../space/lookedit';
import { STATUSES, STATUS_TITLES } from '../board/model';
import type { TagUse } from '../tags';
import { stopMapEvents } from './ui';

export interface DisplayPanelDeps {
  /** The options on now. */
  look(): LookOptions;
  /** Sets them (the map is drawn again; the panel is redrawn after). */
  set(o: LookOptions): void;
  /** How many Nodes the options hide now. */
  hidden(): number;
  /** The tags this file has (the Tag filter lists them). */
  tags(): TagUse[];
}

export class DisplayPanel {
  private dom: HTMLElement | null = null;
  private body: HTMLElement | null = null;
  private anchor: HTMLElement | null = null;
  private off: (() => void) | null = null;
  /** What the rows were drawn from: they are drawn again only when it changes (a hover or a press on a row is not lost). */
  private drawn = '';
  /** The filter whose choices are listed under its row (one at a time; shut when the panel closes). */
  private expanded: FilterKind | null = null;
  /** The filter row last pressed (focus goes back to it when the choice that had it is gone). */
  private lastHead: FilterKind | null = null;

  constructor(private readonly parent: HTMLElement, private readonly phone: boolean, private readonly deps: DisplayPanelDeps) {}

  get isOpen(): boolean { return this.dom !== null; }

  /** The Display button: opens the panel, or closes it when it is open. [keyboard]: it was pressed with Enter or Space. */
  toggle(anchor: HTMLElement, keyboard = false): void {
    if (this.isOpen) this.close(); else this.open(anchor, keyboard);
  }

  open(anchor: HTMLElement, keyboard = false): void {
    this.close();
    const doc = this.parent.ownerDocument;
    const panel = doc.createElement('div');
    panel.className = this.phone ? 'fn-psheet fn-dpanel-sheet' : 'fn-dpanel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Display');
    stopMapEvents(panel);
    for (const t of ['keydown', 'keyup', 'keypress', 'contextmenu', 'wheel', 'touchstart', 'touchmove']) panel.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    this.body = panel;
    this.drawn = '';
    this.expanded = null;
    this.fill();
    anchor.setAttribute('aria-expanded', 'true');
    this.anchor = anchor;
    if (this.phone) {
      const back = doc.createElement('div');
      back.className = 'fn-psback';
      stopMapEvents(back);
      for (const t of ['touchstart', 'touchmove', 'wheel', 'contextmenu']) back.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
      // A tap on the dark part closes it, if the press began there too.
      let armed = false;
      back.addEventListener('pointerdown', (e) => { armed = e.target === back; });
      back.addEventListener('click', (e) => { const mine = armed && e.target === back; armed = false; if (mine) this.close(); });
      back.appendChild(panel);
      this.parent.appendChild(back);
      this.dom = back;
    } else {
      this.parent.appendChild(panel);
      this.dom = panel;
      this.place();
    }
    // Esc closes it when the key is for this space (not for another pane's note being typed in).
    const esc = (e: KeyboardEvent): void => {
      const t = e.target as Node | null;
      if (e.key !== 'Escape' || (t && t !== doc.body && !this.parent.contains(t))) return;
      e.preventDefault();
      e.stopPropagation();
      this.close();
    };
    // A press outside the panel (and not on the button, which toggles) closes it, as a menu's does.
    const away = (e: Event): void => {
      const t = e.target as Node | null;
      if (t && (panel.contains(t) || anchor.contains(t))) return;
      this.close();
    };
    doc.addEventListener('keydown', esc, true);
    if (!this.phone) doc.addEventListener('pointerdown', away, true);
    this.off = () => { doc.removeEventListener('keydown', esc, true); doc.removeEventListener('pointerdown', away, true); };
    if (keyboard) panel.querySelector<HTMLElement>('.fn-drow')?.focus({ preventScroll: true });
  }

  /** The options changed (here, or by the command): the rows say so. */
  refresh(): void {
    if (!this.body) return;
    // The button is gone (the options went off and the user had turned the bar off): the panel goes with it.
    if (this.anchor && !this.anchor.isConnected || this.anchor?.offsetParent === null) { this.close(); return; }
    this.fill();
    if (!this.phone) this.place(); // the window may have changed its size
  }

  close(): void {
    // Focus inside the panel goes back to the button that opened it.
    const doc = this.parent.ownerDocument;
    const back = this.dom && this.anchor && this.dom.contains(doc.activeElement) ? this.anchor : null;
    this.off?.();
    this.off = null;
    this.anchor?.removeAttribute('aria-expanded');
    this.anchor = null;
    this.dom?.remove();
    this.dom = null;
    this.body = null;
    back?.focus({ preventScroll: true });
  }

  /** Under the button, at its right edge, inside the space. */
  private place(): void {
    const panel = this.dom, a = this.anchor;
    if (!panel || !a) return;
    const host = this.parent.getBoundingClientRect(), r = a.getBoundingClientRect();
    panel.style.top = `${Math.round(r.bottom - host.top + 2)}px`;
    panel.style.right = `${Math.max(4, Math.round(host.right - r.right))}px`;
  }

  private fill(): void {
    const panel = this.body;
    if (!panel) return;
    const doc = this.parent.ownerDocument;
    const look = this.deps.look(), n = this.deps.hidden(), tags = this.deps.tags();
    const key = JSON.stringify([look, n, tags, this.expanded]);
    if (key === this.drawn && panel.firstChild) return;
    this.drawn = key;
    // A redraw keeps what the user is on: the focused row (a keyboard) and how far the tag list is scrolled.
    const active = doc.activeElement as HTMLElement | null;
    const focused = active && panel.contains(active) ? active.dataset?.option : undefined;
    const scrolled = panel.querySelector<HTMLElement>('.fn-dlist')?.scrollTop ?? 0, panelAt = panel.scrollTop;
    const head = doc.createElement('div');
    head.className = 'fn-dhead';
    const title = doc.createElement('span');
    title.className = 'fn-dtitle';
    title.textContent = 'Display';
    const scope = doc.createElement('span');
    scope.className = 'fn-dscope';
    scope.textContent = 'this device only';
    head.append(title, scope);
    const row = doc.createElement('button');
    row.type = 'button';
    row.className = 'fn-drow';
    row.setAttribute('role', 'switch');
    row.setAttribute('aria-checked', String(look.hideDone));
    row.dataset.option = 'hide-done';
    const words = doc.createElement('span');
    words.className = 'fn-dwords';
    words.textContent = 'Hide Done';
    const detail = doc.createElement('span');
    detail.className = 'fn-ddetail';
    // With a filter on too, the corner hint has the total: a count here would not say which option hid them.
    detail.textContent = look.hideDone && !filtering(look.filter) ? `${n} hidden` : '';
    const sw = doc.createElement('span');
    sw.className = 'fn-dswitch' + (look.hideDone ? ' fn-on' : '');
    sw.setAttribute('aria-hidden', 'true');
    row.append(words, detail, sw);
    row.addEventListener('click', () => { this.deps.set({ ...this.deps.look(), hideDone: !this.deps.look().hideDone }); this.refresh(); });
    // The labels of Nodes' times (planner-levels.md §8): on unless switched off.
    const times = doc.createElement('button');
    times.type = 'button';
    times.className = 'fn-drow';
    times.setAttribute('role', 'switch');
    times.setAttribute('aria-checked', String(!look.hideTimes));
    times.dataset.option = 'times';
    const timeWords = doc.createElement('span');
    timeWords.className = 'fn-dwords';
    timeWords.textContent = 'Time labels';
    const timeSwitch = doc.createElement('span');
    timeSwitch.className = 'fn-dswitch' + (look.hideTimes ? '' : ' fn-on');
    timeSwitch.setAttribute('aria-hidden', 'true');
    times.append(timeWords, timeSwitch);
    times.addEventListener('click', () => {
      const { hideTimes, ...rest } = this.deps.look();
      this.deps.set(hideTimes ? rest : { ...rest, hideTimes: true });
      this.refresh();
    });
    const reset = doc.createElement('button');
    reset.type = 'button';
    reset.className = 'fn-dreset';
    reset.textContent = 'Reset all';
    reset.dataset.option = 'reset';
    reset.disabled = lookCount(look) === 0;
    reset.addEventListener('click', () => { this.deps.set(NO_LOOK); this.refresh(); });
    const filter = doc.createElement('div');
    filter.className = 'fn-dfilter';
    filter.textContent = 'Filter';
    panel.replaceChildren(head, row, times, filter, ...FILTER_KINDS.flatMap((k) => this.section(k, look, tags)), reset);
    // (compared, not put in a selector: a tag's name may hold any character)
    const rows = [...panel.querySelectorAll<HTMLElement>('[data-option]')];
    // A row that went with its list (the list was shut from the keyboard): focus goes to the row that shut it.
    if (focused) (rows.find((r) => r.dataset.option === focused) ?? rows.find((r) => r.dataset.option === this.lastHead))?.focus({ preventScroll: true });
    const list = panel.querySelector<HTMLElement>('.fn-dlist');
    if (list) list.scrollTop = scrolled;
    panel.scrollTop = panelAt;
  }

  /** A filter's row (its name, the choices it has now, ▾) and, while it is open, the choices as ticks. */
  private section(kind: FilterKind, look: LookOptions, tags: TagUse[]): HTMLElement[] {
    const doc = this.parent.ownerDocument;
    const open = this.expanded === kind;
    const head = doc.createElement('button');
    head.type = 'button';
    head.className = 'fn-dsec';
    head.dataset.option = kind;
    head.setAttribute('aria-expanded', String(open));
    const name = doc.createElement('span');
    name.className = 'fn-dwords';
    name.textContent = FILTER_TITLES[kind];
    const said = doc.createElement('span');
    said.className = 'fn-dsaid' + (filterSummary(look, kind) === 'All' ? '' : ' fn-on');
    said.textContent = filterSummary(look, kind);
    const arrow = doc.createElement('span');
    arrow.className = 'fn-darrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = open ? '▴' : '▾';
    head.append(name, said, arrow);
    head.addEventListener('click', () => { this.expanded = open ? null : kind; this.lastHead = kind; this.refresh(); });
    if (!open) return [head];
    const list = doc.createElement('div');
    list.className = 'fn-dlist';
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', FILTER_TITLES[kind]);
    const choice = (value: string | number, label: string, count: number | null, flip: (o: LookOptions) => LookOptions): void => {
      const on = chosen(look, kind, value as never);
      const r = doc.createElement('button');
      r.type = 'button';
      r.className = 'fn-dopt';
      r.dataset.option = `${kind}:${value}`;
      r.setAttribute('role', 'checkbox');
      r.setAttribute('aria-checked', String(on));
      const box = doc.createElement('span');
      box.className = 'fn-dtick' + (on ? ' fn-on' : '');
      box.setAttribute('aria-hidden', 'true');
      box.textContent = on ? '✓' : '';
      const words = doc.createElement('span');
      words.className = 'fn-dwords';
      words.textContent = label;
      r.append(box, words);
      if (count !== null) {
        const c = doc.createElement('span');
        c.className = 'fn-ddetail';
        c.textContent = String(count);
        r.appendChild(c);
      }
      r.addEventListener('click', () => { this.deps.set(flip(this.deps.look())); this.refresh(); });
      list.appendChild(r);
    };
    if (kind === 'status') for (const s of STATUSES) choice(s, STATUS_TITLES[s], null, (o) => toggleStatus(o, s));
    else if (kind === 'priority') for (const p of PRIORITY_CHOICES) choice(p, priorityTitle(p), null, (o) => togglePriority(o, p));
    else {
      for (const t of tagChoices(tags, look)) choice(t.name, `#${t.name}`, t.count, (o) => toggleTag(o, t.name));
      if (!list.firstChild) {
        const none = doc.createElement('div');
        none.className = 'fn-dnone';
        none.textContent = 'No tags in this file';
        list.appendChild(none);
      }
    }
    return [head, list];
  }
}
