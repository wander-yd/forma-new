// What of a book's page may come onto a page of ours (books/clean.ts, books/markup.ts, docs/design/read-books.md §6). The same
// attacks are drawn in a real browser in smoke/books.mjs. Run with `npm test`.
import assert from 'node:assert/strict';
import { ATTRS, type BookFiles, type Clean, type CleanEl, TAGS, cleanChapter, linkOf, resolvePath } from './clean';
import { drawChapter } from './draw';
import { type El, all, decodeText, plain, readMarkup, wordsOf } from './markup';
import { attacks, page } from './book.samples';

const files: BookFiles = {
  path: 'OPS/text/c1.xhtml',
  picture: (p) => (['OPS/text/dot.png', 'OPS/img/a b.png'].includes(p) ? p : null),
  chapter: (p) => (['OPS/text/c1.xhtml', 'OPS/text/c2.xhtml'].includes(p) ? p : null),
};
/** Short for reading: <b lang=en>x</b>, with # for its place, @ for a picture, > for a link. */
const show = (k: Clean): string => typeof k === 'string' ? k : `<${k.tag}${Object.entries(k.attrs).map(([n, v]) => ` ${n}=${v}`).join('')}${k.anchor === undefined ? '' : ` #${k.anchor}`}${k.picture === undefined ? '' : ` @${k.picture}`}${k.link ? ` >${'web' in k.link ? k.link.web : `${k.link.path}#${k.link.anchor}`}` : ''}>${k.kids.map(show).join('')}</${k.tag}>`;
const clean = (body: string): string => cleanChapter(page(body), files).kids.map(show).join('');
/** Nothing but what is on the lists, all through. */
function audit(el: CleanEl, what: string): void {
  assert.ok(TAGS.has(el.tag), `${what}: <${el.tag}>`);
  assert.deepEqual(Object.keys(el).filter((k) => !['tag', 'attrs', 'kids', 'anchor', 'link', 'picture'].includes(k)), [], what);
  for (const [n, v] of Object.entries(el.attrs)) assert.ok(ATTRS.get(n)?.test(v), `${what}: ${n}=${v}`);
  if (el.picture !== undefined) assert.ok(files.picture(el.picture), `${what}: picture ${el.picture}`);
  if (el.link) assert.ok('web' in el.link ? /^(?:https?:\/\/|mailto:)/.test(el.link.web) : files.chapter(el.link.path), `${what}: link ${JSON.stringify(el.link)}`);
  for (const k of el.kids) if (typeof k !== 'string') audit(k, what);
}

// The lists themselves: nothing that runs or loads can be put on them without this failing.
for (const t of 'script style iframe object embed svg math link meta base form input button video audio source template'.split(' ')) assert.ok(!TAGS.has(t), t);
for (const a of ATTRS.keys()) assert.ok(!/^on|^(?:src|srcset|href|style|class|id|name|action|formaction|background|poster|ping|target|is)$/.test(a), a);

// Every attack: only what is on the lists is left, and none of their code, not even as words.
for (const [name, html] of Object.entries(attacks('https://evil.example'))) {
  const el = cleanChapter(page(`<p>before</p>${html}<p>after</p>`), files), text = el.kids.map(show).join('');
  audit(el, name);
  assert.ok(text.includes('<p>before</p>') && text.includes('<p>after</p>'), `${name}: what is around it stays (${text})`);
  if (name !== 'scriptSplit') assert.ok(!text.includes('hit('), `${name}: ${text}`);
  if (name !== 'prefetch') assert.ok(!text.includes('evil.example'), `${name}: ${text}`); // (that one has an ordinary link)
}

// What a book is made of comes through.
assert.equal(clean('<h1 id="t" class="big">第一章</h1><p style="x">他把<b>放大鏡</b>推到<ruby>額<rt>é</rt></ruby>頭上。<br/>然後</p>'), '<h1 #t>第一章</h1><p>他把<b>放大鏡</b>推到<ruby>額<rt>é</rt></ruby>頭上。<br></br>然後</p>');
assert.equal(clean('<table><tr><td colspan="2" rowspan="0">a</td><td colspan="9999">b</td></tr></table><ol start="3" type="i"><li value="4">x</li></ol>'), '<table><tr><td colspan=2>a</td><td>b</td></tr></table><ol start=3 type=i><li value=4>x</li></ol>', 'a number that is no number of columns is left out');
assert.equal(clean('<main><article>a</article><font color="red">b</font><tt>c</tt></main>'), '<div><div>a</div>b<code>c</code></div>', 'what has no place keeps its words');
assert.equal(clean('<foo id="here">x</foo><a id="old"></a>'), '<span #here></span>x<span #old></span>', 'a place that links go to stays, whatever it was');
assert.equal(clean('<img src="dot.png" alt="a dot"/><img src="../img/a%20b.png"/><img src="gone.png" alt="gone"/>'), '<img alt=a dot @OPS/text/dot.png></img><img @OPS/img/a b.png></img><img alt=gone></img>');
assert.equal(clean('<svg viewBox="0 0 1 1"><title>Cover</title><image width="1" xlink:href="dot.png"/></svg><svg><title>A map</title><path d="M0 0"/></svg><svg><path/></svg>'), '<img alt=Cover @OPS/text/dot.png></img><img alt=A map></img>', 'a photo in a drawing is shown, a drawing gives its title');
assert.equal(clean('<svg><g><text>Hello <tspan>words</tspan></text><text>two</text></g></svg>'), '<span>Hello words</span> <span>two</span>', 'or the words in it');
{
  const el = cleanChapter('<html xml:lang="ar"><body dir="rtl" id="all"><p>x</p></body></html>', files);
  assert.deepEqual([el.tag, el.attrs, el.anchor], ['div', { lang: 'ar', dir: 'rtl' }, 'all'], 'the language and direction of the whole');
}
assert.equal(cleanChapter('no markup at all & no body', files).kids.map(show).join(''), 'no markup at all & no body');

assert.equal(clean('<svg><a xlink:href="c2.xhtml"><g id="here"><image xlink:href="dot.png"/></g><text>go</text></a><a href="javascript:x"><text>no</text></a></svg>'), '<span #here></span><a >OPS/text/c2.xhtml#><img @OPS/text/dot.png></img></a><a >OPS/text/c2.xhtml#><span>go</span></a> <span>no</span>', 'a link round a photo in a drawing, and its places');
assert.equal(clean('<svg><a xlink:href="c2.xhtml"><text>go</text></a><a href="javascript:x"><text>no</text></a></svg>'), '<a >OPS/text/c2.xhtml#><span>go</span></a> <span>no</span>');
assert.equal(clean('<object data="dot.png" title="x"><p>else</p></object><object data="gone.png"><p>else</p></object>'), '<img @OPS/text/dot.png></img><p>else</p>', 'a picture as an object');
assert.equal(clean('<epub:switch><epub:case><math><mi>x</mi></math></epub:case><epub:default><p>x</p></epub:default></epub:switch>'), '<p>x</p>', 'of a switch only what is for everybody');
assert.equal(clean('<p hidden="">note</p><nav hidden="hidden" id="pages"><i id="p1">1</i></nav><foo hidden="until-found">z</foo>y'), '<p hidden=>note</p><div hidden= #pages><i #p1>1</i></div><span hidden=>z</span>y', 'what the book hides stays hidden, and can be found by a link');
for (const [written, seen] of [
  ['<html><body><p>a</p></body></html><html><head><title>T</title></head><body><p>b</p></body></html>', '<p>a</p><p>b</p>'],
  ['<body><p>a</p></body><p>b</p>', '<p>a</p><p>b</p>'],
  ['<html><p>a</p><body><p>b</p></body></html>', '<p>a</p><p>b</p>'],
  ['<html><head><title>T</title><p>text</p></html>', '<p>text</p>'],
  ['<html>\n<head>\n<title>T</title>\nWords <i>too</i></html>', '\n\nWords <i>too</i>'],
  ['<i>a</i> <b>b</b>', '<i>a</i> <b>b</b>'],
]) assert.equal(show(cleanChapter(written, files)), `<div>${seen}</div>`, 'nothing of a page written wrongly is lost');
{ // A picture that a chapter has many times is asked for once
  const asked: string[] = [], made: string[] = [];
  const doc = { createElement: () => ({ setAttribute: (n: string, v: string) => { if (n === 'src') made.push(v); }, append: () => { /* not looked at */ } }) } as unknown as Document;
  drawChapter(doc, cleanChapter('<img src="dot.png"/><p><img src="dot.png"/></p>', files), { picture: (p) => { asked.push(p); return `blob:${p}`; }, follow: () => { /* none */ } });
  assert.deepEqual([asked, made], [['OPS/text/dot.png'], ['blob:OPS/text/dot.png', 'blob:OPS/text/dot.png']]);
}
assert.equal(clean('<svg><text>Go <a xlink:href="c2.xhtml"><tspan id="t">there</tspan></a></text></svg>'), '<span>Go <a >OPS/text/c2.xhtml#><span #t></span>there</a></span>', 'a link in the words of a drawing');
{ // Places that were never closed, more of them than elements may be deep: the rest of the page is still a page
  const rest = clean(`${'<a name="x">'.repeat(210)}<p>one</p><img src="dot.png"/><p>two <a href="c2.xhtml">go</a></p>`);
  assert.ok(rest.endsWith('<p>one</p><img @OPS/text/dot.png></img><p>two <a >OPS/text/c2.xhtml#>go</a></p></span>'), rest.slice(-200));
  assert.ok(clean(`${'<i>'.repeat(210)}<img src="dot.png"/>`).includes('@OPS/text/dot.png'), 'a picture too deep down is still there');
}
assert.equal(clean('<svg><pattern><image href="dot.png"/></pattern><clipPath id="c"><text>clip</text></clipPath><symbol><text>s</text></symbol><mask><text>m</text></mask><marker><text>k</text></marker><text>a</text></svg>'), '<span>a</span>', 'what a drawing only defines');
assert.equal(clean('<ul><li>File<menu><li>Open</li><li>Save</li></menu> tail</li><li>Edit</li></ul>'), '<ul><li>File<div><li>Open</li><li>Save</li></div> tail</li><li>Edit</li></ul>', 'a menu is a list too');
assert.equal(clean('<img src="..\\img\\a%20b.png"/><a href="..\\text\\c2.xhtml">x</a>'), '<img @OPS/img/a b.png></img><a >OPS/text/c2.xhtml#>x</a>', "Windows' way of writing a path");
assert.equal(clean('<svg hidden="" id="s"><text>Answer</text></svg><object hidden="" data="dot.png"></object><switch hidden=""><default><b>c</b></default></switch>'), '<span hidden=><span #s></span><span>Answer</span></span><span hidden=><img @OPS/text/dot.png></img></span><span hidden=><b>c</b></span>', 'a hidden drawing, picture and choice too');
assert.equal(clean('<svg><image href="dot.png"/><text>Words</text></svg><svg><foreignObject><p>More<br/>words</p></foreignObject></svg>'), '<img @OPS/text/dot.png></img><span>Words</span><div><p>More<br></br>words</p></div>', 'words beside a photo, and a page in a drawing');
assert.equal(clean('<svg><switch><g requiredFeatures="x"/><foreignObject><p>Start</p></foreignObject><text>Start</text></switch></svg>'), '<div><p>Start</p></div>', 'one of the ways a drawing says the same thing');
assert.equal(clean('<svg aria-label="Cover"><foreignObject id="f"><img src="dot.png" onload="hit()"/><script>hit()</script></foreignObject></svg><svg aria-label="Plan"><foreignObject><i id="p"></i></foreignObject></svg>'), '<span #f></span><div><img @OPS/text/dot.png></img></div><div><i #p></i></div><img alt=Plan></img>', 'a photo in a page in a drawing');
assert.equal(clean('<table><tr><td rowspan="120">x</td></tr></table>'), '<table><tr><td rowspan=120>x</td></tr></table>');

// Links.
const to = (href: string): string | null => { const l = linkOf(href, files); return l && ('web' in l ? l.web : `${l.path}#${l.anchor}`); };
assert.deepEqual(['c2.xhtml', 'c2.xhtml#n%201', '#n1', './c1.xhtml#a', '../text/c2.xhtml'].map(to), ['OPS/text/c2.xhtml#', 'OPS/text/c2.xhtml#n 1', 'OPS/text/c1.xhtml#n1', 'OPS/text/c1.xhtml#a', 'OPS/text/c2.xhtml#']);
assert.deepEqual(['https://a.example/x?y=1', 'HTTP://a.example', 'mailto:a@b.example'].map(to), ['https://a.example/x?y=1', 'http://a.example/', 'mailto:a@b.example']);
assert.deepEqual(['', 'gone.xhtml', '//a.example/x', '\\\\server\\x', '/\\a.example', 'javascript:x', ' javascript:x', 'java\nscript:x', '\u0001javascript:x', 'JAVASCRIPT:x', 'vbscript:x', 'data:text/html,x', 'blob:https://a/b', 'file:///c:/x', 'obsidian://open', 'ms-settings:x', 'app://local/x', 'https://', '../../../../etc/passwd', `https://a.example/${'x'.repeat(5000)}`].map(to).filter((x) => x !== null), []);
assert.deepEqual([resolvePath('OPS/a/b.x', '../../../../c%20d.x#e'), resolvePath('a/b', '100%.x'), resolvePath('a/b', '/c')], ['c d.x', 'a/100%.x', 'c'], 'never out of the zip');

assert.deepEqual(['https://a.example/my file.pdf', 'mailto:a@b.example?subject=Hello World', ' c2.xhtml#my note ', 'ht\ntps://a.example/'].map(to), ['https://a.example/my%20file.pdf', 'mailto:a@b.example?subject=Hello%20World', 'OPS/text/c2.xhtml#my note', 'https://a.example/'], 'a space in an address stays');
{ // A zip can have a name as it stands in an address.
  const odd: BookFiles = { path: 'c.xhtml', picture: (p) => (p === 'a%20b.png' ? p : null), chapter: (p) => (p === 'd%20e.xhtml' ? p : null) };
  const kids = cleanChapter('<img src="a%20b.png"/><a href="d%20e.xhtml#x">y</a>', odd).kids;
  assert.deepEqual(kids.map(show), ['<img @a%20b.png></img>', '<a >d%20e.xhtml#x>y</a>']);
}

// Markup as books have it.
const tree = (s: string, html = true): string => { const f = (e: El): string => e.kids.map((k) => (typeof k === 'string' ? k : `${k.tag}[${f(k)}]`)).join(''); return f(readMarkup(s, html)); };
assert.equal(tree('<head><title/></head><body><p>x</p></body>'), 'head[title[]]body[p[x]]', 'a title that ends itself does not take the chapter');
assert.equal(tree('<a id="x"/>all<script src="y"/> of it'), 'a[]all of it'.replace(' of', 'script[] of'));
assert.equal(tree('<p>one<p>two<ul><li>a<li>b<ul><li>c</ul><li>d</ul>'), 'p[one]p[two]ul[li[a]li[bul[li[c]]]li[d]]');
assert.equal(tree('<table><tr><td>a<td>b<tr><td><table><tr><td>c</table></table>'), 'table[tr[td[a]td[b]]tr[td[table[tr[td[c]]]]]]');
assert.equal(tree('<html><head><title>T</title><body><p>x</p></body></html>'), 'html[head[title[T]]body[p[x]]]', 'a head that is not closed does not take the chapter');
assert.equal(tree('<a href=https://x.example/>word</a><br class=a/>'), 'a[word]br[]', 'a slash at the end of an address ends no element');
assert.equal(tree('<b><i>x</b>y</i></nothing>z'), 'b[i[x]]yz', 'ends in the wrong order');
assert.equal(tree('a < b && c<d>e <3 </ >f<!-- <p> -->g<![CDATA[<b>&amp;]]>h<?php x ?>i'), 'a < b && cd[e <3 fg<b>&amp;hi]');
assert.equal(tree('<!DOCTYPE x [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;">]><p>&b;&hellip;&#x4e2d;&#0;&#xd800;&#99999999;</p>', false), 'p[&b;…中\ufffd\ufffd\ufffd]', 'entities of the file\u2019s own are not followed');
assert.equal(tree('x<!-- never closed <p>y</p>'), 'xy</p>'.replace('</p>', ''), 'a comment that never ends does not take the chapter');
assert.equal(tree('<p>x</p><p title="never closed>y</p>'), 'p[x]');
assert.deepEqual([...readMarkup("<a HREF = 'x&amp;y' b=c/d  e f=\"\" href=z =q>", true).kids.map((k) => [...(k as El).attrs])[0]], [['href', 'x&y'], ['b', 'c/d'], ['e', ''], ['f', ''], ['=q', '']]);
assert.deepEqual(['&nbsp;', '&there4;', '&Eacute;&eacute;', '&diams;', '&AMP;', '&constructor;', '&amp;lt;', 'don&#146;t &#150; &#x85;'].map(plain), ['\u00a0', '∴', 'Éé', '♦', '&AMP;', '&constructor;', '&lt;', 'don’t – …']);
assert.equal(wordsOf(all(readMarkup('<x:p>a <i>b</i>\n c</x:p>', false), 'p')[0]), 'a b c');
const enc = (...b: number[]): string => decodeText(Uint8Array.from(b));
assert.deepEqual([enc(0xff, 0xfe, 0x2d, 0x4e), enc(0xfe, 0xff, 0x4e, 0x2d), enc(0xef, 0xbb, 0xbf, 0x61)], ['中', '中', 'a']);
assert.equal(decodeText(Uint8Array.from([...Buffer.from('<?xml version="1.0" encoding="gb2312"?>'), 0xd6, 0xd0])).slice(-1), '中');
assert.equal(decodeText(Buffer.from('<?xml version="1.0" encoding="no-such"?>中')).slice(-1), '中');

// Texts made to take forever, or all the memory: a million characters each, done at once. (Looked for in a simple way, each takes minutes.)
{
  const many = (s: string): string => s.repeat(Math.ceil(1_000_000 / s.length));
  const hard = [many('<'), many('<a '), many('<!--'), many('<a b="'), many("<a b='x\""), many('<![CDATA['), many('<!DOCTYPE ['), many('</'), many('<b>'), many('<p>'), many('<li>'), many('<script>'), many('&'), many('&#'), many('<a/b/c'), many('<td><tr>'), `${many('<i>')}${many('</b>')}`, many('<svg><image>'), many('<?')];
  for (const s of hard) {
    const t = Date.now(), el = cleanChapter(s, files);
    assert.ok(Date.now() - t < 3000, `${s.slice(0, 12)}… took ${Date.now() - t} ms`);
    audit(el, s.slice(0, 12));
  }
  const deep = cleanChapter(`${'<div>'.repeat(5000)}bottom${'</div>'.repeat(5000)}<p>after</p>`, files);
  const words = (e: CleanEl): string => e.kids.map((k) => (typeof k === 'string' ? k : words(k))).join('');
  assert.equal(words(deep), 'bottomafter', 'very deep: the words stay');
  assert.equal(show(deep.kids[deep.kids.length - 1]), '<p>after</p>', 'and what follows is where it belongs');
}

// Pieces of attacks put together at random: whatever comes out is on the lists.
{
  let seed = 7;
  const r = (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  const bits = [...Object.values(attacks('https://evil.example')).flatMap((a) => a.match(/<\/?[\w:-]*|\s[\w:-]+=|"[^"]*"|>|[^<>"\s]+/g) ?? []), '<', '>', '"', "'", '/', '=', '<!--', '-->', '<![CDATA[', ']]>', '&', '&#x3c;', '&lt;', '\0', ' '];
  for (let n = 0; n < 4000; n++) {
    const s = Array.from({ length: 1 + r(25) }, () => bits[r(bits.length)] + (r(3) === 0 ? ' ' : '')).join('');
    audit(cleanChapter(s, files), s);
  }
}
console.log('books: cleaning ok');
