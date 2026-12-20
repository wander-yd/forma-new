// The phone's format bar (P2, docs/design/phone-notes.md section 2) without a browser: what each button does to the
// note's text, and which buttons light up where the caret is. Run with `npm test`.

import assert from 'node:assert/strict';
import { EditorState, TextSelection } from 'prosemirror-state';
import { history } from 'prosemirror-history';
import { tableEditing } from 'prosemirror-tables';
import { docFromText, textOf } from './convert';
import { run, typingRules } from './commands';
import { lastHighlight, rememberHighlight } from './selection-tools';
import { FORMAT_BUTTONS, formatAt, nextHeading, toggleTodo } from './format';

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
  const state = EditorState.create({ doc, selection: TextSelection.create(doc, a, found[1] ?? a), plugins: [history(), tableEditing(), typingRules()] });
  return { state, md };
}
const text = (e: Ed): string => textOf(e.state.doc, e.md);
const press = (e: Ed, cmd: Parameters<typeof run>[1]): Ed => ({ ...e, state: run(e.state, cmd) });
const button = (id: string) => {
  const b = FORMAT_BUTTONS.find((x) => x.id === id);
  assert.ok(b, `a ${id} button`);
  return b!;
};

// The buttons the design names, in its order (📷 🖼 📎 are P4, attachments).
assert.deepEqual(FORMAT_BUTTONS.map((b) => b.id), ['bold', 'italic', 'underline', 'strike', 'highlight', 'colours', 'clear', 'heading', 'bullet', 'num', 'todo', 'outdent', 'indent', 'link', 'camera', 'photos', 'files', 'table'],
  'the format bar: B, I, U, S, highlight, its colours, Tx, H, •, 1., ☐, ⇤, ⇥, 🔗, 📷, 🖼, 📎, ▦');
assert.deepEqual(FORMAT_BUTTONS.filter((b) => b.pick).map((b) => [b.id, b.pick]), [['camera', 'camera'], ['photos', 'photos'], ['files', 'files']], '📷 🖼 📎 each name the picker they open');
for (const b of FORMAT_BUTTONS) assert.ok(b.label.length > 0 && b.text.length > 0, `${b.id} has a face and a name`);

// U and S toggle and light up; Tx takes every mark off.
{
  let e = press(ed('‸milk‸'), button('underline').run!);
  assert.equal(text(e), '<u>milk</u>', 'U underlines');
  assert.ok(button('underline').on!(formatAt(e.state)), 'U lights up');
  e = press(ed('‸milk‸'), button('strike').run!);
  assert.equal(text(e), '~~milk~~', 'S strikes through');
  e = press(ed('‸**milk**‸'), button('strike').run!);
  e = press(e, button('clear').run!);
  assert.equal(text(e), 'milk', 'Tx takes all marks off');
}

// ☐ makes the lines to-dos, and back.
{
  let e = ed('‸milk\neggs‸');
  e = press(e, toggleTodo);
  assert.equal(text(e), '- [ ] milk\n- [ ] eggs', '☐ makes each line a to-do');
  e = press(e, toggleTodo);
  assert.equal(text(e), 'milk\neggs', '☐ again: plain lines');
  e = press(ed('- milk‸'), toggleTodo);
  assert.equal(text(e), '- [ ] milk', '☐ on a bullet gives it a box');
  e = press(ed('1. milk‸'), toggleTodo);
  assert.equal(text(e), '1. [ ] milk', '☐ on a numbered line keeps its number');
  e = press(e, toggleTodo);
  assert.equal(text(e), '1. milk', '…and takes only the box away');
  e = press(ed('- [x] milk‸'), toggleTodo);
  assert.equal(text(e), 'milk', 'a ticked to-do is a to-do too');
  e = press(ed('- eggs\n\t- milk‸'), toggleTodo);
  assert.equal(text(e), '- eggs\n\t- [ ] milk', 'the indent is kept');
}

// H turns the line round: body, heading 1, 2, 3, body.
{
  let e = ed('Trip‸');
  const seen: string[] = [];
  for (let i = 0; i < 4; i++) { e = press(e, nextHeading); seen.push(text(e)); }
  assert.deepEqual(seen, ['# Trip', '## Trip', '### Trip', 'Trip'], 'H: heading 1, 2, 3, then body again');
  e = press(ed('#### Notes‸'), nextHeading);
  assert.equal(text(e), 'Notes', 'H on a heading 4 to 6 (typed on the desktop) goes to body, the end of the round');
  e = press(ed('- milk‸'), nextHeading);
  assert.equal(text(e), '# milk', 'H on a list line makes it a heading');
}

// The other buttons run the editor's own commands (the same as the desktop's keys).
{
  let e = ed('one ‸two‸ three');
  e = press(e, button('bold').run!);
  assert.equal(text(e), 'one **two** three', 'B');
  e = press(e, button('italic').run!);
  e = press(e, button('highlight').run!);
  assert.match(text(e), /==/, 'highlight');
  e = press(ed('‸milk‸'), button('bullet').run!);
  assert.equal(text(e), '- milk', '•');
  e = press(ed('‸milk‸'), button('num').run!);
  assert.equal(text(e), '1. milk', '1.');
  e = press(ed('- one\n- two‸'), button('indent').run!);
  assert.equal(text(e), '- one\n\t- two', '⇥ indents');
  e = press(e, button('outdent').run!);
  assert.equal(text(e), '- one\n- two', '⇤ takes it back out');
  assert.equal(button('link').run, undefined, '🔗 opens the link box (the bar does that, not a command)');
  assert.equal(button('table').run, undefined, '▦ inserts a table or opens its menu (the bar does that)');
}

// Which buttons light up: the marks at the caret, the line's heading or list.
{
  const off = { bold: false, italic: false, highlight: false, underline: false, strike: false, heading: 0, list: null, table: false };
  assert.deepEqual(formatAt(ed('plain‸ text').state), off, 'a plain line: nothing lit');
  assert.equal(formatAt(ed('one **tw‸o** three').state).bold, true, 'the caret in bold text: B lights');
  assert.equal(formatAt(ed('one *tw‸o* ==x==').state).italic, true, 'italic');
  assert.equal(formatAt(ed('==hi‸gh==').state).highlight, true, 'highlight');
  assert.equal(formatAt(ed('## Tr‸ip').state).heading, 2, 'a heading 2 line: H shows 2');
  assert.equal(formatAt(ed('- mi‸lk').state).list, 'bullet', 'a bullet line: • lights');
  assert.equal(formatAt(ed('1. mi‸lk').state).list, 'num', 'a numbered line: 1. lights');
  assert.equal(formatAt(ed('a) mi‸lk').state).list, 'num', 'a lettered line counts as numbered');
  assert.equal(formatAt(ed('- [ ] mi‸lk').state).list, 'todo', 'a to-do: ☐ lights');
  assert.equal(formatAt(ed('| a | b |\n| --- | --- |\n| 1‸ | 2 |').state).table, true, 'in a table: ▦ lights');
  // Bold switched on with nothing typed yet (a stored mark) lights B too.
  let e = ed('one‸');
  e = press(e, button('bold').run!);
  assert.equal(formatAt(e.state).bold, true, 'B pressed before typing: B lights');
  assert.equal(button('bold').on?.(formatAt(e.state)), true, 'the button reads it');
  assert.equal(button('num').on?.(formatAt(ed('1. mi‸lk').state)), true, '1. reads the list');
  assert.equal(button('bullet').on?.(formatAt(ed('1. mi‸lk').state)), false, '• does not light on a numbered line');
}

// H3: 🖍 uses the colour picked last (yellow before any); ▾ opens the colours, which the bar itself draws.
{
  const before = (globalThis as { localStorage?: unknown }).localStorage;
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
  assert.equal(button('colours').run, undefined, '▾ opens a row (the bar does that), it changes no text');
  assert.equal(lastHighlight(), null);
  let e = press(ed('‸one‸'), button('highlight').run!);
  assert.equal(text(e), '==one==', '🖍 before any colour was picked: yellow');
  rememberHighlight('blue');
  e = press(ed('‸one‸'), button('highlight').run!);
  assert.equal(text(e), '<mark class="hl-blue">one</mark>', '🖍 uses the colour picked last');
  e = press(e, button('highlight').run!);
  assert.equal(text(e), 'one', '🖍 again on highlighted words takes it off');
  (globalThis as { localStorage?: unknown }).localStorage = before; // the other tests start with none remembered
}
