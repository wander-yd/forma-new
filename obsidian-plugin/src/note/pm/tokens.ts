// "#waiting" and "!1" typed in the note editor (design docs/design/typing-tags-priority.md, I3): the note editor is a field
// the shared watcher (src/tokenpick.ts) reads, as the text box of a Node's title is. A note box, a card, a Sprint subtask
// and the phone's note page share it. The state functions here take no page; [NoteTokens] ties them to the editor's view.

import { Fragment } from 'prosemirror-model';
import { EditorState, TextSelection, type Transaction } from 'prosemirror-state';
import { ReplaceStep } from 'prosemirror-transform';
import type { EditorView } from 'prosemirror-view';
import { TokenPick, type TokenField, type TokenSurface } from '../../tokenpick';
import { marks } from './schema';

/** The line the caret is in: its text, the caret in it, and where it starts in the document. */
export interface TokenLine {
  text: string;
  caret: number;
  from: number;
  /** Not the text's first block: no time is read in it (a title's is). */
  later?: boolean;
  /** Stretches of [text] that are no words: code and links, which have no signs here as they have in Markdown. */
  plain?: { from: number; to: number }[];
}

/**
 * The line the caret is in, or null where nothing may start: something selected, a code block, a table cell (a line of a
 * table is no line of the note; [cells] takes it too, for a link), inside `code` or a link.
 */
export function tokenLine(state: EditorState, cells = false): TokenLine | null {
  const sel = state.selection;
  if (!(sel instanceof TextSelection) || !sel.empty) return null;
  const $from = sel.$from;
  if (!$from.parent.isTextblock || $from.parent.type.spec.code || (!cells && $from.depth > 1)) return null;
  const here = state.storedMarks ?? $from.marks();
  if (here.some((m) => m.type === marks.code || m.type === marks.link)) return null;
  // Every inline thing counts one character (a line break is a blank), so a place in the text is a place in the document.
  const text = $from.parent.textBetween(0, $from.parent.content.size, undefined, '\n');
  const plain: { from: number; to: number }[] = [];
  $from.parent.forEach((child, at) => {
    if (child.isText && child.marks.some((m) => m.type === marks.code || m.type === marks.link)) plain.push({ from: at, to: at + child.nodeSize });
  });
  return { text, caret: $from.parentOffset, from: $from.start(), ...($from.start() > 1 ? { later: true } : {}), ...(plain.length ? { plain } : {}) };
}

/** Was [tr] typed by hand: keys, not a paste, a drop, a cut, an undo or the editor's own pick; a change of the text and nothing else. */
export function typedBy(tr: Transaction): boolean {
  if (!tr.docChanged || tr.getMeta('uiEvent') || tr.getMeta('paste') || tr.getMeta('history$') || tr.getMeta(OWN)) return false;
  let size = 0;
  for (const step of tr.steps) {
    if (!(step instanceof ReplaceStep)) return false;
    size += (step as ReplaceStep & { slice: { size: number } }).slice.size;
  }
  // A key types a letter; an input method or a phone's keyboard gives a word, never a paragraph. Deleting types nothing:
  // a "#word" already in the note must not open the list when the space after it is taken away.
  return size > 0 && size <= 40;
}

/** The meta that marks the editor's own transactions (the tokens do not look at them). */
export const OWN = 'formaTokens';

/**
 * The state with the word [start] to [end] of [line] taken out ([out]: the text left and the caret, as takeOut says), and
 * the call that puts it back, as a transaction: it answers null when the document or the caret moved on since.
 */
export function cutWord(state: EditorState, line: TokenLine, start: number, end: number, out: { text: string; caret: number }): { state: EditorState; restore(now: EditorState): Transaction | null; tr: Transaction } {
  // What takeOut dropped beside the word: the space before it, or the one after it.
  const gone = line.text.length - out.text.length - (end - start);
  let a = start, b = end;
  if (gone > 0) { if (out.caret === start - 1) a = start - 1; else b = end + 1; }
  const parent = state.selection.$from.parent;
  const removed: Fragment = parent.content.cut(a, b);
  const before = state.selection.from;
  const tr = state.tr.delete(line.from + a, line.from + b).setMeta(OWN, true);
  tr.setSelection(TextSelection.create(tr.doc, line.from + out.caret));
  const after = state.apply(tr);
  const doc = after.doc, caret = after.selection.from;
  return {
    state: after,
    tr,
    restore: (now) => {
      if (!now.doc.eq(doc) || now.selection.from !== caret || now.selection.to !== caret) return null;
      const back = now.tr.insert(line.from + a, removed).setMeta(OWN, true);
      back.setSelection(TextSelection.create(back.doc, before));
      return back;
    },
  };
}

/** The note editor as the field the tokens read. */
function noteField(view: EditorView): TokenField {
  return {
    read: () => {
      const l = tokenLine(view.state);
      return l ? { text: l.text, caret: l.caret, later: l.later, plain: l.plain } : null;
    },
    cut: (start, end, out) => {
      const line = tokenLine(view.state)!;
      const cut = cutWord(view.state, line, start, end, out);
      view.dispatch(cut.tr);
      return () => {
        const back = cut.restore(view.state);
        if (!back) return false;
        view.dispatch(back);
        return true;
      };
    },
  };
}

/** What the surface of a note editor gives: the same as a text box's, but the editor tells where its caret is. */
export type NoteTokenSurface = Omit<TokenSurface, 'caret'>;

export class NoteTokens extends TokenPick {
  constructor(private readonly view: EditorView, s: NoteTokenSurface) {
    super(noteField(view), { ...s, caret: () => caretOf(view, s.parent) }, view.dom.ownerDocument);
  }

  /** The editor applied [tr]: a word typed by hand may open a list; any other change of the text or the caret only follows an open one. */
  after(tr: Transaction): void {
    if (tr.getMeta(OWN)) return;
    if (tr.docChanged) this.forget();
    else if (!tr.selectionSet) return;
    this.look(typedBy(tr), this.view.composing);
  }
}

/** Where the caret is on screen, px of [parent]. */
export function caretOf(view: EditorView, parent: HTMLElement): { x: number; y: number; w: number; h: number } | null {
  try {
    const c = view.coordsAtPos(view.state.selection.head);
    const p = parent.getBoundingClientRect();
    return { x: c.left - p.left, y: c.top - p.top, w: c.right - c.left, h: c.bottom - c.top };
  } catch {
    return null;
  }
}
