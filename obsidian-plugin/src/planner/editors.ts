// Day Planner tools, drawn around the ring (never over it):
//  - palette: the five colours, popping out of the toolbar's colour button (long-press = name magnifier);
//  - text box at the bottom: an hour range's activity, or a Quarter's deliverable + done.
// Colours carry no text; long-press shows a magnifier bubble (slide, let go to pick).

import { CATEGORIES, Category, Day, checkpointAt, hourAt, setCheckpoint, setLabel } from './model';
import { CATEGORY_NAME, NONE_COLOUR, colourOf } from './colours';
import { hh } from './svg';

/** What the colour tool paints: a colour, or `clear` = back to the Quarter colour (the old eraser). */
export type Brush = Category | 'clear';

/** An HTML colour box: filled, or hollow (dashed outline) when empty. */
export function paintBox(el: HTMLElement, colour: string): void {
  const empty = colour === NONE_COLOUR;
  el.style.background = empty ? 'transparent' : colour;
  el.classList.toggle('pl-empty', empty);
}

const hhmm = (h: number) => `${hh(h)}:00`; // 24–29 = tomorrow 00–05

import { PLANNER_LONG_PRESS_MS } from './gesture';
import { IconFn } from './platform';
export { PLANNER_LONG_PRESS_MS };

interface PressItem {
  el: HTMLElement;
  name: string;
  colour?: string; // bubble colour; default: the accent
  pick?: () => void; // what a tap does, and what letting go after a long press does
}

/**
 * Keyboard-style press handling for a row of items inside `box`:
 * tap → pick; long-press → magnifier bubble with the name above the item under the finger;
 * slide → the bubble follows; let go → pick the item under the finger (if it can be picked).
 */
function pressRow(box: HTMLElement, items: PressItem[]): void {
  box.style.touchAction = 'none'; // sliding along the row must not scroll the modal
  for (const it of items) {
    it.el.setAttr('aria-label', it.name);
    it.el.setAttr('title', it.name); // mouse hover
    it.el.addEventListener('contextmenu', (e) => e.preventDefault()); // Android long-press menu
  }
  let timer = 0;
  let bubble: HTMLElement | null = null;
  let current: PressItem | null = null;
  let pointer = -1;
  const itemAt = (x: number, y: number) => items.find((it) => {
    const r = it.el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top - 40 && y <= r.bottom + 40; // generous vertically while sliding
  }) ?? null;
  const show = (it: PressItem) => {
    const r = it.el.getBoundingClientRect();
    bubble ??= activeDocument.body.createDiv({ cls: 'pl-mag' });
    bubble.setText(it.name);
    bubble.style.setProperty('--mag', it.colour ?? 'var(--forma-interactive-accent)');
    bubble.style.left = `${r.left + r.width / 2}px`;
    bubble.style.top = `${r.top - 10}px`;
    bubble.style.minWidth = `${Math.max(r.width * 1.5, 84)}px`;
  };
  const end = () => { window.clearTimeout(timer); bubble?.remove(); bubble = null; pointer = -1; };

  box.addEventListener('pointerdown', (e) => {
    const it = itemAt(e.clientX, e.clientY);
    if (!it || e.button !== 0) return;
    e.preventDefault();
    current = it;
    pointer = e.pointerId;
    box.setPointerCapture(e.pointerId);
    if (e.pointerType !== 'mouse') timer = window.setTimeout(() => current && show(current), PLANNER_LONG_PRESS_MS);
  });
  box.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer) return;
    const it = itemAt(e.clientX, e.clientY);
    if (bubble) { if (it && it !== current) { current = it; show(it); } }
    else if (it !== current) { window.clearTimeout(timer); current = null; } // slid off before the long press: no tap
  });
  box.addEventListener('pointerup', (e) => {
    if (e.pointerId !== pointer) return;
    const it = bubble ? current : itemAt(e.clientX, e.clientY) === current ? current : null;
    end();
    current = null;
    it?.pick?.();
  });
  box.addEventListener('pointercancel', () => { end(); current = null; });
}

/** The palette: one dot per colour; the chosen one has a ✓. */
export function palette(el: HTMLElement, chosen: Brush, pick: (c: Brush) => void, setIcon: IconFn): void {
  const row = el.createDiv({ cls: 'pl-palette' });
  const items: PressItem[] = CATEGORIES.map((c) => {
    const dot = row.createDiv({ cls: 'pl-dot' });
    dot.style.background = colourOf(c);
    if (c === chosen) setIcon(dot, 'check');
    return { el: dot, name: CATEGORY_NAME[c], colour: colourOf(c), pick: () => pick(c) };
  });
  // clear: hours back to their Quarter colour; a Quarter back to the template
  const clear = row.createDiv({ cls: 'pl-dot pl-dot-clear' });
  paintBox(clear, NONE_COLOUR);
  setIcon(clear, chosen === 'clear' ? 'check' : 'eraser');
  items.push({ el: clear, name: 'Clear', colour: NONE_COLOUR, pick: () => pick('clear') });
  pressRow(row, items);
}

/** Enter in a text box: keep it here (it would otherwise press whatever has focus behind) and leave the box. */
function enterLeaves(input: HTMLInputElement): void {
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    e.stopPropagation();
    input.blur(); // fires change → saved
  });
}

export interface TextCtx { day: () => Day; apply: (d: Day) => void; close: () => void; icon: IconFn }

function box(el: HTMLElement, placeholder: string, value: string, ctx: TextCtx, save: (v: string) => void): HTMLInputElement {
  const row = el.createDiv({ cls: 'pl-textrow' });
  const input = row.createEl('input', { type: 'text', cls: 'pl-activity', attr: { placeholder } });
  input.defaultValue = value;
  input.addEventListener('change', () => { save(input.value); input.defaultValue = input.value; }); // (default = what is saved)
  enterLeaves(input);
  const x = row.createDiv({ cls: 'clickable-icon', attr: { 'aria-label': 'Close' } });
  ctx.icon(x, 'x');
  x.onclick = ctx.close;
  return input;
}

/** Activity of hours `from`..`to`. Returns a flush (saves what was typed). */
export function hourText(el: HTMLElement, ctx: TextCtx, from: number, to: number): () => void {
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const labels = () => hours.map((h) => hourAt(ctx.day(), h)?.label ?? '');
  const l0 = labels();
  const save = (v: string) => { if (!labels().every((l) => l === v.trim())) ctx.apply(setLabel(ctx.day(), from, to, v)); };
  const name = from === to ? hhmm(from) : `${hhmm(from)}–${hhmm((to + 1) % 24)}`;
  const input = box(el, `${name} activity`, l0.every((l) => l === l0[0]) ? l0[0] : '', ctx, save);
  return () => { if (input.value !== input.defaultValue) save(input.value); }; // not typed in: another Daywheel may have changed it since
}

/** Deliverable + done of the Quarter starting at `start`. Returns a flush. */
export function quarterText(el: HTMLElement, ctx: TextCtx, start: number, name: string): () => void {
  const cp = checkpointAt(ctx.day(), start);
  const isDone = () => checkpointAt(ctx.day(), start)?.done ?? false;
  const save = (v: string, done = isDone()) => {
    const now = checkpointAt(ctx.day(), start);
    if ((now?.deliverable ?? '') === v.trim() && (now?.done ?? false) === done) return;
    ctx.apply(setCheckpoint(ctx.day(), start, { deliverable: v, done }));
  };
  const input = box(el, `${name} deliverable`, cp?.deliverable ?? '', ctx, save);
  const tick = el.querySelector('.pl-textrow')!.createDiv({ cls: 'pl-tick clickable-icon', attr: { 'aria-label': 'Done' } });
  ctx.icon(tick, 'check');
  tick.toggleClass('is-done', isDone());
  tick.onclick = () => { save(input.value, !isDone()); tick.toggleClass('is-done', isDone()); };
  const row = el.querySelector('.pl-textrow')!;
  row.insertBefore(tick, row.children[1]); // ✓ before ×
  return () => { if (input.value !== input.defaultValue) save(input.value); };
}
