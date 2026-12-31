// Every key and mouse action of a Forma space, in one table (docs/design/ui-ux-review.md B3). The "Keys" window shows it
// (ui/keysheetdialog.ts) and Settings ▸ Keys in Forma warns from it (formakeys.ts). keysheet.test.ts presses the keys the
// code takes and fails when one is not here: a new key goes in this file. This file only calculates.

import type { KeyCombo, KeyMod } from './formakeys';
import { isTextKey, sameKey } from './formakeys';
import { pasteOptionRows, DEFAULT_KEY } from './pasteoptions';

export interface SheetRow {
  does: string;
  /** Each of these does it. */
  keys?: KeyCombo[];
  /** A mouse action instead of a key, in words. */
  mouse?: string;
}

export interface SheetSection {
  id: 'space' | 'node' | 'hover' | 'card' | 'boundary' | 'connector' | 'flowchart' | 'title' | 'note' | 'pages' | 'paste' | 'pitch' | 'mouse';
  title: string;
  /** Words are being typed there: a key of one's own that edits text waits (formakeys.ts isTextKey). */
  typing?: boolean;
  /** Every key goes there while it is so: a key of one's own does nothing then, and takes none of these. */
  held?: boolean;
  rows: SheetRow[];
}

/** "Mod+Shift+Z" as a combo; the last part is the key ('=' stands for the plus key too). */
const combo = (s: string): KeyCombo => {
  const parts = s.split('+');
  const key = parts.pop()!;
  return { mods: parts as KeyMod[], key };
};
const on = (does: string, ...keys: string[]): SheetRow => ({ does, keys: keys.map(combo) });
const mouse = (does: string, how: string): SheetRow => ({ does, mouse: how });
const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

export const SHEET: readonly SheetSection[] = [
  {
    id: 'node', title: 'A Node is selected',
    rows: [
      on('Add a Node under it', 'Tab'),
      on('Add a Node after it', 'Enter'),
      on('Add a Node before it', 'Shift+Enter'),
      on('Edit the title', 'F2', ' '),
      on('Add or edit its note', 'F4'),
      on('Delete', 'Delete', 'Backspace'),
      on('Fold or unfold', '/', 'Mod+/'),
      on('Go to the next Node', ...ARROWS),
      on('Select more', ...ARROWS.map((k) => `Shift+${k}`)),
      on('Select nothing', 'Escape'),
      on('Open a door', 'Alt+ArrowDown'),
    ],
  },
  {
    id: 'space', title: 'In the space',
    rows: [
      on('Copy', 'Mod+C'), on('Cut', 'Mod+X'), on('Paste', 'Mod+V'), on('Duplicate', 'Mod+D'), on('Select all', 'Mod+A'),
      on('Undo', 'Mod+Z'), on('Redo', 'Mod+Y', 'Mod+Shift+Z'),
      on('Search this space', 'Mod+F'),
      on('Zoom in', 'Mod+='), on('Zoom out', 'Mod+-'), on('Zoom to 100%', 'Mod+0'),
      on('Fit whole map', 'Shift+1'), on('Fit selection', 'Shift+2'),
      on('Show this branch only, or all again', 'Mod+;'),
      on('Up one level', 'Alt+ArrowUp'),
      on('Go back', 'Alt+ArrowLeft'),
      on('Turn the selected PDF page', 'PageUp', 'PageDown'),
      on('Show this list', '?'),
    ],
  },
  {
    id: 'hover', title: 'Mouse resting on a Node or card (desktop)',
    rows: [
      on('Priority 1, 2 or 3 (again: none)', '1', '2', '3'),
      on('No priority', '0'),
      on('Backlog', 'B'), on('WIP', 'W'), on('Done (again: Backlog)', 'D'),
      on('Tags…', 'T'),
    ],
  },
  {
    id: 'card', title: 'A card is selected (board, Sprint)',
    rows: [
      on('Edit the card (board)', 'Enter', ' ', 'F2'),
      on('Add a subtask', 'Tab'),
      on('Delete', 'Delete', 'Backspace'),
    ],
  },
  {
    id: 'boundary', title: 'A Boundary or Summary is selected',
    rows: [
      on('Type its name', 'F2', ' '),
      on('Remove it', 'Delete', 'Backspace'),
      on('Fold or unfold (a Boundary round boxes)', '/'),
      on('Go to what is in it', ...ARROWS),
      on('Select nothing', 'Escape'),
    ],
  },
  {
    id: 'connector', title: 'A connector (a line between two things) is selected',
    rows: [
      on('Type its text', 'F2', ' '),
      on('Remove it', 'Delete', 'Backspace'),
      on('Select nothing', 'Escape'),
    ],
  },
  {
    id: 'flowchart', title: 'A step or line of a flowchart is selected (desktop)',
    rows: [
      on('Add the next step', 'Tab'),
      on('Add another way from the step before', 'Enter'),
      on('Type its text', 'F2', ' '),
      on('Delete', 'Delete', 'Backspace'),
      on('Select nothing', 'Escape'),
      mouse('Connect two steps', 'Drag the dot of the selected one to the other'),
    ],
  },
  {
    id: 'title', title: 'While typing a title', typing: true,
    rows: [
      on('Finish', 'Enter'),
      on('New line', 'Shift+Enter', 'Mod+Enter', 'Ctrl+Enter'),
      on('Cancel', 'Escape'),
      on('Bold', 'Mod+B'), on('Italic', 'Mod+I'), on('Underline', 'Mod+U'), on('Highlight', 'Mod+Alt+H'),
      on('Link', 'Mod+K'),
      on('Undo', 'Mod+Z'), on('Redo', 'Mod+Y', 'Mod+Shift+Z'),
    ],
  },
  {
    id: 'note', title: 'While typing in a note', typing: true,
    rows: [
      on('New line', 'Enter', 'Mod+Enter', 'Ctrl+Enter'),
      on('Line break', 'Shift+Enter'),
      on('Indent (in a table: next cell)', 'Tab'),
      on('Outdent (in a table: cell before)', 'Shift+Tab'),
      on('Finish', 'Escape'),
      on('Bold', 'Mod+B'), on('Italic', 'Mod+I'), on('Underline', 'Mod+U'), on('Highlight', 'Mod+Alt+H'),
      on('Link', 'Mod+K'),
      on('To-do line', 'Mod+1'), on('Bullet list', 'Mod+.'), on('Numbered list', 'Mod+/'),
      on('Heading 1', 'Mod+Alt+1'), on('Heading 2', 'Mod+Alt+2'), on('Heading 3', 'Mod+Alt+3'),
      on('Undo', 'Mod+Z'), on('Redo', 'Mod+Y', 'Mod+Shift+Z'),
    ],
  },
  {
    id: 'pages', title: 'A line of the page list is selected',
    rows: [
      on('Go up or down', 'ArrowUp', 'ArrowDown', 'Home', 'End'),
      on('Open or close what is under it', 'ArrowRight', 'ArrowLeft'),
      on('Open', 'Enter', ' '),
      on('New page', 'Mod+N'),
      on('Rename the page', 'F2'),
      on('Delete the page', 'Delete'),
      on('Cut, copy or paste the page', 'Mod+X', 'Mod+C', 'Mod+V'),
      on('Move page to…', 'Mod+Alt+M'),
      on('Move page up or down', 'Alt+Shift+ArrowUp', 'Alt+Shift+ArrowDown'),
      on('Make it a sub page, or take it out', 'Alt+Shift+ArrowRight', 'Alt+Shift+ArrowLeft'),
    ],
  },
  {
    id: 'paste', title: 'Just after pasting text',
    rows: [
      mouse('Show Paste Options', 'Press Ctrl alone'),
      ...pasteOptionRows('note', 'note', true).map((r) => on(r.label, r.key.toUpperCase())),
      on('Set as Default Paste', DEFAULT_KEY.toUpperCase()),
    ],
  },
  {
    id: 'pitch', title: 'During a Pitch', held: true,
    rows: [
      on('Next step', 'ArrowRight', ' ', 'PageDown'),
      on('Step back', 'ArrowLeft', 'Shift+ ', 'PageUp'),
      on('To the level above', 'ArrowUp'),
      on('From the start', 'Home'),
      on('End', 'Escape'),
    ],
  },
  {
    id: 'mouse', title: 'Mouse (desktop)',
    rows: [
      mouse('New note', 'Double-click empty space'),
      mouse('Edit a title', 'Double-click a Node'),
      mouse('Move a Node or note', 'Drag it'),
      mouse('Connect two things', 'Drag the dot under the selected one to the other'),
      mouse('Bend a connector', 'Select it, then drag it'),
      mouse('Select several', 'Drag empty space'),
      mouse('Add to the selection', 'Ctrl / Shift + click'),
      mouse('Move the view', 'Wheel, or drag with the right or middle button'),
      mouse('Move sideways', 'Shift + wheel'),
      mouse('Zoom', 'Ctrl + wheel'),
      mouse('Menu', 'Right-click'),
      mouse('Open a link in a note', 'Ctrl + click'),
    ],
  },
];

/** A key of the user's own (or Obsidian hotkey) on a Forma command. */
export interface OwnKey { name: string; combo: KeyCombo }

export interface ShownRow extends SheetRow {
  /** The keys of this row a key of the user's own has taken, one sentence each. */
  notes: string[];
}
export interface ShownSection { title: string; rows: ShownRow[] }

/**
 * The sheet as the window shows it: the user's own keys first, then the table, with a note on each row whose key one of
 * them has too. [forma]: the keys set in Keys in Forma, which win over Forma's (src/obsidian/keys.ts). [obsidian]: Obsidian
 * hotkeys on Forma's commands; which of the two runs depends on who hears the key first, so it only says both have it.
 * [text]: how a key is written.
 */
export function shownSheet(forma: readonly OwnKey[], obsidian: readonly OwnKey[], mac: boolean, text: (c: KeyCombo) => string): ShownSection[] {
  const mine = new Map<string, KeyCombo[]>();
  for (const { name, combo: c } of [...forma, ...obsidian]) {
    const keys = mine.get(name) ?? [];
    if (!keys.some((k) => sameKey(k, c, mac))) mine.set(name, [...keys, c]);
  }
  const own: ShownSection[] = mine.size === 0 ? [] : [{ title: 'Your keys', rows: [...mine].map(([does, keys]) => ({ does, keys, notes: [] })) }];
  return [...own, ...SHEET.map((s) => ({
    title: s.title,
    rows: s.rows.map((r) => {
      const notes: string[] = [];
      for (const k of r.keys ?? []) {
        if (s.held || (s.typing && isTextKey(k, mac))) continue;
        const taken = forma.find((o) => sameKey(o.combo, k, mac));
        const hotkey = taken ? undefined : obsidian.find((o) => sameKey(o.combo, k, mac));
        const note = taken ? `${text(k)} is your key for “${taken.name}”.` : hotkey ? `${text(k)} is also your Obsidian hotkey for “${hotkey.name}”.` : null;
        if (note && !notes.includes(note)) notes.push(note);
      }
      // The mouse rows' Ctrl is Cmd on a Mac too; the lone Ctrl that opens Paste Options stays Ctrl there.
      const how = r.mouse && mac && s.id === 'mouse' ? r.mouse.replace(/\bCtrl\b/g, 'Cmd') : r.mouse;
      return { ...r, mouse: how, notes };
    }),
  }))];
}
