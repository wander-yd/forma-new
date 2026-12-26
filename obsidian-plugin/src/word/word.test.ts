// Word files (src/word/): what says why a file is not shown, what may come out of one, and find. What a browser makes of a
// file is in smoke/word.mjs. Run with `npm test`.
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { foldQuery } from '../books/find';
import { findMatches } from './find';
import { WordError, type WordTrouble, openWord, wordTooBig } from './open';
import { linkOf, safeCss, safeSelector } from './safe';
import { makeWord, p } from './word.samples';

const why = (bytes: Uint8Array, phone = false): WordTrouble | 'opened' => {
  try { openWord(bytes, phone); return 'opened'; } catch (e) { return (e as WordError).why; }
};
const ole = (name: string): Uint8Array => Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, ...[...name].flatMap((c) => [c.charCodeAt(0), 0]), 0, 0]);

assert.equal(why(makeWord({ body: p('x') })), 'opened');
assert.equal(why(ole('WordDocument')), 'old', 'an old .doc, whatever it is called');
assert.equal(why(ole('EncryptedPackage')), 'locked', 'a file locked with a password');
assert.equal(why(strToU8('not a zip at all, but long enough to look at')), 'damaged');
assert.equal(why(new Uint8Array(0)), 'damaged');
assert.equal(why(makeWord({ body: p('x') }).slice(0, 200)), 'damaged', 'half a file (Word still writing it)');
assert.equal(wordTooBig(20 * 1024 * 1024 + 1, true), true);
assert.equal(wordTooBig(20 * 1024 * 1024 + 1, false), false);
assert.equal(wordTooBig(50 * 1024 * 1024 + 1, false), true);
assert.equal(why(zipSync({ 'word/document.xml': new Uint8Array(41 * 1024 * 1024) }), true), 'toobig', 'a small file that unpacks to too much');

async function words(): Promise<void> {
  const bomb = '<?xml version="1.0"?><!DOCTYPE a [<!ENTITY b "bbbbbbbb">]><a>&b;</a>';
  const files = openWord(makeWord({ body: p('x'), files: { 'word/x.xml': bomb } }), false).files;
  await assert.rejects(files['word/x.xml'].async('string'), (e: WordError) => e.why === 'damaged', 'entities of its own are not read');
  assert.match(String(await files['word/document.xml'].async('string')), /<w:body>/);
  assert.equal((openWord(makeWord({ body: p('x') }), false).files as Record<string, unknown>).constructor, undefined, 'a name in the zip is only that');
}
void words().catch((e) => { console.error(e); process.exitCode = 1; });

// ------------------------------------------------------------- links

for (const bad of ['javascript:alert(1)', 'JAVA\nSCRIPT:alert(1)', ' \u0001javascript:x', 'data:text/html,x', 'vbscript:x', 'file:///c:/x', 'obsidian://open', '//evil.example/x', 'evil.html', '', '#', 'about:blank']) {
  assert.equal(linkOf(bad), null, `no link: ${JSON.stringify(bad)}`);
}
assert.deepEqual(linkOf('https://a.example/x?y=1'), { web: 'https://a.example/x?y=1' });
assert.deepEqual(linkOf('mailto:a@b.example'), { web: 'mailto:a@b.example' });
assert.deepEqual(linkOf('#_Toc123'), { place: '_Toc123' });

// ------------------------------------------------------------- styles

for (const good of [
  'color: rgb(1, 2, 3); font-family: "Times New Roman", serif;',
  'content: "\\9 " counter(docx-num-1-0, decimal) ".\\9 ";',
  'background: var(--docx-rid1); --docx-rid1: url(blob:app://obsidian.md/1-2);',
  '--x: url("blob:http://localhost/1");',
  'transform: rotate(90deg); width: calc(100% - 2px);',
  'font-family: "url(http://not.code)";',
]) assert.equal(safeCss(good), true, good);
for (const bad of [
  'background: url("https://evil.example/x");',
  'background: url(//evil.example/x);',
  'background: u\\72l(https://evil.example/x);',
  '--a: u\\72l(https://evil.example/x);',
  'background: image-set("https://evil.example/x" 1x);',
  'background: -webkit-image-set("//evil.example/x" 1x);',
  'background: image("x.png");',
  'background: URL(data:image/png;base64,x);',
  '--a: ur/**/l(x);',
  '--a: "unclosed;',
  'background: url("blob:x\\") ; color: url(https://evil.example);',
  // The start of our own picture's address inside one quoted value, its end inside another: what lies between is real.
  `font-family: "url('blob:"; background-image: url("https://evil.example/x"); --z: "')";`,
  `--a: 'url("blob:'; background: url(https://evil.example/x); --b: '")';`,
]) assert.equal(safeCss(bad), false, bad);
assert.equal(safeSelector('.docx-wrapper > section.docx'), true);
assert.equal(safeSelector('p.docx_a\\:host'), true, 'a style that is only called so');
for (const bad of [':host', ':HOST(div)', '.a, :host-context(body) .b', '::slotted(*)', '.a::part(x)']) assert.equal(safeSelector(bad), false, bad);

// ------------------------------------------------------------- find

assert.deepEqual(findMatches(['The Harbour and the harbour', 'har', 'bour'], foldQuery('harbour'), 10), [{ line: 0, from: 4, to: 11 }, { line: 0, from: 20, to: 27 }], 'capitals do not matter; words do not run from one line into the next');
assert.deepEqual(findMatches(['午睡和記憶', 'a\tb'], foldQuery('記憶'), 10), [{ line: 0, from: 3, to: 5 }]);
assert.equal(findMatches(['a\tb'], foldQuery('a b'), 10).length, 1);
assert.equal(findMatches(['aaaa'], 'a', 3).length, 3);
assert.deepEqual(findMatches(['x'], '', 3), []);
assert.deepEqual(findMatches(['İstanbul x'], foldQuery('x'), 3), [{ line: 0, from: 9, to: 10 }], 'a letter that grows in lower case does not move the places');
