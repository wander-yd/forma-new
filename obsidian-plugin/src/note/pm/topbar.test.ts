// The fixed bar at the top of the Forma space (design top-toolbar.md, T1) without a browser: what its Style box does to
// a line, which buttons light up where the caret is, and which buttons it has. Run with `npm test`.

import assert from 'node:assert/strict';
import { EditorState, TextSelection } from 'prosemirror-state';
import { history } from 'prosemirror-history';
import { docFromText, textOf } from './convert';
import { run } from './commands';
import { MARK_BUTTONS } from './format';
import { inCell } from './table-tools';
import { CellSelection, tableEditing } from 'prosemirror-tables';
import { SELECTION_BUTTONS, STYLES, TOP_BUTTONS, topButton, setHeading, styleLabel, tableAt, topFormatAt, toggleStrike } from './topbar';

interface Ed { state: EditorState; md: ReturnType<typeof docFromText>['md'] }

/** An editor on [text] with the caret at the first ‸ (or a selection between two ‸). */
function ed(text: string): Ed {
  const clean = text.replace(/‸/g, '');
  const { doc, md } = docFromText(clean);
  const found: number[] = [];
  docFromText(text).doc.descendants((n, pos) => {
    if (n.isText) for (let i = n.text!.indexOf('‸'); i >= 0; i = n.text!.indexOf('‸', i + 1)) found.push(pos + i - found.length);
  });
  const a = found[0] ?? doc.content.size - 1;
  const state = EditorState.create({ doc, selection: TextSelection.create(doc, a, found[1] ?? a), plugins: [history()] });
  return { state, md };
}
const text = (e: Ed): string => textOf(e.state.doc, e.md);
const press = (e: Ed, cmd: Parameters<typeof run>[1]): Ed => ({ ...e, state: run(e.state, cmd) });

// 1. The Style box: Normal, Heading 1-3. It sets the style, it does not toggle (picking Heading 1 twice leaves Heading 1).
{
  assert.deepEqual(STYLES.map((s) => s.label), ['Normal', 'Heading 1', 'Heading 2', 'Heading 3']);
  let e = press(ed('plain ‸line'), setHeading(1));
  assert.equal(text(e), '# plain line', 'a plain line becomes heading 1');
  e = press(e, setHeading(1));
  assert.equal(text(e), '# plain line', 'heading 1 again: still heading 1 (the box sets, a key toggles)');
  e = press(e, setHeading(3));
  assert.equal(text(e), '### plain line', 'heading 1 to heading 3');
  e = press(e, setHeading(0));
  assert.equal(text(e), 'plain line', 'Normal turns a heading back into body text');
  e = press(e, setHeading(0));
  assert.equal(text(e), 'plain line', 'Normal on body text: nothing happens');
  e = press(ed('- ‸item'), setHeading(0));
  assert.equal(text(e), '- item', 'Normal leaves a list line alone');
  e = press(ed('‸one\ntwo‸\nthree'), setHeading(2));
  assert.equal(text(e), '## one\n## two\nthree', 'every selected line takes the style');
  assert.equal(press(ed('x‸'), setHeading(1)).state.doc.textContent, 'x', 'the words stay');
}

// 2. Which style the box shows where the caret is.
{
  assert.equal(styleLabel(topFormatAt(ed('plain‸').state).heading), 'Normal');
  assert.equal(styleLabel(topFormatAt(ed('## two‸').state).heading), 'Heading 2');
  assert.equal(styleLabel(topFormatAt(ed('###### six‸').state).heading), 'Heading 6', 'a deeper heading typed on the desktop is named too');
}

// 3. Lit buttons: B I U S 🖍 follow the caret or the selection, and so do the line's list and heading.
{
  let f = topFormatAt(ed('**bo‸ld**').state);
  assert.equal(f.bold, true);
  assert.equal(f.italic, false);
  f = topFormatAt(ed('‸<u>u</u> ~~s~~ ==h==‸').state);
  assert.deepEqual([f.underline, f.strike, f.highlight], [true, true, true], 'any of the selected words has it');
  f = topFormatAt(ed('- ‸bullet').state);
  assert.equal(f.list, 'bullet');
  f = topFormatAt(ed('| a | b |\n| - | - |\n| ‸c | d |').state);
  assert.equal(f.table, true, 'the caret in a table cell');
  const e = press(ed('‸word‸'), toggleStrike);
  assert.equal(text(e), '~~word~~', 'S strikes the words through');
  assert.equal(text(press(e, toggleStrike)), 'word', 'and a second click takes it off');
}

// 4. The buttons: each has a name that is also its tip, the formats have a command, the others open something.
{
  const ids = TOP_BUTTONS.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length, 'every button once');
  for (const id of ['bold', 'italic', 'underline', 'strike', 'highlight', 'clear', 'bullet', 'num', 'todo', 'outdent', 'indent', 'link', 'table', 'picture', 'file']) assert.ok(ids.includes(id), id);
  for (const b of TOP_BUTTONS) assert.ok(b.label.length > 0, `${b.id} has a name`);
  const bold = TOP_BUTTONS.find((b) => b.id === 'bold')!;
  assert.match(bold.label, /Ctrl\+B/, 'the tip says the key');
  assert.equal(TOP_BUTTONS.find((b) => b.id === 'strike')!.label.includes('Ctrl'), false, 'strike has no key (first version)');
}

// 5. One list of the four marks (B I U S) builds the buttons of every bar, so one bar cannot lack what another has
// (the small bar beside selected words had no S while the top bar had).
{
  assert.deepEqual(MARK_BUTTONS.map((b) => b.id), ['bold', 'italic', 'underline', 'strike'], 'B, I, U, S in that order');
  const marked = TOP_BUTTONS.filter((b) => b.group === 'mark');
  assert.deepEqual(marked.map((b) => b.id), MARK_BUTTONS.map((b) => b.id), 'the top bar shows exactly those');
  for (const m of MARK_BUTTONS) {
    const top = marked.find((b) => b.id === m.id)!;
    assert.equal(top.run, m.run, `${m.id}: the top bar runs the same command`);
    assert.ok(top.label.startsWith(m.name), `${m.id}: the top bar's tip starts with the shared name`);
    assert.ok(m.text.length > 0 && m.icon.length > 0, `${m.id} has a face for each bar`);
    assert.equal(text(press(ed('‸word‸'), m.run)) !== 'word', true, `${m.id} changes the words`);
  }
  assert.equal(text(press(ed('‸word‸'), toggleStrike)), text(press(ed('‸word‸'), MARK_BUTTONS.find((b) => b.id === 'strike')!.run)), 'toggleStrike is the list\'s S');
}

// 6. The table tools group (design table-tools.md, T2): it shows where the caret is in a table cell or several cells are
// selected, and not otherwise; the row and column tools are on where the table lists have them on.
{
  const TABLE = '| A | B |\n| --- | --- |\n| C | D |';
  const { doc } = docFromText(TABLE);
  const cells: number[] = [];
  doc.descendants((n, pos) => { if (n.type.name === 'table_cell' || n.type.name === 'table_header') cells.push(pos); });
  const plugins = [tableEditing()];
  const inCellState = EditorState.create({ doc, selection: TextSelection.create(doc, cells[3] + 1), plugins });
  assert.deepEqual(tableAt(inCellState), { show: true, edit: true }, 'the caret in a cell');
  const several = EditorState.create({ doc, selection: CellSelection.create(doc, cells[0], cells[3]), plugins });
  assert.equal(tableAt(several).show, true, 'several cells selected: the group shows');
  assert.equal(tableAt(several).edit, inCell(several), 'and the row tools are on as in the lists');
  const outside = EditorState.create({ doc: docFromText('words only').doc, plugins });
  assert.deepEqual(tableAt(outside), { show: false, edit: false }, 'a line of words');
  // A table has its own button on the bar: lit in a table (it opens the whole list there).
  assert.equal(topFormatAt(inCellState).table, true);
  assert.equal(topFormatAt(outside).table, false);
}

console.log('ok - top bar');

// The small bar beside selected words takes its buttons from the top bar's list: each has an icon, a tip and (but the colours arrow) a command, so the two bars draw the same icons.
{
  const own = SELECTION_BUTTONS.filter((id) => id !== 'colours');
  for (const id of own) {
    const b = topButton(id);
    assert.ok(b.icon && b.label, `${id} has an icon and a tip in the top bar`);
    assert.ok(b.run, `${id} has a command`);
  }
  assert.deepEqual(SELECTION_BUTTONS.slice(0, 4), MARK_BUTTONS.map((m) => m.id), 'it starts with B I U S, as the top bar does');
  const order = own.map((id) => TOP_BUTTONS.findIndex((b) => b.id === id));
  assert.deepEqual(order, [...order].sort((x, y) => x - y), 'in the top bar\'s order');
}
