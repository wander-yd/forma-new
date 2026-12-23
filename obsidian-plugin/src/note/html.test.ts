// A note drawn with its formatting (src/note/html.ts): the tree of HTML the canvas shows. Run with `npm test`.
//
// The promise: what the note's Markdown means shows as formatting, and none of its symbols (** == ~~ # | ---) show.

import assert from 'node:assert/strict';
import { NOTE_SAMPLES, RICH_SAMPLES } from '../note.samples';
import { baseName } from '../attach/embed';
import { noteTree, pictureKey } from './html';
import { DEPTH_PX, htmlOf, textOf } from './htree';
import { safeHref } from './href';
import type { Pictures } from '../attach/shown';

const html = (text: string): string => htmlOf(noteTree(text));

// 1. Headings, bold, italic, highlight, strike, underline: tags, no symbols.
{
  const h = html('# Trip plan\n**bold** *it* ==hi== ~~old~~ <u>under</u> `code`');
  assert.match(h, /<h1 class="fn-h">Trip plan<\/h1>/);
  assert.match(h, /<strong>bold<\/strong>/);
  assert.match(h, /<em>it<\/em>/);
  assert.match(h, /<mark>hi<\/mark>/);
  assert.match(h, /<s>old<\/s>/);
  assert.match(h, /<u>under<\/u>/);
  assert.match(h, /<code>code<\/code>/);
  assert.doesNotMatch(h, /\*\*|==|~~|# /, 'no Markdown symbols show');
}

// 2. Numbered and bullet lists: the number as it shows, a hanging indent, nested ones deeper.
{
  const h = html('Steps\n1. one\n2. two\n\ta. sub\n3. three\n- dot\n* star');
  const marks = [...h.matchAll(/<span class="fn-mark">([^<]*)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(marks, ['1.', '2.', 'a.', '3.', '•', '•']);
  assert.match(h, new RegExp(`<div class="fn-li" style="padding-left:${DEPTH_PX}px">.*a\\.`), 'nested item indented');
  assert.match(h, /<div class="fn-li"><span class="fn-mark">1\.<\/span><div class="fn-c">one<\/div><\/div>/);
}

// A list typed out of order shows what was typed for the first item, then counts on (like writeMarkdown).
assert.deepEqual([...html('3. c\n7. d').matchAll(/fn-mark">([^<]*)</g)].map((m) => m[1]), ['3.', '4.']);
// Markers keep their shape: 1) and (a).
assert.deepEqual([...html('1) x\n2) y').matchAll(/fn-mark">([^<]*)</g)].map((m) => m[1]), ['1)', '2)']);

// 3. To-dos: a box, ticked or not.
{
  const h = html('- [ ] buy milk\n- [x] pay rent');
  assert.match(h, /<span class="fn-box"><\/span><div class="fn-c">buy milk/);
  assert.match(h, /<span class="fn-box fn-done"><\/span><div class="fn-c">pay rent/);
}

// 4. A table: header cells, alignment, a line break in a cell, no pipes or dashes.
{
  const chat = RICH_SAMPLES.find((s) => s.name.startsWith('ChatGPT table'))!;
  const h = html(chat.text);
  assert.match(h, /<table class="fn-table">/);
  assert.match(h, /<th>Dates<\/th>/);
  assert.match(h, /<th style="text-align:right">Nights<\/th>/);
  assert.doesNotMatch(h, /\|/, 'no pipes');
  assert.doesNotMatch(h, /---/, 'no delimiter row');
  assert.match(html('| a |\n|---|\n| x<br>y |'), /<td>x<br>y<\/td>/);
}

// 5. Links: the target goes in data-href (no real href, so the browser never follows it on its own); a script link
// shows as text only, however it is disguised.
{
  assert.match(html('see [docs](https://example.com/a?b=1&c=2)'), /<a class="fn-a" data-href="https:\/\/example.com\/a\?b=1&amp;c=2">docs<\/a>/);
  assert.doesNotMatch(html('[x](javascript:alert(1))'), /<a /);
  assert.doesNotMatch(html('[x](<java\tscript:alert(1)>)'), /<a /, 'a tab inside the scheme');
  assert.doesNotMatch(html('[x](\u0001javascript:alert(1))'), /<a /, 'a control character before it');
  assert.equal(safeHref('JavaScript:alert(1)'), null);
  assert.equal(safeHref(' data:text/html,x'), null);
  assert.equal(safeHref('vbscript:x'), null);
  assert.equal(safeHref('java\nscript:x'), null);
  assert.equal(safeHref('\u0000\u001fjavascript:x'), null);
  assert.equal(safeHref('obsidian://open?vault=a'), 'obsidian://open?vault=a');
  assert.equal(safeHref('mailto:a@b.c'), 'mailto:a@b.c');
  assert.equal(safeHref('Some note#Heading'), 'Some note#Heading', 'a vault link (opened by Obsidian)');
  assert.equal(safeHref('Standup:Monday'), 'Standup:Monday', 'a note name with a colon is a vault link');
  assert.doesNotMatch(htmlOf(noteTree('[x](javascript:alert(1))')), /href=/);
  assert.doesNotMatch(html('[ok](https://a.b)'), / href=/, 'never a real href');
}

// 6. Text is text: tags typed in a note never become HTML.
{
  const h = html('<script>alert(1)</script> <img src=x onerror=alert(1)> & "q"');
  assert.doesNotMatch(h, /<script|<img/);
  assert.match(h, /&lt;script&gt;/);
  assert.match(h, /&amp; &quot;q&quot;/);
}

// 7. Blank lines and an empty note keep their height (an empty paragraph has a <br>).
assert.equal(html(''), '<div class="fn-note"><p class="fn-p"><br></p></div>');
assert.match(html('a\n\nb'), /<p class="fn-p">a<\/p><p class="fn-p"><br><\/p><p class="fn-p">b<\/p>/);

// 8. A code block keeps its text and spaces.
assert.match(html('```js\nlet  x = 1;\n```'), /<pre class="fn-code"><code>let  x = 1;<\/code><\/pre>/);

// 8b. An embed line (attachments, step A0) shows as the file's name, a link that opens it; no ![[ ]] shows.
{
  const h = html('Photos\n![[trip/beach.png|300]]\n![[Report.pdf|Q3 report]]');
  assert.match(h, /<p class="fn-p fn-embed"><a class="fn-a" data-href="trip\/beach.png">📎 beach.png<\/a><\/p>/);
  assert.match(h, /data-href="Report.pdf">📎 Q3 report</);
  assert.doesNotMatch(h, /!\[\[/);
}

// 8c. Pictures (attachments, step A1): an image embed is drawn as the picture at its stored size; a file the vault
// does not have is a gray "missing" card of the same size; other files stay a link.
{
  const natural: Record<string, { w: number; h: number }> = { 'wide.png': { w: 640, h: 480 } };
  const pics: Pictures = { url: (t) => (t.startsWith('gone') ? null : `app://vault/${t}`), natural: (t) => natural[t] ?? null };
  const draw = (text: string): string => htmlOf(noteTree(text, pics));

  // Sized: width and height stored, so the note is laid out before the picture loads.
  assert.match(draw('![[beach.png|300x200]]'),
    /<div class="fn-p fn-pic fn-sized"><img class="fn-img" src="app:\/\/vault\/beach.png" alt="beach.png" data-embed="beach.png" style="width:300px;aspect-ratio:300\/200"><\/div>/);
  // A size in the line marks the picture sized (the note's box grows to hold it); without one it is not.
  assert.doesNotMatch(draw('![[wide.png]]'), /fn-sized/);
  assert.match(draw('![[wide.png|320]]'), /fn-pic fn-sized/);
  // Not sized: the size the file turned out to have, once it is known; until then a placeholder shape.
  assert.match(draw('![[wide.png]]'), /data-embed="wide.png" style="width:640px;aspect-ratio:640\/480" data-natural="1"/);
  assert.doesNotMatch(draw('![[beach.png|300x200]]'), /data-natural/, 'a stored size needs no learning');
  assert.match(draw('![[unknown.png]]'), /style="width:200px;aspect-ratio:200\/150"/);
  // A width alone: the height follows the file's shape.
  assert.match(draw('![[wide.png|320]]'), /style="width:320px;aspect-ratio:320\/240"/);
  // Inside a list, it is indented like the line it is on; the alias is its alt text.
  assert.match(draw('- item\n\t![[beach.png|my beach|90x60]]'), new RegExp(`fn-pic fn-sized" style="padding-left:${DEPTH_PX}px"><img[^>]*alt="my beach"`));

  // Missing: a gray card with the name, at the stored size.
  const miss = draw('![[gone/cat.png|120x80]]');
  assert.match(miss, /<div class="fn-p fn-pic fn-sized"><div class="fn-missing" data-embed="gone\/cat.png" style="width:120px;aspect-ratio:120\/80">Missing: cat.png<\/div><\/div>/);
  assert.doesNotMatch(miss, /<img/);
  assert.match(draw('![[gone.png]]'), /<div class="fn-missing" data-embed="gone.png">Missing: gone.png</, 'no size stored: no size style');

  // No pictures given (tests, a note outside a map): the link for everything.
  assert.match(htmlOf(noteTree('![[beach.png|300x200]]')), /fn-embed"><a class="fn-a" data-href="beach.png">📎 beach.png/);
  // The target is never put in markup: a quote or tag in a name stays text.
  assert.doesNotMatch(draw('![[a"><script>.png]]'), /<script>/);
}

// 8c2. Cards (attachments, step A2): a video, audio, PDF or other file is a card with an icon, the name and the type
// and size; PDF and files open on a click, video and audio play in place (data-play). A file the vault does not
// have is the gray "Missing" card.
{
  const sizes: Record<string, number> = { 'Report.pdf': 1.5 * 1024 * 1024, 'trip/clip.mp4': 12 * 1024 * 1024, 'song.mp3': 4096, 'sheet.xlsx': 900 };
  const pics: Pictures = { url: () => null, natural: () => null, info: (t) => (t in sizes ? { size: sizes[t] } : null) };
  const draw = (text: string): string => htmlOf(noteTree(text, pics));

  assert.equal(draw('![[Report.pdf]]'),
    '<div class="fn-note"><div class="fn-p fn-embed"><a class="fn-a fn-card" data-href="Report.pdf" data-embed="Report.pdf"><span class="fn-ic">📄</span><span class="fn-cb"><span class="fn-cn">Report.pdf</span><span class="fn-cd">PDF · 1.5 MB</span></span></a></div></div>');
  assert.match(draw('![[sheet.xlsx|Budget]]'), /data-href="sheet.xlsx"[^>]*><span class="fn-ic">📎<\/span><span class="fn-cb"><span class="fn-cn">Budget<\/span><span class="fn-cd">XLSX · 900 B</, 'the alias is the name');
  // Video and audio: not a link (a click plays it), the target in data-play.
  const v = draw('![[trip/clip.mp4]]');
  assert.match(v, /<div class="fn-card fn-media" data-play="trip\/clip.mp4" data-embed="trip\/clip.mp4"><span class="fn-ic">🎬<\/span><span class="fn-cb"><span class="fn-cn">clip.mp4<\/span><span class="fn-cd">MP4 · 12 MB</);
  assert.doesNotMatch(v, /data-href/);
  assert.match(draw('![[song.mp3]]'), /data-play="song.mp3"[^>]*><span class="fn-ic">🎵</);
  // Inside a list the card is indented like the line it is on.
  assert.match(draw('- item\n\t![[Report.pdf]]'), new RegExp(`fn-embed" style="padding-left:${DEPTH_PX}px"><a class="fn-a fn-card"`));
  // Not in the vault: the gray card, no link, nothing to play.
  const miss = draw('![[gone/Q3.pdf]]\n![[gone.mp4]]');
  assert.match(miss, /<div class="fn-p fn-embed"><div class="fn-missing" data-embed="gone\/Q3.pdf">Missing: Q3.pdf<\/div><\/div>/);
  assert.match(miss, /Missing: gone.mp4</);
  assert.doesNotMatch(miss, /data-href|data-play/);
  // A markdown note embedded stays a link; pictures are not cards.
  assert.match(draw('![[Other note.md]]'), /fn-embed"><a class="fn-a" data-href="Other note.md">📎 Other note.md/);
  // A pictures source that does not know sizes (no info): the card, without a size.
  const bare: Pictures = { url: () => null, natural: () => null };
  assert.match(htmlOf(noteTree('![[Report.pdf]]', bare)), /<span class="fn-cd">PDF<\/span>/);
  // Names stay text.
  assert.doesNotMatch(draw('![[a"><script>.pdf]]'), /<script>/);
  // Where the view reads first frames, a video is drawn as one, in its own shape, with a ▶; audio stays a card.
  const framed: Pictures = { ...pics, frame: () => null, natural: (t) => (t === 'trip/clip.mp4' ? { w: 1280, h: 720 } : null) };
  const film = htmlOf(noteTree('![[trip/clip.mp4]]', framed));
  assert.match(film, /<div class="fn-p fn-pic"><div class="fn-video" data-play="trip\/clip.mp4" data-embed="trip\/clip.mp4" data-video="" style="width:300px;aspect-ratio:300\/169" data-natural="1"><span class="fn-vplay" data-video-play="" aria-label="Play"><\/span><span class="fn-vname">clip.mp4</);
  assert.match(htmlOf(noteTree('![[trip/clip.mp4|400x225]]', framed)), /class="fn-p fn-pic fn-sized"><div class="fn-video"[^>]*style="width:400px;aspect-ratio:400\/225">/);
  assert.match(htmlOf(noteTree('![[song.mp3]]', framed)), /fn-card fn-media/);
  assert.match(htmlOf(noteTree('![[gone.mp4]]', framed)), /Missing: gone.mp4/);
  // Its shape is part of the key: kept sizes of the card it was are not used.
  assert.notEqual(pictureKey('![[trip/clip.mp4]]', framed), pictureKey('![[trip/clip.mp4]]', pics));
  // A card for a file asks for its own look when the file appears, goes, or changes size.
  const have = new Set(['Report.pdf']);
  const sz = { n: 10 };
  const dyn: Pictures = { url: () => null, natural: () => null, info: (t) => (have.has(t) ? { size: sz.n } : null) };
  const key = pictureKey('![[Report.pdf]]', dyn);
  assert.notEqual(key, '', 'a card is part of the key');
  sz.n = 20;
  assert.notEqual(pictureKey('![[Report.pdf]]', dyn), key, 'the size changed');
  have.delete('Report.pdf');
  assert.notEqual(pictureKey('![[Report.pdf]]', dyn), key, 'the file went');
  assert.equal(pictureKey('![[Other.md]]', dyn), '', 'a note embed has nothing to wait for');
}

// 8d. What changes how a note looks beyond its text: pictureKey is '' for a note with no pictures, else it says which
// pictures exist and which sizes are learned (so a note is drawn and measured again when that changes).
{
  const have = new Set(['a.png']);
  const learned: Record<string, { w: number; h: number }> = {};
  const pics: Pictures = { url: (t) => (have.has(t) ? `u/${t}` : null), natural: (t) => learned[t] ?? null };
  assert.equal(pictureKey('no pictures here', pics), '');
  assert.equal(pictureKey('![[a.png|10x10]]', undefined), '');
  assert.equal(pictureKey('x ![[a.png|10x10]] y', pics), '', 'inline in a sentence stays text');
  const sized = pictureKey('![[a.png|10x10]]\n![[b.png|10x10]]', pics);
  have.add('b.png');
  assert.notEqual(pictureKey('![[a.png|10x10]]\n![[b.png|10x10]]', pics), sized, 'a file that appeared');
  const before = pictureKey('![[a.png]]', pics);
  learned['a.png'] = { w: 50, h: 40 };
  assert.notEqual(pictureKey('![[a.png]]', pics), before, 'a size learned for an unsized picture');
  const k = pictureKey('![[a.png|10x10]]', pics);
  learned['a.png'] = { w: 99, h: 99 };
  assert.equal(pictureKey('![[a.png|10x10]]', pics), k, 'a sized picture does not care what the file turned out to be');
  assert.equal(pictureKey('![[Other.md]]', pics), '', 'only pictures and cards count');
}

// 9. Every sample: drawn text is the note's words without its Markdown, and nothing is lost.
for (const s of [...NOTE_SAMPLES, ...RICH_SAMPLES]) {
  const tree = noteTree(s.text);
  const shown = textOf(tree).replace(/\s+/g, '');
  for (const word of s.text.replace(/!\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, t: string, a?: string) => { const al = a?.replace(/\|?\d+(x\d+)?$/, ''); return al ? al : baseName(t); }).replace(/\]\([^)]*\)/g, ' ').replace(/<\/?[a-z]+\s*\/?>/gi, ' ').replace(/[*_=~`|#\\<>[\]()-]/g, ' ').split(/\s+/).filter((w) => /^[\p{L}\p{N}]{3,}$/u.test(w))) {
    assert.ok(shown.includes(word), `${s.name}: "${word}" is shown`);
  }
}

console.log('ok - note drawn as HTML');

// A link to a note is drawn as one that Forma itself follows: its own class, and the target in data-href (never a real href).
{
  const ID = 'k3x9a7p2m5q8w1e4r6t0y2u3i4';
  const html = htmlOf(noteTree(`T\nsee [[#^${ID}|Trip plan]] and [web](https://a.b)`));
  assert.ok(html.includes(`<a class="fn-a fn-wiki" data-href="wiki:#^${ID}">Trip plan</a>`), html);
  assert.ok(html.includes('<a class="fn-a" data-href="https://a.b">web</a>'), 'a web link keeps its own look');
  assert.ok(!/ href=/.test(html), 'no real href');
}

console.log('ok - links to notes drawn');
