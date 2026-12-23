// The paste options row, as plain data (no Obsidian, no DOM): OneNote's "Paste Options:" icons, the keys that
// pick them, and the lone Ctrl tap that opens the row. The chip that draws them is in src/mapview/clipboard.ts.

import { PASTE_MODES, PasteMode, TextPasteMode } from './paste';
import { keepIn } from './ui/popup';

/** What each way to paste looks like in the row: an icon (Lucide, as Obsidian ships it) and the key that picks it. */
const LOOK: Record<PasteMode, { icon: string; key: string }> = {
  copy: { icon: 'copy', key: 'k' },
  note: { icon: 'sticky-note', key: 'n' },
  separate: { icon: 'clipboard-list', key: 's' },
  map: { icon: 'network', key: 'm' },
  plain: { icon: 'type', key: 't' },
};

/** The key that makes [current] the default paste while the row is open. */
export const DEFAULT_KEY = 'd';

export interface PasteOptionRow {
  mode: PasteMode;
  icon: string;
  key: string;
  label: string;
  /** The tooltip: the label, its key, and whether it is the default. */
  title: string;
  /** The way the paste on the map was done now. */
  selected: boolean;
  /** The way a plain Paste does it ("Set as Default Paste"). */
  isDefault: boolean;
}

const COPY_LABEL = 'Keep as copied';

/**
 * The icons of the "Paste Options:" row, one per way to paste. After a paste of a copy made inside Forma
 * ([own]) the row starts with "Keep as copied".
 */
export function pasteOptionRows(current: PasteMode, defaultMode: TextPasteMode, own = false): PasteOptionRow[] {
  const modes: { mode: PasteMode; label: string }[] = own ? [{ mode: 'copy', label: COPY_LABEL }, ...PASTE_MODES] : PASTE_MODES;
  return modes.map(({ mode, label }) => {
    const { icon, key } = LOOK[mode];
    const isDefault = mode === defaultMode;
    return {
      mode, icon, key, label, selected: mode === current, isDefault,
      title: `${label} (${key.toUpperCase()})${isDefault ? ', the default' : ''}`,
    };
  });
}

/**
 * What a key does while the row is open: pick a way, set the default, or nothing (null) for any other key.
 * K ("Keep as copied") only counts when the row has it ([own]).
 */
export function optionForKey(key: string, own = false): { pick: PasteMode } | { setDefault: true } | null {
  const k = key.toLowerCase();
  if (k === DEFAULT_KEY) return { setDefault: true };
  const mode = (Object.keys(LOOK) as PasteMode[]).find((m) => LOOK[m].key === k && (own || m !== 'copy'));
  return mode ? { pick: mode } : null;
}

/**
 * Tells a lone press and release of Ctrl (OneNote's way to open the row) from Ctrl used with another key, as in
 * Ctrl+V or Ctrl+Z. Feed it the page's key events.
 */
export class CtrlTap {
  private armed = false;

  /** A key went down ([repeat]: the browser's auto-repeat while it is held). */
  down(key: string, repeat: boolean): void {
    if (key === 'Control') {
      if (!repeat) this.armed = true;
    } else {
      this.armed = false;
    }
  }

  /** A key came up; true when that ends a lone Ctrl tap. */
  up(key: string): boolean {
    if (key !== 'Control') return false;
    const tap = this.armed;
    this.armed = false;
    return tap;
  }

  /** A click or the window losing focus while Ctrl is down: not a tap. */
  cancel(): void {
    this.armed = false;
  }
}

/** The chip's width in pixels, for keeping it inside the view. */
export const CHIP_WIDTH = 70;

/** Where the chip's left edge goes: under the note's right corner, but never outside the view of width [viewWidth]. */
export function chipLeft(noteRight: number, viewWidth: number): number {
  return keepIn(noteRight - CHIP_WIDTH, CHIP_WIDTH, viewWidth, 8);
}
