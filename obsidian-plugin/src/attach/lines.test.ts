// Saving the files that came in and their lines (src/attach/lines.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { linesFor, pastedFiles } from './lines';
import type { AttachServices, Incoming } from './lines';
import { ASK_ABOVE } from './store';
import type { Saved } from './store';

const file = (name: string, size = 3, bytes = new Uint8Array([1, 2, 3])): Incoming => ({ name, size, bytes: async () => bytes });
const saved = (name: string): Saved => ({ path: `Attachments/${name}`, line: `![[${name}]]`, embed: { target: name } });

function services(over: Partial<AttachServices> = {}): AttachServices & { asked: string[][]; wrote: string[]; from: Set<string> } {
  const asked: string[][] = [], wrote: string[] = [], from = new Set<string>();
  return {
    asked, wrote, from,
    state: () => 'ok',
    save: async (name, _bytes, path) => { wrote.push(name); from.add(path); return saved(name); },
    askLarge: async (fs) => { asked.push(fs.map((f) => f.name)); return true; },
    ...over,
  };
}

(async () => {
  // Each file becomes the line that points at it, in order.
  {
    const svc = services(), said: string[] = [];
    assert.deepEqual(await linesFor(svc, [file('a.pdf'), file('b.pdf')], 'Trips/Trip.forma', (m) => said.push(m)), ['![[a.pdf]]', '![[b.pdf]]']);
    assert.deepEqual(svc.wrote, ['a.pdf', 'b.pdf']);
    assert.deepEqual([...svc.from], ['Trips/Trip.forma'], 'each is saved for the file its line goes in');
    assert.deepEqual(said, [], 'nothing to say when it all worked');
  }
  // An .xmind map or no file: nothing is saved, and the person is told why.
  for (const state of ['xmind', 'none'] as const) {
    const svc = services({ state: () => state }), said: string[] = [];
    assert.deepEqual(await linesFor(svc, [file('a.pdf')], 'Trips/Trip.forma', (m) => said.push(m)), []);
    assert.deepEqual(svc.wrote, []);
    assert.equal(said.length, 1);
    assert.equal(/Convert to \.forma/.test(said[0]), state === 'xmind');
  }
  // A big file is asked about once; "no" leaves it out and keeps the small ones.
  {
    const svc = services({ askLarge: async () => false }), said: string[] = [];
    assert.deepEqual(await linesFor(svc, [file('big.mp4', ASK_ABOVE + 1), file('s.pdf')], 'Trips/Trip.forma', (m) => said.push(m)), ['![[s.pdf]]']);
    assert.deepEqual(svc.wrote, ['s.pdf']);
  }
  {
    const svc = services();
    assert.deepEqual(await linesFor(svc, [file('big.mp4', ASK_ABOVE + 1), file('s.pdf')], 'Trips/Trip.forma', () => undefined), ['![[big.mp4]]', '![[s.pdf]]']);
    assert.deepEqual(svc.asked, [['big.mp4']], 'only the big one is asked about');
  }
  // One file that cannot be saved is said, and the others still go in.
  {
    const svc = services({ save: async (name) => { if (name === 'bad.pdf') throw new Error('disk full'); return saved(name); } }), said: string[] = [];
    assert.deepEqual(await linesFor(svc, [file('bad.pdf'), file('ok.pdf')], 'Trips/Trip.forma', (m) => said.push(m)), ['![[ok.pdf]]']);
    assert.deepEqual(said, ['Could not add bad.pdf: disk full']);
  }
  // A paste event's files (pastedFiles): which of them the map adds.
  {
    const f = (name: string, type: string, size = 5) => ({ name, type, size });
    const video = f('Screen Recording.mp4', 'video/mp4', 9000000);
    const shot = f('image.png', 'image/png');
    // A video copied in Snipping Tool or a file manager has no text with it: it is added.
    assert.deepEqual(pastedFiles([video], ''), [video]);
    // A picture with no text is a screenshot; a picture beside text is the picture words copied from Word or a web page carry of themselves.
    assert.deepEqual(pastedFiles([shot], ''), [shot]);
    assert.deepEqual(pastedFiles([shot], 'some words'), []);
    // A file that is no picture is added even when the clipboard holds its name as text (Finder does that), and so are pictures copied with it.
    assert.deepEqual(pastedFiles([video], 'Screen Recording.mp4'), [video]);
    assert.deepEqual(pastedFiles([shot, video], ''), [shot, video]);
    // A folder copied in a file manager arrives as an empty file: nothing to add.
    assert.deepEqual(pastedFiles([f('Folder', '', 0)], ''), []);
    assert.deepEqual(pastedFiles([], 'text'), []);
  }
  console.log('attach lines ok');
})().catch((e) => { console.error(e); process.exit(1); });
