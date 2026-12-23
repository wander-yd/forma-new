// Keys in Forma (Settings ▸ Forma ▸ Keys in Forma): keys of the user's own that work only while a Forma space has the
// focus, like Excalidraw's hotkey overrides. Everywhere else Obsidian's own keys stay. This file only calculates: what a
// key press is called, which one each command has, and what else uses it. src/obsidian/keys.ts registers them.

/** The modifier names Obsidian uses: 'Mod' is Ctrl, or Cmd on a Mac. */
export type KeyMod = 'Mod' | 'Ctrl' | 'Meta' | 'Alt' | 'Shift';

export interface KeyCombo { mods: KeyMod[]; key: string }

/** What is saved (data.json): a command's own key, or null when it was cleared. A command not listed has its default. */
export type SavedKeys = Record<string, KeyCombo | null>;

const MODS: KeyMod[] = ['Mod', 'Ctrl', 'Meta', 'Alt', 'Shift'];
const F_KEY = /^F([1-9]|1\d|2[0-4])$/;

/** Ctrl+Q on every system (on a Mac that is the Ctrl key: Cmd+Q quits the app). */
function defaultKey(id: string, mac: boolean): KeyCombo | null {
  return id === 'quick-switch' ? { mods: [mac ? 'Ctrl' : 'Mod'], key: 'Q' } : null;
}

export function keyOfCommand(id: string, saved: SavedKeys, mac: boolean): KeyCombo | null {
  return Object.prototype.hasOwnProperty.call(saved, id) ? saved[id] : defaultKey(id, mac);
}

export function isDefaultKey(id: string, saved: SavedKeys, mac: boolean): boolean {
  const now = keyOfCommand(id, saved, mac);
  const def = defaultKey(id, mac);
  return now === null || def === null ? now === def : sameKey(now, def, mac);
}

/** The keys held for [mod] on this system. */
const held = (mod: KeyMod, mac: boolean): string => mod === 'Mod' ? (mac ? 'meta' : 'ctrl') : mod.toLowerCase();

const canon = (c: KeyCombo, mac: boolean): string =>
  `${[...new Set(c.mods.map((m) => held(m, mac)))].sort().join('+')}+${c.key.toLowerCase()}`;

/** Are [a] and [b] the same press on this system? */
export function sameKey(a: KeyCombo, b: KeyCombo, mac: boolean): boolean {
  return canon(a, mac) === canon(b, mac);
}

/** The stored keys, with anything that is not a key left out (it then has its default). */
export function parseKeys(value: unknown): SavedKeys {
  const out: SavedKeys = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [id, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === null) { out[id] = null; continue; }
    const c = v as { mods?: unknown; key?: unknown } | undefined;
    if (!c || !Array.isArray(c.mods) || typeof c.key !== 'string' || c.key === '') continue;
    const mods = MODS.filter((m) => (c.mods as unknown[]).includes(m));
    if (allowed(mods, c.key)) out[id] = { mods, key: c.key };
  }
  return out;
}

/** A key of one's own needs Ctrl, Cmd or Alt, or is an F key: anything else is a letter being typed. */
const allowed = (mods: KeyMod[], key: string): boolean => F_KEY.test(key) || mods.some((m) => m !== 'Shift');

/** The parts of a key event that matter (a KeyboardEvent has them all). */
export interface KeyPress {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

const BY_CODE: Record<string, string> = {
  Slash: '/', Period: '.', Comma: ',', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Minus: '-', Equal: '=', Backquote: '`', Space: ' ',
};

/**
 * The name Obsidian knows the pressed key by. It is the character the layout types (a comma is a comma wherever it sits).
 * Where the event has no usable one (an input method, another script, Option on a Mac) or Shift turned it into another
 * sign, the key's place on the keyboard says which it is.
 */
function keyName(e: KeyPress, mac: boolean): string | null {
  if (/^[a-z]$/i.test(e.key)) return e.key.toUpperCase();
  // The digit row is digits whatever it types; the number pad only while NumLock makes it type them.
  const digit = /^Digit(\d)$/.exec(e.code) ?? (/^\d$/.test(e.key) ? /^Numpad(\d)$/.exec(e.code) : null);
  if (digit) return digit[1];
  const printable = /^[!-~]$/.test(e.key) && !(mac && e.altKey);
  if (printable && !e.shiftKey) return e.key;
  if (BY_CODE[e.code] !== undefined) return BY_CODE[e.code];
  const letter = /^Key([A-Z])$/.exec(e.code);
  if (letter && !printable) return letter[1];
  if (['Process', 'Unidentified', 'Dead', ''].includes(e.key)) return null;
  return e.key;
}

/**
 * The key [e] as one to save; null while only modifiers are down (or the key cannot be told), 'plain' when it needs Ctrl,
 * Cmd or Alt.
 */
export function comboOf(e: KeyPress, mac: boolean): KeyCombo | 'plain' | null {
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'OS'].includes(e.key)) return null;
  const key = keyName(e, mac);
  if (key === null) return null;
  const mods: KeyMod[] = [];
  if (mac ? e.metaKey : e.ctrlKey) mods.push('Mod');
  if (mac && e.ctrlKey) mods.push('Ctrl');
  if (!mac && e.metaKey) mods.push('Meta');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  return allowed(mods, key) ? { mods, key } : 'plain';
}

const KEY_TEXT: Record<string, string> = { ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Escape: 'Esc' };

/** "Ctrl+Shift+O" ("Cmd+Shift+O" on a Mac). */
export function keyText(c: KeyCombo, mac: boolean): string {
  const down = new Set(c.mods.map((m) => held(m, mac)));
  const names: [string, string][] = [['ctrl', 'Ctrl'], ['meta', mac ? 'Cmd' : 'Win'], ['alt', mac ? 'Option' : 'Alt'], ['shift', 'Shift']];
  return [...names.filter(([m]) => down.has(m)).map(([, n]) => n), KEY_TEXT[c.key] ?? c.key].join('+');
}

/**
 * Does [c] already mean something while words are typed (a title, a note, a card, a search field)? Then typing keeps it:
 * the key of one's own waits until the typing has ended.
 */
export function isTextKey(c: KeyCombo, mac: boolean): boolean {
  const down = new Set(c.mods.map((m) => held(m, mac)));
  const key = c.key.length === 1 ? c.key.toLowerCase() : c.key;
  const main = mac ? 'meta' : 'ctrl';
  const moves = key.startsWith('Arrow') || ['Home', 'End', 'Backspace', 'Delete'].includes(key);
  const shape = [...down].sort().join('+');
  if (shape === main) return moves || key === 'Enter' || 'acvxzybiuk/.1'.split('').includes(key);
  if (shape === [main, 'shift'].sort().join('+')) return moves || key === 'z' || key === 'v';
  if (shape === [main, 'alt'].sort().join('+')) return ['h', '1', '2', '3'].includes(key);
  if (!mac) return false;
  // A Mac also types with Option (special characters, a word at a time) and has Ctrl+A, E, K… in every text field.
  if (down.has('alt') && !down.has('ctrl') && !down.has('meta')) return moves || key.length === 1;
  return shape === 'ctrl' && 'abdefhknopt'.split('').includes(key);
}

/** The keys Forma itself takes in a space (src/screen/keys.ts, src/note/pm/commands.ts), with what each does. */
const FORMA_KEYS: [KeyMod[], string, string][] = [
  [['Mod'], 'C', 'Copy'], [['Mod'], 'X', 'Cut'], [['Mod'], 'V', 'Paste'], [['Mod'], 'D', 'Duplicate'], [['Mod'], 'A', 'Select all'],
  [['Mod'], '=', 'Zoom in'], [['Mod'], '-', 'Zoom out'], [['Mod'], '0', 'Zoom to 100%'],
  [['Mod'], 'Z', 'Undo'], [['Mod'], 'Y', 'Redo'], [['Mod', 'Shift'], 'Z', 'Redo'], [['Mod'], 'F', 'Search this space'],
  [['Mod'], '/', 'Fold (a numbered list while typing)'], [['Mod'], ';', 'Show branch only'], [['Mod'], '.', 'Bullet list'],
  [['Mod'], 'B', 'Bold'], [['Mod'], 'I', 'Italic'], [['Mod'], 'U', 'Underline'], [['Mod'], 'K', 'Link'], [['Mod'], '1', 'To-do line'],
  [['Mod', 'Alt'], 'H', 'Highlight'], [['Mod', 'Alt'], '1', 'Heading 1'], [['Mod', 'Alt'], '2', 'Heading 2'], [['Mod', 'Alt'], '3', 'Heading 3'],
  [['Mod'], 'Enter', 'Enter in a title or note'], [['Ctrl'], 'Enter', 'Enter in a title or note'],
  [[], 'F2', 'Edit the title'], [['Alt'], 'ArrowLeft', 'Go back'], [['Alt'], 'ArrowUp', 'Up one level'], [['Alt'], 'ArrowDown', 'Open a door'],
  [['Mod'], 'N', 'New page (page list)'], [['Mod', 'Alt'], 'M', 'Move page (page list)'],
  [['Alt', 'Shift'], 'ArrowUp', 'Move page (page list)'], [['Alt', 'Shift'], 'ArrowDown', 'Move page (page list)'],
  [['Alt', 'Shift'], 'ArrowLeft', 'Move page (page list)'], [['Alt', 'Shift'], 'ArrowRight', 'Move page (page list)'],
];

export interface KeyRow { id: string; name: string }
/** A key Obsidian has (its own command or a plugin's), for the warning; [own] is the Forma command it belongs to, if one. */
export interface OtherKey { id: string; own?: string; name: string; combo: KeyCombo }

/** What else has the key of command [id], one sentence each; [rows] in the order the keys are tried. */
export function keyWarnings(id: string, rows: readonly KeyRow[], saved: SavedKeys, mac: boolean, obsidian: readonly OtherKey[]): string[] {
  const combo = keyOfCommand(id, saved, mac);
  if (!combo) return [];
  const out: string[] = [];
  for (const r of rows) {
    if (r.id === id) continue;
    const other = keyOfCommand(r.id, saved, mac);
    if (other && sameKey(combo, other, mac)) out.push(`Also set for "${r.name}": the one higher in this list runs, when it applies.`);
  }
  const own = FORMA_KEYS.find(([mods, key]) => sameKey(combo, { mods, key }, mac));
  if (own) out.push(isTextKey(combo, mac)
    ? `Forma also uses it for "${own[2]}": this key takes its place, except while you type.`
    : `Forma also uses it for "${own[2]}": this key takes its place.`);
  else if (isTextKey(combo, mac)) out.push('While you type, this key keeps its typing use.');
  const taken = new Set(obsidian.filter((o) => o.own !== id && sameKey(combo, o.combo, mac)).map((o) => o.name));
  for (const name of taken) out.push(`Obsidian uses it for "${name}": in a Forma space this runs instead.`);
  if (mac && ['q', 'h', 'm'].some((k) => sameKey(combo, { mods: ['Mod'], key: k }, mac))) out.push('The Mac takes this key itself, so it may not reach Forma.');
  return out;
}
