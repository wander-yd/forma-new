// A free picture: a floating Node that is only a picture, with no note box (docs/design/free-attachments.md, F1).
// Its title is the embed line, its position the top-left corner. Run with `npm test`.

import assert from 'node:assert/strict';
import { layoutTree } from '../layout';
import { isNoteBox, textToNote } from '../note';
import { type RawSheet, type RawTopic, detachedOf, findTopic } from '../xmind';
import { hasFileKey } from '../filekey';
import { canBeBoard } from '../board/model';
import { noteItems } from '../viewmenu';
import { takesPriority, canMarkReference, takesStatus } from '../takes';
import { canPin } from '../sprint/model';
import { moreMenu } from '../mapview/menus';
import { pictureMenu } from '../space/objects/filemenu';
import { NO_CROP, addChildPictures, addPictures, cropEdge, cropOf, defaultRect, childPicture, freePicture, isCropped, newPicture, pictureLine, takesPictureChild, restoreCrop, rowPositions, setPictureCrop, setPictureRect } from './free';
import { MAX_PICTURE_WIDTH, MIN_PICTURE_WIDTH, resizeRect, scaleGroup } from './resize';
import { pictureSize } from './size';

const pic = (title: string, extra: Partial<RawTopic> = {}): RawTopic => ({ id: 'p', title, position: { x: 10, y: 20 }, formaFile: {}, ...extra });

// What a free picture is: floating, no children, marked, and exactly one picture embed. Anything else is a plain Node,
// so a hand-edited file never loses data or becomes a note.
{
  assert.deepEqual(freePicture(pic('![[a.png|300x200]]'), true), { target: 'a.png', width: 300, height: 200 });
  assert.equal(freePicture(pic('![[a.png|300x200]]'), false), null, 'only a floating Node');
  assert.equal(freePicture(pic('![[a.png|300x200]]', { formaFile: undefined }), true), null, 'it needs the mark');
  assert.equal(freePicture(pic('![[a.png|300x200]] and words'), true), null, 'a title changed by hand is a plain Node');
  assert.equal(freePicture(pic('![[a.png]]\n![[b.png]]'), true), null, 'one picture only');
  assert.equal(freePicture(pic('![[a.pdf]]'), true), null, 'a picture, not another file (those come with F4)');
  assert.equal(freePicture(pic('![[a.png|300x200]]', { children: { attached: [{ id: 'c', title: 'c' }] } }), true), null, 'a Node with children is no picture');
  assert.equal(freePicture(null, true), null);
  assert.equal(hasFileKey(pic('x')), true);
  assert.equal(hasFileKey({ id: 'x', title: 'x' }), false);
  assert.equal(isNoteBox(pic('![[a.png|300x200]]'), true), false, 'it is never a note box');
  assert.equal(pictureLine('![[a.png|9x9]]')?.target, 'a.png');
  assert.equal(pictureLine('text'), null);
}

// Its size: what the line stores; a width alone keeps the picture's shape; nothing stored takes the file's shape, else a placeholder.
{
  assert.deepEqual(pictureSize({ width: 300, height: 200 }, null, 'space'), { w: 300, h: 200 });
  assert.deepEqual(pictureSize({ width: 100 }, { w: 400, h: 200 }, 'space'), { w: 100, h: 50 });
  assert.deepEqual(pictureSize({}, { w: 1200, h: 600 }, 'space'), { w: 300, h: 150 }, 'a new picture is at most 300 wide');
  assert.deepEqual(pictureSize({}, { w: 120, h: 80 }, 'space'), { w: 120, h: 80 });
  assert.deepEqual(pictureSize({}, null, 'space'), { w: 300, h: 200 }, 'a placeholder until the file has loaded');
}

// The layout: a free picture is a floating panel at its top-left corner, whatever its size, and only that (no note, no branch).
{
  const root: RawTopic = { id: 'root', title: 'Central', children: { attached: [{ id: 'a', title: 'A' }], detached: [pic('![[a.png|300x200]]', { id: 'free', position: { x: -500, y: 40 } })] } };
  const measure = (text: string): { w: number; h: number; lines: string[] } => ({ w: 20 + text.length * 7, h: 24, lines: [text] });
  const boxes = layoutTree(root, measure as never, measure as never, { right: null, measure: (t) => (t.id === 'free' ? { w: 300, h: 200, anchor: { w: 0, h: 0 } } : undefined) });
  const b = boxes.find((x) => x.id === 'free')!;
  assert.deepEqual([b.x, b.y, b.w, b.h, b.floating, b.panel], [-500, 40, 300, 200, true, true], 'its position is its top-left corner');
}

// Making them: the position, the line, one undo-able topic each; a row from the drop point, left to right.
{
  const t = newPicture('![[a.png|300x200]]', { x: 5, y: 6 });
  assert.deepEqual([t.title, t.position, t.formaFile], ['![[a.png|300x200]]', { x: 5, y: 6 }, {}]);
  assert.equal(freePicture(t, true)?.target, 'a.png');
  assert.deepEqual(rowPositions([{ w: 100, h: 50 }, { w: 40, h: 40 }, { w: 10, h: 10 }], { x: 7, y: 9 }), [{ x: 7, y: 9 }, { x: 123, y: 9 }, { x: 179, y: 9 }], 'a gap of 16 between pictures');
  const sheet: RawSheet = { id: 's', title: 'S', rootTopic: { id: 'root', title: 'Central' } } as RawSheet;
  const ids = addPictures(sheet, ['![[a.png|100x50]]', '![[b.png|40x40]]'], { x: 0, y: 0 });
  assert.equal(ids.length, 2);
  assert.deepEqual(detachedOf(sheet.rootTopic).map((x) => [x.title, x.position]), [['![[a.png|100x50]]', { x: 0, y: 0 }], ['![[b.png|40x40]]', { x: 116, y: 0 }]]);
  assert.equal(new Set(ids).size, 2, 'each has its own id');
  const note = textToNote('hello');
  assert.equal(freePicture(note, true), null);
}

// Resizing: the picture keeps its shape; the corner opposite the one dragged does not move; the width stays in range.
{
  const r = { x: 100, y: 100, w: 200, h: 100 };
  assert.deepEqual(resizeRect(r, 'se', 100, 0), { x: 100, y: 100, w: 300, h: 150 }, 'the top-left corner stays');
  assert.deepEqual(resizeRect(r, 'nw', -100, 0), { x: 0, y: 50, w: 300, h: 150 }, 'the bottom-right corner stays');
  assert.deepEqual(resizeRect(r, 'ne', 100, 0), { x: 100, y: 50, w: 300, h: 150 }, 'the bottom-left corner stays');
  assert.deepEqual(resizeRect(r, 'sw', -100, 0), { x: 0, y: 100, w: 300, h: 150 }, 'the top-right corner stays');
  assert.deepEqual(resizeRect(r, 'e', 100, 40), { x: 100, y: 100, w: 300, h: 150 }, 'the phone handle (right, middle) only goes sideways and keeps the top-left corner');
  // The longer way wins, so dragging down a corner also grows it.
  assert.deepEqual(resizeRect(r, 'se', 0, 100), { x: 100, y: 100, w: 400, h: 200 });
  assert.equal(resizeRect(r, 'se', -1000, 0).w, MIN_PICTURE_WIDTH, 'never narrower than the least');
  assert.equal(resizeRect(r, 'se', 99999, 0).w, MAX_PICTURE_WIDTH, 'never wider than the most');
  assert.deepEqual(resizeRect(r, 'nw', 5000, 0), { x: 100 + 200 - MIN_PICTURE_WIDTH, y: 100 + 100 - 12, w: MIN_PICTURE_WIDTH, h: 12 }, 'the far corner stays even at the least size');
  // Odd sizes round to whole units.
  const odd = resizeRect({ x: 0, y: 0, w: 301, h: 169 }, 'se', 7, 0);
  assert.ok(Number.isInteger(odd.w) && Number.isInteger(odd.h));
}

// Writing a size back changes only the size in the line and the corner; the file name and the mark stay.
{
  const t = pic('![[Pasted image.png|300x200]]');
  const e = freePicture(t, true)!;
  setPictureRect(t, e, { x: 33.04, y: -7, w: 450, h: 300 });
  assert.equal(t.title, '![[Pasted image.png|450x300]]');
  assert.deepEqual(t.position, { x: 33, y: -7 });
  assert.deepEqual(t.formaFile, {});
  const aliased = pic('![[a.png|my alias|300x200]]');
  setPictureRect(aliased, freePicture(aliased, true)!, { x: 0, y: 0, w: 60, h: 40 });
  assert.equal(aliased.title, '![[a.png|my alias|60x40]]', 'an alias stays');
}

// Reset size: the top-left corner stays; the default is the file's own shape, at most 300 wide.
{
  const r = { x: 10, y: 20, w: 700, h: 350 };
  assert.deepEqual(defaultRect(r, { w: 1400, h: 700 }), { x: 10, y: 20, w: 300, h: 150 });
  assert.deepEqual(defaultRect(r, { w: 100, h: 50 }), { x: 10, y: 20, w: 100, h: 50 });
  assert.deepEqual(defaultRect(r, null), { x: 10, y: 20, w: 300, h: 150 }, 'the shape it has now, when the file has not loaded');
}

// findTopic still finds it (it lives in the floating list, like a note).
{
  const sheet: RawSheet = { id: 's', title: 'S', rootTopic: { id: 'root', title: 'Central' } } as RawSheet;
  const [id] = addPictures(sheet, ['![[a.png|100x50]]'], { x: 0, y: 0 });
  assert.ok(findTopic(sheet.rootTopic, id));
}

// A free picture is no task: no status, priority, Reference, Sprint pin or board, and its menus offer none of them
// (nor Move to, which would make it the child of a branch).
{
  const p = pic('![[a.png|300x200]]', { id: 'free' });
  const root: RawTopic = { id: 'root', title: 'Central', children: { attached: [], detached: [p] } };
  assert.equal(takesStatus(root, p), false);
  assert.equal(canMarkReference(root, p), false);
  assert.equal(takesPriority(root, p), false);
  assert.equal(canPin(root, p), false);
  assert.equal(canBeBoard(root, p), false);
  const titles = (m: ReturnType<typeof pictureMenu>): string[] => m.map((e) => (e === '-' ? '-' : e.title));
  assert.deepEqual(titles(pictureMenu(['free'], 'free')), ['Cut', 'Copy', 'Duplicate', '-', 'Delete', '-', 'Boundary', '-', 'Open in Obsidian', 'Reset size', 'Put into note box']);
  assert.deepEqual(titles(pictureMenu(['free', 'other'], 'free')), ['Cut', 'Copy', 'Duplicate', '-', 'Delete', '-', 'Boundary'], 'with several selected, the items that act on one picture go');
  const flat = (m: ReturnType<typeof moreMenu>): string[] => m.flatMap((e) => (e === '-' ? [] : 'sub' in e ? [e.title, ...flat(e.sub)] : [e.title]));
  const more = flat(moreMenu(root, p, false));
  assert.ok(!more.includes('Move to…') && !more.includes('Status') && !more.includes('Priority') && !more.includes('Reference'), `the phone's menu offers no Move to, Status, Priority or Reference (${more.join(', ')})`);
  assert.ok(more.includes('Duplicate'));
}

// Cropping (F5): the line's size is what is shown, formaFile.crop says which part of the picture that is (fractions cut
// from each side). The file is never touched. What is read back from a damaged file is "no crop".
{
  assert.deepEqual(cropOf(pic('![[a.png|100x50]]')), NO_CROP);
  assert.deepEqual(cropOf(pic('x', { formaFile: { crop: { l: 0.1, t: 0, r: 0.25, b: 0.5 } } })), { l: 0.1, t: 0, r: 0.25, b: 0.5 });
  for (const bad of [{ l: 0.6, t: 0, r: 0.6, b: 0 }, { l: -0.1, t: 0, r: 0, b: 0 }, { l: 'a', t: 0, r: 0, b: 0 }, { l: 0.1 }, null, 5]) {
    assert.deepEqual(cropOf(pic('x', { formaFile: { crop: bad } })), NO_CROP, `a damaged crop (${JSON.stringify(bad)}) is no crop`);
  }
  assert.equal(isCropped(NO_CROP), false);
  assert.equal(isCropped({ l: 0, t: 0, r: 0.1, b: 0 }), true);
}

// Dragging an edge cuts that side: the other three edges stay where they are on the screen, the picture does not scale.
{
  const r = { x: 100, y: 100, w: 200, h: 100 };
  const left = cropEdge(r, NO_CROP, 'left', 50);
  assert.deepEqual(left.rect, { x: 150, y: 100, w: 150, h: 100 }, 'the left edge moves in; the right edge stays');
  assert.deepEqual(left.crop, { l: 0.25, t: 0, r: 0, b: 0 }, 'a quarter of the picture is cut');
  const right = cropEdge(r, NO_CROP, 'right', -50);
  assert.deepEqual(right.rect, { x: 100, y: 100, w: 150, h: 100 });
  assert.deepEqual(right.crop, { l: 0, t: 0, r: 0.25, b: 0 });
  const top = cropEdge(r, NO_CROP, 'top', 25);
  assert.deepEqual(top.rect, { x: 100, y: 125, w: 200, h: 75 });
  assert.deepEqual(top.crop, { l: 0, t: 0.25, r: 0, b: 0 });
  const bottom = cropEdge(r, NO_CROP, 'bottom', -25);
  assert.deepEqual(bottom.rect, { x: 100, y: 100, w: 200, h: 75 });
  assert.deepEqual(bottom.crop, { l: 0, t: 0, r: 0, b: 0.25 });
  // An edge dragged outwards cannot go past the picture itself.
  assert.deepEqual(cropEdge(r, NO_CROP, 'left', -80), { rect: r, crop: NO_CROP }, 'nothing to bring back on an uncropped edge');
  assert.deepEqual(cropEdge(r, NO_CROP, 'bottom', 80), { rect: r, crop: NO_CROP });
  // Cropped already (150 wide shows three quarters of a 200 wide picture):
  const c1 = cropEdge({ x: 0, y: 0, w: 150, h: 100 }, { l: 0.25, t: 0, r: 0, b: 0 }, 'left', -50);
  assert.deepEqual(c1.rect, { x: -50, y: 0, w: 200, h: 100 }, 'bringing a cut side back grows the picture the other way');
  assert.deepEqual(c1.crop, NO_CROP);
  assert.deepEqual(cropEdge({ x: 0, y: 0, w: 150, h: 100 }, { l: 0.25, t: 0, r: 0, b: 0 }, 'left', -999).rect, { x: -50, y: 0, w: 200, h: 100 }, 'only as far back as the whole picture');
  // The least shown is 24 each way (a bigger move stops there).
  assert.equal(cropEdge(r, NO_CROP, 'left', 999).rect.w, 24);
  assert.equal(cropEdge(r, NO_CROP, 'top', 999).rect.h, 24);
  assert.equal(cropEdge(r, NO_CROP, 'right', -999).rect.w, 24);
  assert.deepEqual(cropEdge(r, NO_CROP, 'right', -999).rect.x, 100);
  // The same part of the picture stays under the same screen spot, whatever order the edges were dragged in.
  let state = { rect: { x: 40, y: 60, w: 300, h: 150 }, crop: NO_CROP };
  const inkAt = (s: typeof state): { x: number; y: number; w: number; h: number } => {
    const fw = s.rect.w / (1 - s.crop.l - s.crop.r), fh = s.rect.h / (1 - s.crop.t - s.crop.b);
    return { x: s.rect.x - s.crop.l * fw, y: s.rect.y - s.crop.t * fh, w: fw, h: fh };
  };
  const whole = inkAt(state);
  for (const [edge, d] of [['left', 30], ['top', 15], ['right', -60], ['bottom', -30], ['left', -10]] as const) state = cropEdge(state.rect, state.crop, edge, d);
  const now = inkAt(state);
  for (const k of ['x', 'y', 'w', 'h'] as const) assert.ok(Math.abs(now[k] - whole[k]) < 1.5, `the picture itself never moves or scales (${k}: ${now[k]} vs ${whole[k]})`);
  assert.ok(isCropped(state.crop));
}

// Double click on an edge: the whole picture again, with what was shown staying where it is.
{
  const cut = { rect: { x: 150, y: 110, w: 100, h: 60 }, crop: { l: 0.25, t: 0.2, r: 0.25, b: 0.2 } };
  assert.deepEqual(restoreCrop(cut.rect, cut.crop), { x: 100, y: 90, w: 200, h: 100 }, 'the picture grows on every cut side');
  assert.deepEqual(restoreCrop({ x: 1, y: 2, w: 30, h: 40 }, NO_CROP), { x: 1, y: 2, w: 30, h: 40 }, 'nothing to restore');
  assert.equal(restoreCrop({ x: 0, y: 0, w: 100, h: 100 }, { l: 0.99, t: 0, r: 0, b: 0 }).w, MAX_PICTURE_WIDTH, 'a picture is never wider than the most');
  // Scaled down to the most, what was shown stays at its place: its left edge is still at 99 % of the whole picture.
  const big = restoreCrop({ x: 500, y: 0, w: 100, h: 100 }, { l: 0.99, t: 0, r: 0, b: 0 });
  assert.equal(Math.round(big.x + 0.99 * big.w), 500, 'the shown part keeps its left edge');
}

// Writing a crop: the crop and the size change together; other formaFile keys stay; no crop leaves the plain mark.
{
  const t = pic('![[a.png|200x100]]', { formaFile: { other: 1 } });
  setPictureCrop(t, { l: 0.12345678, t: 0, r: 0, b: 0.5 });
  assert.deepEqual(t.formaFile, { other: 1, crop: { l: 0.1235, t: 0, r: 0, b: 0.5 } }, 'rounded to 4 decimals');
  setPictureCrop(t, NO_CROP);
  assert.deepEqual(t.formaFile, { other: 1 }, 'no crop leaves no crop key');
  const ordered = pic('![[a.png|200x100]]', { formaFile: { crop: { l: 0.1, t: 0, r: 0, b: 0 }, other: 1 } });
  setPictureCrop(ordered, { l: 0.2, t: 0, r: 0, b: 0 });
  assert.deepEqual(Object.keys(ordered.formaFile as object), ['crop', 'other'], 'the keys keep their order');
  const plain = pic('![[a.png|200x100]]');
  setPictureCrop(plain, NO_CROP);
  assert.deepEqual(plain.formaFile, {}, 'a picture that never had a crop keeps {}');
}

// Size of a cropped picture: stored in the line (shown size); with no stored size, the default shape of what is shown.
{
  assert.deepEqual(pictureSize({ width: 150, height: 100 }, { w: 999, h: 999 }, 'space', { l: 0.25, t: 0, r: 0, b: 0 }), { w: 150, h: 100 });
  assert.deepEqual(pictureSize({}, { w: 1200, h: 600 }, 'space', { l: 0.5, t: 0, r: 0, b: 0.5 }), { w: 150, h: 75 }, 'half of 300 x 150, each way');
  assert.deepEqual(pictureSize({ width: 300 }, { w: 1200, h: 600 }, 'space', { l: 0.5, t: 0, r: 0, b: 0 }), { w: 300, h: 300 }, 'a width alone is the width shown: half of a 2:1 picture is 1:1');
}

// Resizing a cropped picture keeps the cropped shape; Reset size gives the file's own scale of the shown part.
{
  assert.deepEqual(defaultRect({ x: 10, y: 20, w: 700, h: 350 }, { w: 1400, h: 700 }, { l: 0.5, t: 0, r: 0, b: 0 }), { x: 10, y: 20, w: 150, h: 150 }, 'half of the 300 x 150 default is shown');
  assert.deepEqual(defaultRect({ x: 10, y: 20, w: 100, h: 100 }, null, { l: 0, t: 0, r: 0.5, b: 0 }), { x: 10, y: 20, w: 150, h: 150 }, 'with no file shape: the whole picture is 300 wide, in the shape it has now');
}

// F2: a note box that is only one picture offers Take out of note box (the picture stays where it is drawn); any other note does not.
{
  const only = textToNote('![[a.png|100x50]]'); only.id = 'only'; only.position = { x: 0, y: 0 };
  const words = textToNote('hello\n![[a.png|100x50]]'); words.id = 'words'; words.position = { x: 0, y: 100 };
  const root: RawTopic = { id: 'root', title: 'Central', children: { attached: [], detached: [only, words] } };
  const titles = (id: string): string[] => noteItems(root, id).map((e) => (e === '-' ? '-' : e.title));
  assert.ok(titles('only').includes('Take out of note box'));
  assert.ok(!titles('words').includes('Take out of note box'));
}

// F3: a picture child is a Node under a Node that is only a picture: the same rule as a free picture without "floating".
// It has no position of its own (the tree places it), so resizing it writes the size alone.
{
  const kid = pic('![[a.png|100x50]]', { position: undefined });
  assert.deepEqual(childPicture(kid), { target: 'a.png', width: 100, height: 50 });
  assert.equal(childPicture({ ...kid, formaFile: undefined }), null, 'it needs the mark');
  assert.equal(childPicture({ ...kid, title: 'words' }), null);
  assert.equal(childPicture({ ...kid, children: { attached: [{ id: 'c', title: 'c' }] } }), null, 'a picture child takes no children');
  setPictureRect(kid, { target: 'a.png', width: 100, height: 50 }, { x: 5, y: 6, w: 200, h: 100 }, false);
  assert.equal(kid.title, '![[a.png|200x100]]');
  assert.equal(kid.position, undefined, 'a child gets no position');
  const floating = pic('![[a.png|100x50]]');
  setPictureRect(floating, { target: 'a.png', width: 100, height: 50 }, { x: 5, y: 6, w: 200, h: 100 });
  assert.deepEqual(floating.position, { x: 5, y: 6 });
}

// Several pictures resized together: one ratio for all (300 and 150 wide at +20% become 360 and 180), each keeps its own
// shape, and the whole group grows from the corner opposite the handle, so they keep their places in relation to each other.
{
  const a = { id: 'a', rect: { x: 100, y: 100, w: 300, h: 200 } }, b = { id: 'b', rect: { x: 500, y: 100, w: 150, h: 150 } };
  // group box: x 100..650 (550 wide), y 100..300 (200 high). Pulling 'se' by +110 makes it 660 wide: 1.2 times.
  const out = scaleGroup([a, b], 'se', 110, 0);
  assert.equal(out.ratio, 1.2);
  assert.deepEqual(out.rects.get('a'), { x: 100, y: 100, w: 360, h: 240 }, '300 wide becomes 360, same shape');
  assert.deepEqual(out.rects.get('b'), { x: 580, y: 100, w: 180, h: 180 }, '150 wide becomes 180; its corner moves with the group');
  // The opposite corner stays: pulling 'nw' keeps the bottom-right corner (650, 300) of the group.
  const nw = scaleGroup([a, b], 'nw', -110, 0);
  assert.equal(nw.ratio, 1.2);
  assert.deepEqual(nw.rects.get('b'), { x: 470, y: 60, w: 180, h: 180 }, 'the bottom-right corner of the group stays');
  assert.deepEqual(nw.rects.get('a'), { x: -10, y: 60, w: 360, h: 240 });
  // The phone's round handle ('e') keeps the top-left corner and goes by the width alone.
  assert.equal(scaleGroup([a, b], 'e', 275, 0).ratio, 1.5);
  assert.deepEqual(scaleGroup([a, b], 'e', 275, 0).rects.get('a'), { x: 100, y: 100, w: 450, h: 300 });
  // Whichever way the pointer went further sets the ratio, as for one picture.
  assert.equal(scaleGroup([a, b], 'se', 10, 100).ratio, 1.5);
  // The smallest picture never goes under its least width, and none over the biggest width: the ratio stops there.
  const least = scaleGroup([a, b], 'se', -540, 0);
  assert.equal(least.rects.get('b')!.w, MIN_PICTURE_WIDTH);
  assert.ok(Math.abs(least.rects.get('a')!.w / 300 - MIN_PICTURE_WIDTH / 150) < 0.01, 'the other keeps the same ratio');
  const most = scaleGroup([a, b], 'se', 99999, 0);
  assert.equal(most.rects.get('a')!.w, MAX_PICTURE_WIDTH);
  assert.equal(most.rects.get('b')!.w, 1500, 'at the same ratio (10x)');
  // A card (a video) has its own least width.
  assert.equal(scaleGroup([{ ...a, least: 210 }, b], 'se', -540, 0).rects.get('a')!.w, 210);
  // No move: the same rectangles. One picture alone: the same as resizeRect.
  assert.equal(scaleGroup([a, b], 'se', 0, 0).ratio, 1);
  assert.deepEqual(scaleGroup([a], 'se', 100, 0).rects.get('a'), resizeRect(a.rect, 'se', 100, 0));
}

// A picture pasted with a Node selected (the owner, 12-15): a picture child, as when a free picture is dragged onto it.
{
  const sheet = (): RawSheet => ({ id: 's', rootTopic: { id: 'r', title: 'Root', children: {
    attached: [{ id: 'a', title: 'A', branch: 'folded', children: { attached: [{ id: 'a1', title: 'A1' }] } }, { id: 'p', title: '![[x.png|10x10]]', formaFile: {} }],
    detached: [{ id: 'f', title: '![[y.png|10x10]]', position: { x: 0, y: 0 }, formaFile: {} }, textToNote('Note') ] } } });
  const s = sheet();
  assert.equal(takesPictureChild(s.rootTopic, 'a'), true, 'a Node takes a picture child');
  assert.equal(takesPictureChild(s.rootTopic, 'r'), true, 'so does the central Node');
  assert.equal(takesPictureChild(s.rootTopic, 'p'), false, 'a picture child takes none');
  assert.equal(takesPictureChild(s.rootTopic, 'f'), false, 'nor a free picture');
  assert.equal(takesPictureChild(s.rootTopic, detachedOf(s.rootTopic)[1].id), false, 'nor a note box (it takes it into itself)');
  assert.equal(takesPictureChild(s.rootTopic, 'gone'), false);
  const made = addChildPictures(s, ['![[new.png|300x169]]', '![[two.png|40x40]]'], 'a');
  assert.equal(made.length, 2);
  const a = findTopic(s.rootTopic, 'a')!;
  assert.deepEqual(a.children!.attached!.map((t) => t.title), ['A1', '![[new.png|300x169]]', '![[two.png|40x40]]'], 'after its other children, in order');
  assert.equal(a.branch, undefined, 'a folded Node opens to show them');
  const c = findTopic(s.rootTopic, made[0])!;
  assert.equal(c.position, undefined, 'the tree places it');
  assert.ok(hasFileKey(c) && childPicture(c), 'it is a picture child');
  assert.deepEqual(addChildPictures(s, ['![[a.png]]'], 'gone'), [], 'no such Node: nothing');
}

console.log('free pictures ok');
