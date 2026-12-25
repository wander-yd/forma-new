// A cropped picture (docs/design/picture-tools.md §6, step P2). In a note's text the crop is a hidden mark after the
// picture, ![[a.png|400x200]]<!--crop:l,t,r,b-->, and WxH is the WHOLE picture. A free picture or picture Node keeps
// formaFile.crop and its WxH is the part SHOWN. Run with `npm test`.

import assert from 'node:assert/strict';
import { type RawSheet, type RawTopic, attached, detachedOf, findTopic } from '../xmind';
import { textToNote, noteText, turnIntoMap, turnIntoNote, turnIntoTopic } from '../note';
import { embedsIn, parseEmbedLine, picturesOnly, replaceEmbeds, writeEmbedLine } from '../note/syntax/embed';
import { readMarkdown, writeMarkdown } from '../note/markdown';
import { docFromText, textOf, titleDocFromText, titleTextOf } from '../note/pm/convert';
import { resizeTitlePictures, titlePieces } from '../note/titletext';
import { plainTitle } from '../note/words';
import { shareText, shareTitle } from '../note/share';
import { outSize } from '../note/tohtml';
import { clipToText, copyTopics, outlineText, paste, textToNoteClip } from '../paste';
import { addChildPictures, childPicture, cropOf, freePicture, newPicture } from './free';
import { dropPictures, freeToNote, goesInNote, noteToFree } from './intonote';
import { MAX_PICTURE_WIDTH } from './resize';
import { pictureSize } from './size';
import { NO_CROP, dragCrop, recrop, sameCrop } from './crop';
import { copiedPictures } from './copyout';
import { pictureUses } from './richcopy';
import { embedNode } from './markup';
import type { Pictures } from './shown';
import type { HEl } from '../note/htmltree';

// l + r = 0.5 and t + b = 0.25: of 400x200 the part 200x150 is shown.
const CROP = { l: 0.25, t: 0.1, r: 0.25, b: 0.15 };
const MARK = '<!--crop:0.25,0.1,0.25,0.15-->';
const LINE = `![[a.png|400x200]]${MARK}`;
const SHOWN = '![[a.png|200x150]]';

const rootOf = (...kids: RawTopic[]): RawTopic => ({ id: 'root', title: 'Central', children: { attached: [], detached: kids } });
const sheetOf = (...kids: RawTopic[]): RawSheet => ({ id: 's', rootTopic: rootOf(...kids) }) as RawSheet;
const note = (text: string, id = 'n'): RawTopic => { const t = textToNote(text); t.id = id; t.position = { x: 0, y: 0 }; return t; };
const free = (title: string, crop?: typeof CROP, id = 'p'): RawTopic => ({ id, title, position: { x: 10, y: 20 }, formaFile: crop ? { crop } : {} });

// ---------------------------------------------------------------- the mark is part of the picture's reference
{
  const e = { target: 'a.png', width: 400, height: 200, crop: CROP };
  assert.deepEqual(parseEmbedLine(LINE), e);
  assert.equal(writeEmbedLine(e), LINE, 'written back as read, after the embed');
  assert.deepEqual(parseEmbedLine(`![[a.png]]${MARK}`), { target: 'a.png', crop: CROP }, 'a line with no size');
  assert.deepEqual(parseEmbedLine('![[a.png]]<!--crop:.5,0,0,0-->'), { target: 'a.png', crop: { l: 0.5, t: 0, r: 0, b: 0 } });
  assert.deepEqual(parseEmbedLine('![[a.png]]<!--crop:0,0,0,0-->'), { target: 'a.png' }, 'nothing cut is no crop');
  for (const bad of ['<!--crop:0.6,0,0.4,0-->', '<!--crop:1,0,0,0-->', '<!--crop:0.1,0.1,0.1-->', '<!--crop:a,0,0,0-->', ' <!--crop:0.1,0,0,0-->']) {
    assert.equal(parseEmbedLine(`![[a.png]]${bad}`), null, `a damaged mark stays words, so nothing is lost: ${bad}`);
  }
  const mid = `see ${LINE} here`;
  const [at] = embedsIn(mid);
  assert.equal(mid.slice(at.start, at.end), LINE, 'among words the reference takes its mark with it');
  assert.deepEqual(at.embed, e);
  assert.equal(replaceEmbeds(mid, () => 'X'), 'see X here', 'the mark is never left as words');
  assert.equal(picturesOnly(`${LINE} ${SHOWN}`), true, 'a line of pictures is no outline');
  assert.equal(plainTitle(`Trip ${LINE}`), 'Trip', 'a title\'s words have no mark in them');
  assert.equal(plainTitle(LINE), 'a.png');
}

// ---------------------------------------------------------------- note text and the editors keep it
for (const text of [LINE, `a\n\n${LINE}\nb`, `- item\n\t${LINE}`, `| a | b |\n| --- | --- |\n| 1 | 2 |\n![[a.png\\|400x200]]${MARK}`, `${LINE} ^k3x9ab`]) {
  const md = readMarkdown(text);
  assert.ok(md.blocks.some((b) => b.type === 'embed' && b.crop?.l === 0.25), `an attachment block with its crop: ${text}`);
  assert.equal(writeMarkdown(md, { fresh: true }), text, `written anew: ${text}`);
  const ed = docFromText(text);
  assert.equal(textOf(ed.doc, ed.md), text, `through the editor, untouched: ${text}`);
  assert.equal(textOf(ed.doc), text, `through the editor, written anew: ${text}`);
}
{
  for (const title of [LINE, `Trip ${LINE} day`]) assert.equal(titleTextOf(titleDocFromText(title).doc), title, 'a Node title through its editor');
  assert.deepEqual(titlePieces(`x ${LINE}`)?.[1], { picture: { target: 'a.png', width: 400, height: 200, crop: CROP } });
  // Resizing a picture in a title gives the size SHOWN; the line keeps the whole picture's.
  assert.equal(resizeTitlePictures(`x ${LINE}`, new Map([[0, { w: 100, h: 75 }]])), `x ![[a.png|200x100]]${MARK}`);
  assert.equal(shareText(`a\n${LINE}`), 'a\n![[a.png|400x200]]', 'words for other apps have no mark');
  // Not only a picture on its own line: among words, in a list item, a table cell and a title; code keeps its text.
  const BARE = '![[a.png|400x200]]';
  assert.equal(shareText(`see ${LINE} here`), `see ${BARE} here`);
  assert.equal(shareText(`- ${LINE}`), `- ${BARE}`);
  assert.equal(shareText(`| ${LINE.replace('|', '\\|')} | b |\n| --- | --- |`).includes('crop'), false);
  assert.equal(shareTitle(`see ${LINE}`), `see ${BARE}`);
  assert.equal(shareText(`\`\`\`\n${LINE}\n\`\`\``), `\`\`\`\n${LINE}\n\`\`\``);
  // Copy as outline is words too: the whole picture's size and no mark.
  const branch: RawTopic = { id: 'h', title: 'H', children: { attached: [{ ...newPicture(SHOWN, { x: 0, y: 0 }), id: 'p', formaFile: { crop: CROP } }] } };
  assert.equal(outlineText({ id: 's', rootTopic: { id: 'r', title: 'R', children: { attached: [branch] } } }, ['h']), `1. H\n\ta. ${BARE}`);
}

// ---------------------------------------------------------------- how big it is drawn: the part shown
{
  const natural = { w: 800, h: 400 };
  assert.deepEqual(pictureSize({ width: 400, height: 200, crop: CROP }, natural, 'text'), { w: 200, h: 150 });
  assert.deepEqual(pictureSize({ width: 400, crop: CROP }, natural, 'text'), { w: 200, h: 150 }, 'a width alone');
  assert.deepEqual(pictureSize({ crop: CROP }, natural, 'text'), { w: 400, h: 300 }, 'no size: the file\'s own');
  assert.deepEqual(pictureSize({ crop: CROP }, natural, 'space'), { w: 150, h: 113 }, 'on the space the whole is at most 300 wide');
  assert.deepEqual(outSize({ width: 400, height: 200, crop: CROP }, { w: 400, h: 300 }), { w: 200, h: 150 }, 'a copy: the picture is already cut');
  assert.deepEqual(outSize({ crop: CROP }, { w: 240, h: 180 }), { w: 240, h: 180 }, 'already cut, so not cut again');
  assert.deepEqual(outSize({ width: 400, crop: CROP }, { w: 400, h: 300 }), { w: 200, h: 150 });
}

// The element: a box of the shown size, and in it the whole picture, moved and clipped.
{
  const pics: Pictures = { url: () => 'app://a.png', natural: () => null };
  const line = embedNode({ target: 'a.png', width: 400, height: 200, crop: CROP, depth: 0 }, pics) as HEl;
  const box = line.kids[0] as HEl, img = box.kids[0] as HEl;
  assert.equal(box.attrs.class, 'fn-crop');
  assert.equal(box.attrs['data-embed'], 'a.png');
  assert.equal(box.attrs['data-crop'], '0.25,0.1,0.25,0.15');
  assert.match(box.attrs.style, /width:200px;aspect-ratio:200\/150/);
  assert.equal(img.tag, 'img');
  assert.match(img.attrs.style, /width:200%;height:133\.3333%;left:-50%;top:-13\.3333%/);
  const plain = embedNode({ target: 'a.png', width: 400, height: 200, depth: 0 }, pics) as HEl;
  assert.equal((plain.kids[0] as HEl).tag, 'img', 'an uncropped picture is drawn as before');
}

// ---------------------------------------------------------------- into a note box and out of it
{
  const t = free(SHOWN, CROP);
  assert.equal(goesInNote(t, true), true, 'a cropped picture can go into a note now');
  assert.equal(freeToNote(t, { x: 0, y: 0 }, true), true);
  assert.equal(noteText(t), LINE, 'the mark in the line, and the whole picture\'s size');
  assert.equal(t.formaFile, undefined);
  assert.equal(noteToFree(t, { x: 10, y: 20 }), true);
  assert.equal(t.title, SHOWN);
  assert.deepEqual(t.formaFile, { crop: CROP });
  assert.ok(freePicture(t, true), 'a free picture again');
}
{
  const root = rootOf(note('text'), free(SHOWN, CROP));
  assert.equal(dropPictures(root, 'n', ['p'], 1), 'n');
  assert.equal(noteText(findTopic(root, 'n')!), `text\n${LINE}`);
}
// Free -> note -> free changes nothing, whatever the numbers.
for (const [w, h, c] of [[237, 151, { l: 0.235, t: 0.095, r: 0.2, b: 0.09 }], [24, 300, { l: 0.9, t: 0, r: 0.05, b: 0.0001 }], [101, 33, { l: 0.3333, t: 0.6667, r: 0, b: 0 }]] as const) {
  const t = free(`![[a.png|${w}x${h}]]`, c);
  freeToNote(t, { x: 0, y: 0 }, true);
  noteToFree(t, { x: 0, y: 0 });
  assert.equal(t.title, `![[a.png|${w}x${h}]]`);
  assert.deepEqual(cropOf(t), c);
}
// A marked line put on the space (dragged out of a note, pasted) is stored the free picture's way.
{
  const t = newPicture(LINE, { x: 0, y: 0 });
  assert.equal(t.title, SHOWN);
  assert.deepEqual(cropOf(t), CROP);
  const sheet = sheetOf({ id: 'host', title: 'Host', position: { x: 0, y: 0 } });
  const [id] = addChildPictures(sheet, [LINE], 'host');
  const kid = findTopic(sheet.rootTopic, id)!;
  assert.equal(kid.title, SHOWN);
  assert.ok(childPicture(kid));
  assert.equal(freePicture(free(LINE), true), null, 'a marked title is not the stored form: drawn as words with a picture');
}

// ---------------------------------------------------------------- copy and paste
{
  // A copied cropped picture reads as the note line, so a paste into a note keeps the crop.
  const sheet = sheetOf(free(SHOWN, CROP), { id: 'host', title: 'Host', position: { x: 0, y: 0 } });
  const clip = copyTopics(sheet, ['p']);
  assert.equal(clipToText(clip), LINE);
  assert.deepEqual(copiedPictures(clip.topics), [{ target: 'a.png', crop: CROP }], 'Copy puts the cut picture on the clipboard');
  assert.deepEqual(pictureUses(clip).map((u) => u.crop), [CROP]);
  // Pasted as text (another window): the line becomes a picture Node, stored the free way.
  const [id] = paste(sheet, ['host'], textToNoteClip(LINE));
  const under = findTopic(sheet.rootTopic, id)!;
  assert.ok(childPicture(under), 'pasted under a Node it is a picture Node');
  assert.equal(under.title, SHOWN);
  assert.deepEqual(cropOf(under), CROP);
}
{
  const t = note(LINE);
  const clip = copyTopics(sheetOf(t), ['n']);
  assert.deepEqual(copiedPictures(clip.topics), [{ target: 'a.png', crop: CROP }], 'a note box that is one cropped picture');
  assert.deepEqual(pictureUses(clip).map((u) => u.crop), [CROP]);
}

// ---------------------------------------------------------------- a note turned into a map or one Node, and back
{
  const sheet = sheetOf(note(`- Trip\n\t- ${LINE}`));
  turnIntoMap(sheet, 'n');
  assert.equal(attached(findTopic(sheet.rootTopic, 'n')!)[0].title, LINE, 'on the Node the line is as in the note, and draws cropped');
  turnIntoNote(sheet, 'n');
  assert.equal(noteText(findTopic(sheet.rootTopic, 'n')!), `- Trip\n\t- ${LINE}`);
}
{
  const sheet = sheetOf(note(LINE));
  turnIntoTopic(sheet, 'n');
  assert.equal(findTopic(sheet.rootTopic, 'n')!.title, LINE);
}
// A branch with a cropped picture Node: its note line carries the crop, and Turn into mind map gives the Node back.
{
  const day: RawTopic = { id: 'day', title: 'Day', children: { attached: [{ id: 'am', title: 'Morning' }] } };
  const host: RawTopic = { id: 'host', title: 'Trip', position: { x: 0, y: 0 }, children: { attached: [{ id: 'kid', title: SHOWN, formaFile: { crop: CROP } }, day] } };
  const sheet = sheetOf(host);
  turnIntoNote(sheet, 'host');
  const text = noteText(findTopic(sheet.rootTopic, 'host')!);
  assert.ok(text.includes(LINE), `the line in the note carries the crop: ${text}`);
  turnIntoMap(sheet, 'host');
  const kid = attached(findTopic(sheet.rootTopic, 'host')!)[0];
  assert.equal(kid.title, SHOWN);
  assert.deepEqual(cropOf(kid), CROP);
  assert.ok(childPicture(kid));
  assert.equal(detachedOf(sheet.rootTopic).length, 1);
}

// The crop frame's drags (P3): a side cuts that side, a corner two; never past the whole picture, at least 24 is kept.
{
  const whole = { w: 400, h: 200 };
  assert.deepEqual(dragCrop(whole, NO_CROP, 'left', 100, 50), { l: 0.25, t: 0, r: 0, b: 0 }, 'a side takes its own direction only');
  assert.deepEqual(dragCrop(whole, NO_CROP, 'br', -100, -50), { l: 0, t: 0, r: 0.25, b: 0.25 });
  assert.deepEqual(dragCrop(whole, NO_CROP, 'tl', 40, 20), { l: 0.1, t: 0.1, r: 0, b: 0 });
  assert.deepEqual(dragCrop(whole, NO_CROP, 'left', -80, 0), NO_CROP, 'nothing past the picture');
  assert.equal(dragCrop(whole, NO_CROP, 'right', -1000, 0).r, 0.94, 'at least 24 is left');
  assert.equal(dragCrop(whole, NO_CROP, 'top', 0, 1000).t, 0.88);
  // Dragged back out, a side is exactly uncut, also where the sizes do not divide evenly.
  const odd = { w: 301, h: 199 };
  const cut = dragCrop(odd, NO_CROP, 'tl', 37, 23);
  assert.deepEqual(dragCrop(odd, cut, 'tl', -500, -500), NO_CROP);
  assert.equal(dragCrop(odd, cut, 'right', -30, 0).l, cut.l, 'the other sides stay');
}

// A free picture cut anew (P5): the picture stays where it is, so the box moves by what is cut at the left and top.
{
  const whole = { x: 100, y: 50, w: 400, h: 200 };
  const cut = recrop(whole, NO_CROP, CROP);
  assert.deepEqual(cut, { x: 200, y: 70, w: 200, h: 150 });
  assert.deepEqual(recrop(cut, CROP, NO_CROP), whole, 'uncut again it is where it was');
  assert.deepEqual(recrop(cut, CROP, CROP), cut);
  // Uncut, a picture that was enlarged while cut could be wider than any picture may be: it is kept to that.
  const big = recrop({ x: 0, y: 0, w: 2000, h: 1000 }, { l: 0.5, t: 0, r: 0, b: 0 }, NO_CROP);
  assert.equal(big.w, MAX_PICTURE_WIDTH);
  assert.equal(big.h, Math.round(MAX_PICTURE_WIDTH / 4));
  assert.equal(big.x, -MAX_PICTURE_WIDTH / 2, 'what comes back at the left is scaled with it, as in restoreCrop');
  assert.ok(sameCrop(CROP, { ...CROP }) && !sameCrop(CROP, NO_CROP));
}

console.log('crop: ok');
