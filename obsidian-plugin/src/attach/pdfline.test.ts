// What a free PDF's line says about how it shows (pdfline.ts): the card or a page, the page it starts at, and the size.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { parseEmbedLine, writeEmbedLine } from '../note/syntax/embed';
import type { RawTopic } from '../xmind';
import { CARD_SIZE } from './card';
import { fileBox, freeFile } from './free';
import { MAX_PICTURE_WIDTH } from './resize';
import { MIN_PAGE_WIDTH, PAGE_WIDTH, atPage, cardEmbed, fileOfTarget, pageBox, pageEmbed, showsPage, startPage } from './pdfline';

const line = (text: string) => parseEmbedLine(text)!;

// No size is the card (every PDF put there before this), a card-shaped size is the card, any other size is the page.
{
  assert.equal(showsPage(line('![[a.pdf]]')), false);
  assert.equal(showsPage(line('![[a.pdf|300]]')), false, 'a width alone says nothing about a page');
  assert.equal(showsPage(line(`![[a.pdf|${CARD_SIZE.w}x${CARD_SIZE.h}]]`)), false);
  assert.equal(showsPage(line(`![[a.pdf|${CARD_SIZE.w * 2}x${CARD_SIZE.h * 2}]]`)), false, 'a bigger card is still a card');
  assert.equal(showsPage(line('![[a.pdf|300x424]]')), true);
  assert.equal(showsPage(line('![[docs/A B.PDF#page=3|300x424]]')), true);
  assert.equal(showsPage(line('![[a.png|300x424]]')), false, 'only a PDF has pages');
  assert.equal(showsPage(line('![[a.mp3|300x424]]')), false);
}

// "#page=3" is where a device that never turned it starts.
{
  assert.equal(startPage('a.pdf'), 1);
  assert.equal(startPage('a.pdf#page=3'), 3);
  assert.equal(startPage('a.pdf#zoom=2&page=12'), 12);
  assert.equal(startPage('a.pdf#page=0'), 1);
  assert.equal(startPage('page=4.pdf'), 1, 'the name of the file says nothing');
  assert.equal(fileOfTarget('a.pdf#page=3'), 'a.pdf');
  assert.equal(atPage('a.pdf#page=3', 7), 'a.pdf#page=7');
  assert.equal(atPage('a.pdf#page=3', 1), 'a.pdf', 'page 1 needs no words');
}

// Show pages writes a size in the page's shape; Show as card takes it off again and keeps the start page.
{
  assert.deepEqual(pageBox({ w: 595, h: 842 }), { w: PAGE_WIDTH, h: 425 });
  const wide = pageBox({ w: CARD_SIZE.w, h: CARD_SIZE.h });
  assert.equal(showsPage(line(`![[a.pdf|${wide.w}x${wide.h}]]`)), true, 'a page shaped like a card must not be read as one');
  const page = writeEmbedLine(pageEmbed(line('![[a.pdf#page=3]]'), { w: 595, h: 842 }));
  assert.equal(page, '![[a.pdf#page=3|300x425]]');
  assert.equal(writeEmbedLine(cardEmbed(line(page))), '![[a.pdf#page=3]]');
}

// On the space: the page takes the size in its line, held between the least and the most; the card keeps its own.
{
  const topic = (title: string): RawTopic => ({ id: 'p', title, position: { x: 0, y: 0 }, formaFile: {} });
  const box = (title: string) => fileBox(freeFile(topic(title), true)!, null);
  assert.deepEqual(box('![[a.pdf]]'), CARD_SIZE);
  assert.deepEqual(box('![[a.pdf|300x425]]'), { w: 300, h: 425 });
  assert.equal(box('![[a.pdf|10x14]]').w, MIN_PAGE_WIDTH);
  assert.equal(box('![[a.pdf|5000x7000]]').w, MAX_PICTURE_WIDTH);
}
