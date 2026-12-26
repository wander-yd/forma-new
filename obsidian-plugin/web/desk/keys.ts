// The keys of the app's window (docs/design/standalone-app.md, step A2): those Obsidian has for the same things, so
// that the hand does not have to learn new ones. The map's own keys are the map's (src/screen/keys.ts); none of these is
// one of them. Only calculates.

import type { OwnKey } from '../../src/keysheet';

export type DeskDo = 'switch' | 'palette' | 'new-space' | 'new-tab' | 'close-tab' | 'next-tab' | 'prev-tab';
export type DeskKey = { do: DeskDo } | { do: 'tab'; n: number };

export interface Pressed { key: string; code: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }

/**
 * What the window does with key press [e]; null: nothing, the key is for whatever is in front. [typing]: words are being
 * typed there.
 */
export function deskKey(e: Pressed, typing = false): DeskKey | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  if (e.key === 'Tab') return { do: e.shiftKey ? 'prev-tab' : 'next-tab' };
  if (e.key === 'F4' && !e.shiftKey) return { do: 'close-tab' };
  // The letter the person's layout types; where it types no Latin one (an input method, another alphabet), the key on the board.
  const letter = /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : /^Key([A-Z])$/.exec(e.code)?.[1] ?? '';
  if (letter === 'O') return { do: 'switch' }; // (with Shift too: the plugin's own hotkey)
  if (e.shiftKey) return null;
  const digit = /^[1-9]$/.test(e.key) ? e.key : /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
  // (In a note Ctrl+1 makes a to-do line.)
  if (digit) return typing ? null : { do: 'tab', n: Number(digit) };
  const does: Record<string, DeskDo> = { P: 'palette', N: 'new-space', T: 'new-tab', W: 'close-tab' };
  return does[letter] ? { do: does[letter] } : null;
}

/** The same keys, for the map's Keys window and the command list. */
export const DESK_KEYS: readonly (OwnKey & { do: DeskDo })[] = [
  { do: 'switch', name: 'Quick switch', combo: { mods: ['Mod'], key: 'O' } },
  { do: 'palette', name: 'Commands', combo: { mods: ['Mod'], key: 'P' } },
  { do: 'new-space', name: 'New Forma space', combo: { mods: ['Mod'], key: 'N' } },
  { do: 'new-tab', name: 'New tab', combo: { mods: ['Mod'], key: 'T' } },
  { do: 'close-tab', name: 'Close tab', combo: { mods: ['Mod'], key: 'W' } },
  { do: 'next-tab', name: 'Next tab', combo: { mods: ['Ctrl'], key: 'Tab' } },
  { do: 'prev-tab', name: 'Previous tab', combo: { mods: ['Ctrl', 'Shift'], key: 'Tab' } },
];
