// The "Keys" window's table (src/keysheet.ts) against the code that takes the keys: a key added to the map, the note
// editor, the quick keys or the paste row and not written in the table fails here. Run with `npm test`.
import assert from 'node:assert/strict';
import { type OwnKey, SHEET, type SheetSection, shownSheet } from './keysheet';
import { type KeyCombo, type KeyMod, keyText, sameKey } from './formakeys';
import { ScreenKeys } from './screen/keys';
import { keys as noteKeys } from './note/pm/commands';
import { hoverKeyOf } from './hoverkeys';
import { optionForKey } from './pasteoptions';
import { FormaKeys } from './obsidian/keys';
import { Boundaries } from './space/boundaries';
import { Connectors } from './space/connectors';
import { type Pressed, pitchKey } from './pitch/keys';
import type { FormaCommand } from './commands';

const listed = (combo: KeyCombo, sections: readonly SheetSection[] = SHEET): boolean =>
  sections.some((s) => s.rows.some((r) => r.keys?.some((k) => sameKey(k, combo, false))));
const section = (id: SheetSection['id']): SheetSection => SHEET.find((s) => s.id === id)!;
const name = (c: KeyCombo): string => keyText(c, false);

// ------------------------------------------------------------ the map's keys, pressed for real

/** Just enough of the screen for ScreenKeys: every call that does something is written down. */
function screen(log: string[]): ConstructorParameters<typeof ScreenKeys>[0] {
  const does = (what: string, result?: unknown) => (...args: unknown[]) => { log.push(`${what}(${args.map((a) => typeof a === 'object' ? '' : String(a)).join(',')})`); return result; };
  const root = { id: 'root', title: 'r', children: { attached: [{ id: 'a', title: 'a' }, { id: 'b', title: 'b' }] } };
  const host = {
    doc: { sheets: [{ rootTopic: root }] }, selected: 'a', selectedIds: ['a'], multiMode: false, typing: false, finishEditing: null,
    send: (c: { do: string }) => { log.push(`send:${c.do}`); }, duplicateSelected: does('duplicate'), deleteSelected: does('delete'),
    undoByHand: does('undo'), redo: does('redo'), setPriorityOf: does('priority'), setStatusOf: does('status'),
  };
  return {
    bars: { pageList: null, attachTool: null },
    boundaries: { keyOn: () => null },
    connectors: { keyOn: () => null },
    boxes: ['root', 'a', 'b'].map((id) => ({ id, side: 1, x: 0, y: 0, w: 1, h: 1 })),
    commands: { toggleFold: does('fold'), addChild: does('child'), addSibling: does('sibling') },
    contentEl: { ownerDocument: { activeElement: null, getSelection: () => null, querySelector: () => null }, contains: () => false, querySelector: () => null },
    display: { on: false },
    doorJoin: { hungOf: () => null },
    doors: { isDoor: () => true, open: does('door') },
    editing: { hardwareKey: () => {}, start: does('edit'), enterKey: does('enter'), tabKey: does('tab'), editorKey: does('editor') },
    filing: { openTags: does('tags') },
    freeFiles: { pageBar: () => ({}), turnBy: does('turnpage') },
    fitting: { all: does('fitall'), selection: does('fitsel'), zoom: does('zoom') },
    freeFrames: { ids: () => [] },
    gestures: { escape: () => false, pressing: false, local: () => ({ x: 0, y: 0 }), hit: () => null },
    host,
    links: { goBack: does('back') },
    menus: { isOpen: false },
    nodeDrag: { active: false },
    notePages: { page: { isOpen: false } },
    objects: { hasKeys: () => false, keyOn: () => undefined, cancelDrag: () => false, owners: (ids: string[]) => ids, nodeAt: () => 'a', leaveOut: (ids: string[]) => ids },
    places: { search: does('search') },
    preview: { selecting: () => false, close: () => {} },
    screenPictures: { row: { cropping: false, closeMenu: () => false } },
    render: does('render'),
    revealSoon: does('reveal'),
    scale: 1,
    shell: { platform: { isPhone: false } },
    where: { id: null, toggle: does('branch'), up: does('up') },
    widthDrag: { active: false },
  } as unknown as ConstructorParameters<typeof ScreenKeys>[0];
}

/** Runs [f] with the element classes a key handler asks about (this test has no page). */
function withElements<T>(f: () => T): T {
  const g = globalThis as Record<string, unknown>;
  const names = ['Element', 'HTMLTextAreaElement', 'HTMLInputElement'].filter((n) => !(n in g));
  for (const n of names) g[n] = class {};
  try { return f(); } finally { for (const n of names) delete g[n]; }
}

/** What the map does with [combo]; null: nothing. */
function pressed(combo: KeyCombo): string | null {
  const log: string[] = [];
  const keys = new ScreenKeys(screen(log));
  keys.mouseAt = { x: 1, y: 1 };
  let taken = false;
  const has = (m: KeyMod): boolean => combo.mods.includes(m);
  const k = combo.key;
  const code = /^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : /^\d$/.test(k) ? `Digit${k}` : k === ' ' ? 'Space' : k;
  keys.press({
    key: k, code, ctrlKey: has('Mod') || has('Ctrl'), metaKey: has('Meta'), altKey: has('Alt'), shiftKey: has('Shift'),
    target: null, preventDefault: () => { taken = true; }, stopPropagation: () => {},
  } as unknown as KeyboardEvent);
  return taken ? log.join(' ') : null;
}

const UNIVERSE = [
  ...'abcdefghijklmnopqrstuvwxyz0123456789=+-/;.,?\'[]\\` ',
  'Tab', 'Enter', 'Escape', 'Delete', 'Backspace', 'Home', 'End', 'PageUp', 'PageDown', 'Insert',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`),
].map((k) => k.length === 1 ? k.toUpperCase() : k);
const MODS: KeyMod[][] = [[], ['Shift'], ['Mod'], ['Mod', 'Shift'], ['Alt'], ['Alt', 'Shift'], ['Mod', 'Alt']];

withElements(() => {
  const onMap = ['node', 'space', 'hover'].map((id) => section(id as SheetSection['id']));
  const missing: string[] = [];
  for (const key of UNIVERSE) {
    for (const mods of MODS) {
      const does = pressed({ mods, key });
      if (does === null) continue;
      // "+" is the "=" key; Shift with it is how it is typed.
      const same = key === '+' ? '=' : key;
      // Listed; or a key held down with it changes nothing (Shift+Delete deletes, as Delete does).
      const explained = MODS.filter((m) => m.every((x) => mods.includes(x)))
        .some((m) => listed({ mods: m, key: same }, onMap) && (m.length === mods.length || pressed({ mods: m, key }) === does));
      if (!explained) missing.push(`${name({ mods, key })}: ${does}`);
    }
  }
  assert.deepEqual(missing, [], 'keys the map takes that are not in src/keysheet.ts');

  // And the other way: a key the table says works on the map is taken there (here, or before the app's keymap).
  const before = new ScreenKeys(screen([])).taken();
  for (const s of onMap) {
    for (const r of s.rows) {
      for (const k of r.keys ?? []) assert.ok(pressed(k) !== null || before.some((t) => sameKey(t, k, false)), `${name(k)} ("${r.does}") does nothing on the map`);
    }
  }
  for (const k of before) assert.ok(listed(k), `${name(k)} is taken before the app's keymap and is not in src/keysheet.ts`);
});

// The keys a selected Boundary takes, asked of its own code: a round a tree, and a free one.
for (const free of [false, true]) {
  const frame = { key: 'f', free: free ? {} : undefined, folded: undefined, pieces: [{ ids: ['a'] }] };
  const self = { selected: frame, view: { host: {}, free: { firstIn: () => 'a' } } };
  const taken = UNIVERSE.filter((k) => Boundaries.prototype.keyOn.call(self as unknown as Boundaries, k) !== null);
  // (A free one takes Tab and Enter only to do nothing: there is no Node to type under or beside.)
  for (const key of taken.filter((k) => !(free && (k === 'Tab' || k === 'Enter')))) assert.ok(listed({ mods: [], key }, [section('boundary')]), `a Boundary takes ${key}, which is not under it`);
  if (free) for (const r of section('boundary').rows) for (const k of r.keys!) assert.ok(taken.includes(k.key), `${name(k)} ("${r.does}") does nothing on a Boundary`);
}

// And the ones of the selected connector.
{
  const taken = UNIVERSE.filter((k) => Connectors.prototype.keyOn.call({ selected: {} } as unknown as Connectors, k) !== null);
  for (const key of taken) assert.ok(listed({ mods: [], key }, [section('connector')]), `a connector takes ${key}, which is not under it`);
  for (const r of section('connector').rows) for (const k of r.keys!) assert.ok(taken.includes(k.key), `${name(k)} ("${r.does}") does nothing on a connector`);
}

// ------------------------------------------------------------ the note editor, the quick keys, the paste row

/** A ProseMirror key name ("Mod-Alt-h") as a combo. */
const fromEditor = (s: string): KeyCombo => {
  const parts = s.split('-');
  const key = parts.pop()!;
  return { mods: parts as KeyMod[], key: key.length === 1 ? key.toUpperCase() : key };
};
const editor = Object.keys(noteKeys).filter((k) => k !== 'Backspace').map(fromEditor); // Backspace is plain typing
for (const k of editor) assert.ok(listed(k, [section('note')]), `the note editor's ${name(k)} is not under "While typing in a note"`);
// Escape and Ctrl+K are the editor's own (note/editor.ts).
const own = [{ mods: [], key: 'Escape' }, { mods: ['Mod'], key: 'K' }] as KeyCombo[];
for (const s of [section('note'), section('title')]) {
  for (const r of s.rows) {
    for (const k of r.keys ?? []) assert.ok([...editor, ...own].some((e) => sameKey(e, k, false)), `${name(k)} ("${r.does}") is no key of the editor`);
  }
}

const hover = new Set<string>();
for (const code of [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => `Key${c}`).concat([...'0123456789'].map((d) => `Digit${d}`))) {
  if (hoverKeyOf({ code, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false })) hover.add(code.replace(/^(Key|Digit)/, ''));
}
assert.deepEqual([...hover].sort(), section('hover').rows.flatMap((r) => r.keys!.map((k) => k.key)).sort(), 'the quick keys on hover');

const paste = new Set([...'abcdefghijklmnopqrstuvwxyz'].filter((k) => optionForKey(k, true)).map((k) => k.toUpperCase()));
assert.deepEqual([...paste].sort(), section('paste').rows.flatMap((r) => (r.keys ?? []).map((k) => k.key)).sort(), 'the paste options row');

// ------------------------------------------------------------ a Pitch's keys

{
  const press = (key: string, mods: Partial<Pressed> = {}): Pressed => ({ key, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...mods });
  const does = { 'Next step': 'next', 'Step back': 'back', 'To the level above': 'up', 'From the start': 'first', End: 'end' } as const;
  const rows = section('pitch').rows;
  assert.deepEqual(rows.map((r) => r.does).sort(), Object.keys(does).sort());
  for (const r of rows) for (const k of r.keys!) assert.equal(pitchKey(press(k.key, { shiftKey: k.mods.includes('Shift') })), does[r.does as keyof typeof does], `${name(k)} is "${r.does}"`);
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'PageDown', 'PageUp', ' ', 'Home', 'End', 'Escape', 'Enter', 'Tab', 'Delete', 'a', 'F5']) for (const shiftKey of [false, true])
    if (pitchKey(press(key, { shiftKey }))) assert.ok(listed({ mods: shiftKey ? ['Shift'] : [], key }, [section('pitch')]), `a Pitch takes ${shiftKey ? 'Shift+' : ''}${key}, which is not under it`);
  for (const mod of ['ctrlKey', 'altKey', 'metaKey'] as const) assert.equal(pitchKey(press('ArrowRight', { [mod]: true })), null, 'a key with Ctrl, Alt or Cmd is none of them');
  const own = shownSheet([{ combo: { mods: [], key: 'Home' }, name: 'Fit' }], [], false, (k) => k.key).find((s) => s.title === section('pitch').title)!;
  assert.ok(!JSON.stringify(own).includes('Fit'), 'a key of one\'s own does nothing during it');
}

// ------------------------------------------------------------ the user's own keys

const commands = [{ id: 'quick-switch', name: 'Quick switch' }, { id: 'tags', name: 'Tags…' }, { id: 'when', name: 'When…' }]
  .map((c) => ({ ...c, run: () => {} })) as FormaCommand[];
const keys = new FormaKeys(false, async () => {});
keys.use(commands);
keys.load({ tags: { mods: ['Mod'], key: 'D' }, when: { mods: ['Mod'], key: 'B' } });
keys.others = () => [
  { id: 'forma:when', own: 'when', name: 'Forma: When…', combo: { mods: ['Mod', 'Shift'], key: 'w' } },
  { id: 'app:quit', name: 'Quit', combo: { mods: ['Mod'], key: 'Q' } },
];
const mine = keys.listed();
const shown = shownSheet(mine.forma, mine.obsidian, false, name);
const rows = (title: string): [string, string[], string[]][] =>
  shown.find((s) => s.title === title)!.rows.map((r) => [r.does, (r.keys ?? []).map(name), r.notes]);
assert.equal(shown[0].title, 'Your keys', "the user's own keys come first");
assert.deepEqual(rows('Your keys'), [['Quick switch', ['Ctrl+Q'], []], ['Tags…', ['Ctrl+D'], []], ['When…', ['Ctrl+B', 'Ctrl+Shift+W'], []]]);
const notes = (title: string, does: string): string[] => rows(title).find((r) => r[0] === does)![2];
assert.deepEqual(notes('In the space', 'Duplicate'), ['Ctrl+D is your key for “Tags…”.'], 'a key of their own takes a key of Forma\'s');
assert.deepEqual(notes('While typing in a note', 'Bold'), [], 'a key that edits text keeps doing that while typing');

// An Obsidian hotkey on a key Forma takes is said on that row; on a Mac the mouse rows say Cmd.
const hot = shownSheet([], [{ name: 'Tags…', combo: { mods: ['Alt'], key: 'ArrowLeft' } }], true, name);
const at = (title: string, does: string) => hot.find((s) => s.title === title)!.rows.find((r) => r.does === does)!;
assert.deepEqual(at('In the space', 'Go back').notes, ['Alt+Left is also your Obsidian hotkey for “Tags…”.']);
assert.equal(at('Mouse (desktop)', 'Zoom').mouse, 'Cmd + wheel');
assert.equal(at('Just after pasting text', 'Show Paste Options').mouse, 'Press Ctrl alone');

// A cleared key is not listed, and with none there is no section for them.
keys.load({ 'quick-switch': null });
keys.others = () => [];
const none: { forma: OwnKey[]; obsidian: OwnKey[] } = keys.listed();
assert.equal(shownSheet(none.forma, none.obsidian, false, name)[0].title, SHEET[0].title);
