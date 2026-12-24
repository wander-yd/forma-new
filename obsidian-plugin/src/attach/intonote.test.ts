// Pictures into and out of a note box (docs/design/free-attachments.md, F2). Run with `npm test`.

import assert from 'node:assert/strict';
import { isNoteBox, noteText, textToNote } from '../note';
import { type RawTopic, detachedOf, findTopic } from '../xmind';
import { hasFileKey } from '../filekey';
import { freePicture, newPicture } from './free';
import { canTakeOut, canTakeOutAs, dropPictures, goesInNote, freeToNote, gapAt, insertLines, noteToFree, onlyPicture, takeLineOut } from './intonote';

const note = (text: string, id = 'n'): RawTopic => { const t = textToNote(text); t.id = id; t.position = { x: 0, y: 0 }; return t; };
const rootOf = (...kids: RawTopic[]): RawTopic => ({ id: 'root', title: 'Central', children: { attached: [], detached: kids } });

// Where a picture dropped at a height lands: the nearest gap between two blocks, or the end. Spans are where each block
// starts (its source line and its top in px below the text's top); [height] is the text's height, [lines] its line count.
{
  const spans = [{ line: 0, y: 0, h: 18 }, { line: 1, y: 18, h: 18 }, { line: 3, y: 36, h: 18 }];
  assert.deepEqual(gapAt(spans, 54, 5, 2), { line: 0, y: 0 }, 'near the top: before the first line');
  assert.deepEqual(gapAt(spans, 54, 5, 15), { line: 1, y: 18 }, 'between lines 0 and 1');
  assert.deepEqual(gapAt(spans, 54, 5, 30), { line: 3, y: 36 }, 'a block of two lines (the second starts on line 3) is not cut in two');
  assert.deepEqual(gapAt(spans, 54, 5, 200), { line: 5, y: 54 }, 'below everything: at the end');
  assert.deepEqual(gapAt(spans, 54, 5, -40), { line: 0, y: 0 }, 'above everything: at the start');
  assert.deepEqual(gapAt([], 18, 1, 5), { line: 1, y: 18 }, 'a note whose lines are not known: at the end');
}

// A picture line goes in as a line of its own, at a source line.
{
  assert.equal(insertLines('a\nb\nc', ['![[p.png|10x10]]'], 1), 'a\n![[p.png|10x10]]\nb\nc');
  assert.equal(insertLines('a\nb', ['![[p.png|10x10]]'], 2), 'a\nb\n![[p.png|10x10]]', 'at the end');
  assert.equal(insertLines('a\nb', ['![[p.png|10x10]]'], 0), '![[p.png|10x10]]\na\nb', 'at the start');
  assert.equal(insertLines('a\nb', ['x', 'y'], 1), 'a\nx\ny\nb', 'two lines keep their order');
  assert.equal(insertLines('', ['x'], 0), 'x', 'an empty note is just the line');
  assert.equal(insertLines('a', ['x'], 99), 'a\nx', 'a line past the end is the end');
  assert.equal(takeLineOut('a\nx\nb', 1), 'a\nb');
  assert.equal(takeLineOut('x', 0), '');
}

// A note that holds only one picture: nothing else on any line, no indent.
{
  assert.deepEqual(onlyPicture('![[p.png|300x200]]'), { target: 'p.png', width: 300, height: 200 });
  assert.deepEqual(onlyPicture('![[p.png|300x200]]\n\n'), { target: 'p.png', width: 300, height: 200 }, 'trailing blank lines do not count');
  assert.equal(onlyPicture('text\n![[p.png]]'), null);
  assert.equal(onlyPicture('![[p.png]]\n![[q.png]]'), null, 'two pictures: take them out one by one');
  assert.equal(onlyPicture('![[p.pdf]]'), null, 'a picture, not another file');
  assert.equal(onlyPicture('\n![[p.png]]'), null, 'a blank line first would move the picture');
  assert.equal(onlyPicture('  ![[p.png]]'), null);
  assert.equal(onlyPicture(''), null);
}

// A free picture dropped on a note box becomes a line of it, at its size; the picture Node is gone; one change.
{
  const n = note('Hello\nthere');
  const p = newPicture('![[a.png|120x60]]', { x: 50, y: 50 }); p.id = 'p';
  const root = rootOf(n, p);
  assert.equal(dropPictures(root, 'n', ['p'], 1), 'n');
  assert.equal(noteText(findTopic(root, 'n')!), 'Hello\n![[a.png|120x60]]\nthere');
  assert.equal(findTopic(root, 'p'), null, 'the free picture is gone');
  assert.equal(isNoteBox(findTopic(root, 'n')!, true), true, 'it is still a note');
}
// The line is written as it goes in (a note box that shows an .md in another folder: the link must lead to the same file).
{
  const p = newPicture('![[a.png|120x60]]', { x: 50, y: 50 }); p.id = 'p';
  const root = rootOf(note('Hello'), p);
  dropPictures(root, 'n', ['p'], 1, (l) => l.replace('a.png', 'Plans/a.png'));
  assert.equal(noteText(findTopic(root, 'n')!), 'Hello\n![[Plans/a.png|120x60]]');
}
// Several pictures keep their order; the same file twice is two lines.
{
  const n = note('Hello');
  const a = newPicture('![[a.png|10x10]]', { x: 0, y: 0 }); a.id = 'a';
  const b = newPicture('![[b.png|20x20]]', { x: 0, y: 0 }); b.id = 'b';
  const root = rootOf(n, a, b);
  dropPictures(root, 'n', ['a', 'b'], 1);
  assert.equal(noteText(findTopic(root, 'n')!), 'Hello\n![[a.png|10x10]]\n![[b.png|20x20]]');
  assert.deepEqual(detachedOf(root).map((t) => t.id), ['n']);
}
// Refused: not a note, not a free picture, or a Node that is no picture. Nothing changes.
{
  const plain: RawTopic = { id: 'plain', title: 'Just a node', position: { x: 0, y: 0 } };
  const p = newPicture('![[a.png|10x10]]', { x: 0, y: 0 }); p.id = 'p';
  const root = rootOf(plain, note('x'), p);
  const before = JSON.stringify(root);
  assert.equal(dropPictures(root, 'plain', ['p'], 0), null, 'a plain Node is no note box');
  assert.equal(dropPictures(root, 'n', ['plain'], 0), null, 'a plain Node is no picture');
  assert.equal(dropPictures(root, 'n', ['p', 'plain'], 0), null, 'all or none');
  assert.equal(dropPictures(root, 'nope', ['p'], 0), null);
  assert.equal(JSON.stringify(root), before);
}
// A picture dropped on a picture-only note is a second line, so the note holds two pictures.
{
  const n = note('![[a.png|10x10]]');
  const p = newPicture('![[b.png|20x20]]', { x: 0, y: 0 }); p.id = 'p';
  const root = rootOf(n, p);
  dropPictures(root, 'n', ['p'], 1);
  assert.equal(noteText(findTopic(root, 'n')!), '![[a.png|10x10]]\n![[b.png|20x20]]');
}

// Take out of note box: a note that is only a picture becomes a free picture in the same Node (same id), the picture
// where it was drawn; Put into note box is the way back.
{
  const n = note('![[a.png|120x60]]');
  n.customWidth = 400;
  assert.equal(noteToFree(n, { x: 308, y: 106 }), true);
  assert.equal(hasFileKey(n), true);
  assert.equal(isNoteBox(n, true), false, 'it is not a note box now');
  assert.equal(freePicture(n, true)?.target, 'a.png');
  assert.deepEqual(n.position, { x: 308, y: 106 }, 'its position is the top-left corner');
  assert.equal(n.title, '![[a.png|120x60]]');
  assert.equal(n.notes, undefined);
  assert.equal(n.customWidth, undefined);
  // and back: the centre is the one asked for
  assert.equal(freeToNote(n, { x: 300, y: 100 }, true), true);
  assert.equal(isNoteBox(n, true), true);
  assert.equal(hasFileKey(n), false);
  assert.equal(noteText(n), '![[a.png|120x60]]');
  assert.deepEqual(n.position, { x: 300, y: 100 });
}
// A note with other text, or one that is no note, is left alone.
{
  const n = note('hi\n![[a.png]]');
  assert.equal(noteToFree(n, { x: 0, y: 0 }), false);
  assert.equal(isNoteBox(n, true), true);
  const plain: RawTopic = { id: 'x', title: '![[a.png]]' };
  assert.equal(noteToFree(plain, { x: 0, y: 0 }), false, 'a Node whose title looks like a picture is not a note');
  // A note that carries a task, a board or a Sprint pin is not taken out (the picture would keep it, and a picture is no task).
  for (const key of ['formaTask', 'formaKanban', 'formaKeep', 'formaSrc', 'formaSprints']) {
    const t = note('![[a.png|10x10]]');
    (t as Record<string, unknown>)[key] = {};
    assert.equal(canTakeOut(t), false, `${key} stays on the note`);
    assert.equal(noteToFree(t, { x: 0, y: 0 }), false);
    assert.equal(isNoteBox(t, true), true);
  }
  assert.equal(canTakeOut(note('![[a.png|10x10]]')), true);
  // The button on a picture asks with the text as it is being typed, not the text the file has.
  assert.equal(canTakeOutAs(note('old words'), '![[a.png|10x10]]'), true);
  assert.equal(canTakeOutAs(note('![[a.png|10x10]]'), 'words\n![[a.png|10x10]]'), false);
  assert.equal(canTakeOutAs({ ...note('x'), formaBoard: {} }, '![[a.png|10x10]]'), false, 'a box with more on it stays');
  // Put into note box refuses what is no free picture: a marked Node whose title was changed, or one with children.
  const marked: RawTopic = { id: 'm', title: 'Hello world', formaFile: {}, position: { x: 0, y: 0 } };
  assert.equal(freeToNote(marked, { x: 1, y: 1 }, true), false);
  assert.equal(marked.formaFile !== undefined && marked.title === 'Hello world' && marked.formaNote === undefined, true, 'nothing changed');
  const kids: RawTopic = { id: 'k', title: '![[a.png|10x10]]', formaFile: {}, children: { attached: [{ id: 'c', title: 'c' }] } };
  assert.equal(freeToNote(kids, { x: 1, y: 1 }, true), false);
}

// A cropped picture goes into a note with its crop as a mark, its size the whole picture's (picture-tools.md section 6).
{
  const whole = newPicture('![[a.png|100x50]]', { x: 0, y: 0 }); whole.id = 'w';
  const cut = newPicture('![[a.png|75x50]]', { x: 0, y: 0 }); cut.id = 'c';
  cut.formaFile = { crop: { l: 0.25, t: 0, r: 0, b: 0 } };
  const card = newPicture('![[doc.pdf]]', { x: 0, y: 0 }); card.id = 'f';
  assert.equal(goesInNote(whole, true), true);
  assert.equal(goesInNote(cut, true), true);
  assert.equal(goesInNote(card, true), true, 'a file card goes in as its line');
  assert.equal(goesInNote(null, true), false);
  assert.equal(goesInNote(whole, false), false, 'a picture child of a Node never goes into a note');
  const n = note('Hello'); const root = rootOf(n, whole, cut, card);
  const before = JSON.stringify(root);
  assert.equal(dropPictures(root, 'n', ['w', 'n'], 1), null, 'all or none: one that is no picture stops the drop');
  assert.equal(JSON.stringify(root), before);
  assert.equal(dropPictures(root, 'n', ['w', 'c', 'f'], 1), 'n');
  assert.equal(noteText(findTopic(root, 'n')!), 'Hello\n![[a.png|100x50]]\n![[a.png|100x50]]<!--crop:0.25,0,0,0-->\n![[doc.pdf]]');
  const one = newPicture('![[a.png|75x50]]', { x: 0, y: 0 }); one.formaFile = { crop: { l: 0.25, t: 0, r: 0, b: 0 } };
  assert.equal(freeToNote(one, { x: 0, y: 0 }, true), true);
  assert.equal(noteText(one), '![[a.png|100x50]]<!--crop:0.25,0,0,0-->');
}
