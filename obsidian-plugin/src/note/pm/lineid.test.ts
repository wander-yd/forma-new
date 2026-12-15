// The ids of lines in the editor (pm/lineid.ts, commands.ts, convert.ts): a line keeps its id when its words change,
// when it becomes a list item or a heading, and when lines are joined; a split gives the id to one half; a paste
// never makes a second line with an id. Run with `npm test`.

import assert from 'node:assert/strict';
import { EditorState, TextSelection } from 'prosemirror-state';
import { history } from 'prosemirror-history';
import { Slice } from 'prosemirror-model';
import { docFromText, sliceFromText, textFromSlice, textOf } from './convert';
import { backspace, enter, run, toggleHeading, toggleList, typingRules } from './commands';
import { lineIds } from './lineid';

interface Ed { state: EditorState; md: ReturnType<typeof docFromText>['md'] }

/** An editor on [text] with the caret at the ‸ (as in pm.test.ts). */
function ed(text: string): Ed {
  const { doc, md } = docFromText(text.replace(/‸/g, ''));
  let at = -1;
  docFromText(text).doc.descendants((n, pos) => { if (n.isText && at < 0 && n.text!.includes('‸')) at = pos + n.text!.indexOf('‸'); });
  const state = EditorState.create({ doc, selection: TextSelection.create(doc, at < 0 ? doc.content.size - 1 : at), plugins: [history(), typingRules(), lineIds()] });
  return { state, md };
}

const text = (e: Ed): string => textOf(e.state.doc, e.md);
const press = (e: Ed, cmd: Parameters<typeof run>[1]): Ed => ({ ...e, state: run(e.state, cmd) });

// An unedited note comes back with its ids, and the editor's blocks carry them.
{
  const t = 'Trip ^aaaa11\n- item ^bbbb22\nplain';
  const e = ed(t);
  assert.equal(text(e), t);
  assert.deepEqual(e.state.doc.children.map((n) => n.attrs.lid), ['aaaa11', 'bbbb22', null]);
}

// Enter in the middle of a line: the id stays with the first half.
{
  const e = press(ed('Book the ‸flight ^aaaa11'), enter);
  assert.equal(text(e), 'Book the ^aaaa11\nflight');
}
// Enter at the end: the new line has none.
{
  const e = press(ed('Book the flight‸ ^aaaa11'), enter);
  assert.equal(text(e), 'Book the flight ^aaaa11\n');
}
// Enter at the start of a line: the id goes with the words, to the second line.
{
  const e = press(ed('‸Book the flight ^aaaa11'), enter);
  assert.equal(text(e), '\nBook the flight ^aaaa11');
}
// The empty first half is not written back from the line's old text (that still ends with the id).
{
  const e = press(ed('‸Book the flight ^aaaa11'), enter);
  assert.equal(text(e).split('^aaaa11').length, 2, 'the id is there once');
  assert.equal(e.state.doc.child(0).attrs.src, null);
}
// The same in a list item.
{
  assert.equal(text(press(ed('- Book the ‸flight ^aaaa11'), enter)), '- Book the ^aaaa11\n- flight');
  assert.equal(text(press(ed('- ‸Book the flight ^aaaa11'), enter)), '\n- Book the flight ^aaaa11'.replace('\n', '- \n'));
}

// Backspace at the start of a line joins it to the line above: the line above keeps its id, the other's goes.
{
  const e = press(ed('one ^aaaa11\n‸two ^bbbb22'), backspace);
  assert.equal(text(e), 'onetwo ^aaaa11');
}

// A line that becomes a list item, a heading or a plain line again keeps its id.
{
  const e = ed('‸Book ^aaaa11');
  assert.equal(text(press(e, toggleList('bullet'))), '- Book ^aaaa11');
  assert.equal(text(press(press(e, toggleList('bullet')), toggleList('bullet'))), 'Book ^aaaa11');
  assert.equal(text(press(e, toggleHeading(2))), '## Book ^aaaa11');
}

// Copy leaves the ids behind, a cut takes them along.
{
  const e = ed('Trip ^aaaa11\n- item ^bbbb22');
  const slice = e.state.doc.slice(0, e.state.doc.content.size);
  assert.equal(textFromSlice(slice), 'Trip\n- item');
  assert.equal(textFromSlice(slice, true), 'Trip ^aaaa11\n- item ^bbbb22');
}

// A paste that brings an id the note has: the line that was there keeps it, the pasted one has none.
{
  const e = ed('Trip ^aaaa11\n‸end');
  const slice: Slice = sliceFromText('Copy ^aaaa11\nother ^cccc33', false);
  const next = { ...e, state: e.state.apply(e.state.tr.replaceSelection(slice)) };
  const lids = next.state.doc.children.map((n) => n.attrs.lid);
  assert.equal(lids.filter((l) => l === 'aaaa11').length, 1, 'one line has the id');
  assert.equal(next.state.doc.child(0).attrs.lid, 'aaaa11', 'the first line is the one that had it');
  assert.ok(lids.includes('cccc33'), 'an id that is new stays');
}
// A cut and paste back in (the id is not in the note any more): the pasted line has it.
{
  const e = ed('Trip ^aaaa11\n‸end');
  const slice = sliceFromText('a\nMoved ^dddd44\nb', false);
  const next = e.state.apply(e.state.tr.replaceSelection(slice));
  assert.ok(next.doc.children.some((n) => n.attrs.lid === 'dddd44'));
}

console.log('note editor line id ok');
