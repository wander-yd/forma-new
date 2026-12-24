// Keys in Forma, on a view's keymap scope (src/formakeys.ts says which). Obsidian offers a key to the active view's
// scope before its own hotkeys, so a key set here does its Forma thing while a space has the focus and Obsidian's key
// stays as it is everywhere else. Nothing of Obsidian is imported at run time: the scope is handed in.

import type { FormaCommand } from '../commands';
import type { ScreenKey } from '../screen/shell';
import { KeyCombo, KeyRow, OtherKey, SavedKeys, isTextKey, keyOfCommand, sameKey } from '../formakeys';
import type { OwnKey } from '../keysheet';

/** Commands for reporting a problem: no row in the settings. */
const NOT_LISTED = ['save-clipboard-formats', 'debug-note-sizes', 'debug-speed'];

/** One key of the user's (or the default) and the command it runs. */
export interface BoundKey { combo: KeyCombo; command: FormaCommand }

/** The plugin's one set of these keys: every Forma tab registers them and hears of a change. */
export class FormaKeys {
  private saved: SavedKeys = {};
  private commands: FormaCommand[] = [];
  private readonly watchers = new Set<() => void>();

  constructor(readonly mac: boolean, private readonly save: (saved: SavedKeys) => Promise<void>) {}

  /** The keys Obsidian's commands have (src/obsidian/keysettings.ts obsidianKeys); given by the plugin. */
  others: () => OtherKey[] = () => [];

  /** The plugin's command list, once it is built (a tab can open before that). */
  use(commands: FormaCommand[]): void {
    this.commands = commands;
    this.changed();
  }

  /** The stored keys, once the settings are read. */
  load(saved: SavedKeys): void {
    this.saved = saved;
    this.changed();
  }

  /** The commands that can have a key, in the order their keys are tried. */
  rows(): KeyRow[] {
    return this.commands.filter((c) => !NOT_LISTED.includes(c.id)).map(({ id, name }) => ({ id, name }));
  }

  get stored(): SavedKeys { return this.saved; }

  keyOf(id: string): KeyCombo | null { return keyOfCommand(id, this.saved, this.mac); }

  /** Gives command [id] a key, or none (null). */
  async set(id: string, combo: KeyCombo | null): Promise<void> {
    this.saved = { ...this.saved, [id]: combo };
    this.changed();
    await this.save(this.saved);
  }

  /** Back to the key it came with. */
  async reset(id: string): Promise<void> {
    const { [id]: _, ...rest } = this.saved;
    this.saved = rest;
    this.changed();
    await this.save(this.saved);
  }

  /** The keys on Forma's commands, for the "Keys" window: [forma] set in Keys in Forma, [obsidian] Obsidian's hotkeys. */
  listed(): { forma: OwnKey[]; obsidian: OwnKey[] } {
    const forma = this.bound().map(({ combo, command }) => ({ name: command.name, combo }));
    const names = new Map(this.rows().map((r) => [r.id, r.name]));
    const obsidian = this.others().flatMap(({ own, combo }) => {
      const name = own === undefined ? undefined : names.get(own);
      return name === undefined ? [] : [{ name, combo: { ...combo, key: combo.key.length === 1 ? combo.key.toUpperCase() : combo.key } }];
    });
    return { forma, obsidian };
  }

  bound(): BoundKey[] {
    return this.commands.filter((c) => !NOT_LISTED.includes(c.id)).flatMap((command) => {
      const combo = this.keyOf(command.id);
      return combo ? [{ combo, command }] : [];
    });
  }

  /** [f] runs when a key changes; the result stops that. */
  watch(f: () => void): () => void {
    this.watchers.add(f);
    return () => { this.watchers.delete(f); };
  }

  private changed(): void {
    for (const f of this.watchers) f();
  }
}

/** The part of Obsidian's Scope used here. */
export interface KeyScope<H> {
  register(mods: ScreenKey['mods'], key: string, run: (e: KeyboardEvent) => boolean | void): H;
  unregister(handler: H): void;
}

/** What the view knows about where the keyboard is. */
export interface KeyFocus {
  /** Words are being typed (a title, a note, a card, a search field). */
  typing(): boolean;
  /** A dialog of Forma's is open: nothing runs behind it. */
  blocked(): boolean;
}

/**
 * Registers the screen's own keys and the user's on [scope] ([keys] null: the screen's only). A key both have is one
 * entry: the user's command when it applies, else what Forma does with that key. Returns what takes them all off again.
 */
export function registerViewKeys<H>(scope: KeyScope<H>, screen: readonly ScreenKey[], keys: FormaKeys | null, focus: KeyFocus): () => void {
  const added: H[] = [];
  const mac = keys?.mac ?? false;
  const bound = keys?.bound() ?? [];
  const own: { combo: KeyCombo; commands: FormaCommand[] }[] = [];
  for (const { combo, command } of bound) {
    const same = own.find((o) => sameKey(o.combo, combo, mac));
    if (same) same.commands.push(command);
    else own.push({ combo, commands: [command] });
  }
  for (const { combo, commands } of own) {
    const builtIn = screen.filter((k) => sameKey(k, combo, mac));
    added.push(scope.register(combo.mods, combo.key, (e) => {
      const kept = focus.blocked() || (focus.typing() && (isTextKey(combo, mac) || e.isComposing || !!e.getModifierState?.('AltGraph')));
      const command = kept ? undefined : commands.find((c) => c.available?.() ?? true);
      if (!command) return builtIn.length > 0 ? builtIn[0].run(e) : true;
      if (!e.repeat) command.run(); // held down, a switch would flip again and again
      return false;
    }));
  }
  for (const k of screen) {
    if (own.some((o) => sameKey(o.combo, k, mac))) continue;
    added.push(scope.register(k.mods, k.key, (e) => k.run(e)));
  }
  return () => { for (const h of added) scope.unregister(h); };
}

/** Is [el] (what has the keyboard) a place where words are typed? By selectors, so a pop-out window's elements count. */
export function isTypingPlace(el: Element | null): boolean {
  return el?.closest('textarea, input, select, [contenteditable="true"], .fn-editor, .fn-linkbox, .forma-inline-list') != null;
}
