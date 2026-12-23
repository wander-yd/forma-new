import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_HTML, htmlToMarkdown, pastedBoxes } from './pasted';
import { liftPictures, onlyPictures, pictureFiles, placePictures } from './pastedpictures';

const img = (data: string, more = ' width="200" height="100"'): string => `<img src="data:image/png;base64,${data}"${more}>`;
const oneNote = (body: string): string => `<meta name=Generator content="Microsoft OneNote 15"><div style="direction:ltr;border-width:100%">${body}</div>`;

void test('OneNote pictures come out of the HTML, in order, and what is left is short', () => {
  const big = 'A'.repeat(MAX_HTML);
  const got = liftPictures(oneNote(`<p>One ${img(big, ' alt="x > y" width="200" height="100"')}</p><p>${img('BBBB')}</p>`))!;
  assert.deepEqual(got.pictures, [{ type: 'image/png', base64: big }, { type: 'image/png', base64: 'BBBB' }]);
  assert.ok(got.html.length < 300 && !got.html.includes('AAAA') && got.html.includes('\uE0000\uE001') && got.html.includes('\uE0001\uE001'));
});

void test('tag icons stay, and other apps’ HTML is left alone', () => {
  assert.equal(liftPictures(oneNote(`<p>${img('BBBB', ' width="16" height="16" alt="To Do"')}task</p>`)), null);
  assert.equal(liftPictures(`<p>${img('BBBB')}</p>`), null);
  assert.equal(liftPictures(oneNote('<p>words <img src="https://example.com/a.png"></p>')), null);
  assert.equal(liftPictures(''), null);
});

void test('a container that holds only a picture is still a container of its own', () => {
  const box = (left: number, body: string): string => `<div style="margin-left:${left}in;width:2in"><p>${body}</p></div>`;
  const got = liftPictures(oneNote(box(0, 'words') + box(3, img('BBBB'))))!;
  assert.equal(pastedBoxes(got.html), 'words\n\n\n\uE0000\uE001');
});

void test('pictures alone, or with words', () => {
  assert.equal(onlyPictures('\uE0000\uE001\n\n\u00a0\uE0001\uE001'), true);
  assert.equal(onlyPictures('see \uE0000\uE001'), false);
});

void test('each picture’s line goes where it stood; a table cell keeps its bars escaped; a failed one leaves nothing', () => {
  const text = 'a\n\uE0000\uE001\n| x | \uE0001\uE001 |\n\uE0002\uE001';
  assert.equal(placePictures(text, ['![[a.png|3x2]]', '![[b.png|3x2]]', '']), 'a\n![[a.png|3x2]]\n| x | ![[b.png\\|3x2]] |\n');
});

void test('a picture inside a link, bold or highlighted words keeps a line of its own, outside them', () => {
  const linked = liftPictures(oneNote(`<p><a href="https://example.com/">${img('BBBB')}</a></p>`))!;
  assert.equal(htmlToMarkdown(linked.html), '\uE0000\uE001');
  const styled = liftPictures(oneNote(`<p><span style="background:yellow;mso-highlight:yellow"><b>see ${img('BBBB')}</b></span></p>`))!;
  assert.match(htmlToMarkdown(styled.html), /see\S* \uE0000\uE001$/);
  assert.deepEqual(pictureFiles(linked.pictures).map((f) => [f.name, f.size]), [['image.png', 3]]);
});
