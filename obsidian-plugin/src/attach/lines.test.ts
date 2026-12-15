// Saving the files that came in and their lines (src/attach/lines.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { linesFor } from './lines';
import type { AttachServices, Incoming } from './lines';
import { ASK_ABOVE } from './store';
import type { Saved } from './store';

const file = (name: string, size = 3, bytes = new Uint8Array([1, 2, 3])): Incoming => ({ name, size, bytes: async () => bytes });
const saved = (name: string): Saved => ({ path: `Attachments/${name}`, line: `![[${name}]]`, embed: { target: name } });

function services(over: Partial<AttachServices> = {}): AttachServices & { asked: string[][]; wrote: string[] } {
  const asked: string[][] = [], wrote: string[] = [];
  return {
    asked, wrote,
    state: () => 'ok',
    save: async (name) => { wrote.push(name); return saved(name); },
    askLarge: async (fs) => { asked.push(fs.map((f) => f.name)); return true; },
    ...over,
  };
}

(async () => {
  // Each file becomes the line that points at it, in order.
  {
    const svc = services(), said: string[] = [];
    assert.deepEqual(await linesFor(svc, [file('a.pdf'), file('b.pdf')], (m) => said.push(m)), ['![[a.pdf]]', '![[b.pdf]]']);
    assert.deepEqual(svc.wrote, ['a.pdf', 'b.pdf']);
    assert.deepEqual(said, [], 'nothing to say when it all worked');
  }
  // An .xmind map or no file: nothing is saved, and the person is told why.
  for (const state of ['xmind', 'none'] as const) {
    const svc = services({ state: () => state }), said: string[] = [];
    assert.deepEqual(await linesFor(svc, [file('a.pdf')], (m) => said.push(m)), []);
    assert.deepEqual(svc.wrote, []);
    assert.equal(said.length, 1);
    assert.equal(/Convert to \.forma/.test(said[0]), state === 'xmind');
  }
  // A big file is asked about once; "no" leaves it out and keeps the small ones.
  {
    const svc = services({ askLarge: async () => false }), said: string[] = [];
    assert.deepEqual(await linesFor(svc, [file('big.mp4', ASK_ABOVE + 1), file('s.pdf')], (m) => said.push(m)), ['![[s.pdf]]']);
    assert.deepEqual(svc.wrote, ['s.pdf']);
  }
  {
    const svc = services();
    assert.deepEqual(await linesFor(svc, [file('big.mp4', ASK_ABOVE + 1), file('s.pdf')], () => undefined), ['![[big.mp4]]', '![[s.pdf]]']);
    assert.deepEqual(svc.asked, [['big.mp4']], 'only the big one is asked about');
  }
  // One file that cannot be saved is said, and the others still go in.
  {
    const svc = services({ save: async (name) => { if (name === 'bad.pdf') throw new Error('disk full'); return saved(name); } }), said: string[] = [];
    assert.deepEqual(await linesFor(svc, [file('bad.pdf'), file('ok.pdf')], (m) => said.push(m)), ['![[ok.pdf]]']);
    assert.deepEqual(said, ['Could not add bad.pdf: disk full']);
  }
  console.log('attach lines ok');
})().catch((e) => { console.error(e); process.exit(1); });
