// The keys the map screen takes before anything else (ScreenKey, src/screen/shell.ts): in Obsidian a Scope offers them first;
// here one listener on the window does. No page or Obsidian in the matching, so a test can check it.

import type { ScreenKey } from '../src/screen/shell';

/** Does keyboard event [e] press [k]? 'Mod' is Ctrl (or Cmd on a Mac); the other modifiers must match exactly. */
export function pressed(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>, k: Pick<ScreenKey, 'mods' | 'key'>): boolean {
  const want = new Set<string>(k.mods);
  const mod = want.has('Mod') ? e.ctrlKey || e.metaKey : want.has('Ctrl') ? e.ctrlKey && !e.metaKey : want.has('Meta') ? e.metaKey && !e.ctrlKey : !e.ctrlKey && !e.metaKey;
  if (!mod || e.shiftKey !== want.has('Shift') || e.altKey !== want.has('Alt')) return false;
  return e.key.toLowerCase() === k.key.toLowerCase();
}
