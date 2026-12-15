// The phone's format bar (P2, docs/design/phone-notes.md section 2): one row above the keyboard, B, I, highlight (in the colour used last) with ▾ for the colours,
// H, •, 1., ☐, ⇤, ⇥, 🔗, 📷, 🖼, 📎, ▦. A phone keyboard often sends no key the editor can read (Gboard), so every format is a
// button. The buttons run the same commands as the desktop's keys (commands.ts); this file adds the two the keys do
// not have (☐ and H turning round) and says which buttons light up where the caret is. No DOM: the bar itself is
// note/format-bar.ts.

import { Command, EditorState } from 'prosemirror-state';
import { MarkType } from 'prosemirror-model';
import { toggleMark } from 'prosemirror-commands';
import { closeHistory } from 'prosemirror-history';
import { keys, selectedLines, toggleHeading, toggleList } from './commands';
import { inCell } from './table-tools';
import { marks, nodes } from './schema';
import { reshape } from './lineid';
import { highlightLast } from './selection-tools';
import type { PickKind } from '../../ui/pick-files';

/** What is on at the caret: the buttons that light up. */
export interface FormatAt {
  bold: boolean;
  italic: boolean;
  highlight: boolean;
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
    heading: line?.type === nodes.heading ? (line.attrs.level as number) : 0,
    list,
    table: inCell(state),
  };
}

/** ☐: the lines become to-dos (a box in front), or lose their box if they all have one; a bullet to-do becomes a plain line. */
export const toggleTodo: Command = (state, dispatch) => {
  const lines = selectedLines(state);
  if (!lines.length) return false;
  const all = lines.every((l) => l.node.type === nodes.item && l.node.attrs.checked !== null);
  if (dispatch) {
    const tr = state.tr;
    for (const l of lines) {
      const n = l.node;
      if (all) {
        if (n.attrs.style === 'bullet') reshape(tr, l.pos, nodes.paragraph, { depth: n.attrs.depth, src: null });
        else tr.setNodeMarkup(l.pos, undefined, { ...n.attrs, checked: null, src: null });
      } else if (n.type === nodes.item) {
        if (n.attrs.checked === null) tr.setNodeMarkup(l.pos, undefined, { ...n.attrs, checked: false, src: null });
      } else {
        const depth = n.type === nodes.heading ? 0 : (n.attrs.depth as number);
        reshape(tr, l.pos, nodes.item, { style: 'bullet', depth, checked: false, src: null });
      }
    }
    dispatch(closeHistory(tr).scrollIntoView());
  }
  return true;
};

/** H: the line turns round body, heading 1, heading 2, heading 3, body (one button for the desktop's three keys). */
export const nextHeading: Command = (state, dispatch, view) => {
  const level = formatAt(state).heading;
  // Heading 3, or a deeper one typed on the desktop (4 to 6): body is next.
  return toggleHeading(level === 0 ? 1 : level >= 3 ? level : level + 1)(state, dispatch, view);
};

export interface FormatButton {
  id: string;
  /** What the button shows. */
  text: string;
  /** Its name (read aloud, and shown as a tip). */
  label: string;
  /** What it does; none for 🔗, ▦ and the three that add files, which open a box, a menu or the phone's picker (the bar does that). */
  run?: Command;
  /** For the three that add files: which of the phone's pickers it opens. */
  pick?: PickKind;
  /** Is it lit where the caret is? */
  on?(f: FormatAt): boolean;
}

export const FORMAT_BUTTONS: readonly FormatButton[] = [
  { id: 'bold', text: 'B', label: 'Bold', run: toggleMark(marks.bold), on: (f) => f.bold },
  { id: 'italic', text: 'I', label: 'Italic', run: toggleMark(marks.italic), on: (f) => f.italic },
  { id: 'highlight', text: '🖍', label: 'Highlight', run: highlightLast, on: (f) => f.highlight },
  // ▾: the colours (a row the bar opens above itself, note/format-bar.ts).
  { id: 'colours', text: '▾', label: 'Highlight colours' },
  { id: 'heading', text: 'H', label: 'Heading', run: nextHeading, on: (f) => f.heading > 0 },
  { id: 'bullet', text: '•', label: 'Bullets', run: toggleList('bullet'), on: (f) => f.list === 'bullet' },
  { id: 'num', text: '1.', label: 'Numbering', run: toggleList('num'), on: (f) => f.list === 'num' },
  { id: 'todo', text: '☐', label: 'To-do', run: toggleTodo, on: (f) => f.list === 'todo' },
  { id: 'outdent', text: '⇤', label: 'Outdent', run: keys['Shift-Tab'] },
  { id: 'indent', text: '⇥', label: 'Indent', run: keys.Tab },
  { id: 'link', text: '🔗', label: 'Link' },
  { id: 'camera', text: '📷', label: 'Take a photo', pick: 'camera' },
  { id: 'photos', text: '🖼', label: 'Add photos', pick: 'photos' },
  { id: 'files', text: '📎', label: 'Add files', pick: 'files' },
  { id: 'table', text: '▦', label: 'Table', on: (f) => f.table },
];
