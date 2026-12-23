// What an attachment shows, asked by every place that draws one (src/attach/shown.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { type Pictures, shownAs, shownKey } from './shown';

const files = new Map<string, number>([['a.png', 10], ['Pics/b.png', 20], ['clip.mp4', 2048], ['song.mp3', 1024], ['r.pdf', 1536]]);
const sizes = new Map<string, { w: number; h: number }>();
const pics: Pictures = {
  url: (t) => (files.has(t) ? `blob:${t}` : null),
  natural: (t) => sizes.get(t) ?? null,
  info: (t) => (files.has(t) ? { size: files.get(t)! } : null),
};

assert.deepEqual(shownAs({ target: 'Pics/b.png' }, pics), { kind: 'picture', file: 'b.png', name: 'b.png', url: 'blob:Pics/b.png' });
assert.deepEqual(shownAs({ target: 'gone.png', alias: 'The harbour' }, pics), { kind: 'missing', file: 'gone.png', name: 'The harbour' });
assert.deepEqual(shownAs({ target: 'gone.pdf' }, pics).kind, 'missing', 'a file that is not there, whatever it is');
const pdf = shownAs({ target: 'r.pdf' }, pics), clip = shownAs({ target: 'clip.mp4', alias: 'Boat' }, pics), song = shownAs({ target: 'song.mp3' }, pics);
assert.ok(pdf.kind === 'card' && pdf.play === null && /PDF/.test(pdf.detail) && /1\.5 KB/.test(pdf.detail), JSON.stringify(pdf));
assert.ok(clip.kind === 'card' && clip.play === 'video' && clip.name === 'Boat' && clip.file === 'clip.mp4');
assert.ok(song.kind === 'card' && song.play === 'audio');
// Another note is a kind of its own: no file card, and never "missing" (it may be a note not made yet).
assert.equal(shownAs({ target: 'Plan.md' }, pics).kind, 'note');
assert.equal(shownAs({ target: 'Plan.md#Costs' }, pics).kind, 'note');

// The key of what was drawn changes when a file comes, goes, or tells its size where the line does not; not otherwise.
{
  const list = [{ target: 'a.png' }, { target: 'later.png', width: 30, height: 20 }, { target: 'r.pdf' }, { target: 'Plan.md' }];
  assert.equal(shownKey([], pics), '', 'no attachments: nothing to compare');
  assert.equal(shownKey(list, undefined), '', 'no vault to ask: nothing to compare');
  let last = shownKey(list, pics);
  const changes = (what: string): void => { const now = shownKey(list, pics); assert.notEqual(now, last, what); last = now; };
  sizes.set('a.png', { w: 40, h: 30 });
  changes('a picture that loaded');
  files.set('later.png', 5);
  changes('a file that appeared');
  sizes.set('later.png', { w: 60, h: 40 });
  assert.equal(shownKey(list, pics), last, 'its line says the size: its own is not looked at');
  files.set('r.pdf', 9999);
  changes('a file that grew (its card says its size)');
  files.delete('a.png');
  changes('a file that went');
}
console.log('attach/shown ok');
