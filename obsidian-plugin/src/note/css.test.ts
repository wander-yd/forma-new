// Guards one rule of drawing notes: nothing inside the SVG <foreignObject> that holds a note gets position, transform,
// opacity or anything else that makes its own layer. Safari (every browser on an iPhone) draws such HTML in the wrong
// place inside a foreignObject (WebKit bug 23113), and Chromium does not show it, so nobody would notice until a phone.
// This test reads the note styles (css.ts) and the inline styles the note tree sets, and fails on any of them. Run with `npm test`.
//
// Not covered on purpose: the editor, the table bar, the link box and the players (they are plain HTML above the page,
// outside the foreignObject), and the in-place Kanban board and Sprint box (desktop only today, they draw inside a
// foreignObject with position and transform; the test names them so a phone version has to deal with it).

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOTE_SAMPLES, RICH_SAMPLES } from '../note.samples';
import { NOTE_CSS } from './css';
import { noteTree } from './html';
import { htmlOf } from './htree';

/** Properties that give an element its own layer (or move it). WebKit draws these in the wrong place inside a foreignObject. */
const LAYER = ['position', 'transform', 'translate', 'rotate', 'scale', 'opacity', 'will-change', 'filter', 'backdrop-filter', 'mix-blend-mode', 'clip-path', 'isolation', 'perspective', 'contain'];
/** Also the `-webkit-` form of each, and every `mask-*` property. */
const isLayer = (prop: string): boolean => {
  const p = prop.trim().toLowerCase().replace(/^-webkit-/, '');
  return LAYER.includes(p) || p === 'mask' || p.startsWith('mask-');
};

/** Parts of the page outside the foreignObject: a selector that names one of them is not about a note drawn on the canvas. */
const OUTSIDE = /\.fn-(editor|measure|sizing|editor-wrap|page|player|table-bar|linkbox|preview)(?![\w-])/;
const INSIDE = /\.fn-(note|fo)(?![\w-])/;

interface Rule { selector: string; body: string }

/** Every style rule of [css], with the rules inside @media (and the like) lifted out; @keyframes are left out (they only run on what a rule names). */
function rulesOf(css: string): Rule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: Rule[] = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open < 0) break;
    let depth = 1, j = open + 1;
    while (j < text.length && depth > 0) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
    const head = text.slice(i, open).trim(), body = text.slice(open + 1, j - 1);
    if (head.startsWith('@keyframes')) { /* not a rule on a note */ }
    else if (head.startsWith('@')) out.push(...rulesOf(body));
    else out.push({ selector: head, body });
    i = j;
  }
  return out;
}

/** A selector list as separate selectors, split at the commas outside brackets (:is(a, b) stays whole). */
function selectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let k = 0; k < list.length; k++) {
    const c = list[k];
    if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--;
    else if (c === ',' && depth === 0) { out.push(list.slice(from, k).trim()); from = k + 1; }
  }
  out.push(list.slice(from).trim());
  return out.filter(Boolean);
}

const declarations = (body: string): string[] => body.split(';').map((d) => d.slice(0, Math.max(d.indexOf(':'), 0)).trim()).filter(Boolean);

/** What [css] breaks: each rule that reaches inside the foreignObject and sets a property that makes a layer. */
function breaks(css: string): string[] {
  const bad: string[] = [];
  for (const r of rulesOf(css)) {
    const inside = selectors(r.selector).filter((s) => INSIDE.test(s) && !OUTSIDE.test(s));
    if (!inside.length) continue;
    for (const prop of declarations(r.body)) if (isLayer(prop)) bad.push(`${inside[0]} { ${prop} }`);
  }
  return bad;
}

/** The properties set by the style attributes in [html], and the same for `style="..."` text in general. */
function inlineProps(html: string): string[] {
  return [...html.matchAll(/style="([^"]*)"/g)].flatMap((m) => declarations(m[1]));
}

// 1. The checker sees what it should: a rule that matches nothing proves nothing.
{
  const rules = rulesOf(NOTE_CSS);
  assert.ok(rules.length > 60, `the note styles were read (${rules.length} rules)`);
  const inside = rules.filter((r) => selectors(r.selector).some((s) => INSIDE.test(s) && !OUTSIDE.test(s)));
  assert.ok(inside.length > 40, `the rules for a note on the canvas were found (${inside.length})`);
  assert.ok(inside.some((r) => /\.fn-note \.fn-table th/.test(r.selector)), 'a rule on a table cell is one of them');
  assert.ok(rules.some((r) => /\.fn-editor-wrap/.test(r.selector) && /position/.test(r.body)), 'the editor does use position (and is not checked)');
  assert.ok(rules.some((r) => /^@/.test(r.selector) === false && /\.fn-player/.test(r.selector) && /position/.test(r.body)), 'the players do use position (and are not checked)');

  // inside a @media block, inside :is(), in a list with a clean selector first
  assert.deepEqual(breaks('.fn-note a { position: relative }'), ['.fn-note a { position }']);
  assert.deepEqual(breaks('.x, .fn-note .fn-p { color: red; Opacity: .5 }'), ['.fn-note .fn-p { Opacity }']);
  assert.deepEqual(breaks('@media (hover: hover) { .fn-note .fn-c { transform: none } }'), ['.fn-note .fn-c { transform }']);
  assert.deepEqual(breaks('.fn-note :is(th, td):hover { will-change: transform }'), ['.fn-note :is(th, td):hover { will-change }']);
  assert.deepEqual(breaks('.fn-fo { filter: blur(1px) }'), ['.fn-fo { filter }']);
  assert.deepEqual(breaks('.fn-note img { -webkit-transform: translateZ(0); mask-image: none }'), ['.fn-note img { -webkit-transform }', '.fn-note img { mask-image }'], 'a vendor form and a mask-* property');
  assert.deepEqual(breaks('.fn-note-extra { position: absolute } .fn-pagex .fn-note { color: red }'), [], 'a class that only starts with fn-note is another class');
  assert.deepEqual(breaks('.fn-editor .fn-pic { position: relative } .fn-measure { position: absolute }'), [], 'the editor and the measuring box are outside');
  assert.deepEqual(breaks('.fn-note .fn-p { color: red; margin: 0 } /* position: fixed */'), [], 'an allowed property and a comment are fine');
}

// 2. The rule: no note style that reaches inside the foreignObject makes a layer.
assert.deepEqual(breaks(NOTE_CSS), [], 'note styles inside the foreignObject (position, transform, opacity... make WebKit draw them in the wrong place)');

// 3. Styles set on the notes' elements while they are built: the tree's style attributes, for every sample note.
{
  const seen = new Set<string>();
  for (const s of [...NOTE_SAMPLES, ...RICH_SAMPLES]) for (const p of inlineProps(htmlOf(noteTree(typeof s === 'string' ? s : s.text)))) seen.add(p);
  assert.ok(seen.has('padding-left') || seen.has('text-align') || seen.has('width'), `the samples set some inline styles (${[...seen].join(', ')})`);
  assert.deepEqual([...seen].filter(isLayer), [], 'inline styles in the note tree');
  // sized pictures and tables, which no sample sets
  const sized = htmlOf(noteTree('![[a.png|200x100]]\n| a | b |\n| - | - |\n| 1 | 2 |'));
  assert.deepEqual(inlineProps(sized).filter(isLayer), [], 'inline styles of a sized picture or table');
  assert.deepEqual(inlineProps('<td style="position:absolute;width:3px">').filter(isLayer), ['position'], 'the inline check sees one');
}

// 4. The code that draws notes does not set such a property on an element it builds.
{
  for (const file of ['src/note/html.ts', 'src/mapview/noterender.ts', 'src/note/tablesize.ts']) {
    const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
    const set = [...code.matchAll(/\.style\.([a-zA-Z]+)\s*=/g)].map((m) => m[1].replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
    assert.deepEqual(set.filter(isLayer), [], `${file}: style properties set on note elements`);
    const css = [...code.matchAll(/(?:style|cssText)\s*[:=]\s*[`'"]([^`'"]*)[`'"]/g)].flatMap((m) => declarations(m[1]));
    assert.deepEqual(css.filter(isLayer), [], `${file}: style text`);
    const attrs = [...code.matchAll(/setProperty\(\s*['"]([a-z-]+)['"]/g)].map((m) => m[1]);
    assert.deepEqual(attrs.filter(isLayer), [], `${file}: setProperty`);
  }
}

console.log('note styles: nothing inside a foreignObject makes its own layer');
