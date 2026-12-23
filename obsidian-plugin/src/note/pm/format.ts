// The phone's format bar (P2, docs/design/phone-notes.md section 2): one row above the keyboard, B, I, U, S, highlight (in the colour used last) with ▾ for the colours,
// H, •, 1., ☐, ⇤, ⇥, 🔗, 📷, 🖼, 📎, ▦. A phone keyboard often sends no key the editor can read (Gboard), so every format is a
// button. The buttons run the same commands as the desktop's keys (commands.ts); this file adds the two the keys do
// not have (☐ and H turning round) and says which buttons light up where the caret is. It also holds the one table of
// format buttons ([BUTTONS]) the desktop's bars pick from too. No DOM: the bar itself is note/format-bar.ts.

import { Command, EditorState } from 'prosemirror-state';
import { MarkType } from 'prosemirror-model';
import { toggleMark } from 'prosemirror-commands';
import { keys, toggleHeading, toggleList, toggleTodo } from './commands';
export { toggleTodo };
import { inCell } from './table-tools';
import { marks, nodes } from './schema';
import { clearFormat, highlightLast } from './selection-tools';
import type { PickKind } from '../../ui/pick-files';

/** What is on at the caret: the buttons that light up. */
export interface FormatAt {
  bold: boolean;
  italic: boolean;
  highlight: boolean;
  underline: boolean;
  strike: boolean;
  /** The line's heading level, 0 for body text. */
  heading: number;
  /** The line's list: a to-do (whatever its marker), bullets, or numbers (1., a), i. ...). */
  list: 'todo' | 'bullet' | 'num' | null;
  table: boolean;
}

/** Is the mark on at the caret (what is typed next gets it), or on any of the selected words? */
export function markAt(state: EditorState, type: MarkType): boolean {
  const { from, to, empty, $from } = state.selection;
  return empty ? !!type.isInSet(state.storedMarks ?? $from.marks()) : state.doc.rangeHasMark(from, to, type);
}

export function formatAt(state: EditorState): FormatAt {
  const { $from } = state.selection;
  const has = (type: MarkType): boolean => markAt(state, type);
  const line = $from.depth >= 1 ? $from.node(1) : null;
  let list: FormatAt['list'] = null;
  if (line?.type === nodes.item) list = line.attrs.checked !== null ? 'todo' : line.attrs.style === 'bullet' ? 'bullet' : 'num';
  return {
    bold: has(marks.bold),
    italic: has(marks.italic),
    highlight: has(marks.highlight),
    underline: has(marks.underline),
    strike: has(marks.strike),
    heading: line?.type === nodes.heading ? (line.attrs.level as number) : 0,
    list,
    table: inCell(state),
  };
}

/** H: the line turns round body, heading 1, heading 2, heading 3, body (one button for the desktop's three keys). */
export const nextHeading: Command = (state, dispatch, view) => {
  const level = formatAt(state).heading;
  // Heading 3, or a deeper one typed on the desktop (4 to 6): body is next.
  return toggleHeading(level === 0 ? 1 : level >= 3 ? level : level + 1)(state, dispatch, view);
};

/** A format button of the note editor, written once: the phone's bar, the desktop's top bar and the small bar beside selected words pick from [BUTTONS]. */
export interface NoteButton {
  /** Its name (read aloud, and the start of its tip). */
  name: string;
  /** What it shows on the phone's bar, which has letters and signs; none when it is not on that bar. */
  text?: string;
  /** A Lucide icon name, for the bars that draw icons; none when it is on neither of them. */
  icon?: string;
  /** The key that does the same, for the tip; none when it has no key. */
  key?: string;
  /** What it does; none for the ones that open a box, a menu or a picker (the bar does that). */
  run?: Command;
  /** For the ones that add files on a phone: which of its pickers it opens. */
  pick?: PickKind;
  /** Is it lit where the caret is? */
  on?(f: FormatAt): boolean;
}

/** S: the words are struck through, or not. No key yet (design: the first version has the button only). */
export const toggleStrike: Command = toggleMark(marks.strike);

export const BUTTONS = {
  bold: { name: 'Bold', text: 'B', icon: 'bold', key: 'Ctrl+B', run: toggleMark(marks.bold), on: (f) => f.bold },
  italic: { name: 'Italic', text: 'I', icon: 'italic', key: 'Ctrl+I', run: toggleMark(marks.italic), on: (f) => f.italic },
  underline: { name: 'Underline', text: 'U', icon: 'underline', key: 'Ctrl+U', run: toggleMark(marks.underline), on: (f) => f.underline },
  strike: { name: 'Strikethrough', text: 'S', icon: 'strikethrough', run: toggleStrike, on: (f) => f.strike },
  highlight: { name: 'Highlight', text: '🖍', icon: 'highlighter', key: 'Ctrl+Alt+H', run: highlightLast, on: (f) => f.highlight },
  // ▾: the colours (a row the phone's bar opens above itself; the desktop's bars have their own arrow).
  colours: { name: 'Highlight colours', text: '▾' },
  clear: { name: 'Clear formatting', text: 'Tx', icon: 'remove-formatting', run: clearFormat },
  // The phone's one heading button; the desktop has the Style box.
  heading: { name: 'Heading', text: 'H', run: nextHeading, on: (f) => f.heading > 0 },
  bullet: { name: 'Bullets', text: '•', icon: 'list', key: 'Ctrl+.', run: toggleList('bullet'), on: (f) => f.list === 'bullet' },
  num: { name: 'Numbering', text: '1.', icon: 'list-ordered', key: 'Ctrl+/', run: toggleList('num'), on: (f) => f.list === 'num' },
  todo: { name: 'To-do', text: '☐', icon: 'list-checks', run: toggleTodo, on: (f) => f.list === 'todo' },
  outdent: { name: 'Outdent', text: '⇤', icon: 'indent-decrease', key: 'Shift+Tab', run: keys['Shift-Tab'] },
  indent: { name: 'Indent', text: '⇥', icon: 'indent-increase', key: 'Tab', run: keys.Tab },
  link: { name: 'Link', text: '🔗', icon: 'link', key: 'Ctrl+K' },
  table: { name: 'Table', text: '▦', icon: 'table', on: (f) => f.table },
  // Adding files: a phone asks for a photo, pictures or files; the desktop for a picture or a file.
  camera: { name: 'Take a photo', text: '📷', pick: 'camera' },
  photos: { name: 'Add photos', text: '🖼', pick: 'photos' },
  files: { name: 'Add files', text: '📎', pick: 'files' },
  picture: { name: 'Picture', icon: 'image' },
  file: { name: 'File', icon: 'paperclip' },
} satisfies Record<string, NoteButton>;

export type ButtonId = keyof typeof BUTTONS;

export interface FormatButton {
  id: string;
  /** What the button shows. */
  text: string;
  /** Its name (read aloud, and shown as a tip). */
  label: string;
  run?: Command;
  pick?: PickKind;
  on?(f: FormatAt): boolean;
}

/** B, I, U and S: the four marks every bar starts with, so one bar cannot lack what another has. */
export const MARK_IDS = ['bold', 'italic', 'underline', 'strike'] as const;
export const MARK_BUTTONS = MARK_IDS.map((id) => ({ id, ...BUTTONS[id] }));

/** The phone's bar, left to right (it swipes sideways). */
const PHONE_BAR: readonly ButtonId[] = [...MARK_IDS, 'highlight', 'colours', 'clear', 'heading', 'bullet', 'num', 'todo', 'outdent', 'indent', 'link', 'camera', 'photos', 'files', 'table'];

export const FORMAT_BUTTONS: readonly FormatButton[] = PHONE_BAR.map((id): FormatButton => {
  const { name, text, run, pick, on }: NoteButton = BUTTONS[id];
  return { id, text: text!, label: name, run, pick, on };
});
