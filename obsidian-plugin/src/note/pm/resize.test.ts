// Column width and row height in the note editor (design 2026-12-14): the editor holds a width as the column's
// `colwidth` (prosemirror-tables' own attribute, what its drag handle sets) and a row's minimum height as the row's
// `height`; the Markdown holds them as markers (resize.test.ts). Here: reading and writing them, the commands the
// table menu and a double-click use, undo, and rows and columns added or removed around them.
// Run with `npm test` (imported by xmind.test.ts).

import assert from 'node:assert/strict';
import { Command, EditorState, TextSelection, Transaction } from 'prosemirror-state';
import { history, undo, redo } from 'prosemirror-history';
import { tableEditing } from 'prosemirror-tables';
import { docFromText, textFromSlice, textOf } from './convert';
import { distributeColumns, fitTableWidth, resetSizes, setColumnWidths, setColumnWidth, setRowHeight, tableActions } from './table-tools';
import { isResize, markResize, scaleHeights, scaleWidths, applySizes, sizesOf } from './sizes';

const TABLE = '| A | B | C |\n| --- | --- | --- |\n| D | E | F |\n| G | H | I |';
const SIZED = '| <!--w:120-->A | <!--w:200-->B | C |\n| --- | --- | --- |\n| <!--h:50-->D | E | F |\n| G | H | I |';

function ed(text: string, n = 0): { state: EditorState; md: ReturnType<typeof docFromText>['md'] } {
  const { doc, md } = docFromText(text);
  const cells: number[] = [];
  doc.descendants((node, pos) => { if (node.type.name === 'table_cell' || node.type.name === 'table_header') cells.push(pos); });
  const sel = TextSelection.create(doc, cells[n] + 1);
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
const rows = (e: Ed): { cells: unknown[]; height: unknown }[] => {
  const out: { cells: unknown[]; height: unknown }[] = [];
  e.state.doc.firstChild!.forEach((row) => {
    const cells: unknown[] = [];
    row.forEach((c) => cells.push(c.attrs.colwidth));
    out.push({ cells, height: row.attrs.height });
  });
  return out;
};

// 1. Reading: every cell of a column holds its width (the editor's own drag handle reads any cell), a row its height.
{
  const e = ed(SIZED);
  assert.deepEqual(rows(e).map((r) => r.cells), [[[120], [200], null], [[120], [200], null], [[120], [200], null]]);
  assert.deepEqual(rows(e).map((r) => r.height), [null, 50, null]);
  assert.equal(text(e), SIZED, 'unedited: the text as it was');
  const plain = ed(TABLE);
  assert.ok(rows(plain).every((r) => r.height === null && r.cells.every((c) => c === null)), 'an old table has no size');
  assert.equal(text(plain), TABLE);
}

// 2. Setting a column's width (the caret's column) and a row's height, one undo step each.
{
  let e = press(ed(TABLE, 1), setColumnWidth(150));
  assert.equal(text(e), '| A | <!--w:150-->B | C |\n| --- | --- | --- |\n| D | E | F |\n| G | H | I |');
  e = press(e, undo);
  assert.equal(text(e), TABLE, 'undo takes the width off');
  e = press(e, redo);
  assert.ok(text(e).includes('<!--w:150-->B'), 'redo puts it back');
  assert.equal(setColumnWidth(150)(e.state), false, 'the same width again changes nothing');
  e = press(ed(TABLE, 4), setRowHeight(44));
  assert.equal(text(e), '| A | B | C |\n| --- | --- | --- |\n| <!--h:44-->D | E | F |\n| G | H | I |', 'the caret was in the second row');
  e = press(e, undo);
  assert.equal(text(e), TABLE);
  // Clearing: null is automatic again and says no when it already was.
  assert.equal(setColumnWidth(null)(ed(TABLE, 1).state), false);
  assert.equal(text(press(ed(SIZED, 1), setColumnWidth(null))).split('\n')[0], '| <!--w:120-->A | B | C |');
  assert.equal(text(press(ed(SIZED, 3), setRowHeight(null))).split('\n')[2], '| D | E | F |');
}

// 3. Widths are kept sensible: a tiny or huge number is brought into range.
{
  assert.ok(text(press(ed(TABLE, 0), setColumnWidth(3))).includes('<!--w:20-->A'));
  assert.ok(text(press(ed(TABLE, 0), setColumnWidth(99999))).includes('<!--w:3000-->A'));
  assert.ok(text(press(ed(TABLE, 3), setRowHeight(1))).includes('<!--h:10-->D'));
  assert.ok(text(press(ed(TABLE, 0), setColumnWidth(120.6))).includes('<!--w:121-->A'), 'whole pixels');
}

// 4. Reset: every width and height of the table goes, in one undo step; it says no when there are none.
{
  assert.equal(resetSizes(ed(TABLE).state), false);
  let e = press(ed(SIZED, 5), resetSizes);
  assert.equal(text(e), TABLE, 'the original text is back');
  e = press(e, undo);
  assert.equal(text(e), SIZED, 'undo brings them all back at once');
}

// 5. Columns: a width stays on its own column; a new column has none.
{
  const lines = (e: Ed): string[] => text(e).split('\n');
  assert.equal(lines(press(ed(SIZED, 0), tableActions['Insert column left']))[0], '|  | <!--w:120-->A | <!--w:200-->B | C |');
  assert.equal(lines(press(ed(SIZED, 0), tableActions['Insert column right']))[0], '| <!--w:120-->A |  | <!--w:200-->B | C |');
  assert.equal(lines(press(ed(SIZED, 1), tableActions['Insert column left']))[0], '| <!--w:120-->A |  | <!--w:200-->B | C |');
  assert.equal(lines(press(ed(SIZED, 0), tableActions['Delete column']))[0], '| <!--w:200-->B | C |');
  assert.equal(lines(press(ed(SIZED, 1), tableActions['Delete column']))[0], '| <!--w:120-->A | C |');
  assert.equal(lines(press(ed(SIZED, 2), tableActions['Delete column']))[0], '| <!--w:120-->A | <!--w:200-->B |');
}

// 6. Rows: a height stays on its own row; a new row has none; the header row keeps the widths when it changes.
{
  const lines = (e: Ed): string[] => text(e).split('\n');
  assert.equal(lines(press(ed(SIZED, 3), tableActions['Insert row above']))[2], '|  |  |  |', 'a new row is automatic');
  assert.equal(lines(press(ed(SIZED, 3), tableActions['Insert row above']))[3], '| <!--h:50-->D | E | F |', 'the tall row moved down with its height');
  assert.equal(lines(press(ed(SIZED, 6), tableActions['Delete row']))[2], '| <!--h:50-->D | E | F |');
  assert.ok(!text(press(ed(SIZED, 3), tableActions['Delete row'])).includes('h:'), 'the height goes with its row');
  // A new row above the header becomes the header: the widths stay on the header.
  const above = lines(press(ed(SIZED, 0), tableActions['Insert row above']));
  assert.equal(above[0], '| <!--w:120--> | <!--w:200--> |  |', 'the new header row holds the widths');
  assert.ok(!above.slice(2).some((l) => l.includes('w:')), 'and the old header row no longer does');
  // Deleting the header row: the next row becomes the header and takes the widths.
  const gone = lines(press(ed(SIZED, 0), tableActions['Delete row']));
  assert.equal(gone[0], '| <!--w:120--><!--h:50-->D | <!--w:200-->E | F |', 'its own height goes with it');
}

// 7. Copy inside Forma: the whole table copies with its markers.
{
  const { state } = ed(SIZED);
  assert.equal(textFromSlice(state.doc.slice(0, state.doc.content.size)), SIZED);
}

// 8. Scaling a whole table (the handle in its corner, design 2026-12-14): widths keep their proportions and add up to the
// new total; heights keep theirs.
{
  assert.deepEqual(scaleWidths([100, 200], 450), [150, 300]);
  assert.deepEqual(scaleWidths([100, 200], 300), [100, 200], 'the same total changes nothing');
  assert.equal(scaleWidths([97, 103, 100], 500).reduce((a, b) => a + b, 0), 500, 'the rounding goes somewhere: the total is exact');
  const small = scaleWidths([100, 100, 100], 60);
  assert.ok(small.every((w) => w >= 30), 'no column gets narrower than 30 px: ' + small);
  assert.ok(scaleWidths([2990, 10], 6000).every((w) => w <= 3000), 'a scaled column never passes 3000 px (the marker would not be read)');
  assert.deepEqual(scaleHeights([20, 40], 1.5), [30, 60]);
  assert.ok(scaleHeights([20, 40], 0.01).every((h) => h >= 16), 'no row gets lower than 16 px');
}

// 9. Fit to note width: every column is set, proportionally, so the table is as wide as the note; no change says no.
{
  const e = ed(TABLE, 4);
  const fit = fitTableWidth([100, 200, 300], 900);
  const out = press(e, fit);
  assert.equal(text(out).split('\n')[0], '| <!--w:150-->A | <!--w:300-->B | <!--w:450-->C |');
  assert.equal(fitTableWidth([150, 300, 450], 900)(press(e, fit).state), false, 'already that wide');
  assert.equal(text(press(press(e, fit), undo)), TABLE, 'one undo');
  // It keeps the row heights.
  assert.ok(text(press(ed(SIZED, 4), fitTableWidth([120, 200, 80], 800))).includes('<!--h:50-->D'));
}

// 10. A resize changes the document but not the caret: its transactions say so, so the view is not moved to the caret
// (review 2026-12-14 B1). Ordinary typing does not say so.
{
  const e = ed(TABLE, 1);
  const sizes = sizesOf(e.state.doc.firstChild!);
  const tr = applySizes(e.state.tr, 0, { ...sizes, widths: [100, 100, 100] });
  assert.ok(tr.docChanged, 'the widths changed the document');
  assert.equal(isResize(tr), true, 'applySizes marks its transaction as a resize');
  assert.equal(isResize(e.state.tr.insertText('x', e.state.selection.from)), false, 'typing is not a resize');
  assert.equal(isResize(markResize(e.state.tr)), true);
  // The table menu's commands go through applySizes too: Reset, Fit, a set width.
  for (const cmd of [setColumnWidth(150), setRowHeight(40), resetSizes, fitTableWidth([100, 100, 100], 600)]) {
    let seen: Transaction | null = null;
    cmd(ed(SIZED, 1).state, (t) => { seen = t; });
    assert.ok(seen && isResize(seen), 'a table size command is a resize');
  }
}

// 11. Distribute columns evenly (the phone's long-press menu): every column the same width, the table as wide as it is
// drawn now (the pixel that does not divide goes to one column); no change says no; one undo; the heights stay.
{
  const e = ed(TABLE, 4);
  const even = distributeColumns([100, 200, 300]);
  assert.equal(text(press(e, even)).split('\n')[0], '| <!--w:200-->A | <!--w:200-->B | <!--w:200-->C |');
  const odd = text(press(e, distributeColumns([100, 100, 101]))).split('\n')[0];
  assert.equal(odd, '| <!--w:101-->A | <!--w:100-->B | <!--w:100-->C |', 'within a pixel, the total stays');
  assert.equal(distributeColumns([200, 200, 200])(press(e, even).state), false, 'already even');
  assert.equal(text(press(press(e, even), undo)), TABLE, 'one undo');
  assert.ok(text(press(ed(SIZED, 4), distributeColumns([120, 200, 80]))).includes('<!--h:50-->D'), 'the row heights stay');
  assert.ok(typeof tableActions['Distribute columns evenly'] === 'function', 'it is in the table menu');
  assert.equal(tableActions['Distribute columns evenly'](ed(TABLE, 4).state, undefined), true, 'enabled inside a table (nothing to measure with)');
  assert.equal(tableActions['Distribute columns evenly'](EditorState.create({ doc: docFromText('plain').doc }), undefined), false, 'not outside a table');
}

// 12. Fit to content: every column gets the width it is given (measured by the menu), no change says no, one undo.
{
  const e = ed(TABLE, 4);
  const fit = setColumnWidths([60, 90, 45]);
  assert.equal(text(press(e, fit)).split('\n')[0], '| <!--w:60-->A | <!--w:90-->B | <!--w:45-->C |');
  assert.equal(setColumnWidths([60, 90, 45])(press(e, fit).state), false, 'already those widths');
  assert.equal(text(press(press(e, fit), undo)), TABLE, 'one undo');
  assert.equal(text(press(ed(SIZED, 4), setColumnWidths([60, 90, 45]))).split('\n')[0], '| <!--w:60-->A | <!--w:90-->B | <!--w:45-->C |', 'it replaces the widths there were');
  assert.ok(text(press(ed(SIZED, 4), setColumnWidths([60, 90, 45]))).includes('<!--h:50-->D'), 'the row heights stay');
  assert.ok(typeof tableActions['Fit to content'] === 'function', 'it is in the table menu');
  let seen: Transaction | null = null;
  setColumnWidths([60, 90, 45])(ed(TABLE, 1).state, (t) => { seen = t; });
  assert.ok(seen && isResize(seen), 'a table size command is a resize');
}
