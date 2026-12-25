// The words of a clean copy (src/share/text.ts): what is on the screen stays, what is only behind it does not come along.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { NOTE_SAMPLES, RICH_SAMPLES } from '../note.samples';
import { inlineText, readInline, readMarkdown } from '../note/markdown';
import { stripHidden } from '../note/syntax/comments';
import type { Embed } from '../note/syntax/embed';
import { cleanNote, cleanTitle, cleanWords, nameOf, webAddress } from './text';

/** Pictures are numbered, files are named, anything else is words. */
const embeds = (e: Embed): Embed | string => (/\.png$/i.test(e.target) ? { target: '1.png', width: e.width, height: e.height } : /\.pdf/i.test(e.target) ? { target: 'plan.pdf', ...(e.alias === undefined ? {} : { alias: e.alias }) } : e.alias ?? nameOf(e.target));
const title = (s: string): string => cleanTitle(s, embeds);
const note = (s: string): string => cleanNote(s, embeds);

// ---- links: only the words, and web addresses
for (const [from, to] of [
  ['See [[Private/Diary|here]] now', 'See here now'],
  ['[[Private/Diary]]', 'Diary'],
  ['[[Private/Diary.md#Monday]]', 'Diary#Monday'],
  ['[[#^01KCTESTID0000000000000000|Trip]]', 'Trip'],
  ['[[Plans/Trip.forma#^01KCTESTID0000000000000000]]', 'Trip'],
  ['[[#^01KCTESTID0000000000000000]]', 'link'],
  ['[words](Private/Diary.md)', 'words'],
  ['[Private/My%20diary.md](Private/My%20diary.md)', 'My diary'],
  ['[words](obsidian://open?vault=Mine&file=Diary)', 'words'],
  ['open obsidian://open?vault=Mine&file=Diary', 'open link'],
  ['file:///C:/Users/me/diary.txt', 'link'],
  ['[mail me](mailto:me@example.com)', 'mail me'],
  ['https://example.com/a?b=1', 'https://example.com/a?b=1'],
  ['[in](https://me:secret@example.com/a)', '[in](https://example.com/a)'],
  ['[[Name]](https://example.com/a)', '[Name](https://example.com/a)'],
  ['**bold** and ==[[A/B|marked]]==', '**bold** and ==marked=='],
  ['`[[Private/Diary]]` stays code', '`[[Diary]]` stays code'],
  ['a ![[Private/Plan]] b', 'a Plan b'],
  ['a ![[Private/Plan|our plan]] b', 'a our plan b'],
  ['<mark class="hl-red" title="secret">red</mark>', '<mark class="hl-red">red</mark>'],
  ['before <!-- secret --> after', 'before  after'],
  ['before %%secret%% after', 'before  after'],
] as const) {
  // (A note writes an address typed as such as [address](address), as its editor does.)
  const same = (a: string, b: string, of: string): void => assert.equal(a.replace(/\[(https:[^\]]*)\]\(\1\)/g, '$1').replace(/\s+/g, ' '), b.replace(/\s+/g, ' '), of);
  same(title(from), to, `a title: ${from}`);
  same(note(from), to, `a note: ${from}`);
  same(note(`- ${from}`), `- ${to}`, `an item: ${from}`);
  same(note(`| a | b |\n| --- | --- |\n| ${from.replace(/\|/g, '\\|')} | x |`), `| a | b |\n| --- | --- |\n| ${to} | x |`, `a cell: ${from}`);
}
assert.equal(webAddress('javascript:alert(1)'), null);
assert.equal(webAddress('Private/Diary'), null);

// ---- comments, wherever they are; Forma's own marks stay
assert.equal(note('a\n<!-- one\ntwo -->\nb'), 'a\n\nb');
assert.equal(note('a\n<!-- never closed\nb'), 'a\n');
assert.equal(note('a <!-- never closed\nb'), 'a\nb', 'among words: the rest of its line');
assert.equal(note('```\n<!-- secret -->x\n```'), '```\nx\n```');
assert.equal(note('a <!<!-- x -->-- secret --> b'), 'a  b', 'one that is made by taking another out');
assert.equal(note('a\n%%\nsecret\n%%\nb'), 'a\n\nb');
assert.equal(note('100%% sure'), '100%% sure');
// (Found by the review of S1.) A comment is found as it is read, from left to right: ` in it is no code, and it may open and close anywhere.
for (const [from, to] of [
  ['a %%call `foo` SECRET%% b', 'a  b'],
  ['it`s %%SECRET%% b', 'it`s  b'],
  ['a %%SECRET\nSECRET2%% b', 'a  b'],
  ['- %%\n  SECRET\n  %%\n- b', '- \n- b'],
  ['> %%\n> SECRET\n> %%', '> '],
  ['%%\nx\n%% shown %%SECRET%% end', ' shown  end'],
  ['a\n%%call `foo` SECRET%%\nkeep me\nmore %%x%% z', 'a\n\nkeep me\nmore  z'],
  ['%%\n```\nSECRET\n```\n%%\nb', '\nb'],
  ['a `%%x%%` b', 'a `%%x%%` b'],
  ['```\n%%x%%\n<!--\n```\nrest of note', '```\n%%x%%\n<!--\n```\nrest of note'],
  ['use `<!--` to open and `-->` to close', 'use `<!--` to open and `-->` to close'],
  ['`a <!-- SECRET --> b`', '`a  b`'],
  ['\t```\n%%SECRET%%', '\t```\n'], ['    ```\n<!-- SECRET', '    ```\n'], // (four spaces: Forma reads words, no code block)
  ['%<!-- x -->%SECRET%%', ''],
  ['\\<!-- x -->[b](c) \\\\%%x%%d', '[b](c) \\\\d'],
  // In a table a comment stays in its cell: a bar is never in one, and Forma shows what is left open as words.
  ['| a%% | b |\n|---|---|\n| c | %%d |', '| a%% | b |\n|---|---|\n| c | %%d |'],
  ['a%% | b\n---|---\nc | %%d', 'a%% | b\n---|---\nc | %%d'],
  ['| h | i |\n|---|---|\n| x <!-- y | z |', '| h | i |\n|---|---|\n| x | z |'],
  ['| h %%SECRET%% | i |\n|---|---|\n| <!-- SECRET -->x | z |', '| h  | i |\n|---|---|\n| x | z |'],
] as const) assert.equal(stripHidden(from).replace(/ +\|/g, ' |'), to.replace(/ +\|/g, ' |'), JSON.stringify(from));

// ---- an address of this computer, with all its folders
for (const [from, to] of [
  ['see file:///home/me/SECRET (old)/tax.pdf', 'see link'], ['file:///C:/My SECRET/x.pdf', 'link'], ['see file:C:\\SECRET docs\\a b.txt', 'see link'],
  ['obsidian:open?file=SECRET one&vault=SECRET two', 'link'], ['`cat file:///a b/SECRET`', '`cat link`'], ['Profile: x, file: y, Obsidian: 好', 'Profile: x, file: y, Obsidian: 好'],
  // Its folders may read as something else: bold, a link, a picture. And any app but the web may have an address of this device.
  ['file:///home/me/_private_/SECRET x', 'link'], ['see file:///C:/a/**SECRET** b/c', 'see link'], ['file:///home/a b [[X/SECRET]] z', 'link'], ['see fi**le:///SECRET**/a', 'see link'],
  ['vscode://file/SECRET', 'link'], ['看onenote:///C:\\Users\\SECRET', '看link'], ['1smb://host/SECRET', 'link'],
] as const) for (const out of [title(from), note(from)]) assert.equal(out, to, from);
assert.equal(title('see file:///a ![[Pics/cat.png]] b'), 'see link');
assert.equal(webAddress('https://h.com/?u=file:///home/SECRET'), 'https://h.com/?u=link');
assert.equal(webAddress('https://h.com/?u=file%3A%2F%2F%2Fhome%2FSECRET'), 'https://h.com/?u=link');
assert.equal(webAddress('https://h.com/?u=https%3A%2F%2Fe.com%2Fa'), 'https://h.com/?u=https%3A%2F%2Fe.com%2Fa');

// ---- a name and password in an address, however it is written
for (const s of ['`https://me:SECRET@example.com`', '```\ngit clone https://me:SECRET@example.com/a.git\n```', '[[https://me:SECRET@h.com/a]]', '![[https://me:SECRET@h.com/a]]', '<https://me:SECRET@h.com>', 'postgres://me:SECRET@h/db', 'http://h/a?next=https://u:SECRET@z.com', '[x](http://h/a?next=https%3A%2F%2Fu%3ASECRET%40z.com%2Fb)', '![[plan.pdf|https://me:SECRET@h.com]]', '![[plan.pdf|file:///home/me/SECRET x]]', '![[note|file:///SECRET]]',
  '[https://me:SECRET@h.com](https://me:SECRET@h.com)', '| https://me:SECRET@h.com | b |\n| --- | --- |\n| `ftp://SECRET@h` | c |']) {
  for (const out of [title(s), note(s), cleanWords(s)]) assert.ok(!out.includes('SECRET'), `${s} -> ${out}`);
}
const coloured = '| <!--bg:yellow--><!--w:120-->a | b |\n| --- | --- |\n| <!--bg:secret-->1 | 2 |';
assert.equal(note(coloured), '| <!--bg:yellow--><!--w:120-->a | b |\n| --- | --- |\n| 1 | 2 |');

// ---- a table's hidden cells, the word after ```, a line's id
assert.equal(note('| a | b |\n| --- | --- |\n| 1 | 2 | secret |'), '| a | b |\n| --- | --- |\n| 1 | 2 |');
assert.equal(note('```js secret words\nx\n```'), '```\nx\n```');
assert.equal(note('```js\n[[Private/Diary]] [[ -f /etc/x ]]\n```'), '```js\n[[Diary]] [[ -f /etc/x ]]\n```');
assert.equal(note('- [x] done ^k3x9ab'), '- [x] done');
// A plain Node shows such words, and so does code (found by the review of S1).
assert.equal(title('area m ^squared'), 'area m ^squared');
assert.equal(note('```\nfoo ^abc123\n```'), '```\nfoo ^abc123\n```');
assert.equal(note('![](https://example.com/secret.png)').includes('secret'), false, 'an address behind no words is not seen');

// ---- pictures and files
assert.equal(note('![[Pics/cat.png|300x200]]<!--crop:0.1,0,0,0-->'), '![[1.png|300x200]]');
assert.equal(note('![[Files/plan.pdf#page=2]]'), '![[plan.pdf]]');
assert.equal(note('\t![[Private/Plan]]'), '\tPlan');
assert.equal(note('words ![[Pics/cat.png|300]] words'), 'words cat.png words', 'a note draws a picture among words as words');
assert.equal(title('a ![[Pics/cat.png|300x200]] **b** ![[Pics/dog.png]]'), 'a ![[1.png|300x200]] **b** ![[1.png]]');
assert.equal(title('`![[Pics/cat.png]]`'), '`![[cat.png]]`');
assert.equal(title('https://example.com/![[Pics/cat.png]]'), '[https://example.com/](https://example.com/)![[1.png]]');
assert.equal(title('| ![[Pics/cat.png]] | [[Private/Diary\\|x]] |'), '| cat.png | x |');
assert.equal(cleanWords('To ![[Pics/cat.png]] [[A/B]]'), 'To cat.png B');

// ---- what has nothing to hide looks the same, with the same words, and comes out the same the second time
for (const { name, text } of [...NOTE_SAMPLES, ...RICH_SAMPLES]) {
  const shape = (s: string): unknown => readMarkdown(s).blocks.map((b) => [b.type, 'depth' in b ? b.depth : 0, b.type === 'item' ? [b.style, b.checked, b.wip] : 0,
    'content' in b ? inlineText(b.content) : b.type === 'table' ? b.rows.map((r) => r.map(inlineText)) : b.type === 'code' ? b.text : 0]);
  const plain = !/\[\[|!\[|obsidian:|mailto:|\]\(/.test(text), once = note(text);
  if (plain) assert.deepEqual(shape(once), shape(text), `a note as it was: ${name}`);
  assert.equal(note(once), note(note(once)), `clean stays clean: ${name}`);
}
for (const s of ['Plain words', 'a * b _ c', '1. first', '# heading', '**b** *i* ~~s~~ <u>u</u>', 'C:\\Users', 'a\\*b', '50% <b>x</b>', '中文 **粗** 字']) {
  assert.equal(inlineText(readInline(title(s))), inlineText(readInline(s)), s);
}

// ---- a very long word (a pasted key) takes no longer than its length says (the review of S1: 90,000 letters took 16 s)
for (const s of ['a1b2'.repeat(22500), 'a-1.'.repeat(22500)]) {
  const from = performance.now();
  assert.equal(title(s), s);
  note(s);
  assert.ok(performance.now() - from < 3000, `${Math.round(performance.now() - from)} ms`);
}

// ---- random texts: no link but to the web, no comment, no secret word, whatever stands next to what
{
  const bits = ['[[Zq/Zq|a]]', '![[Zq/Zq.png|300]]', '![[Zq/Zq]]', '[b](Zq/Zq.md)', '[b](https://e.com/x "Zq")', '<!--Zq-->', '<!--', '-->', '%%Zq%%', '%%', '**', '*', '`', '``', '==', '~~', '|', '\\', '!', '[', ']', '(', ')',
    '[[', ']]', '![[', ' ', ' ', 'word', '\n', '\n- ', '\n# ', '\n> ', '\n| a | b |\n| --- | --- |\n| ', '\n```\n', 'https://e.com', 'obsidian://Zq', '<mark class="Zq">', '</mark>', '<br>', ' ^zqzqzq', '\t', 'file:///x/y Zw', 'file:///_Yq/_ **Yq/** [[Yq/a]] `Yq/`', 'https://u:Zw@h.com', '![[a.pdf|https://u:Zw@h.com]]', '%%Zw', '\n%%\nZq/Zq\n%%\n'];
  let seed = 7;
  const next = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  // A folder ("Zq/") only shows where it was typed as words (a link that is not closed): then it was on the screen.
  const shown = (s: string): string => s.split('\n').map((l) => inlineText(readInline(l))).join('\n') + readMarkdown(s).blocks.map((b) => ('content' in b ? inlineText(b.content) : b.type === 'code' ? b.text : b.type === 'table' ? b.rows.flat().map(inlineText).join('\n') : '')).join('\n');
  const runs = Number(process.env.N ?? 3000);
  for (let n = 0; n < runs; n++) {
    const text = Array.from({ length: 1 + next(12) }, () => bits[next(bits.length)]).join('');
    for (const [how, out] of [['title', title(text)], ['note', note(text)]] as const) {
      if (!shown(text).includes('Zq/')) assert.ok(!out.includes('Zq/'), `${how}: ${JSON.stringify(text)} -> ${JSON.stringify(out)}`);
      assert.ok(!out.includes('Yq/'), `a folder, ${how}: ${JSON.stringify(text)} -> ${JSON.stringify(out)}`);
      assert.ok(!/u:Zw@/.test(out), `a login, ${how}: ${JSON.stringify(text)} -> ${JSON.stringify(out)}`);
      for (const b of readMarkdown(out).blocks) {
        for (const r of 'content' in b ? b.content : b.type === 'table' ? b.rows.flat(2) : []) assert.ok(r.href === undefined || webAddress(r.href) === r.href, `${how}: ${JSON.stringify(text)} -> ${JSON.stringify(out)}`);
        if (b.type === 'embed') assert.ok(['1.png', 'plan.pdf'].includes(b.target), `${how}: ${JSON.stringify(text)} -> ${JSON.stringify(out)}`);
      }
      if (how === 'title') for (const line of out.split('\n')) for (const r of readInline(line)) assert.ok(r.href === undefined || webAddress(r.href) === r.href, `${how}, a line: ${JSON.stringify(text)} -> ${JSON.stringify(out)}`);
    }
  }
}

console.log('share/text: the words of a clean copy ok');
