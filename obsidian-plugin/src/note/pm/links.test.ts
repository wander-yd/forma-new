// "[[" typed in the note editor (src/linkpick.ts): what the field reads and the link it writes, in a line, a list item and
// a table cell. The state only (no page); the list and the keys are in smoke/links.mjs. Run with `npm test`.

import assert from 'node:assert/strict';
import { undo, history } from 'prosemirror-history';
import { EditorState, TextSelection, type Transaction } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { docFromText, textOf } from './convert';
import { linkField } from './links';
import { findLinkTrigger } from '../syntax/linktrigger';

/** A view stand-in on [text] with the caret after the first "[[tri". */
function view(text: string): EditorView {
  const { doc } = docFromText(text);
  let pos = -1;
  doc.descendants((n, p) => { if (pos < 0 && n.isText && n.text!.includes('[[tri')) pos = p + n.text!.indexOf('[[tri') + 5; return pos < 0; });
  assert.ok(pos > 0, `the words are in ${text}`);
  const v = {
    state: EditorState.create({ doc, selection: TextSelection.create(doc, pos), plugins: [history()] }),
    dispatch(tr: Transaction) { v.state = v.state.apply(tr); },
  };
  return v as unknown as EditorView;
}

function pick(text: string): { out: string; v: EditorView } {
  const v = view(text), field = linkField(v);
  const r = field.read()!;
  const t = findLinkTrigger(r.text, r.caret)!;
  assert.equal(t.query, 'tri', text);
  field.put(t.start, t.end, '#^abc', 'Trip');
  return { out: textOf(v.state.doc), v };
}

assert.equal(pick('see [[tri').out, 'see [[#^abc|Trip]]');
assert.equal(pick('- [ ] see [[tri now').out, '- [ ] see [[#^abc|Trip]] now');
assert.equal(pick('a\nsee [[tri').out, 'a\nsee [[#^abc|Trip]]', 'the line the caret is in');
// In a table cell the bar is written \| , as a cell needs.
assert.match(pick('| a | [[tri |\n|---|---|\n| 1 | 2 |').out, /\[\[#\^abc\\\|Trip\]\]/);
// Its own undo step: the typed words are back.
{
  const { v } = pick('see [[tri');
  undo(v.state, v.dispatch);
  assert.equal(v.state.doc.textContent, 'see [[tri');
}
// The caret goes after the link, and what is typed there is no part of it.
{
  const { v } = pick('see [[tri');
  v.dispatch(v.state.tr.insertText(' ok'));
  assert.equal(textOf(v.state.doc), 'see [[#^abc|Trip]] ok');
}
// Nothing to read inside code or a link.
{
  const coded = docFromText('say `[[tri` now').doc;
  const state = EditorState.create({ doc: coded, selection: TextSelection.create(coded, 10) });
  assert.equal(linkField({ state } as unknown as EditorView).read(), null);
}
