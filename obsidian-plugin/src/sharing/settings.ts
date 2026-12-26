// Settings ▸ Forma ▸ Sharing (docs/design/share-link.md §9.5): the setup code, the server lock, the address of the
// server, and every space that is shared, also one whose file is gone. Obsidian's `Setting` is handed in
// (src/planner/settings.ts), so nothing of Obsidian is imported at run time. The server is asked only when Check, Refresh
// or Stop sharing is pressed.

import type { Setting } from 'obsidian';
import { formatSize } from '../attach/store';
import type { Dialogs } from '../core/platform';
import { ShareError } from '../share/wire';
import type { ShareDesk } from './desk';
import { readSetupCode } from './setup';
import { stopWords } from './window';
import { troubleWords, whenWords } from './words';

export interface ShareSettingsUi {
  Setting: new (el: HTMLElement) => Setting;
  dialogs: Dialogs;
  notice(message: string, ms?: number): void;
}

/** Draws the section into [el]. `stop` ends it (the page closes or is drawn again). */
export function drawShareSettings(el: HTMLElement, ui: ShareSettingsUi, desk: ShareDesk): { stop(): void } {
  const box = el.appendChild(el.ownerDocument.createElement('div'));
  box.className = 'forma-share-settings';
  const doc = box.ownerDocument;
  let lock = '', busy = false, said = '', paste = false;

  const words = (e: unknown, doing: 'look' | 'stop'): string => (e instanceof ShareError ? troubleWords(e.why, doing) : `This did not work: ${e instanceof Error ? e.message : String(e)}`);
  const copy = (text: string, what: string): void => {
    void (doc.defaultView ?? window).navigator.clipboard.writeText(text).then(() => ui.notice(`${what} copied`), () => ui.notice(`Could not copy the ${what.toLowerCase()}`));
  };
  const ask = async (work: () => Promise<string>, doing: 'look' | 'stop'): Promise<void> => {
    if (busy) return;
    busy = true;
    said = '';
    draw();
    try { said = await work(); } catch (e) { said = words(e, doing); }
    busy = false;
    draw();
  };

  const draw = (): void => {
    // (While something is typed in a field it stays.)
    const at = doc.activeElement as HTMLInputElement | null;
    if (at && box.contains(at) && at.tagName === 'INPUT' && at.value !== '' && at.value !== desk.address) return;
    box.replaceChildren();
    const row = (name: string, desc = ''): Setting => new ui.Setting(box).setName(name).setDesc(desc);
    new ui.Setting(box).setName('Sharing').setHeading();
    new ui.Setting(box).setDesc('Share… in a Forma space makes a link that opens it in any browser, to look at only. For this, Forma connects to a small server of your own at Cloudflare. It gets a locked copy it cannot read, and only when you press Create link or Update. These settings stay on this device and are not synced.');
    if (!desk.hasCode) {
      const r = row('Setup code', 'Make one on your first device. On the others, paste that one.');
      if (paste) {
        r.addText((t) => {
          t.setPlaceholder('forma-setup-…').onChange((v) => {
            if (!readSetupCode(v)) return;
            paste = false; // (before the field goes: leaving it is a change too)
            t.inputEl.blur();
            if (desk.takeCode(v)) ui.notice('Setup code taken'); else draw();
          });
          t.inputEl.addEventListener('change', () => { if (paste && t.inputEl.value.trim() !== '') ui.notice('This is not a whole setup code. Copy it again from the other device.'); });
        });
      } else {
        r.addButton((b) => b.setButtonText('Make a setup code').onClick(() => desk.makeCode()));
        r.addButton((b) => b.setButtonText('Paste one').onClick(() => { paste = true; draw(); }));
      }
    } else {
      row('Setup code', 'Whoever has it can change and stop everything you share. Copy it to your password manager and to your other devices, and give it to nobody.')
        .addButton((b) => b.setButtonText('Copy setup code').onClick(() => copy(desk.code() ?? '', 'Setup code')))
        .addButton((b) => b.setButtonText('Remove').onClick(() => void ui.dialogs.confirm('Remove the setup code from this device? What is shared stays shared. Without a copy of the code nobody can update or stop it any more.', 'Remove', 'Keep').then((yes) => { if (yes) desk.dropCode(); })));
      row('Server lock', 'Made from the setup code. The server is told this once, when it is set up, so that it takes spaces from you only. It opens nothing.')
        .addButton((b) => b.setButtonText('Copy server lock').onClick(() => { if (lock) copy(lock, 'Server lock'); }));
    }
    row('Server address', 'Like https://forma-share.yourname.workers.dev')
      .addText((t) => {
        t.setPlaceholder('https://…').setValue(desk.address);
        t.inputEl.addEventListener('change', () => {
          if (!desk.setAddress(t.inputEl.value)) ui.notice('This is not the address of a server. It starts with https://');
          t.inputEl.value = desk.address;
          draw(); // (the rows under it are there only with an address)
        });
      });
    if (desk.ready) row('Is it ready?', busy ? 'Asking…' : said).addButton((b) => b.setButtonText('Check').onClick(() => void ask(async () => { await desk.refresh(); return 'Ready. Right-click empty space (on a phone: tap it), then Share…'; }, 'look')));
    if (!desk.ready) return;
    const { shares } = desk;
    new ui.Setting(box).setName('Shared spaces').setDesc(shares.length === 0 ? 'Nothing is shared, as far as this device knows.' : 'As this device heard it last.')
      .addButton((b) => b.setButtonText('Refresh').onClick(() => void ask(async () => { await desk.refresh(); return ''; }, 'look')));
    for (const s of [...shares].sort((a, b) => (a.sent < b.sent ? 1 : -1))) {
      const r = row(s.title, s.version === 0 ? `The first sending did not end · ${s.file}` : `${whenWords(s.sent, new Date())} · ${formatSize(s.size)} · ${s.file}`);
      r.settingEl.dataset.share = s.id;
      if (s.version > 0) r.addButton((b) => b.setButtonText('Copy link').onClick(() => void desk.linkOf(s).then((l) => copy(l, 'Link'))));
      r.addButton((b) => b.setButtonText('Stop sharing').onClick(() => void ui.dialogs.confirm(stopWords(s.title), 'Stop sharing', 'Keep sharing').then((yes) => { if (yes) void ask(async () => { await desk.stop(s); return `${s.title} is not shared any more.`; }, 'stop'); })));
    }
  };

  const fresh = (): void => { void desk.lock().then((l) => { lock = l ?? ''; }); draw(); };
  const off = desk.watch(fresh);
  fresh();
  return { stop: off };
}
