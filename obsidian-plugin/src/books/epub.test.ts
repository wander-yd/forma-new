// Books taken apart (books/epub.ts, books/zip.ts), counted (books/percent.ts) and known by their MD5: good ones, broken ones, and
// ones made to do harm. Run with `npm test`.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { deflateSync, strFromU8, strToU8, zipSync } from 'fflate';
import { openBook } from './epub';
import { md5 } from './md5';
import { bookPicture } from './picture';
import { type Chapter, bodyEnd, countedText, headingMarkup, percentAt, placeAt, readTo } from './percent';
import { BookError, Zip, bookTooBig } from './zip';
import { DOT, makeBook, page } from './book.samples';

const why = (f: () => unknown): string => { try { f(); return 'opened'; } catch (e) { if (e instanceof BookError) return e.why; throw e; } };
const chapter = (heading: string, chars: number): string => page(`${heading && `<h1>${heading}</h1>`}<p>${'字'.repeat(chars - heading.length)}</p>`);
const three = { 'text/c1.xhtml': chapter('第一章', 400), 'text/c2.xhtml': chapter('第二章', 400), 'text/end.xhtml': chapter('致謝', 200) };

/** [zip] with the size that is written for [name] changed, in both places. */
const lying = (zip: Uint8Array, name: string, size: number): Uint8Array => {
  const b = zip.slice(), v = new DataView(b.buffer), n = strToU8(name);
  for (let i = 0; i + 46 < b.length; i++) {
    const at = v.getUint32(i, true) === 0x02014b50 ? 46 : v.getUint32(i, true) === 0x04034b50 ? 30 : 0;
    if (at && n.every((c, k) => b[i + at + k] === c)) v.setUint32(i + (at === 46 ? 24 : 22), size, true);
  }
  return b;
};

// ---------------------------------------------------------------- a good book
{
  const nav = page('<nav epub:type="landmarks"><ol><li><a href="text/c1.xhtml">Start</a></li></ol></nav><nav epub:type="toc"><h1>目錄</h1><ol><li><a href="text/c1.xhtml">第一章</a><ol><li><a href="text/c1.xhtml#a%201">一節 <i>x</i></a></li></ol></li><li><span>第二部</span><ol><li><a href="text/c2.xhtml">第二章</a></li></ol></li><li><a href="gone.xhtml">不見了</a></li></ol></nav>');
  const b = openBook(makeBook({ files: { ...three, 'nav.xhtml': nav, 'img/cover.png': DOT }, metadata: '<dc:creator>第二人</dc:creator><meta name="cover" content="img/cover.png"/>' }), false);
  assert.deepEqual([b.title, b.author, b.cover, b.fixed], ['海邊的鐘錶匠', '某人、第二人', 'OPS/img/cover.png', false]);
  assert.deepEqual(b.chapters.map((c) => [c.path, c.spine, c.linear, c.chars, c.heading]), [['OPS/text/c1.xhtml', 1, true, 400, '第一章'], ['OPS/text/c2.xhtml', 2, true, 400, '第二章'], ['OPS/text/end.xhtml', 3, true, 200, '致謝']]);
  assert.deepEqual(b.toc.map((t) => [t.level, t.label, t.chapter, t.anchor]), [[0, '第一章', 0, ''], [1, '一節 x', 0, 'a 1'], [0, '第二部', null, ''], [1, '第二章', 1, ''], [0, '不見了', null, '']]);
  assert.equal(JSON.stringify(b.chapter(1)).includes('<'), false);
  assert.deepEqual(b.chapter(1).kids[0], { tag: 'h1', attrs: {}, kids: ['第二章'] });
  assert.deepEqual([b.picture('OPS/img/cover.png')?.type, b.picture('OPS/img/cover.png')?.size, b.picture('OPS/text/c1.xhtml'), b.picture('no.png')], ['image/png', { w: 1, h: 1 }, null, null]);
}
{ // EPUB 2: the ncx; no table at all: the headings; names in other capitals, and with spaces
  const ncx = '<ncx><navMap><navPoint><navLabel><text>One</text></navLabel><content src="text/c1.xhtml"/><navPoint><navLabel><text>In it</text></navLabel><content src="text/c1.xhtml#s"/></navPoint></navPoint></navMap></ncx>';
  assert.deepEqual(openBook(makeBook({ files: { ...three, 'toc.ncx': ncx } }), false).toc.map((t) => [t.level, t.label, t.anchor]), [[0, 'One', ''], [1, 'In it', 's']]);
  assert.deepEqual(openBook(makeBook({ files: three }), false).toc.map((t) => t.label), ['第一章', '第二章', '致謝']);
  const b = openBook(makeBook({ files: { 'Text/C 1.xhtml': page('<p>x <a href="../text/c%202.xhtml#n">y</a></p>'), 'Text/c 2.xhtml': page('<p>z</p>') }, spine: ['text/c 1.xhtml', 'Text/c 2.xhtml'] }), false);
  assert.deepEqual(b.chapters.map((c) => c.path), ['OPS/Text/C 1.xhtml', 'OPS/Text/c 2.xhtml']);
  assert.ok(JSON.stringify(b.chapter(0)).includes('"link":{"path":"OPS/Text/c 2.xhtml","anchor":"n"}'));
}
{ // KOReader's number counts files that are missing, and those with linear="no", but not a line that names nothing
  const b = openBook(makeBook({ files: three, spine: ['text/gone.xhtml', ['text/c1.xhtml', 'no'], 'text/c2.xhtml'] }), false);
  assert.deepEqual(b.chapters.map((c) => [c.spine, c.linear]), [[2, false], [3, true]]);
  const opf = '<package><manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="nobody"/><itemref idref="a"/></spine></package>';
  const own = openBook(zipSync({ 'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>'), 'book.opf': strToU8(opf), 'a.xhtml': strToU8(page('x')) }), false);
  assert.deepEqual([own.chapters.map((c) => c.spine), own.title, own.author], [[1], '', '']);
}
{ // A page that is a picture, a comic, a cover in a first page of its own
  const b = openBook(makeBook({ files: { 'cover.xhtml': page('<svg><image xlink:href="img/dot.png"/></svg>'), 'img/dot.png': DOT, 'b.xhtml': page('<p>x</p>') }, spine: ['cover.xhtml', 'img/dot.png', 'b.xhtml'], metadata: '<meta property="rendition:layout">pre-paginated</meta>' }), false);
  assert.deepEqual([b.cover, b.fixed, b.chapters.map((c) => c.chars)], ['OPS/img/dot.png', true, [0, 0, 1]]);
  assert.equal(b.chapter(1).kids.length, 1);
}

// ---------------------------------------------------------------- broken books
const good = makeBook({ files: three });
assert.equal(why(() => openBook(good, true)), 'opened');
assert.equal(why(() => openBook(new Uint8Array(0), false)), 'damaged');
assert.equal(why(() => openBook(strToU8('<html>an error page saved as a book</html>'), false)), 'damaged');
assert.equal(why(() => openBook(good.subarray(0, good.length / 2), false)), 'damaged', 'half a book');
assert.equal(why(() => openBook(zipSync({ 'a.txt': strToU8('x') }), false)), 'damaged', 'a zip that is no book');
assert.equal(why(() => openBook(makeBook({ files: three, spine: ['gone.xhtml'] }), false)), 'damaged', 'no chapter is there');
assert.equal(openBook(zipSync({ 'x/book.opf': strToU8('<package><manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>'), 'x/a.xhtml': strToU8('<p>y') }), false).chapters[0].path, 'x/a.xhtml', 'without a container the package is looked for');
{
  const lock = (algorithm: string, uri: string): Record<string, string> => ({ 'META-INF/encryption.xml': `<encryption><enc:EncryptedData xmlns:enc="x"><enc:EncryptionMethod Algorithm="${algorithm}"/><enc:CipherData><enc:CipherReference URI="${uri}"/></enc:CipherData></enc:EncryptedData></encryption>` });
  assert.equal(why(() => openBook(makeBook({ files: three, top: lock('http://www.w3.org/2001/04/xmlenc#aes128-cbc', 'OPS/text/c1.xhtml') }), false)), 'locked');
  assert.equal(why(() => openBook(makeBook({ files: three, top: lock('http://www.w3.org/2001/04/xmlenc#aes128-cbc', 'ops/Text/C1.xhtml') }), false)), 'locked', 'in other capitals');
  assert.equal(why(() => openBook(makeBook({ files: three, top: lock('http://www.idpf.org/2008/embedding', 'OPS/f.otf') }), false)), 'opened', 'a scrambled font is no lock');
}
{ // Only the table of contents is damaged: the headings are taken instead
  const b = makeBook({ files: { ...three, 'nav.xhtml': page('<nav epub:type="toc"><ol><li><a href="text/c1.xhtml">x</a></li></ol></nav>') } });
  assert.deepEqual(openBook(lying(b, 'OPS/nav.xhtml', 3), false).toc.map((t) => t.label), ['第一章', '第二章', '致謝']);
  // A zip that has a name as it stands in an address
  const names = zipSync({ 'book.opf': strToU8('<package><manifest><item id="a" href="a%20b.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>'), 'a%20b.xhtml': strToU8('x') });
  assert.equal(openBook(names, false).chapters[0].path, 'a%20b.xhtml');
}
{ // Every byte changed in turn, in steps: it opens or says why, and never fails in another way or hangs.
  const small = makeBook({ files: { 'a.xhtml': page('<p>x</p>'), 'dot.png': DOT } });
  for (let i = 0; i < small.length; i += 3) for (const v of [0, 255, small[i] ^ 1]) {
    const b = small.slice();
    b[i] = v;
    why(() => { const k = openBook(b, false); k.chapters.forEach((_, n) => k.chapter(n)); k.picture('OPS/dot.png'); });
  }
}

{ // A chapter with other bytes than it was packed from, as in a file that is only half synced: never shown as if it were whole
  const many = Array.from({ length: 20_000 }, (_, i) => (i * 7919) % 10_007).join(' ');
  for (const [text, level] of [[many, 6], [many, 0], ['short', 0]] as const) {
    const whole = zipSync({ 'book.opf': strToU8('<package><manifest><item id="a" href="a.xhtml"/><item id="b" href="b.xhtml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>'), 'b.xhtml': strToU8('x'), 'a.xhtml': strToU8(text) }, { level });
    const v = new DataView(whole.buffer, whole.byteOffset);
    let start = 0;
    while (v.getUint32(start, true) !== 0x04034b50 || whole[start + 30] !== 97) start++; // (a.xhtml: the only name with an a in front)
    const length = v.getUint32(start + 18, true);
    start += 37;
    assert.deepEqual(openBook(whole, false).chapters.map((c) => c.damaged), [false, false]);
    for (let i = 0; i < 20; i++) {
      const b = whole.slice(), at = start + Math.floor((length - 2) * (i / 20));
      b.fill(b[at] ^ 0x55, at, at + 1 + (i % 2) * Math.min(100, length >> 1));
      assert.deepEqual(openBook(b, false).chapters.map((c) => c.damaged), [true, false], `${text.length} ${level} ${i}`);
    }
  }
}

// ---------------------------------------------------------------- books made to do harm
{
  const MB = 1024 * 1024, bomb = makeBook({ files: { ...three, 'zero.xhtml': new Uint8Array(60 * MB) }, spine: ['text/c1.xhtml', 'zero.xhtml'] });
  assert.ok(bomb.length < MB, 'small as a file');
  assert.equal(why(() => openBook(bomb, true)), 'toobig', 'a phone: 40 MB at most');
  const t = Date.now();
  assert.deepEqual(openBook(lying(bomb, 'OPS/zero.xhtml', 1000), true).chapters.map((c) => c.damaged), [false, true], 'it says it is small: stopped where that is passed');
  assert.equal(why(() => openBook(lying(bomb, 'OPS/zero.xhtml', 0xffffffff), false)), 'toobig');
  assert.ok(Date.now() - t < 3000);
  { // One damaged chapter, here a small file that says it is smaller: the others can be read
    const b = openBook(lying(good, 'OPS/text/c1.xhtml', 5), false);
    assert.deepEqual(b.chapters.map((c) => [c.damaged, c.chars]), [[true, 0], [false, 400], [false, 200]]);
    assert.equal(why(() => b.chapter(0)), 'damaged');
    assert.ok(JSON.stringify(b.chapter(1)).includes('第二章'));
    const drawn = openBook(lying(makeBook({ files: { 'cover.svg': '<svg><text>Cover</text></svg>', 'a.xhtml': page('x') }, spine: ['cover.svg', 'a.xhtml'] }), 'OPS/cover.svg', 5), false);
    assert.deepEqual([drawn.chapters.map((c) => [c.damaged, c.chars]), drawn.cover], [[[true, 0], [false, 1]], null], 'a drawn first page too');
    assert.equal(why(() => openBook(lying(makeBook({ files: { 'a.xhtml': page('x') } }), 'OPS/a.xhtml', 5), false)), 'damaged', 'nothing of it can be read');
  }
  // Many files that are each not too big: they count together (the sizes are only written, that is what is added up).
  // A file whose packed words end at once, with a lot of nothing after them: unpacking stops
  const filled = new Uint8Array(24 * MB), t2 = Date.now();
  filled.set(deflateSync(strToU8('12345')));
  const stuffed = zipSync({ 'a.xhtml': filled }, { level: 0 }), view = new DataView(stuffed.buffer, stuffed.byteOffset), central = stuffed.length - 22 - 46 - 7;
  assert.equal(view.getUint32(central, true), 0x02014b50);
  view.setUint16(central + 10, 8, true);
  view.setUint32(central + 16, 0xcbf53a1c, true); // (the sum of 12345)
  view.setUint32(central + 24, 5, true);
  assert.equal(strFromU8(new Zip(stuffed, false).read('a.xhtml')!), '12345');
  view.setUint32(central + 24, 5000, true);
  assert.equal(why(() => new Zip(stuffed, false).read('a.xhtml')), 'damaged', 'less than it says');
  assert.ok(Date.now() - t2 < 3000, `took ${Date.now() - t2} ms`);
  const many = zipSync(Object.fromEntries(Array.from({ length: 160 }, (_, i) => [`${100 + i}.xhtml`, strToU8('x')])));
  assert.equal(why(() => new Zip(lying(many, '1', MB), false)), 'opened', '100 of them');
  assert.equal(why(() => new Zip(lying(lying(many, '1', MB), '2', MB), false)), 'toobig', '160');
  // Sound and video are not read, so they do not make a book too big.
  const song = makeBook({ files: { ...three, 'a.mp3': 'x', 'b.png': 'x' } });
  assert.deepEqual([why(() => openBook(lying(song, 'OPS/a.mp3', 60 * MB), true)), why(() => openBook(lying(song, 'OPS/b.png', 60 * MB), true))], ['opened', 'toobig']);
  assert.deepEqual([bookTooBig(120 * MB, true), bookTooBig(120 * MB, false)], [true, false]);
}
{ // The same file many times in the reading order and the manifest: read once.
  const opf = `<package><manifest><item id="a" href="a.xhtml"/>${'<item id="n" href="n.xhtml" properties="nav"/>'.repeat(3)}${Array.from({ length: 2000 }, (_, i) => `<item id="n${i}" href="n.xhtml" properties="nav"/>`).join('')}</manifest><spine>${'<itemref idref="a"/>'.repeat(2000)}</spine></package>`;
  const long = page(`<p>${'字 '.repeat(500_000)}</p>`), t = Date.now();
  const b = openBook(zipSync({ 'book.opf': strToU8(opf), 'a.xhtml': strToU8(long), 'n.xhtml': strToU8(long) }, { level: 1 }), false);
  assert.deepEqual([b.chapters.length, b.chapters[1999].chars, b.chapters[1999].spine], [2000, 999_999, 2000]);
  assert.ok(Date.now() - t < 3000, `took ${Date.now() - t} ms`);
}
{ // A GIF that is small by its screen and huge by its frame: a browser makes it as large as the frame
  const gif = (w: number, h: number): Uint8Array => Uint8Array.from([...strToU8('GIF89a'), 1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255, 0x21, 0xf9, 4, 0, 0, 0, 0, 0, 0x2c, 0, 0, 0, 0, w & 255, w >> 8, h & 255, h >> 8, 0, 2, 2, 0x44, 1, 0, 0x3b]);
  assert.deepEqual([bookPicture(gif(1, 1))?.size, bookPicture(gif(20, 10))?.size, bookPicture(gif(12000, 12000)), bookPicture(gif(1, 1).subarray(0, 30))?.size], [{ w: 1, h: 1 }, { w: 20, h: 10 }, null, { w: 1, h: 1 }]);
}
{ // Headings and lines that are pictures, a heading in a comment, a table that does not say what it is, names composed otherwise
  const b = openBook(makeBook({ files: { 'a.xhtml': page('<h1><img src="q.png" alt="Chapter One"/></h1>'), 'b.xhtml': page('<!-- <h1>Template</h1> --><h1>Real</h1>'), 'c.xhtml': page('<h2><!-- <b>x</b> -->Notes &amp; more</h2>') } }), false);
  assert.deepEqual(b.toc.map((t) => t.label), ['Chapter One', 'Real', 'Notes & more']);
  assert.deepEqual(b.chapters.map((k) => k.heading), ['', 'Template', 'Notes & more'], 'as the log has them');
  const line = openBook(makeBook({ files: { 'a.xhtml': page('x'), 'nav.xhtml': page('<nav epub:type="toc"><ol><li><a href="a.xhtml"><img src="q.png" alt="Pic"/></a></li></ol></nav>') } }), false);
  assert.equal(line.toc[0].label, 'Pic');
  const ncx = '<ncx><navMap><navPoint><navLabel><text>One</text></navLabel><content src="cafe\u0301.xhtml"/></navPoint></navMap></ncx>';
  const old = openBook(zipSync({ 'book.opf': strToU8('<package><manifest><item id="a" href="caf\u00e9.xhtml"/><item id="t" href="toc.xml" media-type="text/xml"/></manifest><spine toc="t"><itemref idref="a"/></spine></package>'), 'cafe\u0301.xhtml': strToU8('x'), 'toc.xml': strToU8(ncx) }), false);
  assert.deepEqual([old.toc.map((t) => [t.label, t.chapter]), old.chapters[0].name, old.chapters[0].heading], [[['One', 0]], 'One', '']);
}
{ // The same book as a PDF beside it, written first; one that says no kind
  const roots = (r: string): string => openBook(zipSync({ 'META-INF/container.xml': strToU8(`<container><rootfiles>${r}</rootfiles></container>`), 'a.pdf': strToU8('%PDF'), 'book.xml': strToU8('<package><metadata><title>T</title></metadata><manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>'), 'a.xhtml': strToU8(page('x')) }), false).title;
  assert.equal(roots('<rootfile full-path="a.pdf" media-type="application/pdf"/><rootfile full-path="book.xml" media-type="application/oebps-package+xml"/>'), 'T');
  assert.equal(roots('<rootfile full-path="book.xml"/>'), 'T');
}
{ // The name to show and the heading that counts can come from two links: the log passes over one without letters
  const two = (first: string, item = ''): (string | null)[] => {
    const nav = `<nav epub:type="toc"><ol>${first}<li><a href="b.xhtml">Notes</a></li></ol></nav>`;
    const b = openBook(zipSync({ 'book.opf': strToU8(`<package><manifest><item id="a" href="a.xhtml"/><item id="b" href="b.xhtml"/>${item}<item id="n" href="nav.xhtml" properties="nav"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>`), 'a.xhtml': strToU8(page('x'.repeat(800))), 'b.xhtml': strToU8(page('y'.repeat(200))), 'nav.xhtml': strToU8(page(nav)), 't.ncx': strToU8('<ncx><navMap><navPoint><navLabel><text>Other</text></navLabel><content src="b.xhtml"/></navPoint></navMap></ncx>') }), false);
    return [b.chapters[1].name, b.chapters[1].heading];
  };
  assert.deepEqual(two('<li><a href="b.xhtml"><img src="q.png" alt="Pic"/></a></li>'), ['Pic', 'Notes']);
  assert.deepEqual(two('', '<item id="t" href="t.ncx" media-type="application/octet-stream"/>'), ['Notes', 'Notes'], 'the table that is shown gives the names');
  const other = openBook(makeBook({ files: { 'a.xhtml': page('x'), 'b.xhtml': page('y'), 'nav.xhtml': page('<nav epub:type="landmarks"><ol><li><a href="a.xhtml">Begin Reading</a></li></ol></nav><nav epub:type="toc"><ol><li><a href="a.xhtml">One</a></li></ol></nav><nav epub:type="page-list"><ol><li><a href="b.xhtml">37</a></li></ol></nav>') } }), false);
  assert.deepEqual(other.chapters.map((c) => [c.name, c.heading]), [['One', 'Begin Reading'], ['', '37']], 'the heading as the log has it');
}
{ // A package with spaces and line ends around what it names, and with Windows' paths
  const b = openBook(zipSync({ 'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path=" O/book.opf "/></rootfiles></container>'), 'O/book.opf': strToU8('<package><manifest><item id="a " href=" text\\\\a.xhtml"/><item id="b" href="text/b.xhtml\n"/><item id="t" href=" toc.xml" media-type="text/xml"/></manifest><spine toc=" t"><itemref idref=" a"/><itemref idref="b\n"/></spine></package>'), 'O\\text\\a.xhtml': strToU8('x'), 'O/text/b.xhtml': strToU8('y'), 'O/toc.xml': strToU8('<ncx><navMap><navPoint><navLabel><text>One</text></navLabel><content src=" text/a.xhtml "/></navPoint></navMap></ncx>') }), false);
  assert.deepEqual(b.chapters.map((c) => [c.path, c.name]), [['O/text/a.xhtml', 'One'], ['O/text/b.xhtml', '']]);
}
{ // A book that is not in UTF-8 is shown as it means, and counted as the log counts it: as if it were
  const words = [0xd6, 0xd0], xml = '<?xml version="1.0" encoding="gb2312"?>', text = (before: string, after: string): Uint8Array => Uint8Array.from([...strToU8(xml + before), ...words, ...strToU8(after)]);
  const files = { 'a.xhtml': text('<h1>', '</h1><p>x</p>'), 'b.xhtml': text('<p>', '</p>'), 'toc.ncx': text('<ncx><navMap><navPoint><navLabel><text>', '</text></navLabel><content src="b.xhtml"/></navPoint></navMap></ncx>') };
  const b = openBook(makeBook({ files, spine: ['a.xhtml', 'b.xhtml'] }), false), log = (f: Uint8Array): string => countedText(new TextDecoder().decode(f));
  assert.deepEqual(b.chapters.map((c) => [c.name, c.chars]), [['中', log(files['a.xhtml']).length], ['中', log(files['b.xhtml']).length]]);
  assert.deepEqual(b.chapters.map((c) => c.heading), Array(2).fill(new TextDecoder().decode(Uint8Array.from(words))));
  assert.ok(JSON.stringify(b.chapter(1)).includes('中'));
}
{ // A nav file without a table of contents: its other lists are none; one that does not say what it is, is
  const toc = (nav: string): string[] => openBook(makeBook({ files: { 'a.xhtml': page('x'), 'nav.xhtml': page(nav), 'toc.ncx': '<ncx><navMap><navPoint><navLabel><text>One</text></navLabel><content src="a.xhtml"/></navPoint></navMap></ncx>' } }), false).toc.map((t) => t.label);
  const list = '<ol><li><a href="a.xhtml">Start</a></li></ol>', marks = `<nav epub:type="landmarks">${list}</nav><nav epub:type="page-list">${list}</nav>`;
  assert.deepEqual([toc(marks), toc(`${marks}<nav>${list}</nav>`), toc(list)], [['One'], ['Start'], ['Start']]);
}
{ // Lines in a heading are words apart, the reading of a character is not part of its name; the count keeps the log's way.
  const h = '<h1>CHAPTER ONE<br/>The <ruby>海<rt>うみ</rt></ruby></h1>';
  const own = openBook(makeBook({ files: { 'a.xhtml': page(h) } }), false), line = openBook(makeBook({ files: { 'a.xhtml': page('x'), 'nav.xhtml': page(`<nav epub:type="toc"><ol><li><a href="a.xhtml">1<br/>The sea</a></li></ol></nav>`) } }), false);
  assert.deepEqual([own.toc[0].label, own.chapters[0].name, own.chapters[0].heading], ['CHAPTER ONE The 海', 'CHAPTER ONE The 海', 'CHAPTER ONEThe 海うみ']);
  assert.deepEqual([line.toc[0].label, line.chapters[0].name, line.chapters[0].heading], ['1 The sea', '1 The sea', '1The sea']);
}
{ // A picture without a picture's name, that the package says is one
  const b = openBook(makeBook({ files: { 'a.xhtml': page('<img src="cover" alt="c"/>') }, top: { 'OPS/cover': DOT }, manifest: '<item id="c" href="cover" media-type="image/png" properties="cover-image"/>' }), false);
  assert.deepEqual([b.cover, b.chapter(0).kids.map((k) => typeof k !== 'string' && k.picture)], ['OPS/cover', ['OPS/cover']]);
}
{ // A picture that is small as a file and huge once shown; one that is something else
  const huge = DOT.slice();
  new DataView(huge.buffer).setUint32(16, 60_000); new DataView(huge.buffer).setUint32(20, 60_000);
  const b = openBook(makeBook({ files: { 'a.xhtml': page('<img src="huge.png" alt="huge"/><img src="page.png"/><img src="d.svg" alt="drawing"/>'), 'huge.png': huge, 'page.png': '<script>1</script>', 'd.svg': '<svg onload="1"/>' } }), false);
  assert.deepEqual([b.picture('OPS/huge.png'), b.picture('OPS/page.png'), b.picture('OPS/d.svg')], [null, null, null]);
  assert.deepEqual(b.chapter(0).kids.map((k) => typeof k !== 'string' && [k.picture, k.attrs]), [[undefined, { alt: 'huge' }], [undefined, {}], [undefined, { alt: 'drawing' }]]);
}
{ // Names that are special to JavaScript, or lead out of the zip
  const b = openBook(makeBook({ files: { '__proto__.xhtml': page('<p>x</p>'), 'constructor': 'x' }, top: { '../../evil.xhtml': 'x' }, manifest: '<item id="__proto__" href="../../evil.xhtml"/>' }), false);
  assert.deepEqual(b.chapters.map((c) => c.path), ['OPS/__proto__.xhtml']);
  assert.equal(b.picture('constructor'), null);
  assert.equal(({} as Record<string, unknown>).evil, undefined);
}

// ---------------------------------------------------------------- how much is read, as Reading Log has it
const c = (heading: string, chars: number, linear = true): Chapter => ({ path: heading, spine: 1, linear, chars, heading });
{
  const book = [c('第1章', 400), c('第2章', 400), c('致谢', 200)];
  assert.deepEqual([bodyEnd(book), percentAt(book, { chapter: 0, at: 0 }), percentAt(book, { chapter: 1, at: 0.5 }), percentAt(book, { chapter: 1, at: 1 }), percentAt(book, { chapter: 2, at: 0 })], [2, 0, 75, 100, 100]);
  assert.deepEqual([percentAt(book, { chapter: 9, at: 0 }), percentAt(book, { chapter: -1, at: 0 }), percentAt([c('', 0)], { chapter: 0, at: 0 }), percentAt(book, { chapter: 0, at: 7 })], [null, null, null, 50]);
  assert.equal(percentAt([c('Cover', 0), c('Copyright', 0), c('Story', 0)], { chapter: 2, at: 0 }), null, 'a book of pictures is not read to its end on its second page');
  assert.equal(bodyEnd([c('Acknowledgements', 100), c('Chapter 1', 400), c('Notes:', 100), c('Chapter 2', 400), c('Also by the author', 50)]), 4, 'only after the last numbered chapter');
  assert.equal(percentAt([c('1', 100), c('note', 900, false), c('2', 100)], { chapter: 2, at: 0 }), 50, 'what is not read in passing does not count');
  assert.deepEqual([placeAt(book, 0), placeAt(book, 0.75), placeAt(book, 1), placeAt([c('', 0)], 0.5)], [{ chapter: 0, at: 0 }, { chapter: 1, at: 0.5 }, { chapter: 1, at: 1 }, { chapter: 0, at: 0 }]);
  for (let p = 0; p <= 100; p++) assert.equal(percentAt(book, placeAt(book, p / 100)), p, 'there and back');
  assert.equal(readTo(book, { chapter: 0, at: 0.25 }), 0.125, 'not rounded');
}
{ // The same characters as its patterns count (src/epub.ts there), on texts put together at random.
  const log = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(head|script|style)\b[\s\S]*?<\/\1>/gi, '').replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole: string, name: string) => {
      if (name[0] !== '#') return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' } as Record<string, string>)[name.toLowerCase()] ?? '?';
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }).replace(/\s+/g, ' ').trim();
  const bits = ['<!--', '-->', '<head', '</head>', '<HEAD>', '<header>', '<script>', '</SCRIPT>', '</script >', '<style', '</style>', '<p>', '</p>', '<', '>', ' ', '\n', '&amp;', '&nbsp;', '&mdash;', '&#x4e2d;', '&#160;', '&#9999999;', '&', ';', '中文', 'word', '<h1 a="b">', '<h2>', '</h2>', '</H1>', '<h4>', '\u3000'];
  let seed = 3;
  const r = (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  for (let n = 0; n < 20000; n++) {
    const s = Array.from({ length: r(16) }, () => bits[r(bits.length)]).join('');
    assert.equal(countedText(s), log(s), s);
    assert.equal(headingMarkup(s), /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(s)?.[1] ?? '', s);
  }
  for (const s of ['<', '<!--', '<head ', '<script>', '<h1 ', '<h1>', '&a', '&#']) {
    const t = Date.now(), long = s.repeat(1_000_000 / s.length);
    countedText(long); headingMarkup(long);
    assert.ok(Date.now() - t < 3000, `${s}… took ${Date.now() - t} ms`);
  }
}

// ---------------------------------------------------------------- MD5
for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 128, 1000, 70_001]) {
  const b = Uint8Array.from({ length: n }, (_, i) => (i * 7 + (i >> 8)) & 255);
  assert.equal(md5(b), createHash('md5').update(b).digest('hex'), `${n} bytes`);
}
assert.equal(md5(strToU8('xxabc').subarray(2)), '900150983cd24fb0d6963f7d28e17f72', 'a part of a larger buffer');
console.log('books: taking apart and counting ok');
