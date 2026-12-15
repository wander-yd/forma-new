// The small bar beside selected words (design highlight-colours.md, H2) without a browser: what its buttons do to the
// note's text, which of them light up, and when and where the bar shows. Run with `npm test`.

import assert from 'node:assert/strict';
import { EditorState, NodeSelection, TextSelection } from 'prosemirror-state';
import { history } from 'prosemirror-history';
import { docFromText, textOf } from './convert';
import { keys, run } from './commands';
import { clearFormat, highlightButton, highlightColourAt, highlightValueAt, lastHighlight, rememberHighlight, setHighlight, barWanted } from './selection-tools';
import { barPosition } from '../barplace';
import { FILLS } from '../fill';

// A place to remember the colour (the plugin runs in a browser; the tests have none).
const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };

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

// 1. A colour picked from the palette: the words take that colour, yellow stays the plain `==`.
{
  let e = ed('one ‸two‸ three');
  e = press(e, setHighlight('blue'));
  assert.equal(text(e), 'one <mark class="hl-blue">two</mark> three', 'blue is written by its name');
  e = press(e, setHighlight('yellow'));
  assert.equal(text(e), 'one ==two== three', 'yellow is the plain highlight (old notes are unchanged)');
  e = press(e, setHighlight('pink'));
  assert.equal(text(e), 'one <mark class="hl-pink">two</mark> three', 'a new colour replaces the old one');
  e = press(e, setHighlight(null));
  assert.equal(text(e), 'one two three', 'No colour takes the highlight off');
  assert.equal(press(ed('‸plain‸'), setHighlight(null)).state.doc.textContent, 'plain', 'No colour on words with none: nothing happens');
  for (const f of FILLS) assert.match(text(press(ed('‸x‸'), setHighlight(f))), f === 'yellow' ? /==x==/ : new RegExp(`hl-${f}`), `${f} can be picked`);
}

// 2. Words with several colours (some pasted, white too) all take the one picked, or lose it.
{
  const mixed = '==a== <mark class="hl-red">b</mark> <mark style="background: #ffffff">c</mark> d';
  let e = ed(mixed.replace('==a==', '‸==a==').replace(' d', ' d‸'));
  e = press(e, setHighlight('green'));
  assert.equal(text(e), '<mark class="hl-green">a b c d</mark>', 'one colour over the whole selection, pasted white included');
  e = press(ed(mixed.replace('==a==', '‸==a==').replace(' d', ' d‸')), setHighlight(null));
  assert.equal(text(e), 'a b c d', 'No colour clears every colour in the selection');
}

// 3. 🖍 (and Ctrl+Alt+H): the last colour on words with none; off when they are all highlighted already.
{
  let e = ed('one ‸two‸ three');
  e = press(e, highlightButton('blue'));
  assert.equal(text(e), 'one <mark class="hl-blue">two</mark> three', 'the last colour is applied');
  e = press(e, highlightButton('blue'));
  assert.equal(text(e), 'one two three', 'a second click takes it off');
  e = press(ed('one ‸<mark class="hl-red">two</mark>‸ three'), highlightButton('blue'));
  assert.equal(text(e), 'one two three', 'highlighted words in another colour: the click still takes it off');
  e = press(ed('‸==a== b‸'), highlightButton('blue'));
  assert.equal(text(e), '<mark class="hl-blue">a b</mark>', 'only some of the words highlighted: all get the colour');
  // The caret with nothing selected: the next words typed.
  let c = press(ed('one‸'), highlightButton('green'));
  assert.ok(c.state.storedMarks?.some((m) => m.attrs.hl === 'green'), 'the caret alone: what is typed next is green');
  c = press(c, highlightButton('green'));
  assert.equal(c.state.storedMarks?.some((m) => m.type.name === 'highlight') ?? false, false, 'again: typing is plain again');
  // Ctrl+Alt+H is the same button, with the colour used last.
  assert.equal(lastHighlight(), null, 'nothing remembered yet');
  e = press(ed('‸hi‸'), keys['Mod-Alt-h']);
  assert.equal(text(e), '==hi==', 'Ctrl+Alt+H with no colour used yet: the plain yellow, as before');
  rememberHighlight('purple');
  assert.equal(lastHighlight(), 'purple', 'the colour is remembered');
  e = press(ed('‸hi‸'), keys['Mod-Alt-h']);
  assert.equal(text(e), '<mark class="hl-purple">hi</mark>', 'Ctrl+Alt+H uses the colour used last');
  rememberHighlight('nonsense' as never);
  assert.equal(lastHighlight(), 'purple', 'a name that is no colour is not remembered');
}

// 4. The colour the selection has now (the palette marks it).
{
  assert.equal(highlightColourAt(ed('‸a‸ b').state), null, 'none');
  assert.equal(highlightColourAt(ed('‸==a==‸ b').state), 'yellow', 'the plain highlight is yellow');
  assert.equal(highlightColourAt(ed('‸<mark class="hl-red">a</mark>‸ b').state), 'red', 'a palette colour');
  assert.equal(highlightColourAt(ed('‸<mark class="hl-red">a</mark> ==b==‸').state), null, 'two colours: none is marked');
  assert.equal(highlightColourAt(ed('‸<mark style="background: #ffffff">a</mark>‸ b').state), null, 'a pasted colour is not in the palette');
  assert.equal(highlightValueAt(ed('‸<mark style="background: #ffffff">a</mark>‸ b').state), '#ffffff', '…but the bar can show it as it is');
  assert.equal(highlightValueAt(ed('‸==a==‸ b').state), 'yellow');
  assert.equal(highlightValueAt(ed('‸a‸ b').state), null);
}

// 5. Clear formatting (A✕): the marks of the words go, the words and their line stay.
{
  let e = press(ed('# ‸**bold** *it* <u>u</u> ~~s~~ ==h== `c`‸'), clearFormat);
  assert.equal(text(e), '# bold it u s h c', 'bold, italic, underline, strike, highlight and code go; the heading stays');
  e = press(ed('‸[a link](https://example.com) **b**‸'), clearFormat);
  assert.equal(text(e), '[a link](https://example.com) b', 'a link is not formatting');
  e = press(ed('x ‸<mark class="hl-blue">y</mark>‸'), clearFormat);
  assert.equal(text(e), 'x y', 'a colour goes too');
}

// 6. When the bar shows: words selected with text, not a caret, a picture or code.
{
  assert.equal(barWanted(ed('one ‸two‸').state), true, 'selected words');
  assert.equal(barWanted(ed('one two‸').state), false, 'a caret alone');
  assert.equal(barWanted(ed('‸one\ntwo‸').state), true, 'words over two lines');
  assert.equal(barWanted(ed('```\n‸code‸\n```').state), false, 'inside a code block');
  const pic = ed('![[a.png]]');
  const sel = NodeSelection.create(pic.state.doc, 0);
  assert.equal(barWanted(pic.state.apply(pic.state.tr.setSelection(sel))), false, 'a picture selected');
}

// 7. Where it goes: over the words, or under them when there is no room; always inside the pane.
{
  const bar = { w: 200, h: 30 };
  const host = { w: 800, h: 600 };
  let p = barPosition({ left: 300, right: 400, top: 200, bottom: 220, oneLine: true }, bar, host);
  assert.deepEqual(p, { left: 250, top: 164, below: false }, 'one line: centred over the words, a gap above');
  p = barPosition({ left: 300, right: 400, top: 20, bottom: 40, oneLine: true }, bar, host);
  assert.deepEqual(p, { left: 250, top: 46, below: true }, 'no room above: under the words');
  p = barPosition({ left: 2, right: 40, top: 200, bottom: 220, oneLine: true }, bar, host);
  assert.equal(p.left, 4, 'kept inside on the left');
  p = barPosition({ left: 790, right: 799, top: 200, bottom: 220, oneLine: true }, bar, host);
  assert.equal(p.left, 596, 'kept inside on the right');
  p = barPosition({ left: 300, right: 700, top: 200, bottom: 260, oneLine: false }, bar, host);
  assert.equal(p.left, 300, 'several lines: at the start of the words');
  p = barPosition({ left: 300, right: 400, top: 200, bottom: 220, oneLine: true }, bar, host, { left: 240, right: 300, top: 160, bottom: 190 });
  assert.deepEqual(p, { left: 250, top: 226, below: true }, 'over the Table button: under the words instead');
  p = barPosition({ left: 300, right: 400, top: 200, bottom: 220, oneLine: true }, bar, host, { left: 600, right: 660, top: 160, bottom: 190 });
  assert.equal(p.below, false, 'a button elsewhere does not matter');
  p = barPosition({ left: 300, right: 400, top: 590, bottom: 600, oneLine: true }, bar, { w: 800, h: 300 });
  assert.ok(p.top >= 4 && p.top + bar.h <= 296, 'a short pane: still inside');
}
