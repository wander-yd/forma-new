// HTML from other apps pasted into a note (src/note/pasted.ts, htmltree.ts, tohtml.ts): note editor PR 4. Run with `npm test`.
//
// The promise: structure comes across (headings, bold, italic, lists with their levels, tables with their cell colours,
// links, code) and style does not (font, size, colour, Word's mso-* noise, layout tables, scripts). What goes in comes
// back out of the Markdown writer and reads the same (every sample is round-tripped).

import assert from 'node:assert/strict';
import { ONENOTE, ONENOTE_CONTAINERS, ONENOTE_CONTAINERS_TEXT, ONENOTE_SIDE_BY_SIDE, WORD, WORD_LISTS, CHATGPT, CHATGPT_TEXT, WEB, ARTICLE, ONENOTE_TODOS, ONENOTE_TODO_ICON, ONENOTE_TICKED, ONENOTE_TICKED_ICON } from './pasted.samples';
import { htmlToBlocks, htmlToMarkdown, oneNoteContainers, pastedMarkdown } from './pasted';
import { blocksToHtml } from './tohtml';
import { parseHtml } from './htmltree';
import { Block, keyOf, readMarkdown, writeMarkdown } from './markdown';
import { clipToText, clipHtml, textToClipAs } from '../paste';
import { textToNote } from './model';

const md = (html: string): string => htmlToMarkdown(html);
const table = (text: string): Extract<Block, { type: 'table' }> =>
  readMarkdown(text).blocks.find((b): b is Extract<Block, { type: 'table' }> => b.type === 'table')!;

// 1. OneNote: headings, a list that OneNote splits in two (the second part begins at 4), an <ol type=a> straight inside
// an <ol> (levels from the nesting), no font, size or colour, the OneNote page link dropped but its words kept.
{
  const out = md(ONENOTE);
  const before = out.slice(0, out.indexOf('| Task'));
  assert.equal(before, [
    '# Final Deliverable',
    '1. Toolkit Prototype',
    '2. Module Draft',
    '3. Manual',
    '4. **Documented shared decision log**',
    '',
    '# Milestones',
    '1. an initial prototype',
    '\ta. Mood board',
    '\tb. Material board',
    '2. a revised working prototype with module drafts',
    '\ta. Revised working prototype',
    '\tb. Module draft',
    '# Gantt Chart',
    '',
    '',
  ].join('\n'));
  assert.doesNotMatch(out, /Aptos|pt|1E4E79|onenote:|style|<span/, 'no style or link noise');
  const t = table(out);
  assert.deepEqual(t.rows.map((r) => r.map((c) => c.map((x) => x.text).join(''))), [
    ['Task', 'W1', 'W2'],
    ['Agreement, Payment and Mile stones', '', ''],
    ['an initial prototype', '', ''],
  ]);
  // The highlighted cells keep their colour as the palette's nearest (yellow, and gold #FFC000), the others have none.
  assert.deepEqual(t.fill, [[null, null, null], [null, 'yellow', null], [null, null, 'yellow']]);
}

// 2. Word: MsoNormal paragraphs, o:p, bold and italic; a table whose cells hold centred paragraphs.
{
  assert.equal(md(WORD), [
    '**Table 1**',
    '*Table of Concepts and Operational Definition*',
    '| Variable | Conceptual Definition |',
    '| --- | --- |',
    '| Intervention (Task breakdown) | Breaking a task into smaller subtasks. |',
    '| Motivation | Drive to engage in goal-directed behaviour. |',
  ].join('\n'));
}

// 3. Word's lists (paragraphs with mso-list, the marker in an ignored span): levels, letters and roman numerals, bullets.
{
  assert.equal(md(WORD_LISTS), [
    '1. Final deliverable',
    '\ta. Toolkit prototype',
    '\t\ti. Mood board',
    '\t\tii. Material board',
    '\tb. Module draft',
    '2. Manual',
    '',
    '- **Bold** bullet',
    '- Second bullet',
  ].join('\n'));
}

// 4. ChatGPT: the HTML table reads the same as its Markdown text.
{
  assert.equal(keyOf(readMarkdown(md(CHATGPT)).blocks), keyOf(readMarkdown(CHATGPT_TEXT).blocks));
  assert.deepEqual(table(md(CHATGPT)).align, [null, 'right', 'right', null], 'alignment comes across');
}

// 5. A web page: layout tables are not tables, links keep their address (absolute ones), no script, style or hidden text.
{
  const out = md(WEB);
  assert.match(out, /\[(\*\*)?Español(\*\*)?\]\(https:\/\/www\.math\.com\/tables\/es-tables\.htm\)/);
  assert.match(out, /^\[(\*\*)?General Math(\*\*)?\]\(https:\/\/www\.math\.com\/tables\/general\/index\.htm\)$/m, 'a menu entry is a line of its own');
  assert.match(out, /^\[Number Notation\]\(https:\/\/www\.math\.com\/tables\/general\/numnotation\.htm\)$/m);
  assert.match(out, /^Relative link$/m, 'a link with no address of its own shows as text');
  assert.doesNotMatch(out, /relative\.htm|alert|color: red|hidden text|scroll-behavior|<font|\| ---/);
  assert.ok(!readMarkdown(out).blocks.some((b) => b.type === 'table'), 'the layout tables are gone');
}

// 6. An article: heading (no bold inside it), inline style as marks, a link, nested bullets.
assert.equal(md(ARTICLE), [
  '## Trip plan',
  'Pack **light**, and *book early* at [the fares page](https://example.com/fares).',
  '- Passport',
  '- Charger',
  '\t- USB-C',
  'Second paragraph.',
].join('\n'));

// 7. Marks from tags and from style; Google Docs' <b style="font-weight:normal"> wrapper is not bold; a link is not "underlined".
{
  assert.equal(
    md('<p><span style="font-weight:700">b</span> <span style="font-style:italic">i</span> <span style="text-decoration:underline">u</span> <span style="text-decoration:line-through">s</span> <span style="background:yellow">h</span> <code>c</code></p>'),
    // A highlight keeps its own colour (decided 2026-12-15, highlight.test.ts).
    '**b** *i* <u>u</u> ~~s~~ <mark style="background: #ffff00">h</mark> `c`',
  );
  assert.equal(md('<b style="font-weight:normal" id="docs-internal-guid-1"><p dir="ltr"><span style="font-weight:700">Bold</span><span> plain</span></p></b>'), '**Bold** plain');
  assert.equal(md('<a href="https://a.b/c" style="color:blue;text-decoration:underline">t</a>'), '[t](https://a.b/c)');
  // Only words are highlighted: a paragraph's background, white and grey are not highlights.
  assert.equal(md('<p style="background:yellow">x</p>'), 'x');
  assert.equal(md('<p><span style="background-color:#f5f5f5">x</span><span style="background:white">y</span></p>'), 'xy');
  assert.equal(md('<p><span style="mso-highlight:yellow">m</span></p>'), '<mark style="background: #ffff00">m</mark>');
}

// 8. Lists: items with paragraphs inside, nesting inside an item, start numbers, list types.
{
  assert.equal(md('<ul><li><p>a</p></li><li><p>b</p><ul><li>c</li></ul></li></ul>'), '- a\n- b\n\t- c');
  assert.equal(md('<ol start="5"><li>x</li><li>y</li></ol>'), '5. x\n6. y');
  assert.equal(md('<ol type="I"><li>x</li><li>y</li></ol>'), 'I. x\nII. y');
  assert.equal(md('<ul><li>a<li>b</ul>'), '- a\n- b', 'unclosed <li> ends at the next one');
  assert.equal(md('<p>before</p><ul><li>a</li></ul><p>after</p>'), 'before\n- a\nafter');
}

// 9. Tables: header cells, alignment, line breaks in a cell, spans, a one-cell table is a layout.
{
  assert.equal(md('<table><tr><th>A</th><th>B</th></tr><tr><td>1<br>2</td><td><p>x</p><p>y</p></td></tr></table>'),
    '| A | B |\n| --- | --- |\n| 1<br>2 | x<br>y |');
  assert.equal(md('<table><tr><td colspan="2">wide</td></tr><tr><td>a</td><td>b</td></tr></table>'),
    '| wide |  |\n| --- | --- |\n| a | b |');
  assert.equal(md('<table><tr><td>only</td></tr></table>'), 'only');
  assert.equal(md('<table><tr><td>a | b</td><td>c</td></tr><tr><td>d</td><td>e</td></tr></table>'), '| a \\| b | c |\n| --- | --- |\n| d | e |');
}

// 10. Code, blank lines, line breaks, entities, text that looks like Markdown stays text.
{
  assert.equal(md('<pre>line1\n  line2</pre>'), '```\nline1\n  line2\n```');
  assert.equal(md('<p>a</p><p>&nbsp;</p><p>&nbsp;</p><p>b</p>'), 'a\n\nb', 'one blank line at most');
  assert.equal(md('<p>&nbsp;</p><p>a</p><p>&nbsp;</p>'), 'a', 'none at the ends');
  assert.equal(md('<p>&nbsp;&nbsp;indented</p>'), 'indented');
  assert.equal(md('<p>a<br>b</p>'), 'a\nb');
  assert.equal(md('<p>Tom &amp; &quot;Jerry&quot; &#8211; &#x2022;</p>'), 'Tom & "Jerry" – •');
  const hard = md('<p>1. not a list</p><p>*star*</p><p># not a heading</p><p>- not a bullet</p>');
  assert.deepEqual(readMarkdown(hard).blocks.map((b) => b.type), ['paragraph', 'paragraph', 'paragraph', 'paragraph']);
}

// 11. Everything written reads back the same blocks (the writer and the reader agree), for every sample.
for (const [name, html] of Object.entries({ ONENOTE, WORD, WORD_LISTS, CHATGPT, WEB, ARTICLE })) {
  const blocks = htmlToBlocks(html);
  assert.ok(blocks.length > 0, name);
  const text = writeMarkdown({ blocks }, { fresh: true });
  assert.equal(keyOf(readMarkdown(text).blocks), keyOf(blocks), `${name} reads back as it was made`);
}

// 12. Nothing in, nothing hostile out: scripts, handlers, javascript: links, comments and hidden text never reach the note.
{
  const out = md('<p onclick="x()">a<script>evil()</script><!-- c --><a href="javascript:alert(1)">b</a><a href="data:text/html,x">c</a><a href="onenote:#p">d</a><span hidden>h</span><span style="display:none">i</span></p>');
  assert.equal(out, 'abcd');
}

// 13. Messy HTML never throws and always ends: random tag soup, deep nesting, a huge page.
{
  let seed = 7;
  const rand = (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const bits = ['<p>', '</p>', '<div>', '</div>', '<table>', '<tr>', '<td>', '</td>', '</tr>', '</table>', '<ul>', '<ol>', '<li>', '</li>', '</ul>', '<b>', '</b>', '<a href="https://x.y">', '</a>', 'text ', '&nbsp;', '<br>', '<', '>', '&', '<!--', '-->', '<pre>', '</pre>', '<h1>', '</h1>', '<th>', '<![if x]>'];
  for (let i = 0; i < 400; i++) {
    let s = '';
    for (let j = rand(60); j >= 0; j--) s += bits[rand(bits.length)];
    const blocks = htmlToBlocks(s);
    const text = writeMarkdown({ blocks }, { fresh: true });
    if (blocks.length === 0) assert.equal(text, '', `soup ${i} is empty: ${s}`);
    else assert.equal(keyOf(readMarkdown(text).blocks), keyOf(blocks), `soup ${i} reads back: ${s}`);
  }
  assert.ok(md('<div>'.repeat(5000) + 'deep' + '</div>'.repeat(5000)).includes('deep'));
  assert.ok(md('<p>x</p>'.repeat(50000)).length > 0);
  assert.equal(parseHtml('<p>a').kids.length, 1);
}

// 14. When does a paste use the HTML? Only when it adds something to the plain text.
{
  assert.equal(pastedMarkdown(undefined, 'x'), null, 'no HTML');
  assert.equal(pastedMarkdown('<p>one</p><p>two</p>', 'one\n\ntwo'), null, 'plain paragraphs: the text says it all');
  assert.equal(pastedMarkdown('<div style="color:red"><div>  indented</div><div>code</div></div>', '  indented\ncode'), null, 'an editor\'s coloured text keeps its spaces');
  assert.equal(pastedMarkdown('<img src="data:image/png;base64,AAAA" alt="words in the picture">', 'words'), null, 'a picture alone');
  assert.equal(pastedMarkdown('<ul><li>a</li><li>b</li></ul>', 'a\nb'), '- a\n- b');
  assert.equal(pastedMarkdown('<p>see <a href="https://a.b">this</a></p>', 'see this'), 'see [this](https://a.b)', 'a link is more than plain');
  assert.equal(pastedMarkdown('<p><b>bold</b></p>', 'bold'), '**bold**');
  // Forma's own HTML (the editor's copy, or the map's) pastes from the Markdown text instead.
  assert.equal(pastedMarkdown('<meta charset="utf-8"><div data-pm-slice="1 1 []"><div class="fn-li">x</div></div>', '- x'), null);
  assert.equal(pastedMarkdown('<div data-forma="1"><ul><li>x</li></ul></div>', '- x'), null);
  assert.equal(pastedMarkdown('x'.repeat(3_000_000), 'x'), null, 'a huge page is not read');
}

// 15. Copy out: a note's HTML has real lists, tables and marks (and carries Forma's marker), and reads back into the same blocks.
{
  const note = [
    '# Plan', 'Some **bold**, *it*, ==hi==, ~~old~~, <u>under</u>, `code` and [a link](https://example.com/a?b=1&c=2).',
    '1. one', '\ta. sub', '\ta. two', '- dot', '\t- deeper', '- [ ] todo', '- [x] done',
    '| A | B |', '| :--- | ---: |', '| <!--bg:blue-->x | y<br>z |', '```', 'a < b', '```',
  ].join('\n');
  const blocks = readMarkdown(note).blocks;
  const html = blocksToHtml(blocks);
  assert.match(html, /^<div data-forma="1">/);
  assert.match(html, /<h1>Plan<\/h1>/);
  assert.match(html, /<ol type="1"><li>one<ol type="a"><li>sub<\/li><li>two<\/li><\/ol><\/li><\/ol>/);
  assert.match(html, /<ul><li>dot<ul><li>deeper<\/li><\/ul><\/li>/);
  assert.match(html, /<td style="[^"]*background-color:#[0-9a-f]{6}/, 'a coloured cell is a solid colour');
  assert.match(html, /<a href="https:\/\/example\.com\/a\?b=1&amp;c=2">a link<\/a>/);
  assert.doesNotMatch(html, /<script|on\w+=/);
  // The checkboxes: a to-do shows its box as a character.
  assert.match(html, /☐ todo/);
  assert.match(html, /☑ done/);
  // In HTML a to-do's box is a character; it reads back as a to-do.
  assert.equal(keyOf(htmlToBlocks(html)), keyOf(blocks), 'exported HTML imports as the same note');
  assert.equal(blocksToHtml([{ type: 'paragraph', depth: 0, content: [{ text: '<script>x</script> & "q"' }] }]), '<div data-forma="1"><p>&lt;script&gt;x&lt;/script&gt; &amp; "q"</p></div>');
}

// 16. Forma's own copy of a note: the text carries the whole note (it was only the first line), the HTML is the formatted note.
{
  const a = textToNote('Title\n- one\n- **two**');
  const b = textToNote('Second');
  assert.equal(clipToText({ topics: [a], relationships: [] }), 'Title\n- one\n- **two**');
  assert.equal(clipToText({ topics: [a, b], relationships: [] }), 'Title\n- one\n- **two**\n\n\nSecond', 'several notes: a gap of two blank lines, as "separate notes" reads them');
  assert.match(clipHtml({ topics: [a], relationships: [] })!, /<strong>two<\/strong>/);
  assert.equal(clipHtml({ topics: [{ id: 'x', title: 'a branch' }], relationships: [] }), null, 'branches stay plain text');
}

// 17. Review fixes (PR 80).
{
  // Word's bullets at levels 2 and 3 are "o" and "§" with no full stop: bullets, not the letter o.
  const bullet = (level: number, mark: string, text: string): string =>
    `<p class=MsoListParagraph style='mso-list:l0 level${level} lfo1'><![if !supportLists]><span style='font-family:"Courier New"'><span style='mso-list:Ignore'>${mark}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span></span><![endif]>${text}<o:p></o:p></p>`;
  assert.equal(md(bullet(1, '·', 'top') + bullet(2, 'o', '<b>sub</b>') + bullet(3, '§', 'third')), '- top\n\t- **sub**\n\t\t- third');
  // Code copied from an editor (VS Code: lines as divs in a monospace block with white-space: pre) keeps its indents.
  const vscode = `<meta charset='utf-8'><div style="color: #d4d4d4;background-color: #1e1e1e;font-family: Consolas, 'Courier New', monospace;font-weight: normal;font-size: 14px;line-height: 19px;white-space: pre;"><div><span style="color: #569cd6;">function</span><span style="color: #d4d4d4;"> f() {</span></div><div><span style="color: #d4d4d4;">    </span><span style="color: #6a9955;font-style: italic;">// note</span></div><div><span style="color: #d4d4d4;">    return a * b;</span></div><div><span style="color: #d4d4d4;">}</span></div></div>`;
  assert.equal(md(vscode), '```\nfunction f() {\n    // note\n    return a * b;\n}\n```');
  // An empty line written as <div><br></div> (Gmail, Outlook) is a blank line.
  assert.equal(md('<div><b>a</b></div><div><br></div><div>b</div>'), '**a**\n\nb');
  // Copy out: a paragraph under a list item stays inside it, and the list goes on nested.
  const nested = blocksToHtml(readMarkdown('- a\n\tmore about a\n\t- b').blocks);
  assert.equal(nested, '<div data-forma="1"><ul><li>a<p style="margin-left:24px">more about a</p><ul><li>b</li></ul></li></ul></div>');
  assert.equal(keyOf(htmlToBlocks(nested)), keyOf(readMarkdown('- a\n\tmore about a\n\t- b').blocks));
}

console.log('ok - pasted HTML');

// 12. OneNote desktop, several note containers selected: each container is a note of its own. The text keeps them apart
// with a gap of two blank lines, so "Paste as separate notes" (a block per gap) makes one note box per container; an
// empty line inside a container does not split it. A copy of one container is read as before.
{
  const text = pastedMarkdown(ONENOTE_CONTAINERS, ONENOTE_CONTAINERS_TEXT);
  assert.equal(text, 'Buy milk\n\n- eggs\n- bread\n\n\nCall Sam\nabout the lease\n\n\n# Ideas');
  const clip = textToClipAs(text!, 'separate');
  assert.equal(clip.topics.length, 3, 'three containers, three notes');
  assert.equal(textToClipAs(text!, 'note').topics.length, 1);
  // Plain paragraphs only (no formatting to read): the containers still decide the notes.
  const plainOnly = ONENOTE_CONTAINERS.replace(/<ul[\s\S]*?<\/ul>/, '').replace(/<h1[\s\S]*?<\/h1>/, '<p>Ideas</p>');
  assert.equal(textToClipAs(pastedMarkdown(plainOnly, 'x')!, 'separate').topics.length, 3);
  // Words outside the containers would be lost by reading only the containers: then the paste is read as one flow.
  const stray = ONENOTE_CONTAINERS.replace('</div>\n\n</div>\n<!--EndFragment-->', '</div>\n\n<p>Loose line</p></div>\n<!--EndFragment-->');
  assert.notEqual(stray, ONENOTE_CONTAINERS);
  assert.equal(oneNoteContainers(stray), null);
  assert.match(htmlToMarkdown(stray), /Loose line/);
  // One container: nothing to tell apart.
  assert.notEqual(pastedMarkdown(ONENOTE, ''), null);
  assert.doesNotMatch(pastedMarkdown(ONENOTE, '')!, /\n\n\n[^\n]/);
}

// 13. OneNote, containers side by side (the owner's real copy, 12-23): a table that only places them holds them, one a
// cell. Each is a note of its own, also on the browser's cleaned-up copy (no head), and a heading's list keeps its
// numbers after a sub-list (the <ul> around them has no item of its own, so it is not a level).
{
  const head = '<meta name=Generator content="Microsoft OneNote 15">';
  for (const html of [ONENOTE_SIDE_BY_SIDE, head + ONENOTE_SIDE_BY_SIDE]) {
    const text = pastedMarkdown(html, '')!;
    const notes = textToClipAs(text, 'separate').topics;
    assert.equal(notes.length, 5, text);
    assert.deepEqual(text.split('\n\n\n').map((t) => t.split('\n')[0]), ['# Alpha', '# Beta', '# Gamma', '# Delta', '# Epsilon']);
    assert.match(text, /# Gamma\n1\. first\n\ta\. under first\n2\. second/);
    assert.match(text, /\| Name \| Price \|/);
  }
  // Side by side, plain lines only: still a placing table, not a table of data.
  const plain = ONENOTE_SIDE_BY_SIDE.replace(/<h1[^>]*>(\w+)<\/h1>\s*<ol[^>]*>[\s\S]*?<\/ol>/g, '<p>$1</p>');
  assert.equal(textToClipAs(pastedMarkdown(plain, '')!, 'separate').topics.length, 5);
  // Only the two that stand side by side.
  const two = ONENOTE_SIDE_BY_SIDE.slice(0, ONENOTE_SIDE_BY_SIDE.indexOf('<div style="direction:ltr;margin-top:1.4in')).replace(/<h1[^>]*>(\w+)<\/h1>\s*<ol[^>]*>[\s\S]*?<\/ol>/g, '<p>$1</p>') + '</div></div>';
  assert.equal(pastedMarkdown(two, ''), 'Alpha\n\n\nBeta');
}

// 16. OneNote's To Do tag (a small picture at the start of a line) pastes as a task box; other tag icons are dropped.
{
  const onenote = (body: string): string => `<div style="direction:ltr;border-width:100%">${body}</div>`;
  const out = '1. Plain item\n2. [ ] Check the form\n\ta. [ ] first paper\n\tb. [ ] second paper';
  assert.equal(md(ONENOTE_TODOS), out);
  assert.equal(pastedMarkdown(ONENOTE_TODOS, 'Plain item\nCheck the form\nfirst paper\nsecond paper'), out);
  // A tagged line that is not in a list.
  assert.equal(md(onenote(`<p style="margin:0in">${ONENOTE_TODO_ICON}&nbsp;<span>buy milk</span></p><p>after</p>`)), '- [ ] buy milk\nafter');
  // A bulleted one.
  assert.equal(md(onenote(`<ul><li>${ONENOTE_TODO_ICON}&nbsp;eggs</li></ul>`)), '- [ ] eggs');
  // A table has no task lines: the box stays as a character in its cell.
  assert.equal(md(onenote(`<table><tr><th>A</th></tr><tr><td><p>${ONENOTE_TODO_ICON}&nbsp;cell</p></td></tr></table>`)), '| A |\n| --- |\n| \u2610 cell |');
  // A tag with no words after it makes no line of its own, and does not move to the next line.
  assert.equal(md(onenote(`<p>${ONENOTE_TODO_ICON}&nbsp;</p><p>next</p>`)), 'next');
  // Another app's picture that happens to be called "To Do" is not a tag.
  assert.equal(md('<ul><li><img src="https://example.com/a.png" alt="To Do">x</li></ul>'), '- x');
  // Other tags are still dropped.
  assert.equal(md(onenote(`<ul><li>${ONENOTE_TODO_ICON.replace('alt="To Do"', 'alt="Important"')}&nbsp;star</li></ul>`)), '- star');
  // A table without header cells stays a table when a cell is tagged.
  assert.equal(md(onenote(`<table><tr><td>A</td><td>B</td></tr><tr><td>${ONENOTE_TODO_ICON}&nbsp;cell</td><td>x</td></tr></table>`)), '| A | B |\n| --- | --- |\n| \u2610 cell | x |');
}

// 17. A ticked To Do stays ticked: only the picture says so. Lines outside a list stay at one level.
{
  const onenote = (body: string): string => `<div style="direction:ltr;border-width:100%">${body}</div>`;
  assert.equal(md(ONENOTE_TICKED), '- [ ] alpha\n- [x] beta');
  assert.equal(pastedMarkdown(ONENOTE_TICKED, 'alpha\r\nbeta\r\n'), '- [ ] alpha\n- [x] beta');
  assert.equal(md(onenote(`<ul><li>${ONENOTE_TICKED_ICON}&nbsp;done</li></ul>`)), '- [x] done');
  assert.equal(md(onenote(`<table><tr><th>A</th></tr><tr><td><p>${ONENOTE_TICKED_ICON}&nbsp;cell</p></td></tr></table>`)), '| A |\n| --- |\n| \u2611 cell |');
  // A list inside that wrapper is a level of its own.
  assert.equal(md(onenote(`<ul><p>${ONENOTE_TODO_ICON}&nbsp;a</p><ul><p>${ONENOTE_TICKED_ICON}&nbsp;b</p></ul></ul>`)), '- [ ] a\n\t- [x] b');
  // A To Do picture that is neither of the two known ones is read as not ticked: never done by mistake.
  assert.equal(md(onenote('<p><img src="data:image/png;base64,AAAA" width="16" height="16" alt="To Do">&nbsp;x</p>')), '- [ ] x');
  // Only the outermost of the item-less lists is no level: an indented tagged line stays under its parent.
  assert.equal(md(onenote(`<p>x</p><ul><p>parent</p><ul><p>${ONENOTE_TODO_ICON}&nbsp;child</p></ul></ul>`)), 'x\nparent\n\t- [ ] child');
  assert.equal(md(onenote(`<ul><p>p</p><ul><p>${ONENOTE_TODO_ICON}&nbsp;r</p></ul><ul><p>q</p></ul></ul>`)), 'p\n\t- [ ] r\n\tq');
}
