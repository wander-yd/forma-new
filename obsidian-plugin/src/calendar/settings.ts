// Settings ▸ Forma ▸ Google Calendar (docs/design/google-calendar.md, C4): the calendars of this device, on or off, and the
// field a secret address is pasted in. An address is never shown again once it was added. Obsidian's `Setting` is handed in
// (src/planner/settings.ts), so nothing of Obsidian is imported at run time.

import type { Setting } from 'obsidian';
import type { Dialogs } from '../core/platform';
import { CalendarError, type CalendarSource } from './source';
import { WHERE, refusedWords, stateWords } from './words';

export interface CalendarSettingsUi {
  Setting: new (el: HTMLElement) => Setting;
  dialogs: Dialogs;
}

/** How often "5 minutes ago" is said anew, and a calendar whose time has come is read. */
const TICK = 30_000;
const READING = 'Reading…';

/** What the section says and holds while the settings are open: the page is drawn again when something else on it changes. */
export interface CalendarView { pasted: string; said: string; busy: Set<'add' | 'read'>; show(): void }
export const calendarView = (): CalendarView => ({ pasted: '', said: '', busy: new Set(), show: () => {} });

/** Draws the section into [el]. `stop` ends it (the page closes or is drawn again). */
export function drawCalendarSettings(el: HTMLElement, ui: CalendarSettingsUi, source: CalendarSource, view: CalendarView = calendarView()): { stop(): void } {
  const doc = el.ownerDocument, win = doc.defaultView ?? window;
  const div = (to: HTMLElement, cls: string): HTMLElement => { const d = to.appendChild(doc.createElement('div')); d.className = cls; return d; };
  const box = div(el, 'forma-cal-settings');
  new ui.Setting(box).setName('Google Calendar').setHeading();
  if (!source.able) {
    new ui.Setting(box).setDesc('Google Calendar needs Obsidian 1.11.4 or newer.');
    return { stop: () => {} };
  }
  new ui.Setting(box).setDesc('The events of your calendars, to look at only. For now this page only counts them: the next step shows them in the Daywheel. Forma asks calendar.google.com for the calendars you add here. The addresses and the events stay on this device: not in your vault, not in a .forma file.');
  const rows = div(box, 'forma-cal-rows');

  let stopped = false;
  const add = new ui.Setting(box).setName('Add a calendar').setDesc(`${WHERE} Or paste the text that "Copy for my other device" gave on another device.`);
  add.settingEl.classList.add('forma-cal-add');
  const said = div(box, 'forma-cal-said');
  said.setAttribute('role', 'status');
  const say = (text: string): void => { view.said = text; view.show(); };
  /** Does [work], says what came of it, and why not when it did not. [as]: its button waits for it; the others do not. */
  const run = async (work: () => Promise<string>, as?: 'add' | 'read'): Promise<void> => {
    if (as && view.busy.has(as)) return;
    if (as) { view.busy.add(as); say(READING); }
    let words: string;
    try { words = await work(); } catch (e) { words = e instanceof CalendarError ? refusedWords(e.why) : 'This did not work.'; } // (nothing of [e]: it could name the address)
    if (as) view.busy.delete(as);
    if (words) say(words);
    else if (as && view.said === READING && !view.busy.size) say(''); // (what something else said meanwhile stays)
    else view.show();
  };

  let field!: HTMLInputElement, addButton!: HTMLButtonElement, readButton!: HTMLButtonElement;
  add.addText((t) => {
    t.setPlaceholder('Paste the secret address');
    field = t.inputEl;
    field.addEventListener('input', () => { view.pasted = field.value; });
    field.autocomplete = 'off';
    field.spellcheck = false;
    const go = (): void => {
      const text = view.pasted;
      if (text.trim() === '') { say('Paste the address first.'); return; }
      void run(async () => {
        const { added, unsure } = await source.add(text);
        if (!unsure.length && view.pasted === text) view.pasted = ''; // (it is a secret, and is not needed here any more)
        return `Added: ${added.join(', ')}${unsure.length ? `. Not changed, as Google could not be asked which address works: ${unsure.join(', ')}. Press Add again later.` : ''}`;
      }, 'add');
    };
    field.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } });
    add.addButton((b) => { addButton = b.setButtonText('Add').setCta().onClick(go).buttonEl; });
  });

  const foot = new ui.Setting(box);
  foot.addButton((b) => { readButton = b.setButtonText('Read now').onClick(() => void run(async () => { await source.refresh(true); return ''; }, 'read')).buttonEl; });
  foot.addButton((b) => b.setButtonText('Copy for my other device').onClick(() => void (async () => {
    if (!await ui.dialogs.confirm('This copies the secret addresses of your calendars. Whoever has them can read those calendars. Bring them over with a password manager, not in a chat, and paste them in this same place there.', 'Copy', 'Cancel')) return;
    await run(async () => {
      const { text, without } = source.code();
      try { await win.navigator.clipboard.writeText(text); } catch { return 'Could not copy.'; }
      return `Copied. Paste it in the settings of Forma on the other device.${without.length ? ` Not in it, as the address is not on this device any more: ${without.join(', ')}.` : ''}`;
    });
  })()));

  view.show = () => {
    said.textContent = view.said;
    if (field.value !== view.pasted) field.value = view.pasted;
    addButton.disabled = view.busy.has('add');
    readButton.disabled = view.busy.has('read');
  };
  view.show();
  const draw = (): void => {
    if (stopped) return;
    const { list } = source, now = new Date();
    foot.settingEl.style.display = list.length ? '' : 'none';
    // (Of a row that stays only the words are written again: its buttons keep the focus.)
    const had = new Map(Array.from(rows.children, (r) => [(r as HTMLElement).dataset.calendar!, r as HTMLElement]));
    for (const c of list) {
      const key = `${c.id} ${c.name}`, there = had.get(key);
      had.delete(key);
      if (there) {
        const words = there.querySelector('.setting-item-description')!, text = stateWords(c, now);
        if (words.textContent !== text) words.textContent = text;
        continue;
      }
      const row = new ui.Setting(rows).setName(c.name).setDesc(stateWords(c, now));
      row.settingEl.dataset.calendar = key;
      const dot = doc.createElement('span');
      dot.className = 'forma-cal-dot';
      dot.style.background = c.colour;
      row.settingEl.prepend(dot);
      row.addToggle((t) => t.setValue(c.on).setTooltip(`Show ${c.name}`).onChange((on) => void run(async () => { await source.setOn(c.id, on); return ''; })));
      row.addButton((b) => b.setButtonText('Remove').onClick(() => void ui.dialogs.confirm(`Remove ${c.name} from this device? Its address and its events are deleted here. In Google Calendar nothing changes.`, 'Remove', 'Keep')
        .then((yes) => (yes ? run(async () => { await source.remove(c.id); return `Removed: ${c.name}`; }) : undefined))));
    }
    for (const gone of had.values()) gone.remove();
  };

  const off = source.watch(draw);
  draw();
  void run(async () => { await source.refresh(); return ''; });
  const tick = win.setInterval(() => {
    if (!box.isConnected) { stop(); return; } // (drawn once more after the page was closed: nobody else stops it)
    draw(); if (doc.visibilityState === 'visible') void source.refresh().catch(() => {});
  }, TICK);
  const stop = (): void => { stopped = true; off(); win.clearInterval(tick); };
  return { stop };
}
