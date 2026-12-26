// The note editor without a browser (src/note/pm/): note text in and out, keys, typing shortcuts, links, paste.
// Run with `npm test` (imported by xmind.test.ts).

import assert from 'node:assert/strict';
import { AllSelection, EditorState, NodeSelection, TextSelection, Plugin } from 'prosemirror-state';
import { Fragment, Slice } from 'prosemirror-model';
import { history } from 'prosemirror-history';
import { tableEditing } from 'prosemirror-tables';
import { GapCursor } from 'prosemirror-gapcursor';
import { NOTE_SAMPLES, RICH_SAMPLES } from '../../note.samples';
import { keyOf, numberItems, readMarkdown, writeMarkdown } from '../markdown';
import { todoMarked } from '../html';
import { toggleTodo } from './format';
import { blocksOf, docFromText, sliceFromText, textFromSlice, textOf, titleDocFromText, titleSliceFromText, titleSliceOf, titleTextOf } from './convert';
import { enter, backspace, indent, isAddress, keys, linkTarget, outdent, run, setLink, titleKeys, titleLinkSelection, toggleHeading, toggleList, typingRules, wikiPlain } from './commands';
import { MIN_PICTURE, caretAfter, pastAttachment, resetPictureSize, resizedPicture, selectedFile, writeSource } from './pictures';
import { insertTable, tableActions } from './table-tools';
import { nodes, schema } from './schema';

const ALL = [...NOTE_SAMPLES, ...RICH_SAMPLES];

// 1. Every sample note goes into the editor and comes back byte for byte, and means the same in between.
for (const s of ALL) {
  const { doc, md } = docFromText(s.text);
  assert.equal(keyOf(blocksOf(doc)), md.key, `editor reads what the canvas shows: ${s.name}`);
  assert.equal(textOf(doc, md), s.text, `unchanged in the editor, unchanged text: ${s.name}`);
  // Without the text it came from, every block is rebuilt; it still reads back the same.
  assert.deepEqual(keyOf(readMarkdown(textOf(doc)).blocks), keyOf(readMarkdown(writeMarkdown(md, { fresh: true })).blocks), `rebuilt: ${s.name}`);
}

// ------------------------------------------------------------------ a small harness

interface Ed { state: EditorState; md: ReturnType<typeof docFromText>['md'] }

/** An editor on [text] with the caret at the first ‸ (or a selection between two ‸), as in the tests below. */
function ed(text: string): Ed {
  const clean = text.replace(/‸/g, '');
  const { doc, md } = docFromText(clean);
  // Where the marks are: read with them (same blocks), then count each mark out.
  const found: number[] = [];
  docFromText(text).doc.descendants((n, pos) => {
    if (n.isText) for (let i = n.text!.indexOf('‸'); i >= 0; i = n.text!.indexOf('‸', i + 1)) found.push(pos + i - found.length);
  });
  const a = found[0] ?? doc.content.size - 1;
  const state = EditorState.create({ doc, selection: found.length ? TextSelection.create(doc, a, found[1] ?? a) : TextSelection.atEnd(doc), plugins: [history(), tableEditing(), typingRules(), wikiPlain()] });
  return { state, md };
}

const text = (e: Ed | EditorState): string => ('md' in e ? textOf(e.state.doc, e.md) : textOf(e.doc));
const press = (e: Ed, cmd: Parameters<typeof run>[1]): Ed => ({ ...e, state: run(e.state, cmd) });

/** Types [s] one character at a time, through the typing shortcuts, as a keyboard would. */
function type(e: Ed, s: string): Ed {
  let state = e.state;
  const rules = state.plugins.find((p) => (p as Plugin & { spec: { isInputRules?: boolean } }).spec.isInputRules)!;
  for (const ch of s) {
    const { from, to } = state.selection;
    let handled = false;
    const view = {
      state, composing: false,
      dispatch: (tr: Parameters<EditorState['apply']>[0]) => { state = state.apply(tr); handled = true; },
    };
    (rules.props.handleTextInput as (v: unknown, f: number, t: number, x: string, d: () => unknown) => boolean)(view, from, to, ch, () => state.tr.insertText(ch, from, to));
    if (!handled) state = state.apply(state.tr.insertText(ch, from, to));
  }
  return { ...e, state };
}

// In a table cell that starts a formula the "*" stay signs; "==word==" at a cell's start is still a highlight.
{
  const inFirstCell = (typed: string): string => {
    const { doc, md } = docFromText('| |\n| --- |\n| |');
    let at = 0;
    doc.descendants((n, pos) => { if (n.type === nodes.table_cell) at = pos + 1; });
    const e = { state: EditorState.create({ doc, selection: TextSelection.create(doc, at), plugins: [typingRules()] }), md };
    return type(e, typed).state.doc.textContent;
  };
  assert.equal(inFirstCell('=12*3*5'), '=12*3*5');
  assert.equal(inFirstCell('==word=='), 'word');
}

// A table written in a Node's title (opened in the editor from the map) changes only what was typed: the words around
// it, the line breaks in cells and the alignment come back as they were; the table that was edited is written in the
// usual form (`| --- |` separator row).
{
  const plain = ed('| Item | Next |\n|---|---|\n| A<br>B | ‸X |');
  assert.equal(text(plain), '| Item | Next |\n|---|---|\n| A<br>B | X |', 'opened and closed, the title is the same');
  assert.equal(text(type(plain, 'y')), '| Item | Next |\n| --- | --- |\n| A<br>B | yX |', 'a letter typed in a cell, the rest stays');
  const around = ed('Intro\n\n| a | b |\n|:---|---:|\n| 1 | ‸2 |\n\nAfter');
  assert.equal(text(around), 'Intro\n\n| a | b |\n|:---|---:|\n| 1 | 2 |\n\nAfter', 'with words around it, the same');
  assert.equal(text(type(around, 'y')), 'Intro\n\n| a | b |\n| :--- | ---: |\n| 1 | y2 |\n\nAfter', 'words and alignment stay');
}

// The table tool operates at a caret, never inside another table or across a selection.
{
  const e = ed('Left‸Right');
  const inserted = press(e, insertTable);
  assert.equal(inserted.state.selection.$from.parent.type, schema.nodes.table_header);
  assert.equal(text(type(inserted, 'H')), 'Left\n| H |  |  |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |\nRight');
  assert.equal(text(press(inserted, keys['Mod-z'])), 'LeftRight');
  assert.equal(insertTable(inserted.state), false);
  assert.equal(insertTable(ed('keep ‸these‸ words').state), false);
  const single = ed('| ‸H |\n|---|');
  assert.equal(tableActions['Delete column'](single.state), false);
  assert.equal(tableActions['Delete row'](single.state), false);
  const cleared = press(single, tableActions['Delete table']);
  assert.equal(text(cleared), '');
  assert.equal(text(type(cleared, 'next')), 'next', 'deleting the only table leaves a usable note');
  const aligned = ed('| A | B |\n|:---|---:|\n| **C** | ‸D |');
  const left = press(aligned, tableActions['Insert column left']);
  assert.equal(text(left), '| A |  | B |\n| :--- | --- | ---: |\n| **C** |  | D |');
  assert.equal(text(press(left, keys['Mod-z'])), text(aligned));
  const top = press(ed('| ‸A | B |\n|:---|---:|\n| **C** | D |'), tableActions['Delete row']);
  assert.equal(text(top), '| **C** | D |\n| :--- | ---: |', 'promote row with its marks and alignment');
}

// ------------------------------------------------------------------ Enter

{
  // Enter in a numbered list: the next number, the caret after it; Enter on the empty one ends the list.
  let e = ed('Shopping\n1. Milk‸');
  e = press(e, enter);
  e = type(e, 'Eggs');
  assert.equal(text(e), 'Shopping\n1. Milk\n2. Eggs', 'Enter in a numbered list numbers on');
  e = press(e, enter);
  e = press(e, enter);
  e = type(e, 'Done');
  assert.equal(text(e), 'Shopping\n1. Milk\n2. Eggs\nDone', 'Enter on an empty item ends the list');
}
{
  // The list keeps its own marker ("a)") and indent (a tab) for the new item.
  let e = ed('Plan\n\ta) one‸');
  e = press(e, enter);
  e = type(e, 'two');
  assert.equal(text(e), 'Plan\n\ta) one\n\tb) two', 'a new item looks like the one above');
}
{
  // An empty nested item steps out one level first.
  let e = ed('- top\n\t- inner‸');
  e = press(e, enter);
  e = press(e, enter);
  e = type(e, 'next');
  assert.equal(text(e), '- top\n\t- inner\n- next', 'Enter on an empty nested item goes one level out');
}
{
  // A to-do goes on as an unticked to-do.
  let e = ed('- [x] paid‸');
  e = press(e, enter);
  e = type(e, 'post');
  assert.equal(text(e), '- [x] paid\n- [ ] post', 'Enter after a to-do makes a new open to-do');
}
{
  // A WIP to-do "[/]" (EM1) goes on as an open one too, and "[/] " typed makes one.
  let e = ed('- [/] paying‸');
  e = press(e, enter);
  e = type(e, 'post');
  assert.equal(text(e), '- [/] paying\n- [ ] post', 'Enter after a WIP to-do makes a new open to-do');
  e = ed('‸');
  e = type(e, '[/] call');
  assert.equal(text(e), '- [/] call', 'typing "[/] " makes a WIP to-do');
}
{
  // Enter in the middle of a line splits it; after a heading, a plain line.
  let e = ed('# Trip‸');
  e = press(e, enter);
  e = type(e, 'Day one');
  assert.equal(text(e), '# Trip\nDay one', 'Enter after a heading gives a plain line');
  let f = ed('hello ‸world');
  f = press(f, enter);
  assert.equal(text(f), 'hello \nworld', 'Enter splits a line');
}

// ------------------------------------------------------------------ Tab

{
  let e = ed('- one\n- two‸');
  e = press(e, indent);
  assert.equal(text(e), '- one\n\t- two', 'Tab moves an item one level in');
  e = press(e, indent);
  assert.equal(text(e), '- one\n\t- two', 'not deeper than one below the line above');
  e = press(e, outdent);
  assert.equal(text(e), '- one\n- two', 'Shift+Tab moves it back');
  e = press(e, outdent);
  assert.equal(text(e), '- one\n- two', 'not past the margin');
}
{
  // Numbering per level: an indented item starts again at a.
  let e = ed('1. one\n2. two‸');
  e = press(e, indent);
  const t = text(e);
  assert.equal(readMarkdown(t).blocks[1].type, 'item');
  assert.equal((readMarkdown(t).blocks[1] as { depth: number }).depth, 1, 'the indented item is one level down');
}
{
  // In a table, Tab goes to the next cell, and past the last one makes a row.
  let e = ed('| a | b |\n| --- | --- |\n| 1 | 2 |');
  const cellPos = (s: EditorState, n: number): number => { let k = -1, at = -1; s.doc.descendants((node, pos) => { if (node.type.name.startsWith('table_') && node.type.name !== 'table_row' && ++k === n) at = pos + 1; return at < 0; }); return at; };
  e = { ...e, state: e.state.apply(e.state.tr.setSelection(TextSelection.create(e.state.doc, cellPos(e.state, 3) + 1))) };
  e = press(e, indent);
  e = type(e, 'x');
  assert.equal(text(e), '| a | b |\n| --- | --- |\n| 1 | 2 |\n| x |  |', 'Tab past the last cell adds a row');
  e = press(e, outdent);
  e = type(e, '!');
  assert.equal(text(e), '| a | b |\n| --- | --- |\n| 1 | ! |\n| x |  |', 'Shift+Tab goes back a cell and selects what is in it (Word)');
}

{
  const grid = (s: string) => '| a | b |\n|---|---|\n| 1 | ' + s + ' |';
  let e = type(ed(grid('‸')), '- one');
  assert.equal(e.state.selection.$from.parent.textContent, '• one');
  e = press(e, indent);
  assert.equal(e.state.selection.$from.parent.textContent, '\t• one', 'indent last cell instead of appending a row');
  const saved = text(e);
  assert.equal(docFromText(saved).doc.lastChild!.lastChild!.lastChild!.textContent, '\t• one');
  e = press(e, outdent);
  assert.equal(e.state.selection.$from.parent.textContent, '• one');
  e = press(e, outdent);
  assert.equal(e.state.selection.$from.parent.textContent, '• one', 'no navigation at the margin');
  e = type(press(e, enter), '- two');
  assert.ok(text(press(e, indent)).includes('• one<br>\t• two'), 'only the current line is indented');
  assert.ok(text(press(ed(grid('1. x‸')), indent)).includes('\t1. x'));
  assert.ok(text(type(ed(grid('x‸')), '- y')).includes('x- y'), 'no bullet mid-line');
}

// ------------------------------------------------------------------ Backspace

{
  let e = ed('- ‸one');
  e = press(e, backspace);
  assert.equal(text(e), 'one', 'Backspace at an item\'s start takes the bullet away');
  let f = ed('# ‸Title');
  f = press(f, backspace);
  assert.equal(text(f), 'Title', 'Backspace at a heading\'s start makes it a plain line');
}

// ------------------------------------------------------------------ typing shortcuts

{
  let e = ed('‸');
  e = type(e, '1. Milk');
  e = press(e, enter);
  e = type(e, 'Eggs');
  assert.equal(text(e), '1. Milk\n2. Eggs', 'typing "1. " starts a numbered list');
  e = ed('‸');
  e = type(e, '3. three');
  e = press(e, enter);
  e = type(e, 'four');
  assert.equal(text(e), '3. three\n4. four', 'a list typed from 3 counts on from 3');
  e = ed('‸');
  e = type(e, 'a. one');
  e = press(e, enter);
  e = type(e, 'two');
  assert.equal(text(e), 'a. one\nb. two', 'typing "a. " starts a lettered list');
  e = ed('‸');
  e = type(e, '- one');
  assert.equal(text(e), '- one', 'typing "- " starts a bullet list');
  e = ed('‸');
  e = type(e, '* one');
  assert.equal(e.state.doc.child(0).type.name, 'item', 'typing "* " starts a bullet list');
  e = ed('‸');
  e = type(e, '## Plan');
  assert.equal(text(e), '## Plan', 'typing "## " makes a heading');
  e = ed('‸');
  e = type(e, '[] call');
  assert.equal(text(e), '- [ ] call', 'typing "[] " makes a to-do');
  e = ed('‸');
  e = type(e, '- [ ] call');
  assert.equal(text(e), '• [ ] call', 'typing "- [ ] " makes a to-do with a bullet');
}
{
  // To-do with a bullet / with numbers (OneNote): the dot or number stays in front of the box.
  const dotOf = (e: Ed): boolean => todoMarked(blocksOf(e.state.doc), 0, numberItems(blocksOf(e.state.doc)));
  let e = ed('‸');
  e = type(e, '[] call');
  assert.equal(dotOf(e), false, 'a plain "[] " to-do shows its box alone');
  e = ed('‸');
  e = type(e, '- [] call');
  assert.equal(text(e), '• [ ] call', 'typing "- [] " makes a to-do with a bullet');
  assert.equal(dotOf(e), true, 'the bullet shows in front of the box');
  e = ed('‸');
  e = type(e, '- [ ] call');
  assert.equal(dotOf(e), true, 'typing "- [ ] " also keeps the bullet');
  e = ed('‸');
  e = type(e, '1. [] call');
  assert.equal(text(e), '1. [ ] call', 'typing "1. [] " makes a numbered to-do');
  assert.equal(dotOf(e), true, 'the number shows in front of the box');
  e = ed('‸');
  e = type(e, '- [] a');
  e = press(e, enter);
  e = type(e, 'b');
  assert.equal(text(e), '• [ ] a\n• [ ] b', 'Enter after a bullet to-do makes another with its bullet');
  const back = textOf(docFromText('• [ ] call').doc);
  assert.equal(back, '• [ ] call', 'a bullet to-do reads back as it was written');
  assert.equal(todoMarked(blocksOf(docFromText('• [ ] call').doc), 0, [null]), true, 'a bullet to-do read from a file shows its bullet');
  assert.equal(todoMarked(blocksOf(docFromText('- [ ] call').doc), 0, [null]), false, 'an old "- [ ]" to-do keeps its box alone');
}
{
  // Ctrl+1: the to-do box on the line.
  assert.equal(keys['Mod-1'], toggleTodo, 'Ctrl+1 is the to-do key');
  let e = ed('call‸');
  e = press(e, toggleTodo);
  assert.equal(text(e), '- [ ] call', 'Ctrl+1 makes a plain line a to-do');
  e = press(e, toggleTodo);
  assert.equal(text(e), 'call', 'Ctrl+1 again takes the box off');
  e = ed('- call‸');
  e = press(e, toggleTodo);
  assert.equal(text(e), '- [ ] call', 'Ctrl+1 on a bullet gives it a box, as the ☐ button does');
  e = ed('1. call‸');
  e = press(e, toggleTodo);
  assert.equal(text(e), '1. [ ] call', 'Ctrl+1 on a numbered line keeps its number');
}
{
  let e = ed('‸');
  e = type(e, 'a **big** day');
  assert.equal(text(e), 'a **big** day', 'typing **big** makes it bold');
  assert.equal(e.state.doc.textContent, 'a big day', 'the symbols are gone');
  e = ed('‸');
  e = type(e, 'an *odd* ==bright== ~~old~~ `x` one');
  assert.equal(text(e), 'an *odd* ==bright== ~~old~~ `x` one', 'italic, highlight, strike and code by typing');
  assert.equal(e.state.doc.textContent, 'an odd bright old x one');
  e = ed('‸');
  e = type(e, '5 * 3 * 2');
  assert.equal(e.state.doc.textContent, '5 * 3 * 2', 'stars with spaces inside stay text');
  e = ed('‸');
  e = type(e, '**big**');
  e = press(e, backspace);
  assert.equal(e.state.doc.textContent, '**big**', 'Backspace right after undoes the formatting');
}

// ------------------------------------------------------------------ keys

{
  let e = ed('one ‸two‸ three');
  e = press(e, keys['Mod-b']);
  assert.equal(text(e), 'one **two** three', 'Ctrl+B');
  e = press(e, keys['Mod-i']);
  e = press(e, keys['Mod-u']);
  e = press(e, keys['Mod-Alt-h']);
  assert.equal(e.state.doc.textContent, 'one two three');
  assert.match(text(e), /<u>/, 'Ctrl+U underlines');
  assert.match(text(e), /==/, 'Ctrl+Alt+H highlights');
  e = press(e, keys['Mod-z']);
  assert.doesNotMatch(text(e), /==/, 'Ctrl+Z undoes one step at a time');
}
{
  let e = ed('‸milk\neggs‸');
  e = press(e, toggleList('num'));
  assert.equal(text(e), '1. milk\n2. eggs', 'Ctrl+/ numbers the lines');
  e = press(e, toggleList('num'));
  assert.equal(text(e), 'milk\neggs', 'again: plain lines');
  e = press(e, toggleList('bullet'));
  assert.equal(text(e), '- milk\n- eggs', 'Ctrl+. bullets them');
  e = press(e, toggleHeading(2));
  assert.equal(text(e), '## milk\n## eggs', 'Ctrl+Alt+2 makes headings');
}

// Lines inside one block (Shift+Enter, a pasted line break) are lines too: a bullet or a number goes on each one.
{
  /** An editor on blocks given as lines of text, "\n" inside a block being a soft line break; ‸ marks the selection. */
  const soft = (...blocks: string[]): Ed => {
    const marked: number[] = [];
    let pos = 0;
    const kids = blocks.map((b) => {
      const inl: import('prosemirror-model').Node[] = [];
      let off = pos + 1;
      b.split('\n').forEach((line, i) => {
        if (i > 0) { inl.push(nodes.hard_break.create()); off += 1; }
        let clean = '';
        for (const ch of line) { if (ch === '‸') marked.push(off + clean.length); else clean += ch; }
        if (clean) inl.push(schema.text(clean));
        off += clean.length;
      });
      const para = nodes.paragraph.create({ depth: 0, src: null }, inl);
      pos += para.nodeSize;
      return para;
    });
    const doc = nodes.doc.create(null, kids);
    const sel = TextSelection.create(doc, marked[0] ?? 1, marked[1] ?? marked[0] ?? 1);
    return { state: EditorState.create({ doc, selection: sel, plugins: [history()] }), md: docFromText('').md };
  };
  const out = (e: Ed): string => textOf(e.state.doc);

  // The owner's case: a paragraph of three lines (soft breaks), all selected.
  let e = soft('‸milk\neggs\nbread‸');
  e = press(e, toggleList('bullet'));
  assert.equal(out(e), '- milk\n- eggs\n- bread', 'Ctrl+. puts a bullet on every line of one block');
  e = press(e, toggleList('bullet'));
  assert.equal(out(e), 'milk\neggs\nbread', 'again: plain lines');
  assert.equal(e.state.doc.childCount, 3, 'each line is its own block now (as it is after saving)');
  e = press(e, toggleList('num'));
  assert.equal(out(e), '1. milk\n2. eggs\n3. bread', 'Ctrl+/ numbers every line');
  e = press(e, toggleList('num'));
  assert.equal(out(e), 'milk\neggs\nbread', 'again: plain lines');
  // One undo brings the soft breaks back.
  let u = soft('‸milk\neggs‸');
  u = press(u, toggleList('bullet'));
  u = press(u, keys['Mod-z']);
  assert.equal(u.state.doc.childCount, 1, 'one undo: back to one block with soft breaks');

  // A block read from a file carries its source text: no piece of a split block may keep it.
  let r = soft('milk\neg‸gs\nbread');
  r = { ...r, state: r.state.apply(r.state.tr.setNodeMarkup(0, undefined, { depth: 0, src: { text: 'milk\neggs\nbread' } as never })) };
  r = press(r, toggleList('bullet'));
  r.state.doc.forEach((n) => assert.equal(n.attrs.src, null, 'no piece of a split block keeps the old source text'));

  // Part of the lines: only the lines the selection touches.
  let p = soft('mi‸lk\neg‸gs\nbread');
  p = press(p, toggleList('bullet'));
  assert.equal(out(p), '- milk\n- eggs\nbread', 'only the touched lines become bullets');

  // A caret: its own line.
  let c = soft('milk\neg‸gs\nbread');
  c = press(c, toggleList('bullet'));
  assert.equal(out(c), 'milk\n- eggs\nbread', 'a caret bullets the line it is on');

  // Several blocks, some with soft breaks.
  let m = soft('‸one', 'two\nthree', 'four‸');
  m = press(m, toggleList('num'));
  assert.equal(out(m), '1. one\n2. two\n3. three\n4. four', 'blocks and soft lines number on together');

  // The selection ends at the very start of the next line: that line is not taken.
  let s = soft('‸milk\n‸eggs');
  s = press(s, toggleList('bullet'));
  assert.equal(out(s), '- milk\neggs', 'the line the selection only touches is left alone');

  // Headings follow the same way.
  let h = soft('‸a\nb‸');
  h = press(h, toggleHeading(2));
  assert.equal(out(h), '## a\n## b', 'Ctrl+Alt+2 on every soft line');
}
{
  // Ctrl+. inside a table cell: each selected line of the cell gets a bullet, and again takes them off.
  const grid = (s: string) => '| a | b |\n| --- | --- |\n| 1 | ' + s + ' |';
  let e = ed(grid('‸milk<br>eggs<br>tea‸'));
  e = press(e, keys['Mod-.']);
  assert.equal(text(e), grid('• milk<br>• eggs<br>• tea'), 'Ctrl+. bullets every selected line of a cell');
  e = press(e, keys['Mod-.']);
  assert.equal(text(e), grid('milk<br>eggs<br>tea'), 'again: plain lines');
  e = ed(grid('milk<br>e‸gg‸s<br>tea'));
  e = press(e, keys['Mod-.']);
  assert.equal(text(e), grid('milk<br>• eggs<br>tea'), 'only the touched line');
  e = ed(grid('• milk<br>‸eggs‸'));
  e = press(e, keys['Mod-.']);
  assert.equal(text(e), grid('• milk<br>• eggs'), 'a line that is already bulleted stays, the rest get one');
  e = press(ed(grid('• one‸')), indent);
  e = press(press(e, keys['Mod-.']), keys['Mod-.']);
  assert.equal(e.state.selection.$from.parent.textContent, '\t• one', 'off and on again keeps the indent');
  e = ed(grid('‸• a<br><br>• b‸'));
  e = press(e, keys['Mod-.']);
  assert.equal(text(e), grid('a<br><br>b'), 'blank lines between stay blank, so it can toggle off');
  e = ed(grid('1. x<br>- y<br>‸z‸'));
  e = press(ed(grid('‸1. x<br>- y<br>z‸')), keys['Mod-.']);
  assert.equal(text(e), grid('• x<br>• y<br>• z'), 'another marker becomes the bullet, never two');
  e = ed(grid('milk‸<br>eg‸gs'));
  e = press(e, keys['Mod-.']);
  assert.equal(text(e), grid('milk<br>• eggs'), 'a line with none of its characters selected is left alone');
  e = press(ed(grid('‸**bold** x‸')), keys['Mod-.']);
  assert.equal(text(e), grid('• **bold** x'), 'bold text keeps its bold');
  const across = ed('| a | b |\n| --- | --- |\n| 1 | ‸2 |\n| 3 | 4‸ |');
  assert.equal(keys['Mod-.'](across.state), false, 'across cells it does nothing');
  e = press(ed(grid('‸one‸')), keys['Mod-/']);
  assert.equal(text(e), grid('one'), 'Ctrl+/ in a cell is unchanged');
  e = ed(grid('‸'));
  e = press(e, keys['Mod-.']);
  assert.equal(e.state.selection.$from.parent.textContent, '• ', 'an empty cell gets a bullet, as typing "- " does');
}
{
  // An unedited note gives back its own text, even with odd spacing and markers.
  const t = 'Title\n•  one\n\ta)  two\n\n| x | y |\n|:-|-:|\n| 1 | 2 |';
  const e = ed(t + '‸');
  assert.equal(text(e), t, 'nothing typed, nothing rewritten');
  const f = press(press(ed('Title\n•  one‸'), enter), (s, d) => { if (d) d(s.tr.insertText('two')); return true; });
  assert.equal(text(f), 'Title\n•  one\n•  two', 'a new item copies the list\'s marker as typed');
}

// ------------------------------------------------------------------ links and paste

{
  let e = ed('see ‸docs‸ here');
  const t = linkTarget(e.state);
  e = press(e, setLink(t.from, t.to, 'https://example.com'));
  assert.equal(text(e), 'see [docs](https://example.com) here', 'a link on the selected words');
  e = { ...e, state: e.state.apply(e.state.tr.setSelection(TextSelection.create(e.state.doc, 7))) };
  const again = linkTarget(e.state);
  assert.deepEqual([again.text, again.href], ['docs', 'https://example.com'], 'Ctrl+K in a link edits that link');
  e = press(e, setLink(again.from, again.to, ''));
  assert.equal(text(e), 'see docs here', 'an empty address takes the link off');
  let f = ed('go‸');
  const at = linkTarget(f.state);
  f = press(f, setLink(at.from, at.to, 'https://a.b'));
  assert.equal(text(f), 'go[https://a.b](https://a.b)', 'with nothing selected, the address goes in as a link');
  assert.ok(isAddress('https://x.y/z?q=1') && !isAddress('see https://x.y') && isAddress('obsidian://open?vault=a'));
}
{
  // Pasted text is read as Markdown: one line goes into the line, more lines are lines.
  let e = ed('Note‸');
  e = { ...e, state: e.state.apply(e.state.tr.replaceSelection(sliceFromText(' with **bold**', false))) };
  assert.equal(text(e), 'Note with **bold**', 'one pasted line keeps its formatting');
  e = { ...e, state: e.state.apply(e.state.tr.replaceSelection(sliceFromText('\n| a | b |\n|---|---|\n| 1 | 2 |\n', false))) };
  assert.equal(readMarkdown(text(e)).blocks.some((b) => b.type === 'table'), true, 'a pasted pipe table is a table');
  // What the editor copies is Markdown, and reads back the same.
  const { doc } = docFromText('# T\n- **a**\n- b');
  const copied = textFromSlice(doc.slice(0, doc.content.size));
  assert.equal(copied, '# T\n- **a**\n- b', 'copying out writes Markdown');
  const inline = textFromSlice(doc.slice(doc.child(0).nodeSize + 1, doc.child(0).nodeSize + 2));
  assert.equal(inline, '**a**', 'a few words copy as Markdown too');
}

// ------------------------------------------------------------------ from the code review

{
  // Copying a few words copies the words, not the line or the table around them (a real copy keeps the parents).
  const copy = (t: string): string => textFromSlice(ed(t).state.selection.content());
  assert.equal(copy('- **‸a‸**'), '**a**', 'a word of a list item copies as the word');
  assert.equal(copy('# Big ‸day‸'), 'day', 'a word of a heading copies as the word');
  assert.equal(copy('| x | ‸hello‸ |\n|---|---|\n| 1 | 2 |'), 'hello', 'a word in a table cell copies as the word');
  assert.equal(copy('- ‸one\n- two‸'), '- one\n- two', 'whole lines copy with their markers');
}
{
  // Ctrl+K in the first of two links to the same address edits that one link only.
  const e = ed('[a‸](x) and [b](x)');
  const t = linkTarget(e.state);
  assert.equal(t.text, 'a', 'the link the caret is in, not everything up to the next one');
  const f = press(e, setLink(t.from, t.to, 'y'));
  assert.equal(text(f), '[a](y) and [b](x)');
}
{
  // Enter at the start of a ticked to-do makes an empty item above; the task stays ticked.
  let e = ed('- [x] ‸buy milk');
  e = press(e, enter);
  assert.equal(text(e), '- [ ] \n- [x] buy milk', 'Enter at the start of a to-do keeps it ticked');
  // A selection over two lines that starts in a ticked to-do: the new item is not ticked.
  let f = ed('- [x] do‸ne\npla‸in');
  f = press(f, enter);
  assert.equal(text(f), '- [x] do\n- [ ] in', 'Enter over a selection from a to-do makes an open one');
}
{
  // A selection that ends at the very start of a line leaves that line alone.
  let e = ed('‸A\nB\n‸C');
  e = press(e, toggleList('bullet'));
  assert.equal(text(e), '- A\n- B\nC', 'the line the selection only touches is not made a bullet');
}

// A link to a note is a link mark whose href carries the target; it goes through the editor and comes back as [[...]].
{
  const ID = 'k3x9a7p2m5q8w1e4r6t0y2u3i4';
  const src = `Plan\nsee [[#^${ID}|Trip plan]] now`;
  const e = ed(src);
  assert.equal(text(e), src, 'through the editor unchanged');
  let f = ed(`see [[#^${ID}|Trip plan]]‸`);
  f = press(f, enter);
  assert.equal(text(f), `see [[#^${ID}|Trip plan]]\n`, 'Enter after a link keeps it');
  // Ctrl+K on a link shows its target in the box's own words.
  const t = linkTarget(ed(`see [[#^${ID}|Trip plan]]`).state);
  assert.ok(t.href.startsWith('wiki:'), t.href);
  // Ctrl+K with nothing selected and [[#^id|text]] typed in the box: the text is what shows.
  const c = ed('see ‸ end');
  const at = c.state.selection.from;
  assert.equal(text(press(c, setLink(at, at, `wiki:#^${ID}`, 'Trip plan'))), `see [[#^${ID}|Trip plan]] end`);
  assert.equal(text(press(c, setLink(at, at, `wiki:#^${ID}`))), `see [[#^${ID}]] end`, 'no text: the target shows');
  // The box can change the words shown (Text to display): on a selection the selected words are replaced.
  const sw = ed('see ‸docs‸ here');
  const tw = linkTarget(sw.state);
  assert.equal(text(press(sw, setLink(tw.from, tw.to, `wiki:#^${ID}`, 'Trip plan'))), `see [[#^${ID}|Trip plan]] here`, 'other words replace the selected ones');
  assert.equal(text(press(sw, setLink(tw.from, tw.to, 'https://a.b', 'docs'))), 'see [docs](https://a.b) here', 'the same words: only the link is set');
  assert.equal(text(press(sw, setLink(tw.from, tw.to, 'https://a.b', ''))), 'see [docs](https://a.b) here', 'no words given: the selected words stay');
  // In a link: Ctrl+K changes its words and its address together.
  let lk = ed(`see [[#^${ID}|Trip plan]]‸`);
  lk = { ...lk, state: lk.state.apply(lk.state.tr.setSelection(TextSelection.create(lk.state.doc, 6))) };
  const tl = linkTarget(lk.state);
  assert.equal(text(press(lk, setLink(tl.from, tl.to, 'wiki:#^other', 'Other'))), 'see [[#^other|Other]]', 'a link gets other words and another target');
  // Bold on the words of such a link does nothing (the form has no room for it); on other words it works.
  const w = ed(`[[#^${ID}|‸Trip plan‸]] and plain`);
  assert.equal(text(press(w, keys['Mod-b'])), `[[#^${ID}|Trip plan]] and plain`, 'a link to a note stays plain');
  const w2 = ed(`[[#^${ID}|Trip plan]] and ‸plain‸`);
  assert.equal(text(press(w2, keys['Mod-b'])), `[[#^${ID}|Trip plan]] and **plain**`, 'other words take bold');
}

// The schema has every node the blocks need.
assert.ok(['paragraph', 'heading', 'item', 'table', 'code_block', 'embed'].every((n) => schema.nodes[n]));

// ------------------------------------------------------------------ the caret after a picture (pictures.ts)
{
  const at = (t: string): { state: EditorState; end: number } => {
    const { doc } = docFromText(t);
    let end = 0;
    doc.forEach((n, pos) => { if (n.type === schema.nodes.embed && end === 0) end = pos + n.nodeSize; });
    return { state: EditorState.create({ doc }), end };
  };
  const sel = (t: string): { kind: string; text: string } => {
    const { state, end } = at(t);
    const next = state.apply(caretAfter(state, end));
    return { kind: next.selection instanceof GapCursor ? 'GapCursor' : 'TextSelection', text: textOf(next.doc) };
  };
  assert.deepEqual(sel('Trip\n![[a.png|10x10]]'), { kind: 'GapCursor', text: 'Trip\n![[a.png|10x10]]' }, 'after the last picture: a gap cursor, the note is not changed');
  assert.deepEqual(sel('![[a.png|10x10]]\n![[b.png|10x10]]'), { kind: 'GapCursor', text: '![[a.png|10x10]]\n![[b.png|10x10]]' }, 'between two pictures: a gap cursor');
  assert.deepEqual(sel('![[a.png|10x10]]\nmore'), { kind: 'GapCursor', text: '![[a.png|10x10]]\nmore' }, 'text follows: a gap cursor too, the note is not changed until something is typed');
  assert.deepEqual(sel('![[a.png|10x10]]\n\nmore'), { kind: 'TextSelection', text: '![[a.png|10x10]]\n\nmore' }, 'a blank line is already there: the caret goes in it');
}

// ------------------------------------------------------------------ resizing a picture (pictures.ts)
{
  const s = { w: 200, h: 100 };
  assert.deepEqual(resizedPicture(s, { dx: 100, dy: 0 }, 400, false), { w: 300, h: 150 }, 'the right edge: the width follows, the shape stays');
  assert.deepEqual(resizedPicture(s, { dx: 100, dy: 999 }, 400, false), { w: 300, h: 150 }, 'the right edge ignores the vertical move');
  assert.deepEqual(resizedPicture(s, { dx: 10, dy: 100 }, 400, true), { w: 400, h: 200 }, 'a corner dragged mostly down follows the vertical move');
  assert.deepEqual(resizedPicture(s, { dx: 40, dy: 5 }, 400, true), { w: 240, h: 120 }, 'a corner dragged mostly right follows the horizontal move');
  assert.deepEqual(resizedPicture(s, { dx: 5000, dy: 0 }, 384, false), { w: 384, h: 192 }, 'never wider than the note');
  assert.deepEqual(resizedPicture(s, { dx: -5000, dy: 0 }, 384, false), { w: MIN_PICTURE, h: 8 }, 'never smaller than the minimum');
  assert.deepEqual(resizedPicture({ w: 0, h: 0 }, { dx: 50, dy: 0 }, 400, false), { w: 0, h: 0 }, 'a picture with no size yet is left alone');
  assert.deepEqual(resizedPicture({ w: 100, h: 3 }, { dx: -90, dy: 0 }, 400, false), { w: 16, h: 1 }, 'a very flat picture keeps at least one px of height');
}

// ------------------------------------------------------------------ Reset size (the picture's button row)
{
  const reset = (text: string, natural: { w: number; h: number } | null): string | null => {
    const { doc, md } = docFromText(text);
    const state = EditorState.create({ doc });
    let pos = -1;
    doc.forEach((n, p) => { if (n.type === schema.nodes.embed) pos = p; });
    const tr = resetPictureSize(state, pos, natural);
    if (!tr) return null;
    const after = state.apply(tr);
    assert.equal(selectedFile(after), pos, 'the picture stays selected');
    return textOf(after.doc, md);
  };
  assert.equal(reset('Trip\n![[p.png|540x270]]', { w: 800, h: 400 }), 'Trip\n![[p.png|300x150]]', 'a big picture: 300 wide in its own shape, as a new one is stored');
  assert.equal(reset('![[p.png|16x8]]', { w: 200, h: 100 }), '![[p.png|200x100]]', 'a small picture: its own size');
  assert.equal(reset('![[p.png|shot|540x270]]', { w: 800, h: 400 }), '![[p.png|shot|300x150]]', 'its own words stay');
  assert.equal(reset('![[p.png|300x150]]', { w: 800, h: 400 }), null, 'already that size: nothing changes');
  assert.equal(reset('![[p.svg|540x270]]', null), '![[p.svg]]', 'no size of its own (the file says none): the size is taken off the line');
  assert.equal(resetPictureSize(EditorState.create({ doc: docFromText('words').doc }), 0, { w: 10, h: 10 }), null, 'not a picture');
}

// ------------------------------------------------------------------ pasting a cut picture (convert.ts sliceFromText)
{
  const one = sliceFromText('![[a.png|10x10]]', false);
  assert.equal(one.content.firstChild!.type, schema.nodes.embed, 'one attachment line pasted is a block of its own, not words joined to the line');
  assert.equal(one.openStart + one.openEnd, 0, '…a closed block, so it lands between lines');
  const words = sliceFromText('see ![[a.png|10x10]] here', false);
  assert.equal(words.content.firstChild!.type, schema.nodes.paragraph, 'an embed inside a sentence stays words');
  assert.equal(sliceFromText('![[a.png|10x10]]', true).content.firstChild!.type, schema.nodes.paragraph, 'in a table cell it is words (a cell holds one line)');
}

// ------------------------------------------------------------------ a Node's title in the editor (convert.ts title*, commands.ts titleKeys)
{
  // Every line is words: list, heading and quote signs stay as typed; marks, links and line breaks come back the same.
  const titles = ['Plan', '1. step', '- item', '# not a heading', '> quote', '**bold** and *it*', '[site](https://example.com)', '[[Other note|alias]]',
    'a\nb', 'a\n\nb', '==mark== ~~gone~~', '![[p.png|10x10]]\nunder it', '| A | B |', '@later !1', '2026. year'];
  for (const t of titles) {
    const { doc } = titleDocFromText(t);
    doc.forEach((n) => assert.ok(n.type === schema.nodes.paragraph || n.type === schema.nodes.embed, `only lines and pictures in a title: ${JSON.stringify(t)}`));
    assert.equal(titleTextOf(doc), t, `a title comes back as typed: ${JSON.stringify(t)}`);
  }
  // Pasted lines become lines of words too.
  const pasted = titleSliceFromText('- one\n1. two\n');
  const lines: string[] = [];
  pasted.content.forEach((n) => lines.push(n.textContent));
  assert.deepEqual(lines, ['- one', '1. two'], 'a pasted list stays words in a title');
  // Dropped into a title: each line of a list, heading or table becomes a line of words; bold stays bold.
  const dropped = docFromText('# Head\n- **one**\n\n| A | B |\n| --- | --- |').doc;
  const droppedLines: string[] = [];
  titleSliceOf(new Slice(dropped.content, 0, 0)).content.forEach((n) => { assert.equal(n.type, schema.nodes.paragraph, 'only lines of words'); droppedLines.push(n.textContent); });
  assert.deepEqual(droppedLines.filter((t) => t !== ''), ['Head', 'one', 'A', 'B'], 'a dropped heading, list and table come in as their words');
  // A picture dropped from a note leaves its line id and indent behind.
  const notePic = docFromText('- x\n  ![[p.png|10x10]] ^abc123').doc;
  const picIn = titleSliceOf(new Slice(notePic.content, 0, 0));
  const picDoc = schema.nodes.doc.create(null, picIn.content);
  assert.ok(titleTextOf(picDoc).endsWith('\n![[p.png|10x10]]'), `a picture comes into a title without its line id or indent (${JSON.stringify(titleTextOf(picDoc))})`);
  // A few words dropped (inline, no block around them) come in as they are.
  const words = new Slice(Fragment.from(schema.text('two words', [schema.marks.bold.create()])), 0, 0);
  const wordsIn = titleSliceOf(words);
  assert.equal(wordsIn.content.textBetween(0, wordsIn.content.size), 'two words', 'a few words dropped come in');
  // Typing "1. " or "- " starts no list in a title; ** still makes bold.
  const typedDoc = (text: string, lines: boolean) => {
    const doc = titleDocFromText('').doc;
    const state = EditorState.create({ doc, selection: TextSelection.atEnd(doc), plugins: [typingRules(lines)] });
    return type({ state, md: { blocks: [], source: '' } }, text).state.doc;
  };
  const typed = (text: string, lines: boolean): string => titleTextOf(typedDoc(text, lines));
  assert.equal(typed('1. step', false), '1. step', '"1. " stays words in a title');
  assert.equal(typed('- item', false), '- item', '"- " stays words in a title');
  assert.equal(typed('**b**', false), '**b**', 'marks are still typed in a title');
  assert.equal(typed('[[RA]]', false), '[[RA]]', 'a link typed by hand in a title is a link, not words with escaped brackets');
  assert.equal(typed('Ask [[RA]] on Friday', false), 'Ask [[RA]] on Friday', '…also in a sentence, and what follows is no link');
  assert.equal(typed('`[[RA]]`', false), '`[[RA]]`', '…not inside backticks: code keeps its brackets');
  {
    const doc = titleDocFromText('').doc, s0 = EditorState.create({ doc, selection: TextSelection.atEnd(doc), plugins: [typingRules(false)] });
    const bold = s0.apply(s0.tr.setStoredMarks([schema.marks.bold.create()]));
    assert.equal(titleTextOf(type({ state: bold, md: { blocks: [], source: '' } }, 'Ask [[RA]] now').state.doc), '**Ask** [[RA]] **now**', 'bold goes on after a link');
  }
  assert.equal(typed('[[RA|The lab]]', false), '[[RA|The lab]]', '…with its own words');
  assert.equal(typedDoc('Ask [[RA]] now', false).textContent, 'Ask RA now', '…shown as its words');
  assert.ok(!typedDoc('![[p.png]]', false).rangeHasMark(0, 9, schema.marks.link), 'a picture\'s line is no link');
  assert.equal(typedDoc('[[ ]]', false).textContent, '[[ ]]', 'no name: words');
  assert.equal(typedDoc('- item', false).firstChild!.type, schema.nodes.paragraph, 'no list line in a title');
  assert.notEqual(typedDoc('- item', true).firstChild!.type, schema.nodes.paragraph, '(in a note "- " does start a list)');
  // Enter ends the title; Shift+Enter and Ctrl+Enter start a new line; no indent keys.
  let ended = 0;
  const k = titleKeys(() => { ended++; return true; });
  const start = EditorState.create({ doc: titleDocFromText('ab').doc });
  const at1 = start.apply(start.tr.setSelection(TextSelection.create(start.doc, 2)));
  assert.equal(k.Enter(at1), true); assert.equal(ended, 1, 'Enter ends the title');
  let split = at1;
  assert.equal(k['Shift-Enter'](at1, (tr) => { split = at1.apply(tr); }), true);
  assert.equal(titleTextOf(split.doc), 'a\nb', 'Shift+Enter starts a new line');
  assert.equal(k.Tab(at1, () => assert.fail('Tab must not change a title')), true, 'Tab does nothing in a title (it does not leave the editor either)');
  // The whole title picked (as it opens): Shift+Enter puts a line break in its place.
  const all = start.apply(start.tr.setSelection(new AllSelection(start.doc)));
  let broken = all;
  assert.equal(k['Shift-Enter'](all, (tr) => { broken = all.apply(tr); }), true, 'Shift+Enter is taken with the whole title picked');
  assert.equal(titleTextOf(broken.doc), '\n', '…and the title becomes a line break');
  // After a picture (the caret in the gap after it, or the picture picked): Shift+Enter starts a line of words below it.
  const pic = titleDocFromText('![[p.png|10x10]]').doc;
  for (const [name, sel] of [['gap', new GapCursor(pic.resolve(pic.content.size))], ['picked', NodeSelection.create(pic, 0)]] as const) {
    const st = EditorState.create({ doc: pic, selection: sel });
    let next = st;
    assert.equal(k['Shift-Enter'](st, (tr) => { next = st.apply(tr); }), true, `Shift+Enter is taken after a picture (${name})`);
    assert.equal(titleTextOf(next.doc), '![[p.png|10x10]]\n', `…and starts a new line below it (${name})`);
    assert.equal(next.selection.$from.parent.type, schema.nodes.paragraph, `…with the caret in it (${name})`);
  }
  // Lines not changed are written back as they were, escapes and HTML too; a changed line is written fresh.
  const source = '\\#urgent is literal\n<b>x</b>\nnotes';
  const opened = titleDocFromText(source).doc;
  const last = opened.child(2);
  const edited = opened.replace(opened.content.size - last.nodeSize, opened.content.size, new Slice(Fragment.from(schema.nodes.paragraph.create(null, schema.text('notes2'))), 0, 0));
  assert.equal(titleTextOf(edited), '\\#urgent is literal\n<b>x</b>\nnotes2', 'the lines not changed keep their text byte for byte');
  // Two lines that mean the same: each keeps its own bytes, in order, when the one before goes.
  const twins = titleDocFromText('<b>x</b>\n**x**').doc;
  assert.equal(titleTextOf(twins.cut(twins.child(0).nodeSize)), '**x**', 'the line left is written with its own bytes');
  // A changed line is written as it reads (an escape it had is not kept: what is seen is what is saved).
  const esc = titleDocFromText('\\#urgent is literal').doc;
  const escEdited = esc.replace(esc.content.size - 1, esc.content.size - 1, new Slice(Fragment.from(schema.text('!')), 0, 0));
  assert.equal(titleTextOf(escEdited), '#urgent is literal!', 'a changed line is written as it reads');
  // A line split in two: neither half claims the old line's bytes.
  const both = EditorState.create({ doc: titleDocFromText('\\#a #b').doc });
  const before = both.apply(both.tr.setSelection(TextSelection.create(both.doc, 4)));
  let parted = before;
  k['Shift-Enter'](before, (tr) => { parted = before.apply(tr); });
  assert.equal(titleTextOf(parted.doc), '#a \n#b', 'both halves of a split line are written as they read');
  // Split at the start of a line: the words move down and keep how they were written; the new line above is empty.
  const atStart = both.apply(both.tr.setSelection(TextSelection.create(both.doc, 1)));
  let pushed = atStart;
  k['Shift-Enter'](atStart, (tr) => { pushed = atStart.apply(tr); });
  assert.equal(titleTextOf(pushed.doc), '\n\\#a #b', 'a line pushed down keeps its escape');
  // Add link… (A3): a one-line title is picked whole, so the link box shows its words; else the caret goes to the end.
  const pickedFor = (t: string): string => {
    const st0 = EditorState.create({ doc: titleDocFromText(t).doc });
    let st = st0;
    titleLinkSelection(st0, (tr) => { st = st0.apply(tr); });
    return linkTarget(st).text;
  };
  assert.equal(pickedFor('Plan **this**'), 'Plan this', 'a one-line title is picked whole for its link');
  assert.equal(pickedFor('one\ntwo'), '', 'a title of two lines: nothing picked (the link goes in at the end)');
  assert.equal(pickedFor(''), '', 'an empty title: nothing picked');
  assert.equal(pickedFor('![[p.png|10x10]]\nunder'), '', 'a title with a picture: nothing picked');
}

// ------------------------------------------------------------------ files shown while typing (refactor step 5)
{
  /** The kinds of what a title's editor holds, line by line. */
  const kinds = (text: string): string[][] => {
    const out: string[][] = [];
    titleDocFromText(text).doc.forEach((n) => { const k: string[] = []; n.forEach((c) => k.push(c.type.name)); out.push(n.type === schema.nodes.embed ? ['embed'] : k); });
    return out;
  };
  assert.deepEqual(kinds('a ![[p.png|10x10]] b\n![[doc.pdf]]'), [['text', 'inline_embed', 'text'], ['embed']], 'a file among the words is shown where it is');
  assert.deepEqual(kinds('![[Plan]]'), [['text']], 'a note written as an embed stays words, as on the map');
  assert.deepEqual(kinds('see ![[Plan]] and `![[p.png]]` \\![[p.png]]').flat().filter((k) => k !== 'text'), [], '…and so do code and an escaped one');
  for (const t of ['a ![[p.png|10x10]] b', '**a ![[p.png]] b**', 'x ![[a_b__c.png|30]]![[v.mp4]] y', 'w ![[p.png\\|30]]', '\\# ![[p.png]]']) {
    assert.equal(titleTextOf(titleDocFromText(t).doc), t, `untouched: ${t}`);
  }
  // Words typed on a line with a file: the file is written as it was, whatever the words need escaped.
  const typed = (text: string, at: number, words: string): string => {
    const state = EditorState.create({ doc: titleDocFromText(text).doc });
    return titleTextOf(state.apply(state.tr.insertText(words, at)).doc);
  };
  assert.equal(typed('a ![[my_file_1.png|10x10]]', 3, 'b '), 'a b ![[my_file_1.png|10x10]]', 'words typed before a file');
  assert.ok(typed('a ![[my_file_1.png]]', 1, '**x** ').endsWith('![[my_file_1.png]]'), 'signs escaped in the words never reach into the file name');
  assert.equal(textFromSlice(titleDocFromText('a ![[p.png|10x10]] b').doc.slice(1, 6)), 'a ![[p.png|10x10]] b', 'a copy of the words carries the file');

  // The link field: what is typed in it replaces the file.
  const at = (text: string, title: boolean, pos: number, value: string, next = true): { state: EditorState; text: string } | null => {
    const read = title ? titleDocFromText(text) : docFromText(text);
    const state = EditorState.create({ doc: read.doc });
    const tr = writeSource(state, pos, value, title, next);
    if (!tr) return null;
    const after = state.apply(tr);
    return { state: after, text: title ? titleTextOf(after.doc) : textOf(after.doc, read.md) };
  };
  assert.equal(at('a ![[p.png|10x10]] b', true, 3, '![[p.png|20x20]]')!.text, 'a ![[p.png|20x20]] b', 'a new size');
  assert.equal(at('a ![[p.png]] b', true, 3, 'none')!.text, 'a none b', 'words in its place');
  assert.equal(at('a ![[p.png]] b', true, 3, '')!.text, 'a  b', 'nothing takes it away');
  assert.equal(at('a ![[p.png]] b', true, 3, '![[p.png]] ![[q.png]]')!.text, 'a ![[p.png]] ![[q.png]] b', 'two files, both shown');
  assert.equal(at('a ![[p.png]] b', true, 3, ' ![[p.png]] ', false), null, 'the same link: nothing changes');
  assert.equal(at('![[p.png|10x10]]', true, 0, 'words')!.text, 'words', 'a title that was one picture');
  assert.equal(at('![[p.png|10x10]]', true, 0, '')!.text, '', 'a title emptied');
  assert.equal(at('one\n![[p.png|10x10]]\ntwo', false, 5, '![[q.png]]')!.text, 'one\n![[q.png]]\ntwo', 'a note line: another file');
  assert.equal(at('one\n![[p.png]]\ntwo', false, 5, '')!.text, 'one\ntwo', 'a note line taken away');
  assert.equal(at('one\n![[p.png]]', false, 5, 'see ![[p.png]]')!.text, 'one\nsee ![[p.png]]', 'words around it in a note: the line is words');
  const entered = at('a ![[p.png]] b', true, 3, '![[p.png]]')!.state;
  assert.equal(entered.selection.from, 4, 'Enter in the field: the caret goes on after the file');
  assert.equal(selectedFile(entered), null);
  const s = EditorState.create({ doc: titleDocFromText('a ![[p.png]]').doc });
  assert.equal(selectedFile(s.apply(s.tr.setSelection(NodeSelection.create(s.doc, 3)))), 3, 'the selected file');
}
{
  // A pasted picture is not left selected: Enter after a paste is a new line (or ends a title), not its link.
  for (const title of [false, true]) {
    const doc = (title ? titleDocFromText : docFromText)('A').doc;
    const all = EditorState.create({ doc, selection: new AllSelection(doc) });
    const tr = all.tr.replaceSelection(new Slice((title ? titleDocFromText : docFromText)('![[p.png|10x10]]').doc.content, 0, 0));
    assert.equal(selectedFile(all.apply(pastAttachment(tr))), null, `the caret is after the pasted picture (${title ? 'title' : 'note'})`);
  }
}
