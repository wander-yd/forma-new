// "#waiting" and "!1" typed in the note editor (design docs/design/typing-tags-priority.md, I3): what the caret is at the end
// of, where it may not start (code, a link, a table cell), and how the picked word is taken out and put back. The state
// only (no page); the list and the keys are in smoke/tags.mjs. Run with `npm test`.

import assert from 'node:assert/strict';
import { EditorState, TextSelection } from 'prosemirror-state';
import { docFromText, textOf } from './convert';
import { schema } from './schema';
import { cutWord, tokenLine, typedBy } from './tokens';
import { findTrigger, takeOut } from '../../tokens';

/** A state on [text] with the caret at the first ‸ (the mark is not in the text). */
function at(text: string): EditorState {
  const { doc } = docFromText(text.replace(/‸/g, ''));
  let pos = doc.content.size - 1;
  docFromText(text).doc.descendants((n, p) => { if (n.isText && n.text!.includes('‸')) { pos = p + n.text!.indexOf('‸'); return false; } return true; });
  return EditorState.create({ doc, selection: TextSelection.create(doc, pos) });
}
const both = { tag: true, priority: true };
const trig = (s: EditorState) => { const l = tokenLine(s); return l ? findTrigger(l.text, l.caret, both) : null; };

// The line the caret is in, and the caret in it.
{
  const l = tokenLine(at('Buy milk #wa‸'));
  assert.deepEqual(l && { text: l.text, caret: l.caret }, { text: 'Buy milk #wa', caret: 12 });
  const two = tokenLine(at('first\nsecond #t‸'));
  assert.deepEqual(two && { text: two.text, caret: two.caret }, { text: 'second #t', caret: 9 }, 'the line the caret is in');
  assert.equal(trig(at('Buy #wa‸'))?.kind, 'tag');
  assert.equal(trig(at('- Buy #wa‸'))?.kind, 'tag', 'in a list item');
  assert.equal(trig(at('# Plan #wa‸'))?.kind, 'tag', 'in a heading');
  assert.equal(trig(at('Do it !2‸'))?.kind, 'priority');
}

// Where nothing starts.
{
  const sel = at('Buy #wa‸');
  const range = sel.apply(sel.tr.setSelection(TextSelection.create(sel.doc, 2, 5)));
  assert.equal(tokenLine(range), null, 'something selected');
  assert.equal(tokenLine(at('| a | b #x‸ |\n|---|---|\n| 1 | 2 |')), null, 'in a table cell');
  assert.equal(tokenLine(at('```\ncode #x‸\n```')), null, 'in a code block');
  const coded = docFromText('say `run #x` now').doc;
  const inCode = EditorState.create({ doc: coded, selection: TextSelection.create(coded, 10) });
  assert.equal(tokenLine(inCode), null, 'in `code`');
  const linked = docFromText('see [site #x](https://example.com) now').doc;
  const inLink = EditorState.create({ doc: linked, selection: TextSelection.create(linked, 10) });
  assert.equal(tokenLine(inLink), null, 'in a link');
}

// Taking the word out and putting it back: the same text as the plain text box gives.
{
  const run = (text: string, expect: string): void => {
    const s = at(text);
    const l = tokenLine(s)!;
    const t = findTrigger(l.text, l.caret, both)!;
    const out = takeOut(l.text, t.start, t.end);
    const cut = cutWord(s, l, t.start, t.end, out);
    assert.equal(textOf(cut.state.doc), expect, text);
    assert.equal(cut.state.selection.from, l.from + out.caret, 'the caret goes where the text box would put it');
    const back = cut.restore(cut.state);
    assert.ok(back, 'put back');
    const again = cut.state.apply(back!);
    assert.equal(textOf(again.doc), textOf(s.doc), 'the same words again');
    assert.equal(again.selection.from, s.selection.from, 'the caret where it was');
  };
  run('Buy milk #wait‸', 'Buy milk');
  run('#wait‸', '');
  run('- Buy milk !1‸', '- Buy milk');
  const mid = at('Buy #wa‸ milk');
  const l = tokenLine(mid)!;
  const t = findTrigger(l.text, l.caret, both)!;
  assert.equal(textOf(cutWord(mid, l, t.start, t.end, takeOut(l.text, t.start, t.end)).state.doc), 'Buy milk', 'the space beside it goes too');
  // Typing on after the pick: it cannot be put back any more.
  const s = at('Buy #wa‸');
  const line = tokenLine(s)!;
  const trg = findTrigger(line.text, line.caret, both)!;
  const cut = cutWord(s, line, trg.start, trg.end, takeOut(line.text, trg.start, trg.end));
  const more = cut.state.apply(cut.state.tr.insertText('x'));
  assert.equal(cut.restore(more), null, 'the text moved on');
}

// What counts as typed by hand: not a paste, a drop, an undo or a change of the selection only.
{
  const s = at('Buy #‸');
  assert.equal(typedBy(s.tr.insertText('w')), true);
  assert.equal(typedBy(s.tr.insertText('w').setMeta('uiEvent', 'paste')), false, 'a paste');
  assert.equal(typedBy(s.tr.insertText('w').setMeta('uiEvent', 'drop')), false, 'a drop');
  assert.equal(typedBy(s.tr.insertText('w').setMeta('history$', {})), false, 'an undo');
  assert.equal(typedBy(s.tr.insertText('a long pasted word that no key typed, in one go, by itself')), false, 'a long insert is no key');
  const bold = s.apply(s.tr.addStoredMark(schema.marks.bold.create()));
  assert.equal(typedBy(bold.tr.insertText('w')), true, 'typed under a bold mark (Ctrl+B, then the letters)');
  assert.equal(typedBy(s.tr.setSelection(TextSelection.create(s.doc, 1))), false, 'no change of the text');
  // Deleting types nothing: a "#word" already in the note opens no list when what follows it is deleted.
  const kept = at('see #waitx‸');
  assert.equal(typedBy(kept.tr.delete(kept.selection.from - 1, kept.selection.from)), false, 'a deletion');
}
console.log('note tokens ok');
