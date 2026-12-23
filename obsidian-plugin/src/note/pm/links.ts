// "[[" typed in the note editor lists the places to link to (src/linkpick.ts). The link goes in as the editor keeps one:
// its words with a link mark, written to the note as [[target|words]]. A note box, a Node's title, a card, a Sprint
// subtask, the phone's note page and quick capture all type in this editor. A table cell takes a link too.

import { closeHistory } from 'prosemirror-history';
import { TextSelection, type Transaction } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { LinkPick, type LinkField, type LinkSurface } from '../../linkpick';
import { wikiHref } from '../wikilink';
import { marks } from './schema';
import { OWN, caretOf, tokenLine, typedBy } from './tokens';

/** The note editor as the field the link list reads. */
export function linkField(view: EditorView): LinkField {
  return {
    read: () => {
      const l = tokenLine(view.state, true);
      return l ? { text: l.text, caret: l.caret } : null;
    },
    put: (start, end, target, text) => {
      const line = tokenLine(view.state, true);
      if (!line) return;
      const { state } = view;
      // Bold that was on goes on after the link (the link itself takes no other mark).
      const on = (state.storedMarks ?? state.selection.$from.marks()).filter((m) => m.type !== marks.link);
      // Its own undo step: one Ctrl+Z brings the typed words back.
      const tr = closeHistory(state.tr).replaceWith(line.from + start, line.from + end, state.schema.text(text, [marks.link.create({ href: wikiHref(target) })]));
      tr.setSelection(TextSelection.create(tr.doc, line.from + start + text.length)).setStoredMarks(on).setMeta(OWN, true);
      view.dispatch(tr.scrollIntoView());
    },
  };
}

export class NoteLinks extends LinkPick {
  constructor(private readonly view: EditorView, s: Omit<LinkSurface, 'caret'>) {
    super(linkField(view), { ...s, caret: () => caretOf(view, s.parent) }, view.dom.ownerDocument);
  }

  /** The editor applied [tr]: "[[" typed by hand may open the list; any other change of the text or the caret only follows it. */
  after(tr: Transaction): void {
    if (tr.getMeta(OWN) || (!tr.docChanged && !tr.selectionSet)) return;
    this.look(typedBy(tr), this.view.composing);
  }
}
