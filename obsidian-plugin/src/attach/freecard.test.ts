// A free file card (docs/design/free-attachments.md, F4): a video, audio, PDF or other file put straight on the Forma
// space with no note box. Same Node as a free picture (a floating Node marked formaFile, title one embed line), drawn as
// the card of a note (attach/card.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { layoutTree } from '../layout';
import { isNoteBox } from '../note';
import { type RawSheet, type RawTopic, detachedOf } from '../xmind';
import { canBeBoard } from '../board/model';
import { takesPriority, canMarkReference, takesStatus } from '../takes';
import { canPin } from '../sprint/model';
import { pictureMenu, pictureMoreMenu } from '../space/objects/filemenu';
import {
  CARD_SIZE, MIN_CARD_WIDTH, MIN_VIDEO_WIDTH, addPictures, canResize, defaultFileRect, fileBox, fileLine, freeFile, freePicture, hasResetSize, pictureLine, splitFree,
} from './free';
import { MAX_PICTURE_WIDTH, resizeRect } from './resize';

const node = (title: string, extra: Partial<RawTopic> = {}): RawTopic => ({ id: 'f', title, position: { x: 10, y: 20 }, formaFile: {}, ...extra });

// What a free file is: the picture rule widened to every file that is drawn as a card. A note embed (![[Note.md]]) is not
// one (it stays a link until internal links), and a hand-edited title is a plain Node.
{
  for (const name of ['Report.pdf', 'clip.mp4', 'song.mp3', 'sheet.xlsx', 'README', 'a.png']) {
    assert.equal(freeFile(node(`![[${name}]]`), true)?.target, name, `${name} is a free file`);
  }
  assert.equal(freeFile(node('![[Note.md]]'), true), null, 'a note is not a file card');
  assert.equal(freeFile(node('![[a.pdf]]'), false), null, 'only a floating Node');
  assert.equal(freeFile(node('![[a.pdf]]', { formaFile: undefined }), true), null, 'it needs the mark');
  assert.equal(freeFile(node('![[a.pdf]] and words'), true), null, 'a title changed by hand is a plain Node');
  assert.equal(freeFile(node('![[a.pdf]]\n![[b.pdf]]'), true), null, 'one file only');
  assert.equal(freeFile(node('![[a.pdf]]', { children: { attached: [{ id: 'c', title: 'c' }] } }), true), null, 'a Node with children is no file');
  assert.equal(freeFile(null, true), null);
  assert.equal(freePicture(node('![[a.pdf]]'), true), null, 'a card is not a picture');
  assert.equal(isNoteBox(node('![[a.pdf]]'), true), false, 'it is never a note box');
  assert.equal(fileLine('![[a.pdf|9x9]]')?.target, 'a.pdf');
  assert.equal(fileLine('![[a.png]]')?.target, 'a.png');
  assert.equal(fileLine('![[Note.md]]'), null);
  assert.equal(fileLine('text'), null);
  assert.equal(pictureLine('![[a.pdf]]'), null, 'pictureLine keeps meaning pictures');
}

// Its size: a card has a fixed default; a stored size (only a video's resize writes one) wins; a picture is as before.
{
  assert.deepEqual(fileBox({ target: 'Report.pdf' }, null), CARD_SIZE);
  assert.deepEqual(fileBox({ target: 'song.mp3', width: 300 }, null), { w: 300, h: Math.round((300 * CARD_SIZE.h) / CARD_SIZE.w) }, 'a width alone keeps the card shape');
  assert.deepEqual(fileBox({ target: 'a.png' }, { w: 1200, h: 600 }), { w: 300, h: 150 }, 'a picture is unchanged');
}

// A free video is drawn as its frame, like a picture: in the video's own shape, at most 300 wide until it is resized.
{
  const wide = { w: 1920, h: 1080 }, tall = { w: 1080, h: 1920 };
  assert.deepEqual(fileBox({ target: 'clip.mp4' }, null), { w: 300, h: 169 }, '16:9 until the file says');
  assert.deepEqual(fileBox({ target: 'clip.mp4' }, wide), { w: 300, h: 169 });
  assert.deepEqual(fileBox({ target: 'clip.mp4' }, tall), { w: 300, h: 533 }, 'a phone recording stands upright');
  assert.deepEqual(fileBox({ target: 'clip.mp4' }, { w: 200, h: 100 }), { w: 200, h: 100 }, 'a small video is not blown up');
  assert.deepEqual(fileBox({ target: 'clip.mp4' }, { w: 64, h: 36 }), { w: MIN_VIDEO_WIDTH, h: 68 }, '…but never too small to press');
  // What a resized video card of before wrote (a card's shape): the width stays, the shape is the video's.
  assert.deepEqual(fileBox({ target: 'clip.mp4', width: 520, height: 128 }, wide), { w: 520, h: 293 });
  assert.deepEqual(fileBox({ target: 'clip.mp4', width: 520, height: 128 }, null), { w: 520, h: 293 });
  // A size in a video's own shape is kept before the file has loaded, so the map does not jump.
  assert.deepEqual(fileBox({ target: 'clip.mp4', width: 200, height: 356 }, null), { w: 200, h: 356 });
  assert.deepEqual(fileBox({ target: 'clip.mp4', width: 99999 }, wide).w, MAX_PICTURE_WIDTH);
}

// A size written in the line by hand (or left by an earlier version) is kept within what a card can be drawn at.
{
  assert.deepEqual(fileBox({ target: 'a.pdf', width: 99999, height: 5 }, null), { w: MAX_PICTURE_WIDTH, h: 5 });
  assert.deepEqual(fileBox({ target: 'a.pdf', width: 0, height: 0 }, null), { w: MIN_CARD_WIDTH, h: 1 });
  assert.equal(fileBox({ target: 'a.pdf', width: 5 }, null).w, MIN_CARD_WIDTH);
}

// Reset size is offered on a picture, a video, and on any card whose line holds a size other than the default (so no card
// stays stuck at a size it cannot be resized from).
{
  assert.equal(hasResetSize({ target: 'a.png' }), true);
  assert.equal(hasResetSize({ target: 'clip.mp4' }), true);
  assert.equal(hasResetSize({ target: 'a.pdf' }), false);
  assert.equal(hasResetSize({ target: 'a.pdf', width: CARD_SIZE.w, height: CARD_SIZE.h }), false);
  assert.equal(hasResetSize({ target: 'a.pdf', width: 400, height: 100 }), true);
  assert.equal(hasResetSize({ target: 'song.mp3', width: 400 }), true);
}

// Only a picture and a video can be resized (the player is as wide as its card); PDF, audio and other files are fixed.
{
  assert.deepEqual(['a.png', 'clip.mp4', 'a.pdf', 'song.mp3', 'sheet.xlsx'].map((n) => canResize(n)), [true, true, false, false, false]);
  const r = { x: 100, y: 100, w: CARD_SIZE.w, h: CARD_SIZE.h };
  const big = resizeRect(r, 'se', CARD_SIZE.w, 0, MIN_CARD_WIDTH);
  assert.deepEqual(big, { x: 100, y: 100, w: CARD_SIZE.w * 2, h: CARD_SIZE.h * 2 }, 'the shape stays, the top-left corner stays');
  assert.equal(resizeRect(r, 'se', -1000, 0, MIN_CARD_WIDTH).w, MIN_CARD_WIDTH, 'a card is never narrower than its least');
  assert.ok(MIN_CARD_WIDTH >= 210, 'as wide as the card text needs');
  assert.ok(Math.round((MIN_CARD_WIDTH * CARD_SIZE.h) / CARD_SIZE.w) >= 50, 'and as high as its two lines of words need');
  assert.deepEqual(defaultFileRect({ x: 5, y: 6, w: 999, h: 111 }), { x: 5, y: 6, ...CARD_SIZE }, 'reset size: the default card, the corner stays');
}

// The layout: a free file is a floating panel at its top-left corner, like a picture.
{
  const f = node('![[a.pdf]]', { id: 'free', position: { x: -500, y: 40 } });
  const root: RawTopic = { id: 'root', title: 'Central', children: { attached: [{ id: 'a', title: 'A' }], detached: [f] } };
  const measure = (text: string): { w: number; h: number; lines: string[] } => ({ w: 20 + text.length * 7, h: 24, lines: [text] });
  const boxes = layoutTree(root, measure as never, measure as never, { right: null, measure: (t) => (t.id === 'free' ? { ...CARD_SIZE, anchor: { w: 0, h: 0 } } : undefined) });
  const b = boxes.find((x) => x.id === 'free')!;
  assert.deepEqual([b.x, b.y, b.w, b.h, b.floating, b.panel], [-500, 40, CARD_SIZE.w, CARD_SIZE.h, true, true]);
}

// Dropped together: pictures and files form one row (a gap of 16), each as wide as it is; notes are not files.
{
  const sheet: RawSheet = { id: 's', title: 'S', rootTopic: { id: 'root', title: 'Central' } } as RawSheet;
  const ids = addPictures(sheet, ['![[a.png|100x50]]', '![[Report.pdf]]', '![[clip.mp4]]'], { x: 0, y: 0 });
  assert.equal(ids.length, 3);
  assert.deepEqual(detachedOf(sheet.rootTopic).map((x) => [x.title, x.position]), [
    ['![[a.png|100x50]]', { x: 0, y: 0 }],
    ['![[Report.pdf]]', { x: 116, y: 0 }],
    ['![[clip.mp4]]', { x: 116 + CARD_SIZE.w + 16, y: 0 }],
  ]);
  assert.ok(detachedOf(sheet.rootTopic).every((x) => freeFile(x, true)), 'each is a free file');
  assert.deepEqual(splitFree(['![[a.png|1x1]]', '![[Note.md]]', '![[r.pdf]]', 'plain']), { free: ['![[a.png|1x1]]', '![[r.pdf]]'], other: ['![[Note.md]]', 'plain'] });
}

// A free file is no task, and its menu is the picture's (Open in Obsidian), with Reset size only where it can be resized.
{
  const p = node('![[a.pdf]]', { id: 'free' });
  const root: RawTopic = { id: 'root', title: 'Central', children: { attached: [], detached: [p] } };
  assert.equal(takesStatus(root, p), false);
  assert.equal(canMarkReference(root, p), false);
  assert.equal(takesPriority(root, p), false);
  assert.equal(canPin(root, p), false);
  assert.equal(canBeBoard(root, p), false);
  const titles = (m: ReturnType<typeof pictureMenu>): string[] => m.map((e) => (e === '-' ? '-' : e.title));
  assert.deepEqual(titles(pictureMenu(['free'], 'free', false)), ['Cut', 'Copy', 'Duplicate', '-', 'Delete', '-', 'Boundary', '-', 'Open in Obsidian', 'Put into note box']);
  assert.deepEqual(titles(pictureMenu(['free'], 'free', false, false)), ['Cut', 'Copy', 'Duplicate', '-', 'Delete', '-', 'Boundary', '-', 'Open in Obsidian'], 'a cropped picture cannot go into a note');
  assert.deepEqual(titles(pictureMenu(['free'], 'free', true)), ['Cut', 'Copy', 'Duplicate', '-', 'Delete', '-', 'Boundary', '-', 'Open in Obsidian', 'Reset size', 'Put into note box']);
  assert.deepEqual(titles(pictureMenu(['free'], 'free')), ['Cut', 'Copy', 'Duplicate', '-', 'Delete', '-', 'Boundary', '-', 'Open in Obsidian', 'Reset size', 'Put into note box'], 'a picture as before');
  // A PDF: the card offers its pages; a page offers to start there and to be a card again. Not for several at once.
  assert.deepEqual(titles(pictureMenu(['pdf'], 'pdf', false, false, undefined, 'card')).slice(8), ['Show pages', 'Open in Obsidian']);
  assert.deepEqual(titles(pictureMenu(['pdf'], 'pdf', true, false, undefined, 'page')).slice(8), ['Start at this page', 'Show as card', 'Open in Obsidian', 'Reset size']);
  assert.ok(!titles(pictureMenu(['pdf', 'b'], 'pdf', true, false, undefined, 'page')).includes('Show as card'));

  // The phone's ⋮ menu on a picture: Crop first (only for a picture that can be), and no Status, Priority, Move to or board.
  const more = (crop: boolean, resizable = true, intoNote = true, multi = false): string[] => pictureMoreMenu(multi, 'free', { crop, resizable, intoNote }).map((e) => (e === '-' ? '-' : e.title));
  assert.deepEqual(more(true), ['Crop', 'Duplicate', 'Open in Obsidian', 'Reset size', 'Put into note box', 'Boundary', 'Multi-select']);
  assert.deepEqual(more(false, false, false, true), ['Duplicate', 'Open in Obsidian', 'Boundary', 'Done selecting'], 'a card: no Crop, no Reset size');
  const crop = pictureMoreMenu(false, 'free', { crop: true, resizable: true, intoNote: true })[0] as { cmd?: unknown };
  assert.deepEqual(crop.cmd, { do: 'file', key: 'crop', id: 'free' }, 'Crop asks the view to start the crop mode');
}

console.log('free file cards ok');
