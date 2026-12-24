// The Daywheel screen: date bar, toolbar, a Face (ring or square, see face.ts), the activity panel, and a text box when writing.
// No Obsidian here: what it needs from the app around it (files, messages, icons, coming back on screen) comes in a
// DaywheelPlatform (platform.ts). Obsidian's tab is src/obsidian/daywheel.ts; a standalone app can host it the same way.
// Tools: colour (tap/drag hours or a Quarter button to paint; the palette's Clear swatch erases), text (activity / deliverable).
// ↶ ↷ undo / redo (per day, while the app is open; Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y).
// ⚙ View panel: ○/□ face, 12h/24h, AM/PM ⇄ Sun/Night split, # hour numbers, Aa activities, Time labels. The middle flips the half.
// Every edit is saved at once to `planner/YYYY-MM-DD.json`; a Night face also edits the next day's file (hours 24–29).
// The days are shared with every other Daywheel that is open (shareddays.ts): an edit in one shows in the others at once.

import { Day, HourLink, NamedTemplate, Template, Weekdays, checkpointAt, hourAt, setTask, tickedTasks, swapSlots, SlotKind, brushHours, clearRange, emptyDay, setDayTemplate, setQuarter, setRange, splitDays, templateOf } from './model';
import { addDays, dayOf } from '../core/days';
import type { EditResult } from './shareddays';
import type { Also } from './history';
import type { DaywheelPlatform, DaywheelScreen } from './platform';
import { ringFace } from './circle';
import { colourOf } from './colours';
import { ClockMode, Split, clockMode, faceQuarterStart, faceQuarterStarts, halfAt, planNow, positionOf, quarterName, ringHours } from './clock';
import { hh } from './svg';
import { Face } from './face';
import { squareFace } from './square';
import { Action, CircleGesture } from './gesture';
import { Brush, PLANNER_LONG_PRESS_MS, TextCtx, hourText, paintBox, palette, quarterText } from './editors';
import { ActivityPanel } from './panel';
import { DaywheelKeyboard } from './keyboard';
import { checkpointText } from './export';

/** The saved ring setting: one ring (am or pm half) or two (24h). */
export type Mode = 'single' | 'dual';

/** The view settings saved in data.json (all go through `PlannerHost.savePlanner`). */
export interface PlannerPrefs {
  plannerMode: Mode;
  plannerSplit: Split;
  plannerNumbers: boolean;
  plannerActivities: boolean;
  plannerSquare: boolean;
  /** Quarter view: the face shows one piece per Quarter instead of hours. */
  plannerQuarters: boolean;
  /** Fixed line shown above the activity panel, set in Settings. */
  plannerRules: string;
  /** ••• View panel → Time labels: the activity panel shows "00–01" on hours and "by 03:00" on Quarters. */
  plannerTimeLabels?: boolean;
  /** Settings → Debug readout: show the panel/keyboard numbers box. */
  plannerDebug?: boolean;
  /** Settings → Commitment phrase: the words in the deliverable placeholders (empty = the default). */
  plannerPhrase?: string;
}

/** What the Daywheel needs from its settings: the saved view settings and the Quarter template. */
export interface PlannerHost extends PlannerPrefs {
  plannerTemplates: NamedTemplate[];
  /** The active week plan's weekdays. */
  plannerWeekdays: Weekdays;
  /** Active week plan (folder); '' = templates with no folder. */
  plannerFolder: string;
  savePlanner(patch: Partial<PlannerPrefs>): Promise<void>;
}

type Tool = 'colour' | 'text';
type Sel = Exclude<Action, null> | null; // what the text tool is writing for

export class DaywheelApp implements DaywheelScreen {
  /** Undone by close(): listeners, timers, keyboard hooks. */
  private cleanups: (() => unknown)[] = [];
  private date = dayOf();
  private day: Day = emptyDay(this.date);
  /** The soft keyboard (typing layout, let go on hide). */
  private kb!: DaywheelKeyboard;
  private gesture = new CircleGesture();
  private sel: Sel = null;
  /** Hours under the finger while dragging (highlight when writing), and the painted / erased preview. */
  private drag: [number, number] | null = null;
  /** Clock long-press: the slot lifted to swap, where the finger is now, and the pending timer. */
  private lift: { kind: SlotKind; at: number; over: number | null; p0: [number, number]; p: [number, number] } | null = null;
  private liftTimer = 0;
  private liftStart: { x: number; y: number; hit: { kind: SlotKind; at: number }; p: [number, number] } | null = null;
  private draft: Day | null = null;
  /** The ticks of hours with a task that were not answered yet ("Mark it Done too?"), and what the question says now. */
  private asking: { date: string; ticks: { hour: number; node: HourLink }[] } | null = null;
  private ask!: HTMLElement;
  private asked = '';
  private brushed: number[] = []; // hours a colour stroke has passed over (kept even when the finger goes back)
  private tool: Tool | null = null; // null: no tool, taps on the face change nothing
  private colour: Brush = 'work';
  private paletteOpen = false;
  private viewOpen = false;
  private viewPanel!: HTMLElement;
  private undoBtn!: HTMLButtonElement;
  private tplBtn!: HTMLButtonElement;
  private tplStrip!: HTMLElement;
  private tplPreview: string | null = null; // template id being previewed ('' = the weekday's); null = not choosing
  private moreBtn!: HTMLButtonElement;
  private segs: (() => void)[] = [];
  private redoBtn!: HTMLButtonElement;
  private tools!: HTMLElement;
  private dock!: HTMLElement;
  /** The activity panel under the clock (panel.ts). */
  private panel!: ActivityPanel;
  private debugBox: HTMLElement | null = null;
  private debugTick: (() => void) | null = null;
  private debugTimer: number | null = null;
  private flush: () => void = () => {};
  /** The date and the Today button (none with the time levels: their path says it). */
  private dateEl: HTMLElement | null = null;
  private todayBtn: HTMLButtonElement | null = null;
  private holder!: HTMLElement;
  private loadSeq = 0;
  /** A half picked by hand (middle tap), with the automatic half and split when it was picked: it lasts until the half turns over. */
  private manual: { half: 0 | 1; auto: 0 | 1; split: Split } | null = null;

  constructor(private root: HTMLElement, private host: PlannerHost, private platform: DaywheelPlatform) {}

  private register(f: () => unknown): void { this.cleanups.push(f); }

  /** addEventListener, removed again by close(). */
  private on<K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, f: (e: HTMLElementEventMap[K]) => unknown, opts?: AddEventListenerOptions): void;
  private on<K extends keyof DocumentEventMap>(el: Document, type: K, f: (e: DocumentEventMap[K]) => unknown, opts?: AddEventListenerOptions): void;
  private on(el: EventTarget, type: string, f: (e: Event) => unknown, opts?: AddEventListenerOptions): void {
    el.addEventListener(type, f, opts);
    this.register(() => el.removeEventListener(type, f, opts));
  }

  /** Stop everything open() started (the host is closing the Daywheel). What was typed and not yet left is saved. */
  close(): void {
    this.flush();
    this.flush = () => {};
    this.panel?.releaseTyping();
    window.clearTimeout(this.liftTimer);
    for (const f of this.cleanups.splice(0)) f();
    this.platform.closed?.();
  }

  /** ••• → Copy: the Today field and the checkpoints of the Quarters on the face (a Night's run past midnight), plus tomorrow's Today field, to the clipboard. */
  private async copyText(): Promise<void> {
    const next = splitDays(this.day, addDays(this.date, 1))[1];
    try {
      await navigator.clipboard.writeText(checkpointText(this.day, faceQuarterStarts(this.clock), next.note));
      this.platform.notice('Copied');
    } catch (err) {
      this.platform.notice(`Daywheel: could not copy (${(err as Error).message}).`);
    }
  }
  async open(): Promise<void> {
    const root = this.root;
    root.empty();
    root.addClass('pl-view');

    // one row: ‹ date › · Today · colour · undo · ⋯ (the date itself is kept free for a calendar later)
    const bar = root.createDiv({ cls: 'pl-bar' });
    // blur after a click so a later Enter (e.g. from an editor) cannot press the button again
    const nav = (b: HTMLElement, f: () => void) => { b.onclick = () => { b.blur(); f(); }; };
    const levels = this.platform.levels;
    if (levels) bar.append(levels.head);
    else {
      const prev = bar.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': 'Previous day' } });
      this.platform.icon(prev, 'chevron-left');
      this.dateEl = bar.createDiv({ cls: 'pl-date' });
      const next = bar.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': 'Next day' } });
      this.platform.icon(next, 'chevron-right');
      this.todayBtn = bar.createEl('button', { cls: 'clickable-icon pl-today', attr: { 'aria-label': 'Today' } });
      this.platform.icon(this.todayBtn, 'calendar-check');
      nav(prev, () => void this.go(addDays(this.date, -1)));
      nav(next, () => void this.go(addDays(this.date, 1)));
      nav(this.todayBtn, () => void this.go(this.today()));
    }
    this.tools = bar.createDiv({ cls: 'pl-tools' });
    this.undoBtn = bar.createEl('button', { cls: 'clickable-icon pl-undo', attr: { 'aria-label': 'Undo' } });
    this.platform.icon(this.undoBtn, 'undo-2');
    nav(this.undoBtn, () => void this.undo());
    const viewBtn = this.moreBtn = bar.createEl('button', { cls: 'clickable-icon pl-view-btn', attr: { 'aria-label': 'More' } });
    this.platform.icon(viewBtn, 'more-horizontal');
    viewBtn.onclick = () => { viewBtn.blur(); this.viewOpen = !this.viewOpen; this.paletteOpen = false; this.renderTools(); this.viewPanel.toggle(this.viewOpen); };

    // the ⋯ menu: things you change rarely
    const panel = this.viewPanel = bar.createDiv({ cls: 'pl-viewpanel' });
    panel.toggle(false);
    const line = (label: string) => { const r = panel.createDiv({ cls: 'pl-menu-row' }); r.createSpan({ cls: 'pl-menu-label', text: label }); return r; };
    // the day's Quarter template: the button closes this menu and opens a chip row over the clock to preview, ✓ saves
    this.tplBtn = line('Template').createEl('button', { cls: 'pl-tpl-btn', attr: { 'aria-label': 'Template for this day' } });
    this.tplBtn.onclick = () => { this.tplBtn.blur(); this.viewOpen = false; this.viewPanel.toggle(false); this.tplPreview = this.day.template && this.day.template !== templateOf(this.host.plannerTemplates, this.host.plannerWeekdays, this.date).id ? this.day.template : ''; this.draw(); };
    this.redoBtn = line('Redo').createEl('button', { cls: 'clickable-icon pl-undo', attr: { 'aria-label': 'Redo' } });
    this.platform.icon(this.redoBtn, 'redo-2');
    nav(this.redoBtn, () => void this.redo());
    // Copy: the day's checkpoints as text (export.ts), for pasting elsewhere
    const copyBtn = line('Copy').createEl('button', { cls: 'pl-tpl-btn pl-copy-btn', text: 'Copy', attr: { 'aria-label': 'Copy checkpoints as text' } });
    copyBtn.onclick = () => { copyBtn.blur(); void this.copyText(); };
    const seg = (label: string, opts: string[], now: () => number, pick: (i: number) => Promise<void>) => {
      const box = line(label).createDiv({ cls: 'pl-seg-group' });
      const bs = opts.map((o, i) => { const b = box.createEl('button', { cls: 'pl-seg-opt', text: o }); b.onclick = async () => { b.blur(); if (now() !== i) await pick(i); }; return b; });
      this.segs.push(() => bs.forEach((b, i) => b.toggleClass('is-on', now() === i)));
    };
    seg('Clock', ['12h', '24h'], () => (this.host.plannerMode === 'dual' ? 1 : 0), async (i) => { await this.host.savePlanner({ plannerMode: i ? 'dual' : 'single' }); this.setSel(null); });
    { // Split: on 12h one tap picks split and half (AM · PM · ☀ · ☾); on 24h just the split. A picked half lasts until the clock reaches the next one.
      const row = line('Split'), box = row.createDiv({ cls: 'pl-seg-group' });
      const opts = (): string[] => (this.host.plannerMode === 'dual' ? ['AM/PM', '☀ / ☾'] : ['AM', 'PM', '☀', '☾']);
      const now = (): number => {
        const sun = this.host.plannerSplit === 'sunnight' ? 1 : 0;
        return this.host.plannerMode === 'dual' ? sun : sun * 2 + this.half();
      };
      const pick = async (i: number) => {
        const dual = this.host.plannerMode === 'dual';
        const split: Split = (dual ? i === 1 : i >= 2) ? 'sunnight' : 'ampm';
        if (split !== this.host.plannerSplit) await this.host.savePlanner({ plannerSplit: split });
        if (!dual) {
          const half = (i % 2) as 0 | 1, auto = halfAt(split, new Date().getHours());
          this.manual = half === auto ? null : { half, auto, split };
        }
        this.setSel(null);
      };
      const bs = [0, 1, 2, 3].map((i) => { const b = box.createEl('button', { cls: 'pl-seg-opt' }); b.onclick = () => { b.blur(); if (now() !== i) void pick(i); }; return b; });
      this.segs.push(() => {
        const o = opts();
        bs.forEach((b, i) => { b.toggle(i < o.length); if (i < o.length) b.setText(o[i]); b.toggleClass('is-on', now() === i); });
      });
    }
    { // Labels: hour numbers and activities, each on or off
      const box = line('Labels').createDiv({ cls: 'pl-seg-group' });
      const chip = (text: string, on: () => boolean, set: (v: boolean) => Promise<void>) => {
        const b = box.createEl('button', { cls: 'pl-seg-opt', text });
        b.onclick = async () => { b.blur(); await set(!on()); this.draw(); };
        this.segs.push(() => b.toggleClass('is-on', on()));
      };
      chip('#', () => this.host.plannerNumbers, (v) => this.host.savePlanner({ plannerNumbers: v }));
      chip('Aa', () => this.host.plannerActivities, (v) => this.host.savePlanner({ plannerActivities: v }));
    }
    seg('Time labels', ['Off', 'On'], () => (this.host.plannerTimeLabels ? 1 : 0), async (i) => { await this.host.savePlanner({ plannerTimeLabels: i === 1 }); this.draw(); });
    seg('Shape', ['○', '□'], () => (this.host.plannerSquare ? 1 : 0), async (i) => { await this.host.savePlanner({ plannerSquare: i === 1 }); this.setSel(null); });

    this.tplStrip = root.createDiv({ cls: 'pl-tpl-strip' });
    this.tplStrip.toggle(false);
    this.holder = root.createDiv({ cls: 'pl-holder' });
    this.on(root, 'pointerdown', (e) => { // tap anywhere else closes the palette / View panel
      const t = e.target as HTMLElement;
      if (this.paletteOpen && !t.closest('.pl-palette, .pl-tool-colour')) { this.paletteOpen = false; this.renderTools(); }
      if (this.viewOpen && !t.closest('.pl-viewpanel, .pl-view-btn')) { this.viewOpen = false; this.viewPanel.toggle(false); }
      if (this.tplPreview !== null && !t.closest('.pl-tpl-strip, .pl-tpl-btn')) { this.tplPreview = null; this.draw(); } // outside: back to the day's template
      // blank page (not a button, the list, a text box or the clock): put the tool down
      if (t === root || t.hasClass('pl-bar') || t.hasClass('pl-tools') || t.hasClass('pl-holder')) this.dropTool();
    });
    // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y while this view is in front (not while typing)
    this.on(root.ownerDocument, 'keydown', (e) => {
      if (!this.platform.isActive()) return;
      if ((e.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); void this.undo(); }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); void this.redo(); }
    });
    const el = this.holder;
    el.style.touchAction = 'none'; // our own drag on the ring
    this.on(el, 'pointerdown', (e) => this.onDown(e));
    this.on(el, 'pointermove', (e) => this.onMove(e));
    this.on(el, 'pointerup', (e) => this.onUp(e));
    this.on(el, 'pointercancel', () => { window.clearTimeout(this.liftTimer); this.liftStart = null; this.lift = null; this.gesture.cancel(); this.drag = null; this.draft = null; this.brushed = []; this.draw(); });
    this.on(el, 'contextmenu', (e) => e.preventDefault()); // long-press is ours
    // Obsidian mobile opens the side drawers on horizontal swipes: keep ring touches to ourselves.
    const keep = (e: TouchEvent) => { e.stopPropagation(); if (e.type === 'touchmove') e.preventDefault(); };
    this.on(el, 'touchstart', keep, { passive: false });
    this.on(el, 'touchmove', keep, { passive: false });

    const view = this;
    this.panel = new ActivityPanel(root.createDiv({ cls: 'pl-list' }), {
      get date() { return view.date; },
      get day() { return view.day; },
      get clock() { return view.clock; },
      get sel() { return view.sel; },
      rules: () => this.host.plannerRules,
      phrase: () => this.host.plannerPhrase ?? '',
      template: () => this.template(),
      today: () => this.now(),
      apply: (d) => void this.apply(d),
      timeLabels: () => this.host.plannerTimeLabels === true,
      ...(this.platform.levels?.links ? { openTask: (node: HourLink) => this.platform.levels?.links?.go(node) } : {}),
    });
    // Soft keyboard: one owner (keyboard.ts). Up = typing layout, down (Back too) = the row is let go.
    this.kb = new DaywheelKeyboard({ root, list: this.panel.el, register: (f) => this.register(f) });
    if (this.platform.inMap) this.kb.startInMap();
    else this.kb.start(this.platform.isMobile);
    this.debugReadout(root);
    // long-press a row, drag, let go: insert there and shift the rows in between
    const dp = this.panel, L = dp.el;
    this.on(L, 'pointerdown', (e) => dp.down(e));
    this.on(L, 'pointermove', (e) => dp.move(e));
    this.on(L, 'pointerup', () => dp.up(true));
    this.on(L, 'pointercancel', () => { if (!dp.dragging) dp.up(false); });
    this.on(L, 'touchmove', (e) => { if (dp.dragging) e.preventDefault(); }, { passive: false }); // no scrolling while dragging
    this.on(L, 'scroll', () => dp.track());
    this.on(L, 'contextmenu', (e) => { if (dp.pressed) e.preventDefault(); });
    this.ask = root.createDiv({ cls: 'pl-ask', attr: { role: 'status' } });
    this.ask.toggle(false);
    this.dock = root.createDiv({ cls: 'pl-dock' });
    if (levels) { this.panel.el.before(levels.tasks); root.append(levels.page); }
    this.renderTools();

    // keep the now hand current
    const tick = window.setInterval(() => this.tick(), 60_000);
    this.register(() => window.clearInterval(tick));
    this.register(this.platform.days.watch((dates, by) => { if (dates.includes(this.date) || dates.includes(addDays(this.date, 1))) this.changed(by); }));
    // re-read when coming back to the Daywheel (the file may have synced in)
    this.register(this.platform.onShow(() => void this.go(this.date)));

    await this.go(this.lastToday = this.today());
  }

  /** The planner's today when it was last looked at (platform.inMap). */
  private lastToday = this.date;

  /** A minute went by: the hand moves, and nothing else (a row being typed in is kept, panel.ts). */
  private tick(): void {
    const today = this.today();
    if (this.platform.inMap && today !== this.lastToday && this.date === this.lastToday) {
      // The day it showed is over. Not while something is typed or drawn: the next minute asks again.
      if (this.root.contains(activeDocument.activeElement) && activeDocument.activeElement?.instanceOf(HTMLInputElement) || this.sel || this.gesture.active || this.lift) { this.draw(); return; }
      this.lastToday = today;
      void this.go(today);
      return;
    }
    this.lastToday = today;
    this.draw();
  }

  onWheel(x: number, y: number): boolean {
    const r = this.holder.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  tap(x: number, y: number): void {
    const p = this.local({ clientX: x, clientY: y });
    const hit = p && this.face.hitTest(p[0], p[1]);
    if (!hit) this.emptyTap();
    else this.showInList(hit.kind === 'centre' ? null : { kind: hit.kind, at: hit.kind === 'hour' ? hit.hour : hit.start });
  }

  async go(date: string): Promise<void> {
    const seq = ++this.loadSeq;
    this.flush(); // text typed but not yet saved: saved (and checked) against the version it was typed on, before reading again
    // (the next day too: a Night ring runs past midnight into it, hours 24–29)
    await this.platform.days.read(date);
    if (seq !== this.loadSeq) return; // a newer navigation won
    if (date !== this.date) { this.sel = null; this.renderDock(); }
    this.date = date;
    this.day = this.platform.days.joined(date);
    if (this.corrupt) this.platform.notice(`Daywheel: planner/${date}.json could not be read. It is shown empty and will not be overwritten.`, 8000);
    this.draw();
    this.renderDock();
    this.platform.levels?.shown(date, this.corrupt);
  }

  /** The day's file could not be read: it is shown empty and never overwritten. */
  private get corrupt(): boolean { return this.platform.days.corrupt(this.date); }

  /** The day shown is different now: edited here, in another Daywheel, or read again from its file. */
  private changed(by: unknown): void {
    this.day = this.platform.days.joined(this.date);
    if (by !== this) {
      // A stroke under way was painted over the old version: it is let go, so that it cannot bring that back.
      if (this.draft || this.drag) { this.gesture.cancel(); this.draft = null; this.drag = null; this.brushed = []; }
      if (!this.typedInDock()) this.renderDock();
    }
    this.draw();
  }

  /** Is the text box under the clock being typed in, or holding text not saved yet? */
  private typedInDock(): boolean {
    const input = this.dock.querySelector('input');
    return !!input && (input === activeDocument.activeElement || input.value !== input.defaultValue);
  }

  today(): string { return this.now().date; }

  /** The planner day and hour now: with Sun/Night the day starts at 06:00 (before that it is yesterday's night). */
  private now(): { date: string; hour: number } {
    const n = planNow(this.host.plannerSplit, new Date());
    return { date: dayOf(n.day), hour: n.hour };
  }

  /** Which hours the face shows: rings and split as saved; on one ring, the half picked by hand, else the one holding now. */
  private get clock(): ClockMode {
    const split = this.host.plannerSplit;
    const auto = halfAt(split, new Date().getHours());
    if (this.manual && (this.manual.auto !== auto || this.manual.split !== split)) this.manual = null; // the half turned over
    return clockMode(this.host.plannerMode === 'dual', split, this.manual?.half ?? auto);
  }


  /** The half the one-ring face shows: 0 = AM / Sun, 1 = PM / Night. */
  private half(): 0 | 1 { const c = this.clock; return c === 'am' || c === 'sun' ? 0 : 1; }

  /** The face drawn and tapped. */
  private get face(): Face { const q = false; /* the clock always shows hours; Quarters live in the list */ return this.host.plannerSquare ? squareFace(this.clock, q) : ringFace(this.clock, q); }

  /** Redraw after the template changed in settings. */
  redraw(): void { this.draw(); this.renderDock(); }

  /** Template entries for the face: this day's 8 Quarters, then the next day's 8 (hours 24–47). */
  private template(): Template {
    const { plannerTemplates: ts, plannerWeekdays: wd } = this.host;
    const next = addDays(this.date, 1);
    return [...templateOf(ts, wd, this.date, this.tplPreview === null ? this.day.template : this.tplPreview || undefined).quarters, ...templateOf(ts, wd, next, this.day.nextTemplate).quarters];
  }

  /** The template chips: the active week plan's templates; the weekday's one is lit when the day has none of its own. */
  private renderTemplateMenu(): void {
    const { plannerTemplates: ts, plannerWeekdays: wd, plannerFolder: f } = this.host;
    const wdId = templateOf(ts, wd, this.date).id;
    const own = ts.some((t) => t.id === this.day.template) ? this.day.template! : '';
    const name = (id: string) => ts.find((t) => t.id === id)?.name ?? '';
    this.tplBtn.setText(`${name(own || wdId)} ›`);
    this.moreBtn.toggleClass('has-dot', own !== '' && own !== wdId); // this day uses its own template
    const st = this.tplStrip;
    st.empty();
    st.toggle(this.tplPreview !== null);
    if (this.tplPreview === null) return;
    const shown = ts.filter((t) => !t.folder || t.folder === f || t.id === own || t.id === wdId);
    const lit = this.tplPreview || wdId;
    for (const t of shown) {
      const c = st.createEl('button', { cls: 'pl-tpl-chip', text: t.name });
      c.toggleClass('is-on', lit === t.id);
      c.onclick = () => { c.blur(); this.tplPreview = t.id === wdId ? '' : t.id; this.draw(); }; // the weekday's = follow the weekday
    }
    const ok = st.createEl('button', { cls: 'pl-tpl-chip pl-tpl-ok', attr: { 'aria-label': 'Use this template' } });
    this.platform.icon(ok, 'check');
    ok.onclick = () => { const v = this.tplPreview; this.tplPreview = null; if (v !== null && v !== own) void this.apply(setDayTemplate(this.day, v === '' ? undefined : v)); else this.draw(); };
    const no = st.createEl('button', { cls: 'pl-tpl-chip', attr: { 'aria-label': 'Cancel' } });
    this.platform.icon(no, 'x');
    no.onclick = () => { this.tplPreview = null; this.draw(); };
  }

  private draw(): void {
    this.renderTemplateMenu();
    const { date: today, hour } = this.now();
    const now = this.date === today ? hour : undefined;
    const weekday = new Date(`${this.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' });
    const [y, m, d] = this.date.split('-');
    this.dateEl?.setText(`${d}/${m}/${y.slice(2)} ${weekday}${this.corrupt ? ' ⚠' : ''}`);
    this.panel.render();
    this.todayBtn?.toggleClass('is-today', this.date === today);
    this.gesture.connected = (a, b) => this.face.connected(a, b);
    this.segs.forEach((f) => f());
    this.undoBtn.toggleClass('is-disabled', !this.platform.days.canUndo(this.date));
    this.redoBtn.toggleClass('is-disabled', !this.platform.days.canRedo(this.date));
    const svg = new DOMParser().parseFromString(this.face.render(this.draft ?? this.day, { now, sel: this.highlight(), template: this.template(), numbers: this.host.plannerNumbers, activities: this.host.plannerActivities }), 'image/svg+xml').documentElement;
    this.holder.replaceChildren(activeDocument.importNode(svg, true));
    this.outlinePicked();
    if (this.lift) this.drawLift();
    this.tellHours();
    this.drawAsk();
  }

  /** The hours each task has on the day shown, for its card beside them (the hours the list shows). */
  private tellHours(): void {
    const links = this.platform.levels?.links;
    if (!links) return;
    const hours = new Map<string, number[]>();
    for (const at of ringHours(this.clock).flat().sort((a, b) => a - b)) {
      const id = hourAt(this.day, at)?.node?.id;
      if (id) hours.set(id, [...(hours.get(id) ?? []), at]);
    }
    links.timed(this.date, hours);
  }

  /** "Mark “Ethics form” Done too?", once an hour with a task was ticked and the task is not Done. */
  private drawAsk(): void {
    const links = this.platform.levels?.links, a = this.asking;
    const open = new Map<string, { node: HourLink; title: string }>();
    if (links && a && a.date === this.date) {
      for (const { hour, node } of a.ticks) {
        const h = hourAt(this.day, hour);
        const title = h?.done && h.node?.id === node.id ? links.todo(node) : null;
        if (title !== null) open.set(node.id, { node, title });
      }
    }
    const names = [...open.values()].map((o) => `“${o.title}”`);
    const words = names.length === 0 ? '' : names.length === 1 ? `Mark ${names[0]} Done too?` : `Mark ${names.length} tasks Done too? ${names.join(', ')}`;
    const asked = words && `${words}\n${[...open.keys()].join(' ')}`; // (two tasks may have one name)
    if (asked === this.asked) return; // (a button under the finger is not made anew)
    this.asked = asked;
    this.ask.empty();
    this.ask.toggle(words !== '');
    if (!words) return;
    this.ask.createSpan({ cls: 'pl-ask-words', text: words });
    const answer = (text: string, yes: boolean) => {
      const b = this.ask.createEl('button', { cls: yes ? 'pl-ask-yes' : 'pl-ask-no', text, attr: { type: 'button' } });
      b.onclick = () => {
        this.asking = null;
        this.drawAsk();
        if (yes) links!.done([...open.values()].map((o) => o.node));
      };
    };
    answer('Mark Done', true);
    answer('Not now', false);
  }

  listHours(): { hour: number; label: string; task?: string }[] {
    if (this.corrupt) return [];
    return ringHours(this.clock).flat().sort((a, b) => a - b).map((hour) => {
      const h = hourAt(this.day, hour);
      return { hour, label: h?.label ?? '', ...(h?.node ? { task: h.node.id } : {}) };
    });
  }

  hourUnder(x: number, y: number): number | null {
    const at = this.root.ownerDocument.elementFromPoint(x, y);
    if (!at || !this.root.contains(at) || this.corrupt) return null;
    if (this.holder.contains(at)) {
      const p = this.local({ clientX: x, clientY: y }), hit = p && this.face.hitTest(p[0], p[1]);
      return hit && hit.kind === 'hour' ? hit.hour : null;
    }
    const row = at.closest<HTMLElement>('.pl-list-row:not(.pl-list-qrow)');
    return row && this.panel.el.contains(row) ? Number(row.dataset.slot) : null;
  }

  markHour(hour: number | null): void {
    if (this.panel.over === hour) return;
    this.panel.over = hour;
    this.draw();
  }

  putTask(hour: number, node: HourLink, title: string, also?: Also): Promise<boolean> {
    if (this.corrupt) return Promise.resolve(false);
    const was = hourAt(this.day, hour);
    if (was?.label && was.node?.id !== node.id && was.label !== title) this.platform.notice(`Daywheel: ${hh(hour % 24)}:00 had “${was.label}”. ↶ brings it back.`);
    return this.saved(this.platform.days.edit(this.date, setTask(this.day, hour, node, title), this, also));
  }

  /** A plain tap on the middle or a Quarter dot: outline it too (hours are outlined by the face's selection). */
  private outlinePicked(): void {
    const svg = this.holder.querySelector('svg');
    if (!svg || this.sel || this.lift) return;
    if (this.panel.centre) svg.querySelector('.pl-centre')?.classList.add('is-picked');
    const f = this.panel.filter;
    if (f === null || this.panel.mark) return;
    svg.querySelectorAll<SVGGElement>('.pl-qbtn').forEach((g) => {
      if (faceQuarterStart(this.clock, Number(g.dataset.ring), Number(g.dataset.quarter)) === f) g.classList.add('is-picked');
    });
  }

  /** The lifted piece: its spot fades and a copy (colour + text) floats under the finger. */
  private drawLift(): void {
    const l = this.lift!;
    const svg = this.holder.querySelector('svg');
    const sel = l.kind === 'hour' ? `.pl-hour[data-hour="${l.at}"]` : `.pl-quarter[data-quarter="${l.at}"]`;
    const src = svg?.querySelector<SVGGraphicsElement>(sel);
    if (!svg || !src) return;
    src.classList.add('pl-lift-src');
    const NS = 'http://www.w3.org/2000/svg';
    const g = activeDocument.createElementNS(NS, 'g');
    g.setAttribute('class', 'pl-lifted');
    const shape = src.cloneNode(false) as SVGGraphicsElement;
    shape.setAttribute('class', 'pl-lifted-shape');
    g.appendChild(shape);
    const b = src.getBBox();
    const text = l.kind === 'hour' ? hourAt(this.day, l.at)?.label : checkpointAt(this.day, l.at)?.deliverable;
    if (text) {
      const t = activeDocument.createElementNS(NS, 'text');
      t.setAttribute('x', String(b.x + b.width / 2)); t.setAttribute('y', String(b.y + b.height / 2));
      t.setAttribute('class', 'pl-lifted-text');
      t.textContent = text.length > 14 ? text.slice(0, 13) + '…' : text;
      g.appendChild(t);
    }
    g.dataset.cx = String(b.x + b.width / 2); g.dataset.cy = String(b.y + b.height / 2);
    svg.appendChild(g);
    this.placeLift();
  }

  private placeLift(): void {
    const l = this.lift;
    const g = this.holder.querySelector<SVGGElement>('.pl-lifted');
    if (!l || !g) return;
    const cx = Number(g.dataset.cx), cy = Number(g.dataset.cy);
    const dx = l.p[0] - l.p0[0], dy = l.p[1] - l.p0[1];
    g.setAttribute('transform', `translate(${cx + dx} ${cy + dy}) scale(1.12) translate(${-cx} ${-cy})`);
  }

  /** Hours to highlight on the face. */
  private highlight(): [number, number] | null {
    if (this.lift) { const at = this.lift.over ?? this.lift.at; return this.lift.kind === 'hour' ? [at, at] : [at, at + 2]; } // where it will land
    if (this.drag) return this.drag;
    const over = this.panel.over;
    if (over !== null) return [over, over];
    const sel = this.sel;
    if (sel?.kind === 'hours') return [sel.from, sel.to];
    if (sel?.kind === 'quarter') {
      return positionOf(this.clock, sel.start) ? [sel.start, sel.start + 2] : null;
    }
    // what a plain tap picked for the list: that hour, that Quarter, or the Quarter a dot narrowed it to
    const m = this.panel.mark;
    if (m) { const at = Number(m.slice(1)); return m[0] === 'h' ? [at, at] : [at, at + 2]; }
    if (this.panel.filter !== null) return [this.panel.filter, this.panel.filter + 2];
    return null;
  }

  /**
   * A tap on the clock (no tool) steers the list, without the keyboard: the middle = every row; an hour = that one
   * marked (among its Quarter's three if a Quarter dot narrowed the list); a Quarter = on the Hours face only its three hours, on the Quarters face that row marked.
   */
  private showInList(t: { kind: SlotKind; at: number } | null): void {
    if (this.sel) this.setSel(null);
    const L = this.panel;
    L.releaseTyping(); // a row being typed in must not keep the keys while another piece is marked
    if (!t) { L.quarters = !L.quarters; L.centre = L.quarters; L.filter = null; L.mark = null; } // the middle: hours ⇄ Quarters
    else if (t.kind === 'quarter') { L.quarters = false; L.centre = false; L.filter = L.filter === t.at ? null : t.at; L.mark = null; } // a dot: its deliverable and three hours (again = all)
    else if (L.filter !== null) { L.filter = t.at - (t.at % 3); L.mark = `h${t.at}`; } // narrowed: stay narrowed, on this hour's Quarter
    else { L.quarters = false; L.centre = false; L.mark = `h${t.at}`; }
    this.draw(); // the clock outlines it, the list follows
  }

  /** A tap on empty space by the clock: a row being typed in only loses the keyboard; otherwise the list goes back to now. */
  private emptyTap(): void {
    const typing = activeDocument.activeElement;
    if (typing?.instanceOf(HTMLInputElement) && this.panel.el.contains(typing)) { typing.blur(); return; }
    const before = this.panel.nowLineTop(); // the red line on screen, if it is in sight
    this.dropTool(); // a Quarter's rows → every row (redraws the list)
    if (before === null) { this.panel.scrollToNow(true); return; }
    const after = this.panel.nowLineTop(true);
    if (after !== null) this.panel.el.scrollTop += (after - before) / this.panel.zoom; // same time, same place: the list does not jump
  }

  /** Settings → Debug readout: a small box with the panel's size, focus and bar position, for a screenshot. */
  private debugReadout(root: HTMLElement): void {
    const box = root.createDiv({ cls: 'pl-debug' });
    box.hide();
    const r = (x: DOMRect | undefined) => (x ? `${Math.round(x.top)}–${Math.round(x.bottom)}` : '-');
    const tick = () => {
      const L = this.panel?.el, a = activeDocument.activeElement as HTMLElement | null, vv = window.visualViewport;
      const bar = activeDocument.querySelector<HTMLElement>('.mobile-navbar');
      const cls = [...activeDocument.body.classList].filter((c) => /keyboard|mobile|phone|navbar|toolbar/.test(c)).join(' ');
      box.setText([
        `kb ${this.kb?.up ? 'up' : 'down'} (${this.kb?.source ?? '-'}) · focus: ${a ? a.tagName.toLowerCase() + (a.dataset.key ? '#' + a.dataset.key : a.className ? '.' + String(a.className).split(' ')[0] : '') : '-'}`,
        `view h ${root.clientHeight} pad ${getComputedStyle(root).paddingBottom} rect ${r(root.getBoundingClientRect())}`,
        `panel rect ${r(L?.getBoundingClientRect())} client ${L?.clientHeight} scroll ${Math.round(L?.scrollTop ?? 0)}/${L ? L.scrollHeight - L.clientHeight : 0}`,
        `navbar var ${getComputedStyle(root).getPropertyValue('--mobile-navbar-height').trim() || '-'} bar room ${this.kb?.room ?? '-'} panel pad ${L ? getComputedStyle(L).paddingBottom : '-'} bar ${bar ? r(bar.getBoundingClientRect()) + ' ' + getComputedStyle(bar).display : 'none'}`,
        `win ${window.innerHeight} vv ${vv ? Math.round(vv.height) + '@' + Math.round(vv.offsetTop) : '-'}`,
        `body: ${cls}`,
      ].join('\n'));
    };
    this.debugTick = tick;
    this.debugBox = box;
    this.register(() => { if (this.debugTimer !== null) window.clearInterval(this.debugTimer); this.debugTimer = null; });
    this.syncDebug();
  }

  /** Start the readout's 400 ms timer only while Settings → Debug readout is on; stop it and hide the box when off. */
  syncDebug(): void {
    const on = this.host.plannerDebug === true;
    this.debugBox?.toggle(on);
    if (on && this.debugTimer === null && this.debugTick) {
      this.debugTimer = window.setInterval(this.debugTick, 400);
      this.debugTick();
    } else if (!on && this.debugTimer !== null) {
      window.clearInterval(this.debugTimer);
      this.debugTimer = null;
    }
  }

  /** Pencil tap on the clock: write in the list row for it, if the list shows one. */
  private focusRow(a: Exclude<Sel, null>): boolean {
    const key = a.kind === 'quarter' ? `q${a.start}` : a.from === a.to ? `h${a.from}` : null;
    if (key && this.panel.filter !== null && !this.panel.el.querySelector(`input[data-key="${key}"]`)) { this.panel.filter = null; this.panel.render(); }
    const input = key ? this.panel.el.querySelector<HTMLInputElement>(`input[data-key="${key}"]`) : null;
    if (!input) return false;
    if (this.sel) this.setSel(null);
    input.scrollIntoView({ block: 'nearest' });
    input.focus();
    return true;
  }

  /** Empty space tapped: nothing picked, no tool, palette closed, text box closed. */
  private dropTool(): void {
    if (this.sel) this.setSel(null);
    const L = this.panel;
    if (L.mark || L.filter !== null || L.centre) { L.mark = null; L.filter = null; L.centre = false; L.quarters = false; this.draw(); } // deselect what a tap picked
    if (this.tool === null && !this.paletteOpen) return;
    this.tool = null;
    this.paletteOpen = false;
    this.renderTools();
  }

  private setSel(sel: Sel): void {
    this.flush(); // text typed but not yet left
    this.sel = sel;
    this.draw();
    this.renderDock();
  }

  private renderTools(): void {
    const el = this.tools;
    this.root.toggleClass('has-tool', this.tool !== null);
    el.empty();
    const btn = (t: Tool, icon: string | null, name: string) => {
      const b = el.createDiv({ cls: `pl-tool pl-tool-${t} clickable-icon`, attr: { 'aria-label': name } });
      b.toggleClass('is-active', this.tool === t);
      if (icon) this.platform.icon(b, icon);
      b.onclick = () => {
        // Tap the active tool again to turn it off; Colour first opens its palette, the next tap closes it and turns off.
        let next: Tool | null = t;
        if (t === 'colour' && this.tool === 'colour' && !this.paletteOpen) this.paletteOpen = true;
        else { if (this.tool === t) next = null; this.paletteOpen = false; }
        if (this.viewOpen) { this.viewOpen = false; this.viewPanel.toggle(false); }
        this.tool = next;
        if (next !== 'text') this.setSel(null);
        this.renderTools();
      };
      return b;
    };
    const sw = btn('colour', null, 'Colour').createDiv({ cls: 'pl-swatch' });
    paintBox(sw, this.colour === 'clear' ? colourOf(null) : colourOf(this.colour));
    if (this.colour === 'clear') this.platform.icon(sw, 'eraser');
    if (this.paletteOpen) palette(el, this.colour, (c) => { this.colour = c; this.paletteOpen = false; this.renderTools(); }, this.platform.icon);
  }

  private renderDock(): void {
    this.flush = () => {};
    this.dock.empty();
    const sel = this.sel;
    this.dock.toggle(!!sel);
    if (!sel) return;
    const ctx: TextCtx = { day: () => this.day, apply: (d) => void this.apply(d), close: () => this.setSel(null), icon: this.platform.icon };
    this.flush = sel.kind === 'hours' ? hourText(this.dock, ctx, sel.from, sel.to) : quarterText(this.dock, ctx, sel.start, (({ half, q }) => `${half} Q${q}`)(quarterName(this.clock, sel.start)));
  }

  /** Pointer position in the SVG's 0..SIZE coordinates. */
  private local(e: { clientX: number; clientY: number }): [number, number] | null {
    const svg = this.holder.querySelector('svg');
    if (!svg) return null;
    const r = svg.getBoundingClientRect();
    const size = this.face.size;
    const s = Math.min(r.width, r.height) / size; // viewBox is square and centred
    const ox = r.left + (r.width - size * s) / 2, oy = r.top + (r.height - size * s) / 2;
    return [(e.clientX - ox) / s, (e.clientY - oy) / s];
  }

  private onDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    const p = this.local(e);
    if (!p) { this.emptyTap(); return; }
    const hit = this.face.hitTest(p[0], p[1]);
    if (!hit) { this.emptyTap(); return; } // tap beside the ring: stop writing, put the tool down, list back to now
    if (hit.kind === 'centre') { this.showInList(null); return; } // the middle: every row again
    this.holder.setPointerCapture(e.pointerId);
    // long-press (still finger) lifts the slot to swap it with another, with or without a tool
    const slot = { kind: hit.kind as SlotKind, at: hit.kind === 'hour' ? hit.hour : hit.start };
    this.liftStart = { x: e.clientX, y: e.clientY, hit: slot, p };
    window.clearTimeout(this.liftTimer);
    this.liftTimer = window.setTimeout(() => this.startLift(), PLANNER_LONG_PRESS_MS);
    if (!this.tool) return; // no tool selected: look, don't touch
    this.gesture.down(hit, e.clientX, e.clientY);
    this.brushed = [];
    if (hit.kind === 'hour') { if (this.tool === 'colour') this.brush(hit.hour); else this.preview([hit.hour, hit.hour]); }
  }

  private startLift(): void {
    const s = this.liftStart;
    if (!s) return;
    this.gesture.cancel();
    this.drag = null;
    this.draft = null;
    this.brushed = [];
    if (this.sel) this.setSel(null);
    this.lift = { ...s.hit, over: null, p0: s.p, p: s.p };
    navigator.vibrate?.(15);
    this.draw();
  }

  /** The slot under a point, if it is the same kind as the lifted one. */
  private slotAt(e: PointerEvent, kind: SlotKind): number | null {
    const p = this.local(e);
    const h = p ? this.face.hitTest(p[0], p[1]) : null;
    if (h?.kind === 'hour' && kind === 'hour') return h.hour;
    if (h?.kind === 'quarter' && kind === 'quarter') return h.start;
    return null;
  }

  /** Show the hours being dragged: painted or erased (saved on release), or highlighted for writing. */
  private preview(r: [number, number]): void {
    this.drag = this.tool === 'text' ? r : null;
    const c = this.colour;
    this.draft = this.tool !== 'colour' ? null : c === 'clear' ? clearRange(this.day, r[0], r[1]) : setRange(this.day, r[0], r[1], c);
    this.draw();
  }

  /** Colour tool: `h` joins the stroke; every hour passed stays painted / erased until release. */
  private brush(h: number): void {
    if (this.brushed.includes(h)) return;
    this.brushed.push(h);
    this.draft = brushHours(this.day, this.brushed, this.colour);
    this.draw();
  }

  private onMove(e: PointerEvent): void {
    if (this.lift) { const p = this.local(e); if (p) this.lift.p = p; const over = this.slotAt(e, this.lift.kind); if (over !== this.lift.over) { this.lift.over = over; this.draw(); } else this.placeLift(); return; }
    if (this.liftStart && Math.hypot(e.clientX - this.liftStart.x, e.clientY - this.liftStart.y) > 10) { window.clearTimeout(this.liftTimer); this.liftStart = null; } // moving: a normal drag
    if (!this.gesture.active) return;
    const p = this.local(e);
    if (!p) return;
    const h = this.face.hitTest(p[0], p[1]);
    const r = this.gesture.move(h?.kind === 'centre' ? null : h, e.clientX, e.clientY);
    if (this.tool === 'colour') { if (h?.kind === 'hour' && this.brushed.length) this.brush(h.hour); return; }
    if (r) this.preview(r);
  }

  private onUp(e: PointerEvent): void {
    window.clearTimeout(this.liftTimer);
    const tapped = !this.lift && this.liftStart ? this.liftStart.hit : null; // a still tap, not a lift or drag
    this.liftStart = null;
    if (tapped && !this.tool) { this.showInList(tapped); return; }
    if (this.lift) {
      const { kind, at } = this.lift;
      const to = this.slotAt(e, kind);
      this.lift = null;
      if (this.holder.hasPointerCapture(e.pointerId)) this.holder.releasePointerCapture(e.pointerId);
      if (to !== null && to !== at) void this.apply(swapSlots(this.day, kind, at, to, this.template())); else this.draw();
      return;
    }
    if (!this.gesture.active) return;
    if (this.holder.hasPointerCapture(e.pointerId)) this.holder.releasePointerCapture(e.pointerId);
    const a = this.gesture.up();
    const draft = this.draft, stroke = this.brushed.length > 0;
    this.drag = null;
    this.draft = null;
    this.brushed = [];
    if (stroke && draft) { void this.apply(draft); return; } // one stroke = one change, one undo
    if (!a) { this.draw(); return; }
    if (a.kind === 'hours' && draft) { void this.apply(draft); return; }
    if (a.kind === 'quarter' && this.tool === 'colour') { this.showInList({ kind: 'quarter', at: a.start }); return; } // a dot is not painted: it picks
    if (a.kind === 'quarter' && this.tool === 'colour') {
      const tpl = this.template()[a.start / 3] ?? null;
      const c = this.colour !== 'clear' && this.colour !== tpl ? this.colour : undefined; // Clear or the template's colour = back to it
      void this.apply(setQuarter(this.day, a.start, c));
      return;
    }
    this.draw();
    if (!this.focusRow(a)) this.setSel(a); // a range (or a row the list doesn't show) uses the box below
  }

  /** Show `d` (today joined with the next day) here and in every other Daywheel, save what changed, and record it for undo. */
  private async apply(d: Day): Promise<void> {
    if (d.date !== this.date) return; // navigated away meanwhile
    const ticks = tickedTasks(this.day, d);
    if (ticks.length) this.asking = { date: this.date, ticks: [...(this.asking?.date === this.date ? this.asking.ticks : []), ...ticks] };
    await this.saved(this.platform.days.edit(this.date, d, this));
  }

  /** Says what went wrong with an edit's files, if anything did. */
  /** Says what of an edit could not be saved; false: something was not. */
  private async saved(edit: Promise<EditResult | null>): Promise<boolean> {
    const r = await edit;
    if (!r) return true;
    for (const date of r.unreadable) this.platform.notice(`Daywheel: not saved, planner/${date}.json is unreadable. Fix or delete it first.`);
    for (const why of r.failed) this.platform.notice(`Daywheel: could not save (${why}).`);
    if (!r.clashed.length) return !r.unreadable.length && !r.failed.length;
    // A day file changed on another device (or in another app) since it was read: it was not overwritten, and the new
    // version is on screen already.
    const [y, m, d] = r.clashed[0].split('-');
    this.platform.notice(`Daywheel: ${d}/${m}/${y.slice(2)} changed on another device. Reloaded it; please redo your last change.`, 8000);
    this.renderDock(); // what was typed belongs to the old version
    return false;
  }

  /** Undo / redo one step on this date: only the day(s) that step changed go back (or forward). */
  private async undo(): Promise<void> { await this.travel('undo'); }
  private async redo(): Promise<void> { await this.travel('redo'); }

  private async travel(dir: 'undo' | 'redo'): Promise<void> {
    this.flush(); // text typed but not yet saved becomes its own step first
    const done = this.saved(this.platform.days.travel(this.date, dir, this));
    this.renderDock();
    await done;
  }
}
