// Missing attachments put back from .trash in the app's window (web/desk/putback.ts), with files in memory. Run with `npm test`.
import assert from 'node:assert/strict';
import { PutBack } from '../../src/attach/putback';
import { map, node } from '../../src/moves/disk.samples';
import { deskPutBackHost } from './putback';
import type { Item } from './tree';

void (async () => {
  const disk = new Map<string, { bytes: Uint8Array; mtime: number }>();
  const put = (path: string, bytes: Uint8Array | string, mtime = 1): void => { disk.set(path, { bytes: typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes, mtime }); };
  const read = (hidden: boolean): Item[] => {
    const dirs = new Set([...disk.keys()].flatMap((p) => (p.includes('/') ? [p.slice(0, p.lastIndexOf('/'))] : [])));
    return [...[...dirs].map((path) => ({ path, dir: true, mtime: 0, size: 0 })), ...[...disk].map(([path, f]) => ({ path, dir: false, mtime: f.mtime, size: f.bytes.length }))].filter((i) => hidden || !i.path.startsWith('.'));
  };
  let items = new Map<string, Item>();
  const scan = (): void => { items = new Map(read(false).map((i) => [i.path, i])); };
  const said: string[] = [], back: string[] = [], jobs: (() => void)[] = [];
  const last = (): string => said[said.length - 1];
  let press: (() => void) | null = null;
  const host = deskPutBackHost({
    files: {
      readBytes: async (p) => { const f = disk.get(p); if (!f) throw new Error('not there'); return f.bytes; },
      stat: async (p) => { const f = disk.get(p); return f ? { mtime: f.mtime, size: f.bytes.length } : null; },
      walk: async (hidden) => ({ items: read(hidden), more: false }),
      exists: async (p) => disk.has(p),
      copy: async (from, to) => { assert.ok(!disk.has(to)); disk.set(to, disk.get(from)!); },
    },
    items: () => items,
    attachmentPath: async (name) => `files/${name}`,
    restored: async (p) => { back.push(p); scan(); },
    tell: (message, button) => { said.push(message); press = button?.run ?? null; },
    later: (job) => { jobs.push(job); },
  });
  const settle = (): Promise<void> => new Promise((ok) => { setTimeout(ok, 10); });

  put('Trip/Rome.forma', map('rome', [node('n', '![](./pic.png)'), node('m', '![[films/a.mp4]]')]));
  put('Trip/pic.png', 'picture', 7);
  put('films/a.mp4', 'film');
  scan();
  const putBack = new PutBack(host);
  await putBack.opened('Trip/Rome.forma');
  assert.deepEqual(said, [], 'nothing is missing');

  // Another program deleted it, to .trash: said, and a press brings it back; .trash keeps its copy.
  const was = disk.get('Trip/pic.png')!;
  disk.delete('Trip/pic.png');
  disk.set('.trash/pic.png', was);
  scan();
  putBack.deleted('Trip/pic.png', { size: was.bytes.length, mtime: 7 });
  jobs.shift()!();
  await settle();
  assert.match(last(), /pic\.png was deleted, but Rome still shows it\./);
  press!();
  await settle();
  assert.deepEqual([back, disk.has('Trip/pic.png'), disk.has('.trash/pic.png')], [['Trip/pic.png'], true, true]);
  assert.equal(last(), 'put back pic.png.');

  // Moved to another folder by another program: a link by name still finds it, and nothing is said.
  put('Trip/Rome.forma', map('rome', [node('n', '![[pic.png]]')]), 2);
  disk.set('other/pic.png', was);
  disk.delete('Trip/pic.png');
  scan();
  const before = said.length;
  putBack.deleted('Trip/pic.png', { size: was.bytes.length, mtime: 7 });
  jobs.shift()!();
  await settle();
  assert.equal(said.length, before);
  console.log('desk/putback: ok');
})().catch((e) => { console.error(e); process.exit(1); });
