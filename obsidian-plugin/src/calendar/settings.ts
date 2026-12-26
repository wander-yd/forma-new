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

/** Draws the section into [el]. `stop` ends it (the page closes or is drawn again). */
export function drawCalendarSettings(el: HTMLElement, ui: CalendarSettingsUi, source: CalendarSource): { stop(): void } {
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
  const say = (text: string): void => { said.textContent = text; };
  /** Does [work], says what came of it, and why not when it did not. [b]: the button that waits for it; the others do not. */
  const run = async (work: () => Promise<string>, b?: HTMLButtonElement): Promise<void> => {
    if (b?.disabled) return;
    if (b) { b.disabled = true; say(READING); }
    let words: string;
    try { words = await work(); } catch (e) { words = e instanceof CalendarError ? refusedWords(e.why) : 'This did not work.'; } // (nothing of [e]: it could name the address)
    if (b) b.disabled = false;
    if (words || said.textContent === READING) say(words); // (what something else said meanwhile stays)
  };

  add.addText((t) => {
    t.setPlaceholder('Paste the secret address');
    const { inputEl: field } = t;
    field.autocomplete = 'off';
    field.spellcheck = false;
    let button: HTMLButtonElement;
    const go = (): void => {
      const text = field.value;
      if (text.trim() === '') { say('Paste the address first.'); return; }
      void run(async () => {
        const names = await source.add(text);
        if (field.value === text) field.value = ''; // (it is a secret, and is not needed here any more)
        return `Added: ${names.join(', ')}`;
      }, button);
    };
    field.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } });
    add.addButton((b) => { button = b.setButtonText('Add').setCta().onClick(go).buttonEl; });
  });

  const foot = new ui.Setting(box);
  foot.addButton((b) => b.setButtonText('Read now').onClick(() => void run(async () => { await source.refresh(true); return ''; }, b.buttonEl)));
  foot.addButton((b) => b.setButtonText('Copy for my other device').onClick(() => void (async () => {
    if (!await ui.dialogs.confirm('This copies the secret addresses of your calendars. Whoever has them can read those calendars. Bring them over with a password manager, not in a chat, and paste them in this same place there.', 'Copy', 'Cancel')) return;
    await run(async () => {
      try { await win.navigator.clipboard.writeText(source.code()); } catch { return 'Could not copy.'; }
      return 'Copied. Paste it in the settings of Forma on the other device.';
    });
  })()));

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
  const tick = win.setInterval(() => { draw(); if (doc.visibilityState === 'visible') void source.refresh().catch(() => {}); }, TICK);
  return { stop: () => { stopped = true; off(); win.clearInterval(tick); } };
}
