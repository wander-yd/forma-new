// The cards of files that are not pictures (attachments A2): their words and the size of a player. Run with `npm test`.

import assert from 'node:assert/strict';
import { pasteName } from './names';
import { extensionOfMime } from './imagesize';
import { cardDetail, cardIcon, isCard, playKind, playerSize } from './card';

// Which kinds of file are drawn as a card: video, audio, PDF and every other file; pictures and notes are not.
assert.deepEqual(['a.mp4', 'a.mp3', 'a.pdf', 'a.docx', 'noext'].map((n) => isCard(n)), [true, true, true, true, true]);
assert.deepEqual(['a.png', 'Note.md', 'a.PNG'].map((n) => isCard(n)), [false, false, false]);

// Video and audio play in place; PDF and other files open.
assert.equal(playKind('clip.MP4'), 'video');
assert.equal(playKind('song.m4a'), 'audio');
assert.equal(playKind('Report.pdf'), null);
assert.equal(playKind('sheet.xlsx'), null);

// The icon says the kind at a glance.
assert.equal(cardIcon('clip.mp4'), '🎬');
assert.equal(cardIcon('song.mp3'), '🎵');
assert.equal(cardIcon('Report.pdf'), '📄');
assert.equal(cardIcon('sheet.xlsx'), '📎');

// The line under the name: the type in capitals, then the size when the file is known.
assert.equal(cardDetail('Report.pdf', 1.5 * 1024 * 1024), 'PDF · 1.5 MB');
assert.equal(cardDetail('trip/clip.mp4', 350 * 1024 * 1024), 'MP4 · 350 MB');
assert.equal(cardDetail('sheet.XLSX', 900), 'XLSX · 900 B');
assert.equal(cardDetail('Report.pdf#page=2', 2048), 'PDF · 2 KB', 'a #page part is not the type');
assert.equal(cardDetail('Report.pdf', null), 'PDF', 'size not known');
assert.equal(cardDetail('README', 10), 'File · 10 B', 'no extension');

// The player is at least as wide as the card (never smaller than a usable control), a video 16:9, audio a bar.
assert.deepEqual(playerSize('video', { w: 300, h: 48 }), { w: 300, h: 169 });
assert.deepEqual(playerSize('video', { w: 100, h: 48 }), { w: 240, h: 135 }, 'zoomed far out: still usable');
assert.deepEqual(playerSize('audio', { w: 300, h: 48 }), { w: 300, h: 44 });
assert.deepEqual(playerSize('audio', { w: 90, h: 20 }), { w: 240, h: 44 });

// A file pasted into a note keeps its name; a screenshot (no name of its own) is named as Obsidian names one.
{
  const at = new Date(2026, 11, 11, 17, 35, 7);
  assert.equal(pasteName({ name: 'Report.pdf', type: 'application/pdf' }, at, extensionOfMime), 'Report.pdf');
  assert.equal(pasteName({ name: 'clip.mp4', type: 'video/mp4' }, at, extensionOfMime), 'clip.mp4');
  assert.equal(pasteName({ name: 'image.png', type: 'image/png' }, at, extensionOfMime), 'Pasted image 20261211173507.png');
  assert.equal(pasteName({ name: '', type: 'image/jpeg' }, at, extensionOfMime), 'Pasted image 20261211173507.jpg');
  assert.equal(pasteName({ name: 'IMG_0042.jpg', type: 'image/jpeg' }, at, extensionOfMime), 'IMG_0042.jpg', 'a photo copied as a file keeps its name');
}
