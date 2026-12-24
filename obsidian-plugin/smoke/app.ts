// Daywheel-without-Obsidian smoke test, page side: the whole Daywheel screen (src/planner/app.ts) in a plain web
// page, with in-memory files, a fake notice and fake icons. Proves the screen runs outside Obsidian (the standalone
// app's starting point). smoke.mjs drives it in Chromium through Playwright.

import { DaywheelApp, PlannerHost, PlannerPrefs } from '../src/planner/app';
import { installDomHelpers } from '../src/planner/dom';
import { TextFiles } from '../src/core/files';
import { SharedDays } from '../src/planner/shareddays';
import { EMPTY_TEMPLATE } from '../src/planner/model';

installDomHelpers();

const files = new Map<string, string>();
const memory: TextFiles = {
  async exists(p) { return files.has(p) || [...files.keys()].some((k) => k.startsWith(p + '/')); },
  async read(p) { const v = files.get(p); if (v === undefined) throw new Error(`${p} not found`); return v; },
  async write(p, d) { files.set(p, d); },
  async mkdir() {},
};
const notices: string[] = [];
const shows = new Set<() => void>();
let listeners = 0;

const host: PlannerHost = {
  plannerMode: 'dual', plannerSplit: 'ampm', plannerNumbers: true, plannerActivities: true, plannerSquare: false,
  plannerQuarters: false, plannerRules: '', plannerTimeLabels: false, plannerDebug: false,
  plannerTemplates: [{ id: 'default', name: 'Default', quarters: [...EMPTY_TEMPLATE] }], plannerWeekdays: Array(7).fill('default'), plannerFolder: 'My week',
  async savePlanner(patch: Partial<PlannerPrefs>) { Object.assign(host, patch); },
};

const root = document.body.createDiv({ cls: 'pl-view' });
const app = new DaywheelApp(root, host, {
  days: new SharedDays(memory),
  notice: (m) => { notices.push(m); },
  icon: (el, name) => { el.dataset.icon = name; },
  isMobile: true,
  isActive: () => true,
  onShow: (f) => { shows.add(f); listeners++; return () => { shows.delete(f); listeners--; }; },
});

const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const ready = app.open();

const api = {
  async ready(): Promise<void> { await ready; await frames(); },
  state() {
    return {
      clock: !!root.querySelector('.pl-holder svg'),
      today: !!root.querySelector('input[data-key="today"]'),
      date: root.querySelector('.pl-date')?.textContent ?? '',
      icons: Array.from(root.querySelectorAll<HTMLElement>('[data-icon]')).map((e) => e.dataset.icon ?? ''),
      files: Object.fromEntries(files),
      notices: [...notices],
      listeners,
    };
  },
  async typeToday(text: string): Promise<void> {
    const i = root.querySelector<HTMLInputElement>('input[data-key="today"]')!;
    i.focus(); i.value = text; i.dispatchEvent(new Event('change')); i.blur();
    await new Promise((r) => setTimeout(r, 50));
  },
  async press(label: string): Promise<void> {
    root.querySelector<HTMLElement>(`button[aria-label="${label}"]`)!.click();
    await new Promise((r) => setTimeout(r, 50)); await frames();
  },
  /** The host says the Daywheel is back on screen (a file synced in meanwhile). */
  async show(): Promise<void> { shows.forEach((f) => f()); await new Promise((r) => setTimeout(r, 50)); await frames(); },
  write(path: string, data: string): void { files.set(path, data); },
  close(): void { app.close(); },
};
(window as unknown as Record<string, unknown>).daywheel = api;
