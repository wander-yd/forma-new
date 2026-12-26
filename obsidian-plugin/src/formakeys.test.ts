// Keys in Forma (src/formakeys.ts, src/obsidian/keys.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import { KeyPress, comboOf, isDefaultKey, isTextKey, keyOfCommand, keyText, keyWarnings, parseKeys, sameKey } from './formakeys';
import { FormaKeys, registerViewKeys } from './obsidian/keys';
import type { FormaCommand } from './commands';
import type { ScreenKey } from './screen/shell';
import { parsePrefs } from './prefs';

async function main(): Promise<void> {
  const press = (key: string, code: string, mods: Partial<KeyPress> = {}): KeyPress => ({ key, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });

  // The default: Ctrl+Q for Quick switch, on a Mac the Ctrl key too (Cmd+Q quits). Nothing else has one.
  assert.equal(keyText(keyOfCommand('quick-switch', {}, false)!, false), 'Ctrl+Q');
  assert.equal(keyText(keyOfCommand('quick-switch', {}, true)!, true), 'Ctrl+Q');
  assert.equal(keyOfCommand('tags', {}, false), null);
  assert.equal(keyOfCommand('quick-switch', { 'quick-switch': null }, false), null, 'cleared stays cleared');
  assert.ok(isDefaultKey('quick-switch', {}, false) && isDefaultKey('tags', {}, false));
  assert.ok(!isDefaultKey('quick-switch', { 'quick-switch': null }, false));

  // Reading a press. Mod is Ctrl, or Cmd on a Mac, so a synced setting means the same on both.
  assert.deepEqual(comboOf(press('q', 'KeyQ', { ctrlKey: true }), false), { mods: ['Mod'], key: 'Q' });
  assert.deepEqual(comboOf(press('q', 'KeyQ', { metaKey: true }), true), { mods: ['Mod'], key: 'Q' });
  assert.deepEqual(comboOf(press('q', 'KeyQ', { ctrlKey: true }), true), { mods: ['Ctrl'], key: 'Q' });
  assert.deepEqual(comboOf(press('œ', 'KeyQ', { altKey: true }), true), { mods: ['Alt'], key: 'Q' }, 'Option types another character');
  assert.deepEqual(comboOf(press('Process', 'KeyT', { ctrlKey: true }), false), { mods: ['Mod'], key: 'T' }, 'a Chinese input method');
  assert.deepEqual(comboOf(press('a', 'KeyQ', { ctrlKey: true }), false), { mods: ['Mod'], key: 'A' }, 'another layout: the letter it types');
  assert.deepEqual(comboOf(press('!', 'Digit1', { ctrlKey: true, shiftKey: true }), false), { mods: ['Mod', 'Shift'], key: '1' });
  assert.deepEqual(comboOf(press('?', 'Slash', { ctrlKey: true, shiftKey: true }), false), { mods: ['Mod', 'Shift'], key: '/' });
  assert.deepEqual(comboOf(press('F4', 'F4'), false), { mods: [], key: 'F4' });
  // Other layouts: the character the key types, not where it sits on a US keyboard.
  assert.deepEqual(comboOf(press(',', 'KeyM', { ctrlKey: true }), false), { mods: ['Mod'], key: ',' }, 'AZERTY comma');
  assert.deepEqual(comboOf(press("'", 'KeyQ', { ctrlKey: true }), false), { mods: ['Mod'], key: "'" }, 'Dvorak apostrophe');
  assert.deepEqual(comboOf(press('-', 'Slash', { ctrlKey: true }), false), { mods: ['Mod'], key: '-' }, 'German minus');
  assert.deepEqual(comboOf(press('&', 'Digit1', { ctrlKey: true }), false), { mods: ['Mod'], key: '1' }, 'AZERTY digit row');
  // The number pad with NumLock off moves about: that is what it is then.
  assert.deepEqual(comboOf(press('7', 'Numpad7', { ctrlKey: true }), false), { mods: ['Mod'], key: '7' });
  assert.deepEqual(comboOf(press('Home', 'Numpad7', { ctrlKey: true }), false), { mods: ['Mod'], key: 'Home' });
  assert.equal(comboOf(press('q', 'KeyQ'), false), 'plain', 'a letter alone is typing');
  assert.equal(comboOf(press('Q', 'KeyQ', { shiftKey: true }), false), 'plain');
  assert.equal(comboOf(press('Control', 'ControlLeft', { ctrlKey: true }), false), null);
  assert.equal(keyText({ mods: ['Mod', 'Shift'], key: 'ArrowUp' }, true), 'Cmd+Shift+Up');
  assert.equal(keyText({ mods: ['Alt', 'Mod'], key: ' ' }, false), 'Ctrl+Alt+Space');
  assert.ok(sameKey({ mods: ['Mod'], key: 'Q' }, { mods: ['Ctrl'], key: 'q' }, false));
  assert.ok(!sameKey({ mods: ['Mod'], key: 'Q' }, { mods: ['Ctrl'], key: 'Q' }, true));

  // What typing keeps.
  for (const key of ['A', 'C', 'V', 'X', 'Z', 'B', 'ArrowLeft', 'Backspace', 'Enter']) assert.ok(isTextKey({ mods: ['Mod'], key }, false), key);
  for (const key of ['Q', 'E', 'O', 'J']) assert.ok(!isTextKey({ mods: ['Mod'], key }, false), key);
  assert.ok(!isTextKey({ mods: ['Ctrl'], key: 'Q' }, true));
  assert.ok(isTextKey({ mods: ['Ctrl'], key: 'E' }, true) && isTextKey({ mods: ['Alt'], key: 'Q' }, true));
  assert.ok(!isTextKey({ mods: ['Alt'], key: 'Q' }, false));

  // Stored values: a broken one leaves the default.
  assert.deepEqual(parseKeys({ tags: { mods: ['Mod'], key: 'T' }, 'quick-switch': null, a: { mods: ['Shift'], key: 'T' }, b: { mods: 'Mod', key: 'T' }, c: 5 }),
    { tags: { mods: ['Mod'], key: 'T' }, 'quick-switch': null });
  assert.deepEqual(parseKeys('x'), {});
  assert.deepEqual(parsePrefs({}).formaKeys, {});
  assert.deepEqual(parsePrefs({ formaKeys: { tags: { mods: ['Alt'], key: 'T' } } }).formaKeys, { tags: { mods: ['Alt'], key: 'T' } });

  // What else has a key.
  const rows = [{ id: 'quick-switch', name: 'Quick switch' }, { id: 'tags', name: 'Tags…' }];
  const obsidian = [{ id: 'x:quit', name: 'Close', combo: { mods: ['Ctrl' as const], key: 'q' } }, { id: 'xmind-trial:quick-switch', own: 'quick-switch', name: 'Forma: Quick switch', combo: { mods: ['Mod' as const], key: 'Q' } }];
  assert.deepEqual(keyWarnings('quick-switch', rows, {}, false, obsidian), ['Obsidian uses it for "Close": in a Forma space this runs instead.']);
  assert.deepEqual(keyWarnings('tags', rows, { tags: { mods: ['Mod'], key: 'D' } }, false, []), ['Forma also uses it for "Duplicate": this key takes its place.']);
  assert.deepEqual(keyWarnings('tags', rows, { tags: { mods: ['Mod'], key: 'B' } }, false, []), ['Forma also uses it for "Bold": this key takes its place, except while you type.']);
  assert.deepEqual(keyWarnings('tags', rows, { tags: { mods: ['Shift'], key: ' ' } }, false, []), [], 'the keys of a Pitch are held while it runs: no clash');
  assert.match(keyWarnings('tags', rows, { tags: { mods: ['Mod'], key: 'Q' } }, false, [])[0], /Also set for "Quick switch"/);
  assert.deepEqual(keyWarnings('tags', rows, {}, false, obsidian), []);
  assert.deepEqual(keyWarnings('tags', rows, { tags: { mods: [], key: 'F2' } }, false, []), ['Forma also uses it for "Edit the title": this key takes its place.']);

  // ------------------------------------------------------------ on a view's scope

  const log: string[] = [];
  let pageOnly = false;
  const commands: FormaCommand[] = [
    { id: 'turn-into-page', name: 'Turn into page', available: () => !pageOnly, run: () => log.push('into-page') },
    { id: 'turn-back-into-map', name: 'Turn back', available: () => pageOnly, run: () => log.push('turn-back') },
    { id: 'quick-switch', name: 'Quick switch', run: () => log.push('switch') },
    { id: 'tags', name: 'Tags…', run: () => log.push('tags') },
    { id: 'debug-speed', name: 'Debug', run: () => log.push('debug') },
  ];
  let saved: unknown = null;
  const keys = new FormaKeys(false, async (s) => { saved = s; });
  keys.use(commands);
  assert.deepEqual(keys.rows().map((r) => r.id), ['turn-into-page', 'turn-back-into-map', 'quick-switch', 'tags'], 'no row for the debug commands');

  type Handler = { mods: ScreenKey['mods']; key: string; run: (e: KeyboardEvent) => boolean | void };
  const on: Handler[] = [];
  const scope = {
    register: (mods: ScreenKey['mods'], key: string, run: Handler['run']) => { const h = { mods, key, run }; on.push(h); return h; },
    unregister: (h: Handler) => { on.splice(on.indexOf(h), 1); },
  };
  const screen: ScreenKey[] = [
    { mods: ['Mod'], key: 'D', run: () => { log.push('duplicate'); return false; } },
    { mods: ['Mod'], key: 'B', run: () => { log.push('bold'); return false; } },
  ];
  const at = { typing: false, blocked: false };
  let off = registerViewKeys(scope, screen, keys, { typing: () => at.typing, blocked: () => at.blocked });
  keys.watch(() => { off(); off = registerViewKeys(scope, screen, keys, { typing: () => at.typing, blocked: () => at.blocked }); });
  /** Presses the one entry for the key: true when it was used up, null when there is none. */
  const hit = (key: string, extra: Partial<KeyboardEvent> = {}): boolean | null => {
    const found = on.filter((h) => h.key === key);
    assert.ok(found.length <= 1, `one entry for ${key}`);
    return found[0] ? found[0].run({ repeat: false, isComposing: false, ...extra } as KeyboardEvent) === false : null;
  };
  assert.deepEqual(on.map((h) => `${h.mods.join('+')}+${h.key}`), ['Mod+Q', 'Mod+D', 'Mod+B']);
  assert.equal(hit('Q'), true);
  assert.deepEqual(log.splice(0), ['switch']);
  at.typing = true;
  assert.equal(hit('Q'), true, 'Ctrl+Q is no text key: it works while typing');
  assert.deepEqual(log.splice(0), ['switch']);
  at.typing = false;
  at.blocked = true;
  assert.equal(hit('Q'), false, 'nothing runs behind a dialog');
  assert.deepEqual(log.splice(0), []);
  at.blocked = false;
  assert.equal(hit('Q', { repeat: true }), true);
  assert.deepEqual(log.splice(0), [], 'a key held down runs once');

  // A key Forma has: the user's takes its place, but not while typing.
  await keys.set('tags', { mods: ['Mod'], key: 'B' });
  assert.deepEqual(saved, { tags: { mods: ['Mod'], key: 'B' } });
  assert.equal(hit('B'), true);
  assert.deepEqual(log.splice(0), ['tags']);
  at.typing = true;
  assert.equal(hit('B'), true);
  assert.deepEqual(log.splice(0), ['bold']);
  at.typing = false;

  // One key on two commands: the first that applies, so it can be a switch.
  await keys.set('turn-into-page', { mods: ['Mod'], key: 'J' });
  await keys.set('turn-back-into-map', { mods: ['Mod'], key: 'J' });
  hit('J');
  pageOnly = true;
  hit('J');
  assert.deepEqual(log.splice(0), ['into-page', 'turn-back']);
  // None applies and Forma has no use for it: the key is not used up.
  await keys.set('turn-back-into-map', null);
  assert.equal(hit('J'), false);

  // Cleared, and back to the default.
  await keys.set('quick-switch', null);
  assert.equal(hit('Q'), null);
  await keys.reset('quick-switch');
  assert.equal(hit('Q'), true);
  assert.deepEqual(log.splice(0), ['switch']);
  off();
  assert.equal(on.length, 0);

  // No settings (the web version, a test): the screen's keys as they are.
  off = registerViewKeys(scope, screen, null, { typing: () => false, blocked: () => false });
  assert.deepEqual(on.map((h) => h.key), ['D', 'B']);
  off();
  console.log('keys in Forma ok');
}

void main().catch((e) => { console.error(e); process.exit(1); });
