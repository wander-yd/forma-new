// Coloured highlights (docs/design/highlight-colours.md, H1). Run with `npm test`.
//
// The bug (owner, 2026-12-15): a OneNote page with a white highlight pasted into Forma came out yellow, because Forma
// had one highlight and turned every OneNote or Word highlight colour (#FFFFFF, silver, aqua...) into it. Decided: a
// pasted highlight keeps its own colour, white too. A colour picked in Forma is a palette name (fill.ts).

import assert from 'node:assert/strict';
import { htmlToMarkdown } from './pasted';
import { readInline, readMarkdown, writeInline, writeMarkdown } from './markdown';
import { blocksToHtml } from './tohtml';
import { noteTree } from './html';
import { htmlOf } from './htree';
import { docFromText, textOf } from './pm/convert';
import { plainTitle } from './words';
import { captureTitle } from '../capture';
import { hlFill, hlSolid } from './syntax/highlight';

const md = (html: string): string => htmlToMarkdown(html);
const ONENOTE_HEAD = '<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta name=ProgId content=OneNote.File><meta name=Generator content="Microsoft OneNote 15"></head><body>';
const onenote = (body: string): string => `${ONENOTE_HEAD}${body}</body></html>`;

// 1. Paste from OneNote and Word: the highlight keeps its own colour, whatever OneNote writes for white.
{
  assert.equal(md('<p><span style="background:white;mso-highlight:white">one</span> two</p>'), '<mark style="background: #ffffff">one</mark> two');
  assert.equal(md('<p><span style="background:#FFFFFF;mso-highlight:#FFFFFF">one</span> two</p>'), '<mark style="background: #ffffff">one</mark> two');
  assert.equal(md('<p><span style="mso-highlight:White">one</span> two</p>'), '<mark style="background: #ffffff">one</mark> two');
  assert.equal(md('<p><span style="background:silver;mso-highlight:silver">one</span> two</p>'), '<mark style="background: #c0c0c0">one</mark> two');
  assert.equal(md('<p><span style="mso-highlight:aqua">one</span> two</p>'), '<mark style="background: #00ffff">one</mark> two');
  assert.equal(md('<p><span style="mso-highlight:black">one</span> two</p>'), '<mark style="background: #000000">one</mark> two');
  assert.equal(md('<p><span style="mso-highlight:yellow">m</span></p>'), '<mark style="background: #ffff00">m</mark>');
  assert.equal(md('<p><span style="mso-highlight:none">one</span> two</p>'), 'one two', 'none is no highlight');
  assert.equal(md('<p><span style="mso-highlight:darkyellow2">one</span> two</p>'), '==one== two', 'an unknown colour name is still a highlight');
  // OneNote writing the highlight as a background only: white counts too.
  assert.equal(md(onenote('<p><span style="font-family:Aptos;background:white">one</span> two</p>')), '<mark style="background: #ffffff">one</mark> two');
  assert.equal(md(onenote('<p><span style="background:#C0E4F5">one</span> two</p>')), '<mark style="background: #c0e4f5">one</mark> two');
  // Two colours side by side stay two highlights.
  assert.equal(md('<p><span style="mso-highlight:yellow">a</span><span style="mso-highlight:lime">b</span></p>'),
    '<mark style="background: #ffff00">a</mark><mark style="background: #00ff00">b</mark>');
}

// 2. Paste from web pages: only a clear colour on words is a highlight (white, grey and faint washes are page
// backgrounds), and it keeps its colour; <mark> with no colour is the plain highlight.
{
  assert.equal(md('<p><span style="background:yellow">h</span></p>'), '<mark style="background: #ffff00">h</mark>');
  assert.equal(md('<p><span style="background-color:#f5f5f5">x</span><span style="background:white">y</span></p>'), 'xy');
  assert.equal(md('<p style="background:yellow">x</p>'), 'x');
  assert.equal(md('<p><mark>m</mark> n</p>'), '==m== n');
  assert.equal(md('<p><mark style="background: #FFB8EBA6;">m</mark> n</p>'), '<mark style="background: #ffb8eb">m</mark> n', 'Obsidian Highlightr');
  assert.equal(md('<p><mark class="hl-blue">m</mark> n</p>'), '<mark class="hl-blue">m</mark> n');
}

// 3. The note text: ==x== is the plain highlight, a palette colour is <mark class="hl-NAME">, a pasted colour is
// <mark style="background: #rrggbb">. Each reads back the same; a note nobody edited is not rewritten.
{
  const runs = readInline('a ==b== <mark class="hl-blue">c</mark> <mark style="background: #FFFFFF">d</mark>');
  assert.deepEqual(runs, [
    { text: 'a ' },
    { text: 'b', marks: ['highlight'] },
    { text: ' ' },
    { text: 'c', marks: ['highlight'], hl: 'blue' },
    { text: ' ' },
    { text: 'd', marks: ['highlight'], hl: '#ffffff' },
  ]);
  assert.equal(writeInline(runs), 'a ==b== <mark class="hl-blue">c</mark> <mark style="background: #ffffff">d</mark>');
  // Side by side: never ====.
  const two = [{ text: 'a', marks: ['highlight' as const], hl: 'red' }, { text: 'b', marks: ['highlight' as const], hl: 'green' }];
  assert.equal(writeInline(two), '<mark class="hl-red">a</mark><mark class="hl-green">b</mark>');
  assert.deepEqual(readInline(writeInline(two)), two);
  const plainThenColour = [{ text: 'a', marks: ['highlight' as const] }, { text: 'b', marks: ['highlight' as const], hl: 'green' }];
  assert.deepEqual(readInline(writeInline(plainThenColour)), plainThenColour);
  // Bold inside a coloured highlight, and a coloured highlight inside bold.
  const nested = [{ text: 'x', marks: ['bold' as const, 'highlight' as const], hl: 'pink' }, { text: 'y', marks: ['highlight' as const], hl: 'pink' }];
  assert.deepEqual(readInline(writeInline(nested)), nested);
  // A space at the edge of a coloured highlight moves out, as for any mark.
  assert.deepEqual(readInline(writeInline([{ text: 'a ', marks: ['highlight'], hl: 'blue' }, { text: 'b' }])), [{ text: 'a', marks: ['highlight'], hl: 'blue' }, { text: ' b' }]);
  // Palette yellow is the plain highlight. A <mark> whose colour Forma can't read stays text, as before (nothing lost on a rewrite).
  assert.deepEqual(readInline('<mark class="hl-yellow">y</mark>'), [{ text: 'y', marks: ['highlight'] }]);
  for (const t of ['<mark class="hl-teal">y</mark>', '<mark style="color: red">y</mark>', '<mark style="background: rgba(1,2,3,.6)">y</mark>', '<mark style="background: #ffb8eb20">y</mark>', '<mark data-class="hl-blue">y</mark>']) {
    assert.deepEqual(readInline(t), [{ text: t }], t);
    assert.equal(writeMarkdown(readMarkdown(`${t} x`), { fresh: true }), `${t} x`, `${t} is kept when written again`);
  }
  assert.deepEqual(readInline('<mark style="background:#abc">y</mark>'), [{ text: 'y', marks: ['highlight'], hl: '#aabbcc' }]);
  // In a table cell.
  const note = '| A |\n| --- |\n| <mark class="hl-green">x</mark> y |';
  assert.equal(writeMarkdown(readMarkdown(note), { fresh: true }), note);
  // Untouched notes are kept byte for byte.
  const typed = 'Some <MARK class="hl-blue">words</MARK> here';
  assert.equal(writeMarkdown(readMarkdown(typed)), typed);
}

// 4. On the Forma space and in the editor: a palette colour is its see-through tint (by name, so the theme decides),
// a pasted colour the same see-through tint of itself; copied out to other apps, a solid colour.
{
  assert.equal(hlFill('blue'), 'rgba(50,130,240,0.35)');
  assert.equal(hlFill('#ffffff'), 'rgba(255,255,255,0.35)');
  assert.equal(hlSolid('#c0c0c0'), '#c0c0c0');
  assert.match(hlSolid('blue'), /^#[0-9a-f]{6}$/);
  const html = htmlOf(noteTree('==a== <mark class="hl-blue">b</mark> <mark style="background: #ffffff">c</mark>'));
  assert.match(html, /<mark>a<\/mark>/);
  assert.match(html, /<mark data-hl="blue" style="background-color:rgba\(50,130,240,0.35\)">b<\/mark>/);
  assert.match(html, /<mark data-hl="#ffffff" style="background-color:rgba\(255,255,255,0.35\)">c<\/mark>/);
  const out = blocksToHtml(readMarkdown('==a== <mark class="hl-blue">b</mark> <mark style="background: #ffffff">c</mark>').blocks);
  assert.match(out, /<mark>a<\/mark>/);
  assert.match(out, /<mark class="hl-blue" style="background-color:#[0-9a-f]{6}">b<\/mark>/);
  assert.match(out, /<mark style="background-color:#ffffff">c<\/mark>/);
  // ... and what is copied out pastes back as the same colour (a palette colour by its name).
  assert.equal(md(`<p>${/<mark class="hl-blue"[^>]*>b<\/mark>/.exec(out)![0]}</p>`), '<mark class="hl-blue">b</mark>');
  assert.equal(md(`<p>${/<mark style="background-color:#ffffff">c<\/mark>/.exec(out)![0]}</p>`), '<mark style="background: #ffffff">c</mark>');
}

// 5. The editor keeps the colour: note text -> editor -> note text.
{
  const text = 'a ==b== <mark class="hl-blue">c</mark> <mark style="background: #ffffff">d</mark>\n| A |\n| --- |\n| <mark class="hl-red">x</mark> |';
  const { doc } = docFromText(text);
  assert.equal(textOf(doc), text);
}

// 6. Words to read (cards, search list, quick capture's title): no tags.
{
  assert.equal(plainTitle('a <mark class="hl-blue">b</mark> <mark style="background: #ffffff">c</mark>'), 'a b c');
  assert.equal(captureTitle('<mark style="background: #ffffff">Call</mark> Sam'), 'Call Sam');
  assert.equal(plainTitle('Use \\<mark> here'), 'Use <mark> here', 'an escaped tag is words, without its backslash');
}
