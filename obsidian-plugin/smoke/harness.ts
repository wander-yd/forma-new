// Phone keyboard smoke test, page side: the real activity panel (panel.ts) and keyboard code (keyboard.ts) in a
// phone-sized stand-in for Obsidian mobile, with styles.css. smoke.mjs drives it in Chromium through Playwright.
// What Obsidian does around us is faked here: Capacitor's keyboard events, the app box shrinking when the
// keyboard opens (Obsidian resizes its own box, not the window), and the bottom bar hiding while typing.

import { ActivityPanel, PanelHost } from '../src/planner/panel';
import { DaywheelKeyboard } from '../src/planner/keyboard';
import { Day, EMPTY_TEMPLATE, emptyDay } from '../src/planner/model';
import { installDomHelpers } from '../src/planner/dom';

// ---- the Obsidian DOM helpers panel.ts uses ----
installDomHelpers();

// ---- Capacitor's keyboard plugin, fired by hand ----
const handlers = new Map<string, (() => void)[]>();
(window as unknown as Record<string, unknown>).Capacitor = { Plugins: { Keyboard: {
  addListener(e: string, f: () => void) { handlers.set(e, [...(handlers.get(e) ?? []), f]); return Promise.resolve({ remove() {} }); },
} } };
const fire = (e: string) => (handlers.get(e) ?? []).forEach((f) => f());

// ---- the page: Obsidian's app box, the Daywheel view (bar, clock, panel, dock) and its bottom bar ----
const H = window.innerHeight;
const app = document.body.createDiv({ cls: 'app' });
app.createDiv({ cls: 'app-header', text: 'Daywheel' });
const root = app.createDiv({ cls: 'pl-view' });
root.createDiv({ cls: 'pl-bar', text: '07/12/26 Mon' });
root.createDiv({ cls: 'pl-holder' }).createDiv({ cls: 'fake-clock' }); // the clock: takes what the list leaves
const navbar = app.createDiv({ cls: 'mobile-navbar' });
const keyboard = document.body.createDiv({ cls: 'fake-keyboard' });

const date = '2026-12-07';
let day: Day = emptyDay(date);
const host: PanelHost = {
  date, clock: '24h', sel: null,
  get day() { return day; },
  rules: () => '',
  phrase: () => '',
  template: () => [...EMPTY_TEMPLATE, ...EMPTY_TEMPLATE],
  today: () => ({ date, hour: 2 }), // like the phone screenshot: now near the top, Next Day far below
  apply(d: Day) { day = d; panel.render(); },
  timeLabels: () => false,
};
const panel = new ActivityPanel(root.createDiv({ cls: 'pl-list' }), host);
root.createDiv({ cls: 'pl-dock' });
const registered: (() => unknown)[] = [];
const kb = new DaywheelKeyboard({ root, list: panel.el, register: (f) => registered.push(f) });
kb.start(true);
panel.render();

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

/** The keyboard's height on the phone the screenshots came from (about 40% of the screen). */
export const KB = Math.round(H * 0.4);

/** How the app box shrinks relative to Capacitor's "did show": before it, after it, or in steps across it. */
export type Order = 'before' | 'after' | 'steps';

async function setAppHeight(h: number): Promise<void> { app.style.height = `${h}px`; await frames(); }

const api = {
  KB,
  /** Every text field in the panel, by its `data-key` (panel.ts gives every field one). */
  fields(): string[] {
    return Array.from(panel.el.querySelectorAll<HTMLInputElement>('input[type=text]')).map((i) => i.dataset.key ?? '(no data-key)');
  },
  input(key: string): HTMLInputElement {
    const i = panel.el.querySelector<HTMLInputElement>(`input[type=text][data-key="${key}"]`);
    if (!i) throw new Error(`no field ${key}`);
    return i;
  },
  /** Tap a field the way a finger does (the browser scrolls it into view first, then focuses it). */
  async tap(key: string): Promise<void> {
    const i = api.input(key);
    i.scrollIntoView({ block: 'nearest' });
    i.focus();
    await frames();
  },
  /** The keyboard opens for the focused field, the app box shrinking in the given order. */
  async open(order: Order): Promise<void> {
    keyboard.style.display = 'block';
    fire('keyboardWillShow');
    navbar.style.display = 'none'; // Obsidian hides its bottom bar while typing
    if (order === 'before') { await setAppHeight(H - KB); fire('keyboardDidShow'); }
    else if (order === 'after') { fire('keyboardDidShow'); await wait(50); await setAppHeight(H - KB); }
    else { await setAppHeight(H - KB / 2); fire('keyboardDidShow'); await wait(50); await setAppHeight(H - KB); }
    await wait(400);
    await frames();
  },
  /** Back: the keyboard closes. */
  async close(): Promise<void> {
    fire('keyboardWillHide');
    keyboard.style.display = 'none';
    navbar.style.display = '';
    await setAppHeight(H);
    fire('keyboardDidHide');
    await wait(100);
  },
  /** Is the focused field fully inside the list's visible part and above the keyboard? */
  check(): { ok: boolean; why: string } {
    const a = document.activeElement as HTMLElement | null;
    if (!a || !panel.el.contains(a)) return { ok: false, why: 'no panel field has focus' };
    const ir = a.getBoundingClientRect(), lr = panel.el.getBoundingClientRect();
    const floor = Math.min(lr.bottom, H - KB);
    const ok = ir.top >= lr.top - 1 && ir.bottom <= floor + 1 && ir.height > 0;
    return { ok, why: `field ${Math.round(ir.top)}–${Math.round(ir.bottom)}, list ${Math.round(lr.top)}–${Math.round(lr.bottom)}, keyboard top ${H - KB}` };
  },
  state(): { up: boolean; isKb: boolean; focused: boolean; listBottom: number; appBottom: number } {
    return { up: kb.up, isKb: root.classList.contains('is-kb'), focused: panel.el.contains(document.activeElement), listBottom: panel.el.getBoundingClientRect().bottom, appBottom: app.getBoundingClientRect().bottom };
  },
  /** Back to the start: keyboard down, nothing focused, the list at now. */
  async reset(): Promise<void> {
    (document.activeElement as HTMLElement | null)?.blur();
    if (kb.up) await api.close();
    panel.scrollToNow();
    await frames();
  },
};
(window as unknown as Record<string, unknown>).smoke = api;
