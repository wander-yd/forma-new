// The activity panel under the clock (it used to be called the list): the day's note, then each Quarter as a
// group of its hours (nested, a line in the Quarter's colour on their left) followed by the Quarter's own row
// "🔆 Q1: [deliverable]" (or, after a middle tap, only the Quarter rows), each with its colour, text and done tick,
// and last the Next Day field (tomorrow's Today field, so tonight's plan is at the top tomorrow),
// the red now line, and long-press drag to move an hour among hours or a Quarter among Quarters.
// Rows are built once per day / list layout and then kept: an edit only updates the rows' text, colour and
// tick in place, so a row being typed in is never replaced. The whole list is rebuilt only when the day,
// the clock's hours or the list's layout (hours / Quarters / one Quarter) change.
// The soft keyboard is handled in keyboard.ts; room for Obsidian's bottom bar is CSS only.
// Checkpoint rail (0.2.43): hours are track you travel, a Quarter is a stop you arrive at. The line beside a
// Quarter's hours is a coloured rail and its row has a round stop where the rail ends. With "Time labels"
// (••• View panel) the hours also show their end ("00–01") and the Quarter row its deadline ("by 03:00").

import { COMMIT_PHRASE, Day, HourLink, SlotKind, Template, checkpointAt, hourAt, hourCategory, moveSlot, setCheckpoint, setHourDone, setLabel, setNextNote, setNote } from './model';
import { hourPieceLen } from './circle';
import { NONE_COLOUR, colourOf, quarterTint } from './colours';
import { halfIcon } from './icons';
import { hh } from './svg';
import { ClockMode, faceQuarterStarts, faceRings, quarterName, ringHours } from './clock';
import { Action, PLANNER_LONG_PRESS_MS } from './gesture';

const f2 = (n: number) => (Math.round(n * 10) / 10).toString();

/** What the panel needs from the view. */
export interface PanelHost {
  /** The date shown. */
  readonly date: string;
  /** The day shown (joined with the next day's early hours). */
  readonly day: Day;
  /** Which hours the clock shows. */
  readonly clock: ClockMode;
  /** What the clock's text tool is writing for (its rows are outlined). */
  readonly sel: Action;
  /** The fixed line from Settings shown above the list. */
  rules(): string;
  /** The words in the deliverable placeholders ("Tomorrow … …"); empty = the default. */
  phrase(): string;
  /** The Quarter template entries for the face (this day's 8, then the next day's 8). */
  template(): Template;
  /** The planner day and hour now. */
  today(): { date: string; hour: number };
  /** Show, save and record an edit. */
  apply(d: Day): void;
  /** ••• View panel → Time labels: hour spans ("00–01") and Quarter deadlines ("by 03:00"). */
  timeLabels(): boolean;
  /** Goes to the task of an hour; left out where there is no map to go to. */
  openTask?(node: HourLink): void;
}

/** One kept row: its elements, so an edit only changes what it shows. */
interface Row {
  kind: SlotKind;
  /** The hour, or the Quarter's start hour. */
  at: number;
  /** A Quarter row's group (its hours and itself): its line takes the Quarter's colour. */
  group?: HTMLElement;
  row: HTMLElement;
  field: HTMLElement;
  input: HTMLInputElement;
  box: HTMLInputElement;
  /** An hour that has a task: the way to it. */
  go?: HTMLButtonElement;
}

export class ActivityPanel {
  /** Hours list: only this Quarter's three hours (a Quarter dot was tapped). */
  filter: number | null = null;
  /** The middle was tapped: it is outlined. */
  centre = false;
  /** The list shows the Quarters (middle tap), not the hours. */
  quarters = false;
  /** The row a plain tap on the clock picked: `h9` or `q9`. */
  mark: string | null = null;
  /** The hour a carried task would land in. */
  over: number | null = null;
  /** The slots in list order, for moving rows. */
  slots: { kind: SlotKind; slots: number[] } = { kind: 'hour', slots: [] };

  private shownFor = '';
  /** What the built rows are for; a different value rebuilds the list. */
  private shape = '';
  private rows: Row[] = [];
  private note: HTMLInputElement | null = null;
  private rulesEl: HTMLElement | null = null;
  private nextNote: HTMLInputElement | null = null;
  private nowEl: HTMLElement | null = null;
  private ldrag: { row: HTMLElement; from: number; to: number; y0: number; x0: number; s0: number; cy: number; active: boolean; timer: number } | null = null;
  private dragged = false;

  constructor(readonly el: HTMLElement, private host: PanelHost) {}

  /** How many times the list has been built (for tests: an edit must not rebuild it). */
  builds = 0;

  /** Show the day: rebuild the rows if the layout changed, else update them in place. */
  render(): void {
    if (this.ldrag) return; // a row is being dragged
    const h = this.host;
    const fresh = this.shownFor !== h.date; // first time this day is shown: start at now, show everything
    const quarters = fresh ? false : this.quarters, filter = fresh ? null : this.filter;
    const shape = `${h.date}|${h.clock}|${quarters ? 'q' : filter ?? 'all'}|${this.phrase()}`;
    if (shape !== this.shape) {
      const typing = activeDocument.activeElement;
      if (this.el.contains(typing) && (typing as HTMLInputElement).type === 'text') return; // typing in a row or the note: rebuild once it is left
      if (fresh) { this.shownFor = h.date; this.filter = null; this.mark = null; this.centre = false; this.quarters = false; }
      this.build();
      this.shape = shape;
      this.update();
      if (fresh) this.scrollToNow(); else this.scrollToMark();
      return;
    }
    this.update();
    this.scrollToMark();
  }

  private phrase(): string { return this.host.phrase().trim() || COMMIT_PHRASE; }

  /** The kept rows (for tests). */
  get rowEls(): HTMLElement[] { return this.rows.map((r) => r.row); }

  // ---- building (once per day / layout) ----

  private build(): void {
    const el = this.el;
    el.empty();
    this.builds++;
    this.rows = [];
    this.nowEl = null;
    this.rulesEl = el.createDiv({ cls: 'pl-list-rules' });
    this.note = this.noteField(el, 'today', 'pl-list-note', 'Today', 'Note for this day', `By the end of today ${this.phrase()}…`,
      () => this.host.day.note, (d, v) => setNote(d, v));
    const mode = this.host.clock;
    if (!this.quarters) this.buildHourRows(mode);
    else {
      // the Quarters on the face, in time order (Moon's 00/03 are 24/27: tonight runs into the next day)
      const starts = faceQuarterStarts(mode);
      this.slots = { kind: 'quarter', slots: starts };
      const two = faceRings(mode).length > 1;
      let prev = '';
      for (const start of starts) {
        const h = quarterName(mode, start).half;
        if (two && h !== prev) { const d = el.createDiv({ cls: 'pl-list-qdiv pl-list-halfdiv' }); const tag = d.createSpan({ cls: 'pl-list-qtag' }); if (h === 'Sun' || h === 'Moon') tag.innerHTML = halfIcon(h === 'Sun' ? 'sun' : 'moon'); else tag.setText(h ?? ''); }
        prev = h ?? '';
        this.buildQuarterRow(el, start, mode, undefined, this.rows.length);
      }
    }
    // last: tomorrow's Today field, written tonight (saved to the next day's file)
    this.nextNote = this.noteField(el, 'nextday', 'pl-list-note pl-list-nextnote', 'Next Day', "Next day's note", `Tomorrow ${this.phrase()}…`,
      () => this.host.day.nextNote, (d, v) => setNextNote(d, v));
  }

  /** A heading field (Today / Next Day): shows `name` until tapped, then `hint`; saves on Enter or leaving it. */
  private noteField(el: HTMLElement, key: string, cls: string, name: string, aria: string, hint: string, get: () => string | undefined, set: (d: Day, v: string) => Day): HTMLInputElement {
    return this.textField(el, key, cls, aria, name, hint, (v) => { if ((v.trim() || undefined) !== get()) this.host.apply(set(this.host.day, v)); });
  }

  /**
   * Every text field in the panel is made here, so each one behaves the same: `idle` placeholder, `hint` only while
   * typing, saved on Enter or leaving it, and a `data-key` naming it. keyboard.ts keeps any text field of the view in
   * sight while the keyboard is up, and the phone keyboard smoke test (smoke/, `npm run smoke`) opens the keyboard on
   * every kind of field it finds by `data-key`, so a new field made here is covered by both.
   */
  private textField(parent: HTMLElement, key: string, cls: string, label: string, idle: string, hint: string, save: (v: string) => void): HTMLInputElement {
    const input = parent.createEl('input', { type: 'text', cls, attr: { placeholder: idle, 'aria-label': label, 'data-key': key } });
    input.addEventListener('focus', () => (input.placeholder = hint));
    input.addEventListener('blur', () => (input.placeholder = idle));
    input.onchange = () => save(input.value);
    input.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); input.blur(); } };
    return input;
  }

  /**
   * The hours, one group per Quarter: its hours (indented, a line in the Quarter's colour on their left) and then
   * its deliverable row below them (the deliverable comes last). A Quarter dot narrows it to that one group.
   */
  private buildHourRows(mode: ClockMode): void {
    const f = this.filter;
    const hours = ringHours(mode).flat().filter((h) => f === null || (h >= f && h < f + 3)).sort((a, b) => a - b);
    this.slots = { kind: 'hour', slots: hours };
    for (let k = 0; k < hours.length;) {
      const start = hours[k] - (hours[k] % 3);
      const group = this.el.createDiv({ cls: 'pl-list-group' });
      const nest = group.createDiv({ cls: 'pl-list-nest' });
      for (; k < hours.length && hours[k] - (hours[k] % 3) === start; k++) this.buildHourRow(nest, hours[k], mode, k);
      this.buildQuarterRow(group, start, mode, group);
    }
  }

  /** One hour's row. `idx` = its place among the hours (what a drag moves). */
  private buildHourRow(parent: HTMLElement, h: number, mode: ClockMode, idx: number): void {
    const row = parent.createDiv({ cls: 'pl-list-row' });
    row.dataset.slot = String(h);
    row.dataset.idx = String(idx);
    const time = row.createSpan({ cls: 'pl-list-time', text: hh(h) });
    time.createSpan({ cls: 'pl-list-end', text: `–${hh(h + 1)}` }); // shown only with Time labels
    const field = row.createDiv({ cls: 'pl-list-field is-solid' });
    const w = 0.75 + ((hourPieceLen(mode, h) - 0.58) / 0.42) * 0.25; // as long as its piece on the clock (75–100%), left edge fixed
    field.style.marginRight = `${f2((1 - w) * 85)}%`;
    const input = this.rowInput(field, `h${h}`, 'Activity', 'In this time block I will…', (v) => {
      const d = this.host.day;
      if ((hourAt(d, h)?.label ?? '') !== v.trim()) this.host.apply(setLabel(d, h, h, v));
    });
    const go = this.host.openTask && field.createEl('button', { cls: 'pl-list-go', text: '↗', attr: { 'aria-label': 'Open the task', type: 'button' } });
    if (go) go.onclick = (e) => { e.stopPropagation(); go.blur(); const node = hourAt(this.host.day, h)?.node; if (node) this.host.openTask?.(node); };
    const box = field.createEl('input', { type: 'checkbox', attr: { 'aria-label': 'Done' } });
    box.onclick = (e) => { e.stopPropagation(); this.host.apply(setHourDone(this.host.day, h, box.checked)); };
    this.rows.push({ kind: 'hour', at: h, row, field, input, box, ...(go ? { go } : {}) });
  }

  /**
   * A Quarter's row: one thin colour block "🔆 Q1: [deliverable] ☐" (🌙 for night hours). `group` = under its hours;
   * `idx` = its place among the Quarter rows (only in the Quarters layout, where a drag moves Quarters).
   */
  private buildQuarterRow(parent: HTMLElement, start: number, mode: ClockMode, group?: HTMLElement, idx?: number): void {
    const row = parent.createDiv({ cls: 'pl-list-row pl-list-qrow' });
    row.dataset.slot = String(start);
    if (idx !== undefined) row.dataset.idx = String(idx);
    if (group) row.createSpan({ cls: 'pl-list-stop' }); // the stop at the end of its hours' rail
    const field = row.createDiv({ cls: 'pl-list-field is-solid pl-list-qblock' });
    field.createSpan({ cls: 'pl-list-due', text: `by ${hh(start + 3)}:00` }); // shown only with Time labels
    field.createSpan({ cls: 'pl-list-qlabel', text: quarterLabel(mode, start) });
    const input = this.rowInput(field, `q${start}`, 'Deliverable', `By ${hh(start + 3)}:00 ${this.phrase()}…`, (v) => {
      const d = this.host.day, now = checkpointAt(d, start);
      if ((now?.deliverable ?? '') !== v.trim()) this.host.apply(setCheckpoint(d, start, { deliverable: v, done: now?.done ?? false }));
    });
    const box = field.createEl('input', { type: 'checkbox', attr: { 'aria-label': 'Done' } });
    box.onclick = (e) => { e.stopPropagation(); const d = this.host.day, now = checkpointAt(d, start); this.host.apply(setCheckpoint(d, start, { deliverable: now?.deliverable ?? '', done: box.checked })); };
    this.rows.push({ kind: 'quarter', at: start, group, row, field, input, box });
  }

  /** A list row's text, typed in place: saved on Enter / leaving it (one undo step). Tapping the row focuses it. */
  private rowInput(field: HTMLElement, key: string, label: string, hint: string, save: (v: string) => void): HTMLInputElement {
    const input = this.textField(field, key, 'pl-list-text', label, '', hint, save); // empty rows look empty: the hint only while typing
    input.onblur = () => window.setTimeout(() => this.render(), 0); // catch up once the finger has left the list
    const r = field.closest<HTMLElement>('.pl-list-row') ?? field;
    r.onclick = (e) => { if (this.dragged) { this.dragged = false; return; } const t = e.target as HTMLElement; if (t === r || t === field || ['pl-list-time', 'pl-list-end', 'pl-list-qlabel', 'pl-list-due', 'pl-list-stop'].some((c) => t.hasClass(c))) input.focus(); };
    return input;
  }

  // ---- updating in place ----

  /** Bring every kept row up to date: text, colour, done tick, outline, the now line, the Today and Next Day fields. */
  private update(): void {
    const h = this.host, day = h.day, tpl = h.template();
    const typing = activeDocument.activeElement;
    const setValue = (input: HTMLInputElement, v: string) => { if (input !== typing && input.value !== v) input.value = v; }; // never under the finger
    const rules = h.rules().trim();
    if (this.rulesEl) { this.rulesEl.toggle(rules !== ''); if (this.rulesEl.textContent !== rules) this.rulesEl.setText(rules); }
    if (this.note) setValue(this.note, day.note ?? '');
    if (this.nextNote) setValue(this.nextNote, day.nextNote ?? '');
    this.el.toggleClass('has-times', h.timeLabels());
    const sel = h.sel;
    for (const r of this.rows) {
      if (r.kind === 'hour') {
        const hr = hourAt(day, r.at), done = hr?.done === true;
        this.paintField(r.field, colourOf(hourCategory(day, tpl, r.at)), done);
        setValue(r.input, hr?.label ?? '');
        r.box.checked = done;
        r.go?.toggle(!!hr?.node);
        r.row.toggleClass('is-over', this.over === r.at);
        r.row.toggleClass('is-sel', (sel?.kind === 'hours' && r.at >= sel.from && r.at <= sel.to) || this.mark === `h${r.at}`);
      } else {
        const cp = checkpointAt(day, r.at), done = cp?.done === true;
        const { base: colour, bands } = quarterTint(day, tpl, r.at);
        this.paintField(r.field, colour, done);
        if (r.group) { // the trail (rail and stop) takes the hours' colours, like the Quarter's row and the clock
          r.group.style.setProperty('--pl-qc', colour); r.group.toggleClass('is-empty', colour === NONE_COLOUR);
          const mixed = new Set(bands).size > 1, c = bands.map((x) => (x === NONE_COLOUR ? 'transparent' : x));
          r.group.toggleClass('is-mixed', mixed);
          r.group.style.setProperty('--pl-rail', mixed ? `linear-gradient(to bottom, ${c[0]} 0 33.34%, ${c[1]} 33.34% 66.67%, ${c[2]} 66.67%)` : '');
        }
        this.paintBands(r.field, bands, done);
        setValue(r.input, cp?.deliverable ?? '');
        r.box.checked = done;
        r.row.toggleClass('is-sel', (sel?.kind === 'quarter' && sel.start === r.at) || this.mark === `q${r.at}`);
      }
    }
    this.placeNow();
  }

  /** The part of a row that holds the text and tick: in the slot's colour, hatched when done; empty = hollow. */
  private paintField(field: HTMLElement, colour: string, done: boolean): void {
    field.style.setProperty('--pl-c', colour);
    field.toggleClass('is-done', done);
    field.toggleClass('is-empty', colour === NONE_COLOUR);
  }

  /** A Quarter whose hours differ: its three hours' colours side by side, as on the clock. */
  private paintBands(field: HTMLElement, cols: string[], done: boolean): void {
    field.style.backgroundImage = '';
    field.style.backgroundColor = '';
    field.toggleClass('has-empty', false);
    field.querySelectorAll('.pl-list-hole').forEach((x) => x.remove());
    if (new Set(cols).size <= 1) return;
    const c = cols.map((x) => (x === NONE_COLOUR ? 'transparent' : x)); // empty hours: see-through (the row is outlined)
    const bands = `linear-gradient(to right, ${c[0]} 0 33.34%, ${c[1]} 33.34% 66.67%, ${c[2]} 66.67%)`;
    field.style.backgroundImage = done ? `repeating-linear-gradient(-45deg, rgba(0,0,0,.45) 0 3px, transparent 3px 10px), ${bands}` : bands;
    field.style.backgroundColor = 'transparent'; // the bands keep their own colours
    field.toggleClass('has-empty', cols.includes(NONE_COLOUR));
    cols.forEach((x, k) => { // empty hours: one dashed outline round them, a dashed line between neighbours
      if (x !== NONE_COLOUR) return;
      const hole = createDiv({ cls: 'pl-list-hole' });
      field.insertBefore(hole, field.firstChild); // behind the text and tick
      hole.style.left = `${k * 33.34}%`;
      if (k > 0 && cols[k - 1] === NONE_COLOUR) hole.style.borderLeftWidth = '0'; // its left line is the neighbour's right
      hole.style.borderRadius = k === 0 ? '10px 0 0 10px' : k === 2 ? '0 10px 10px 0' : '0';
    });
  }

  /** Today only: a red line across the row holding now, as far down it as the minutes. */
  private placeNow(): void {
    const { date, hour } = this.host.today();
    const len = this.quarters ? 3 : 1;
    const kind: SlotKind = this.quarters ? 'quarter' : 'hour'; // the hours carry the line; their Quarter row does not
    const target = date === this.host.date ? this.rows.find((r) => r.kind === kind && hour >= r.at && hour < r.at + len) : undefined;
    for (const r of this.rows) if (r !== target) r.row.removeClass('has-now');
    if (!target) { this.nowEl?.remove(); this.nowEl = null; return; }
    target.row.addClass('has-now');
    const line = this.nowEl ??= createDiv({ cls: 'pl-list-now' });
    if (line.parentElement !== target.row) target.row.appendChild(line);
    line.style.top = `${((hour - target.at) / len) * 100}%`;
  }

  // ---- scrolling ----

  /** Screen px per px of the list: a Daywheel box is as big as the map is zoomed. */
  get zoom(): number { return this.el.getBoundingClientRect().height / this.el.offsetHeight || 1; }

  /**
   * Opening a day: like Google Calendar, the list starts with now's row about a third of the way down
   * (the hours just past stay in sight above it). Days without the red line start at the top.
   */
  scrollToNow(smooth = false): void {
    window.requestAnimationFrame(() => {
      const row = this.el.querySelector<HTMLElement>('.pl-list-row.has-now');
      const lr = this.el.getBoundingClientRect(), rr = row?.getBoundingClientRect();
      const top = rr ? this.el.scrollTop + (rr.top - lr.top - lr.height / 3) / this.zoom : 0;
      this.el.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
    });
  }

  /** Where the list's red line is on screen; null if there is none or (unless `any`) it is scrolled out of sight. */
  /** Let go of the row being typed in (it saves as it blurs), so what a tap marks is the only place keys can go. */
  releaseTyping(): void {
    const a = activeDocument.activeElement as HTMLElement | null;
    if (a && a.tagName.toLowerCase() === 'input' && this.el.contains(a)) a.blur();
  }

  nowLineTop(any = false): number | null {
    const line = this.el.querySelector<HTMLElement>('.pl-list-now');
    if (!line) return null;
    const lr = this.el.getBoundingClientRect(), y = line.getBoundingClientRect().top;
    return any || (y >= lr.top && y <= lr.bottom) ? y : null;
  }

  private scrollToMark(): void {
    const row = this.el.querySelector<HTMLElement>('.pl-list-row.is-sel');
    if (!row) return;
    const lr = this.el.getBoundingClientRect(), rr = row.getBoundingClientRect();
    if (rr.top < lr.top || rr.bottom > lr.bottom) this.el.scrollTop += (rr.top - lr.top - (lr.height - rr.height) / 2) / this.zoom;
  }

  // ---- long-press a row, drag, let go: insert there and shift the rows in between ----

  down(e: PointerEvent): void {
    const t = e.target as HTMLElement;
    const row = t.closest<HTMLElement>('.pl-list-row');
    if (!row || row.dataset.idx === undefined || (t as HTMLInputElement).type === 'checkbox' || t.hasClass('pl-list-go') || e.button !== 0) return; // a Quarter row under its hours does not move
    const from = Number(row.dataset.idx);
    this.ldrag = { row, from, to: from, x0: e.clientX, y0: e.clientY, s0: this.el.scrollTop, cy: e.clientY, active: false, timer: window.setTimeout(() => this.lift(), PLANNER_LONG_PRESS_MS) };
  }

  /** A row is lifted (touch moves must not scroll). */
  get dragging(): boolean { return this.ldrag?.active === true; }
  /** A press on a row is pending or lifted. */
  get pressed(): boolean { return this.ldrag !== null; }

  private lift(): void {
    const d = this.ldrag;
    if (!d) return;
    d.active = true;
    (activeDocument.activeElement as HTMLElement | null)?.blur?.();
    d.row.addClass('is-lifted');
    this.el.addClass('is-dragging');
    navigator.vibrate?.(15);
  }

  move(e: PointerEvent): void {
    const d = this.ldrag;
    if (!d) return;
    if (!d.active) { if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 10) { window.clearTimeout(d.timer); this.ldrag = null; } return; } // scrolling or typing
    e.preventDefault();
    d.cy = e.clientY;
    this.track();
    const lb = this.el.getBoundingClientRect(); // scroll at the edges
    if (e.clientY < lb.top + 30) this.el.scrollTop -= 8; else if (e.clientY > lb.bottom - 30) this.el.scrollTop += 8;
  }

  /** Keep the lifted text under the finger (scroll included) and update the drop line. The time box stays put. */
  track(): void {
    const d = this.ldrag;
    if (!d?.active) return;
    const dy = (d.cy - d.y0) / this.zoom + this.el.scrollTop - d.s0;
    for (const c of Array.from(d.row.children) as HTMLElement[]) if (!c.hasClass('pl-list-time')) c.style.transform = `translateY(${dy}px)`;
    const y = d.cy;
    const rows = Array.from(this.el.querySelectorAll<HTMLElement>('.pl-list-row')).filter((r) => r.dataset.idx !== undefined); // only rows of the lifted kind
    let to = d.from;
    for (const r of rows) { const b = r.getBoundingClientRect(); if (r !== d.row && y > b.top + b.height / 2) to = Math.max(to, Number(r.dataset.idx)); }
    for (const r of rows) { const b = r.getBoundingClientRect(); if (r !== d.row && y < b.top + b.height / 2) { to = Math.min(to, Number(r.dataset.idx)); break; } }
    d.to = to;
    for (const r of rows) { const i = Number(r.dataset.idx); r.toggleClass('drop-above', i === to && to < d.from); r.toggleClass('drop-below', i === to && to > d.from); }
  }

  up(drop: boolean): void {
    const d = this.ldrag;
    if (!d) return;
    window.clearTimeout(d.timer);
    this.ldrag = null;
    if (!d.active) return;
    this.dragged = true; // the click that follows is not a tap
    window.setTimeout(() => { this.dragged = false; }, 300);
    this.el.removeClass('is-dragging');
    // the rows are kept: put the lifted one and the drop line back by hand
    d.row.removeClass('is-lifted');
    for (const c of Array.from(d.row.children) as HTMLElement[]) c.style.transform = '';
    this.el.querySelectorAll('.pl-list-row').forEach((r) => { r.removeClass('drop-above'); r.removeClass('drop-below'); });
    const { kind, slots } = this.slots;
    if (drop && d.to !== d.from) this.host.apply(moveSlot(this.host.day, kind, slots, d.from, d.to, this.host.template()));
    else this.render();
  }
}

/** A Quarter row's label: 🔆 for day hours (06–18), 🌙 for night, then its name, e.g. "🔆 Q1:". */
export function quarterLabel(mode: ClockMode, start: number): string {
  const h = start % 24;
  return `${h >= 6 && h < 18 ? '🔆' : '🌙'} Q${quarterName(mode, start).q}:`;
}
