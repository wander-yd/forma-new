// Settings ▸ Forma ▸ Keys in Forma: one row per function with its key; click it and press the new one. Obsidian's
// `Setting` and `Scope` are handed in (src/planner/settings.ts), so nothing of Obsidian is imported at run time.

import type { App, Scope, Setting } from 'obsidian';
import { KeyMod, OtherKey, comboOf, isDefaultKey, keyText, keyWarnings } from '../formakeys';
import type { FormaKeys } from './keys';

/** What the section needs from Obsidian. */
export interface KeySettingsUi {
  Setting: new (el: HTMLElement) => Setting;
  Scope: new () => Scope;
  /** A scope pushed here hears every key first, so a key being recorded runs nothing (not even Esc closing the settings). */
  keymap: { pushScope(scope: Scope): void; popScope(scope: Scope): void };
}

/**
 * The keys Obsidian's own commands and other plugins' have (no public API: an empty list when it cannot be read).
 * [plugin] is Forma's id there, to tell its own commands.
 */
export function obsidianKeys(app: App, plugin: string): OtherKey[] {
  interface Hotkey { modifiers: KeyMod[] | string; key: string }
  const a = app as unknown as {
    commands?: { commands?: Record<string, { name: string }> };
    hotkeyManager?: { customKeys?: Record<string, Hotkey[] | undefined>; defaultKeys?: Record<string, Hotkey[] | undefined> };
  };
  const out: OtherKey[] = [];
  for (const [id, command] of Object.entries(a.commands?.commands ?? {})) {
    for (const k of a.hotkeyManager?.customKeys?.[id] ?? a.hotkeyManager?.defaultKeys?.[id] ?? []) {
      if (typeof k?.key !== 'string') continue;
      const mods = (Array.isArray(k.modifiers) ? k.modifiers : String(k.modifiers ?? '').split(',').filter(Boolean)) as KeyMod[];
      const own = id.startsWith(`${plugin}:`) ? id.slice(plugin.length + 1) : undefined;
      out.push({ id, own, name: command.name, combo: { mods, key: k.key } });
    }
  }
  return out;
}

/** Draws the section into [el]. `stop` ends a recording (the settings page closes or is drawn again). */
export function drawKeySettings(el: HTMLElement, ui: KeySettingsUi, keys: FormaKeys, others: () => OtherKey[], view: { all: boolean }): { stop(): void } {
  const box = el.createDiv({ cls: 'forma-keys' });
  const doc = box.ownerDocument;
  let recording: { id: string; scope: Scope; needs: boolean } | null = null;

  const away = (e: Event): void => {
    if ((e.target as Element | null)?.closest?.('.forma-key-record')) return;
    stop();
    draw();
  };
  const stop = (): void => {
    if (!recording) return;
    ui.keymap.popScope(recording.scope);
    recording = null;
    doc.removeEventListener('click', away, true);
  };

  const record = (id: string): void => {
    stop();
    const scope = new ui.Scope();
    recording = { id, scope, needs: false };
    scope.register(null, null, (e: KeyboardEvent) => {
      const bare = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
      if (bare && e.key === 'Escape') { stop(); draw(); return false; }
      const combo = bare && (e.key === 'Delete' || e.key === 'Backspace') ? null : comboOf(e, keys.mac);
      if (combo === 'plain') { recording!.needs = true; draw(); return false; }
      if (combo === null && !(bare && (e.key === 'Delete' || e.key === 'Backspace'))) return false; // only modifiers so far
      stop();
      void keys.set(id, combo).then(draw);
      draw();
      return false;
    });
    ui.keymap.pushScope(scope);
    doc.addEventListener('click', away, true);
    draw();
  };

  const draw = (): void => {
    if (!box.isConnected) return;
    box.replaceChildren();
    new ui.Setting(box).setName('Keys in Forma').setHeading();
    new ui.Setting(box).setDesc('Keys of your own that work only while a Forma space has the focus; everywhere else Obsidian\'s keys stay. Click a key, then press the new one (Esc cancels, Delete clears). It needs Ctrl, Cmd or Alt, or is an F key, and so needs a keyboard. While you type, the keys that edit text keep doing that. To see every key and mouse action, press ? in a Forma space.');
    const rows = keys.rows();
    const obsidian = others();
    for (const r of rows) {
      const combo = keys.keyOf(r.id);
      const isDefault = isDefaultKey(r.id, keys.stored, keys.mac);
      // Folded: the rows that have a key, or had theirs cleared.
      if (!view.all && !combo && isDefault) continue;
      const here = recording?.id === r.id ? recording : null;
      const notes = here?.needs ? ['Hold Ctrl or Alt with it, or use an F key.'] : keyWarnings(r.id, rows, keys.stored, keys.mac, obsidian);
      const row = new ui.Setting(box).setName(r.name).setDesc(notes.join(' '));
      row.settingEl.dataset.command = r.id;
      row.addButton((b) => {
        b.setButtonText(here ? 'Press a key…' : combo ? keyText(combo, keys.mac) : 'Not set')
          .onClick(() => { if (here) { stop(); draw(); } else record(r.id); });
        b.buttonEl.classList.add('forma-key-record');
      });
      if (combo) row.addExtraButton((b) => b.setIcon('x').setTooltip('Clear').onClick(() => { stop(); void keys.set(r.id, null).then(draw); draw(); }));
      if (!isDefault) row.addExtraButton((b) => b.setIcon('rotate-ccw').setTooltip('Back to the default').onClick(() => { stop(); void keys.reset(r.id).then(draw); draw(); }));
    }
    new ui.Setting(box).addButton((b) => b.setButtonText(view.all ? 'Show only set keys' : 'Show all functions')
      .onClick(() => { view.all = !view.all; stop(); draw(); }));
  };

  draw();
  return { stop };
}
