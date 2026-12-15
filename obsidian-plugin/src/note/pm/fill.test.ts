// Cell fill colour in the note editor (design 2026-12-14): colour one cell or several selected ones, clear it, undo
// and redo, row and column changes keep colours on the right cells, copy and paste inside Forma carry it.
// Run with `npm test` (imported by xmind.test.ts).

import assert from 'node:assert/strict';
import { EditorState, TextSelection } from 'prosemirror-state';
import { history, undo, redo } from 'prosemirror-history';
import { CellSelection, tableEditing } from 'prosemirror-tables';
import { docFromText, sliceFromText, textFromSlice, textOf } from './convert';
import { setFill, tableActions } from './table-tools';
import { Command } from 'prosemirror-state';

const TABLE = '| A | B | C |\n| --- | --- | --- |\n| D | E | F |\n| G | H | I |';

/** An editor with the caret at the start of cell [n] (counted row by row from 0), or a selection of cells [n]..[m]. */
function ed(text: string, n = 0, m?: number): { state: EditorState; md: ReturnType<typeof docFromText>['md'] } {
  const { doc, md } = docFromText(text);
  const cells: number[] = [];
  doc.descendants((node, pos) => { if (node.type.name === 'table_cell' || node.type.name === 'table_header') cells.push(pos); });
  let sel = TextSelection.create(doc, cells[n] + 1) as EditorState['selection'];
  if (m !== undefined) sel = CellSelection.create(doc, cells[n], cells[m]);
  return { state: EditorState.create({ doc, selection: sel, plugins: [history(), tableEditing()] }), md };
}

type Ed = ReturnType<typeof ed>;
const press = (e: Ed, cmd: Command): Ed => {
  let state = e.state;
  const ok = cmd(state, (tr) => { state = state.apply(tr); });
  assert.ok(ok, 'the command ran');
  return { ...e, state };
};
const text = (e: Ed): string => textOf(e.state.doc, e.md);

// 1. One cell: the caret's cell. The text gains one marker and nothing else.
{
  const e = press(ed(TABLE, 4), setFill('yellow'));
  assert.equal(text(e), '| A | B | C |\n| --- | --- | --- |\n| D | <!--bg:yellow-->E | F |\n| G | H | I |');
  // The same colour again changes nothing (the command says so).
  assert.equal(setFill('yellow')(e.state), false);
  // Another colour replaces it.
  assert.ok(text(press(e, setFill('blue'))).includes('<!--bg:blue-->E'));
  assert.ok(!text(press(e, setFill('blue'))).includes('yellow'));
}

// 2. Several selected cells: every one of them, also when the first already has that colour.
{
  let e = press(ed(TABLE, 0, 4), setFill('green'));
  assert.equal(text(e), '| <!--bg:green-->A | <!--bg:green-->B | C |\n| --- | --- | --- |\n| <!--bg:green-->D | <!--bg:green-->E | F |\n| G | H | I |');
  e = ed(text(e), 1, 2);
  e = press(e, setFill('green'));
  assert.ok(text(e).includes('| <!--bg:green-->A | <!--bg:green-->B | <!--bg:green-->C |'), 'the first cell already had it, the others still get it');
}

// 3. No colour: clears one cell or a selection, and says no when there was none.
{
  const coloured = press(ed(TABLE, 0, 4), setFill('red'));
  const cleared = press(ed(text(coloured), 0, 4), setFill(null));
  assert.equal(text(cleared), TABLE, 'cleared: the original text is back');
  assert.equal(setFill(null)(ed(TABLE, 2).state), false, 'nothing to clear');
}

// 4. A header cell can be coloured too.
assert.ok(text(press(ed(TABLE, 1), setFill('pink'))).startsWith('| A | <!--bg:pink-->B | C |'));

// 5. Undo and redo: one step each.
{
  let e = press(ed(TABLE, 0, 4), setFill('orange'));
  const done = text(e);
  e = press(e, undo);
  assert.equal(text(e), TABLE, 'undo takes the colour off every cell at once');
  e = press(e, redo);
  assert.equal(text(e), done, 'redo puts it back');
}

// 6. Save and reopen: the text written is read again with the same colours (and an unedited note is not rewritten).
{
  const e = press(ed(TABLE, 5), setFill('purple'));
  const saved = text(e);
  const again = ed(saved, 5);
  assert.equal(again.state.doc.nodeAt(again.state.selection.from - 1)?.attrs.fill, 'purple');
  assert.equal(text(again), saved, 'unchanged after reopening');
}

// 7. Rows and columns: the colour stays on its own cell; new cells have none.
{
  const saved = text(press(ed(TABLE, 4), setFill('blue'))); // E: row 1, column 1
  const lines = (e: Ed): string[] => text(e).split('\n');
  assert.equal(lines(press(ed(saved, 0), tableActions['Insert column left']))[2], '|  | D | <!--bg:blue-->E | F |');
  assert.equal(lines(press(ed(saved, 0), tableActions['Insert column right']))[2], '| D |  | <!--bg:blue-->E | F |');
  const above = lines(press(ed(saved, 3), tableActions['Insert row above']));
  assert.equal(above[2], '|  |  |  |', 'a new row has no colour');
  assert.equal(above[3], '| D | <!--bg:blue-->E | F |', 'the coloured cell moved down with its row');
  assert.equal(lines(press(ed(saved, 6), tableActions['Delete row']))[2], '| D | <!--bg:blue-->E | F |', 'deleting another row keeps it');
  assert.equal(lines(press(ed(saved, 0), tableActions['Delete column']))[2], '| <!--bg:blue-->E | F |', 'deleting the first column keeps the colour on E');
  assert.ok(!text(press(ed(saved, 1), tableActions['Delete column'])).includes('bg:'), 'the colour goes with the column it was in');
  assert.ok(!text(press(ed(saved, 3), tableActions['Delete row'])).includes('bg:'), 'and with the row');
}

// 8. Copy and paste inside Forma: a copied table (or cells) writes the markers, and pasting reads them back.
{
  const coloured = text(press(ed(TABLE, 0, 4), setFill('gray')));
  const { state } = ed(coloured);
  const copied = textFromSlice(state.doc.slice(0, state.doc.content.size));
  assert.equal(copied, coloured, 'the whole table copies with its colours');
  const sel = ed(coloured, 0, 1).state.selection.content();
  assert.ok(textFromSlice(sel).includes('<!--bg:gray-->A'), 'selected cells copy with theirs');
  // A few words inside a coloured cell copy as the words.
  const inCell = ed(coloured, 0).state;
  const from = inCell.selection.from, to = from + 1;
  assert.equal(textFromSlice(inCell.doc.slice(from, to)), 'A');
  // Pasting the Markdown makes coloured cells.
  const pasted = sliceFromText(coloured, false);
  let table = null as null | ReturnType<EditorState['doc']['nodeAt']>;
  pasted.content.forEach((n) => { if (n.type.name === 'table') table = n; });
  assert.equal(table!.firstChild!.firstChild!.attrs.fill, 'gray');
}
