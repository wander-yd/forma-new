// The list of table tools (design table-tools.md): one list the right-click list, the Table list and the top bar all
// read, so a tool added once shows everywhere, each with a picture, in a fixed order, with the deleting ones last.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { EditorState, TextSelection } from 'prosemirror-state';
import { tableEditing } from 'prosemirror-tables';
import { docFromText } from './convert';
import { TABLE_ACTIONS, tableActions } from './table-tools';
import { TABLE_ICONS } from '../tableicons';

const caretIn = (text: string, cell: number): EditorState => {
  const { doc } = docFromText(text);
  const cells: number[] = [];
  doc.descendants((n, pos) => { if (n.type.name === 'table_cell' || n.type.name === 'table_header') cells.push(pos); });
  return EditorState.create({ doc, selection: TextSelection.create(doc, cells[cell] + 1), plugins: [tableEditing()] });
};

const TABLE = '| A | B |\n| --- | --- |\n| C | D |';
const ONE_ROW = '| A | B |\n| --- | --- |';
const ONE_COLUMN = '| A |\n| --- |\n| C |';

// Every tool has words nobody else has and a picture that exists.
assert.equal(new Set(TABLE_ACTIONS.map((a) => a.label)).size, TABLE_ACTIONS.length, 'labels are unique');
for (const a of TABLE_ACTIONS) assert.ok(a.glyph in TABLE_ICONS, `${a.label} has a picture (${a.glyph})`);
assert.deepEqual(Object.keys(tableActions), TABLE_ACTIONS.map((a) => a.label), 'tableActions is the same list by name');

// Groups sit together, in the order insert, sum, sort, size, delete; only the deleting tools are red.
const order = ['insert', 'sum', 'sort', 'size', 'delete'];
const groups = TABLE_ACTIONS.map((a) => a.group);
assert.deepEqual([...groups].sort((a, b) => order.indexOf(a) - order.indexOf(b)), groups, 'groups are in order, not mixed');
assert.deepEqual(TABLE_ACTIONS.filter((a) => a.danger).map((a) => a.group), ['delete', 'delete', 'delete']);
assert.deepEqual(TABLE_ACTIONS.filter((a) => a.group === 'insert').map((a) => a.label), ['Insert row above', 'Insert row below', 'Insert column left', 'Insert column right']);

// What is available where the caret is. Asked with no view, the three tools that measure the drawn table say yes (the
// list greys them out only when a view shows they would change nothing); Reset widths and heights says no for a table
// that has no sizes.
const can = (state: EditorState): string[] => TABLE_ACTIONS.filter((a) => a.command(state, undefined)).map((a) => a.label);
for (const size of ['Fit to note width', 'Distribute columns evenly', 'Fit to content']) assert.ok(can(caretIn(TABLE, 0)).includes(size), `${size} is offered with no view`);
assert.ok(!can(caretIn(TABLE, 0)).includes('Reset widths and heights'), 'a table with no sizes has nothing to reset');
assert.ok(can(caretIn(TABLE, 0)).includes('Delete table'));
assert.ok(can(caretIn(TABLE, 0)).includes('Delete row'));
assert.ok(can(caretIn(TABLE, 0)).includes('Delete column'));
// The last row and the last column cannot be deleted, the whole table can.
assert.ok(!can(caretIn(ONE_ROW, 0)).includes('Delete row'));
assert.ok(can(caretIn(ONE_ROW, 0)).includes('Delete column'));
assert.ok(!can(caretIn(ONE_COLUMN, 0)).includes('Delete column'));
assert.ok(can(caretIn(ONE_COLUMN, 0)).includes('Delete row'));
// A caret outside a table has none of them.
const out = EditorState.create({ doc: docFromText('just words').doc, plugins: [tableEditing()] });
assert.deepEqual(can(out), []);

console.log('table actions ok');
