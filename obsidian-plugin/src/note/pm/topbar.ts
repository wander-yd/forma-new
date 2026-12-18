// The fixed bar at the top of the Forma space (design top-toolbar.md, T1): its buttons, which of them light up where the
// caret is, and the two commands the note had no key for (strikethrough, the Style box). What each button does is the
// note's own commands (commands.ts, format.ts, selection-tools.ts), the same the keys and the phone's format bar run.
// No DOM: the bar itself is mapview/topbar.ts.

import { Command, EditorState } from 'prosemirror-state';
import { keys, setHeading, toggleList } from './commands';
import { FormatAt, MARK_BUTTONS, formatAt, markAt, toggleStrike, toggleTodo } from './format';
import { CellSelection } from 'prosemirror-tables';
import { marks } from './schema';
import { clearFormat, highlightLast } from './selection-tools';
import { inCell } from './table-tools';

export { setHeading };

/** What is on at the caret: the phone's list, plus the two marks the bar has that the phone's does not. */
export interface TopFormat extends FormatAt {
  underline: boolean;
  strike: boolean;
}

export function topFormatAt(state: EditorState): TopFormat {
  return { ...formatAt(state), underline: markAt(state, marks.underline), strike: markAt(state, marks.strike) };
}

export { toggleStrike };

/**
 * Where the caret is in a table, for the bar's group of table tools (design table-tools.md): [show] in a cell or with
 * several cells selected, [edit] when the row, column and delete tools can run (the same test the table lists use).
 */
export function tableAt(state: EditorState): { show: boolean; edit: boolean } {
  const edit = inCell(state);
  return { show: edit || state.selection instanceof CellSelection, edit };
}

/** The Style box's choices. Level 0 is body text. */
export const STYLES: readonly { level: number; label: string }[] = [
  { level: 0, label: 'Normal' },
  { level: 1, label: 'Heading 1' },
  { level: 2, label: 'Heading 2' },
  { level: 3, label: 'Heading 3' },
];

/** What the Style box shows for the line's heading level (a deeper heading typed with # is named too). */
export function styleLabel(level: number): string {
  return level === 0 ? 'Normal' : `Heading ${level}`;
}

export interface TopButton {
  id: string;
  /** Its name, shown as the tip (with the key where it has one). */
  label: string;
  /** A Lucide icon name, drawn by the app (core/platform.ts). */
  icon: string;
  /** Buttons of one group sit together, with a line between groups. */
  group: 'mark' | 'colour' | 'paragraph' | 'insert';
  /** What it does; none for the ones that open a box, a menu or a picker (the bar does that). */
  run?: Command;
  /** Is it lit where the caret is? */
  on?(f: TopFormat): boolean;
}

/** The format buttons, left to right (the undo, Style and highlight colour controls are the bar's own). */
export const TOP_BUTTONS: readonly TopButton[] = [
  // B I U S come from the one list the other bars use too (format.ts).
  ...MARK_BUTTONS.map((m): TopButton => ({ id: m.id, label: m.key ? `${m.name} (${m.key})` : m.name, icon: m.icon, group: 'mark', run: m.run, on: (f) => f[m.id] })),
  { id: 'highlight', label: 'Highlight (Ctrl+Alt+H)', icon: 'highlighter', group: 'colour', run: highlightLast, on: (f) => f.highlight },
  { id: 'clear', label: 'Clear formatting', icon: 'remove-formatting', group: 'colour', run: clearFormat },
  { id: 'bullet', label: 'Bullets (Ctrl+.)', icon: 'list', group: 'paragraph', run: toggleList('bullet'), on: (f) => f.list === 'bullet' },
  { id: 'num', label: 'Numbering (Ctrl+/)', icon: 'list-ordered', group: 'paragraph', run: toggleList('num'), on: (f) => f.list === 'num' },
  { id: 'todo', label: 'To-do', icon: 'list-checks', group: 'paragraph', run: toggleTodo, on: (f) => f.list === 'todo' },
  { id: 'outdent', label: 'Outdent (Shift+Tab)', icon: 'indent-decrease', group: 'paragraph', run: keys['Shift-Tab'] },
  { id: 'indent', label: 'Indent (Tab)', icon: 'indent-increase', group: 'paragraph', run: keys.Tab },
  { id: 'link', label: 'Link (Ctrl+K)', icon: 'link', group: 'insert' },
  { id: 'table', label: 'Table', icon: 'table', group: 'insert', on: (f) => f.table },
  { id: 'picture', label: 'Picture', icon: 'image', group: 'insert' },
  { id: 'file', label: 'File', icon: 'paperclip', group: 'insert' },
];

/** Buttons that go behind "⋯" when the bar is narrow, the first to go first (design: attachments, link, table, indents). The colours arrow goes just before the highlight it belongs to. */
export const DROP_ORDER: readonly string[] = ['file', 'picture', 'table', 'link', 'indent', 'outdent', 'todo', 'num', 'bullet', 'clear', 'strike', 'colours', 'highlight', 'tbl-menu'];

/**
 * The buttons the small bar beside selected words has, left to right: the same ones as the top bar (so the same icon, tip,
 * command and lighting come from TOP_BUTTONS), in the top bar's order. "colours" is the arrow beside the highlight, the
 * bar's own; the rest are looked up with [topButton].
 */
export const SELECTION_BUTTONS: readonly string[] = ['bold', 'italic', 'underline', 'strike', 'highlight', 'colours', 'clear', 'bullet', 'num'];

/** The top bar's button [id] (the one the small bar copies). */
export function topButton(id: string): TopButton {
  const b = TOP_BUTTONS.find((x) => x.id === id);
  if (!b) throw new Error(`no top bar button "${id}"`);
  return b;
}
