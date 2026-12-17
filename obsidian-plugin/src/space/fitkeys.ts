// The fit keys (owner choice 7 of the UI review, 2026-12-16): Shift+1 shows the whole map, Shift+2 the selected Nodes, like
// Obsidian Canvas. This file only decides which key is which and what rectangle to fit; the screen reads the keyboard and
// moves the view. Only calculates.

import { contentBounds } from './minimap';
import type { Rect } from './viewport';

/** The parts of a key event that matter (a KeyboardEvent has them all). */
export interface FitKeyLike {
  code: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  isComposing?: boolean;
  repeat?: boolean;
  keyCode?: number;
}

/**
 * What the fit key [e] asks for, or null. Read by the key's place in the digit row (`code`), not by the character it
 * types, so "!" on one layout and "！" with a Chinese input method on another both work. Not while an input method is
 * composing (the key is its; Chrome marks the first key of a composition with keyCode 229 and isComposing false), with Ctrl, Cmd or Alt (those are Obsidian's), or held down.
 */
export function fitKeyOf(e: FitKeyLike): 'all' | 'selection' | null {
  if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.keyCode === 229 || e.repeat) return null;
  if (e.code === 'Digit1') return 'all';
  if (e.code === 'Digit2') return 'selection';
  return null;
}

/** The rectangle round the selected boxes that are drawn; null when none are. */
export function selectionRect(boxes: readonly (Rect & { id: string })[], ids: readonly string[]): Rect | null {
  const set = new Set(ids);
  return contentBounds(boxes.filter((b) => set.has(b.id)));
}
