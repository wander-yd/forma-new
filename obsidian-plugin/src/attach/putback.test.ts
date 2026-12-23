// Attachments a space still shows that were deleted are told and put back (src/attach/putback.ts), and Obsidian's side
// of it (src/obsidian/putback.ts) with a stand-in app. Run with `npm test`.

import assert from 'node:assert/strict';
import type { App } from 'obsidian';
import { obsidianPutBackHost } from '../obsidian/putback';
import type { RawTopic } from '../xmind';
import type { FileStamp } from './inuse';
import { PutBack, PutBackHost } from './putback';

interface Told { message: string; button: { label: string; run: () => void } | null }

/** A vault of paths with stamps, and the spaces' texts. */
function world(spaces: Record<string, string>) {
  const files = new Map<string, FileStamp>();
  const told: Told[] = [];
  const jobs: (() => void)[] = [];
  const restored: string[] = [];
  const host: PutBackHost = {
    maps: () => Object.keys(spaces),
    roots: async (p): Promise<RawTopic[] | null> => (p in spaces && spaces[p] !== 'unreadable' ? [{ id: 'r', title: spaces[p] }] : null),
    resolve: (target) => [...files.keys()].find((p) => !p.startsWith('.trash/') && (p === target || p.endsWith(`/${target}`))) ?? null,
    trashFiles: async () => [...files.keys()].filter((p) => p.startsWith('.trash/')),
    stat: async (p) => files.get(p) ?? null,
    restore: async (from, to) => { if (files.has(to)) return false; restored.push(`${from} -> ${to}`); files.set(to, files.get(from)!); return true; },
    folderExists: (dir) => [...files.keys()].some((p) => p.startsWith(`${dir}/`)),
    attachmentPath: async (name) => `Attachments/${name}`,
    tell: (message, button) => { told.push({ message, button }); },
    later: (job) => { jobs.push(job); },
  };
  const putBack = new PutBack(host);
  const settle = async (): Promise<void> => { jobs.splice(0).forEach((j) => j()); await new Promise((r) => setTimeout(r, 0)); };
  /** Deletes [path] as Obsidian's "move to .trash" does; [keep] false = gone for good. */
  const remove = (path: string, keep = true): void => {
    const stamp = files.get(path)!;
    files.delete(path);
    if (keep) files.set(`.trash/${path.slice(path.lastIndexOf('/') + 1)}`, stamp);
    putBack.deleted(path, stamp);
  };
  return { files, told, jobs, restored, putBack, settle, remove };
}

async function main(): Promise<void> {
  // A picture a space shows is deleted: told, and put back where it was.
  {
    const w = world({ 'Trips/Japan.forma': '![[cat.png|20x20]] ![[doc.pdf]]', 'Other.forma': 'no files' });
    w.files.set('Pics/cat.png', { size: 4, mtime: 9 });
    w.files.set('Pics/doc.pdf', { size: 5, mtime: 9 });
    w.files.set('Pics/unused.png', { size: 6, mtime: 9 });
    w.remove('Pics/cat.png');
    assert.equal(w.told.length, 0, 'not before things settle');
    w.remove('Pics/unused.png');
    assert.equal(w.jobs.length, 1, 'deletes that come together are looked at once');
    await w.settle();
    assert.equal(w.told.length, 1);
    assert.equal(w.told[0].message, 'cat.png was deleted, but Japan still shows it.');
    assert.equal(w.told[0].button?.label, 'Put back');
    assert.deepEqual(w.restored, [], 'nothing is made before the button');
    w.told[0].button!.run();
    await w.settle();
    assert.deepEqual(w.restored, ['.trash/cat.png -> Pics/cat.png']);
    assert.equal(w.told[1].message, 'put back cat.png.');
  }
  // Two at once, one of them gone for good.
  {
    const w = world({ 'A.forma': '![[cat.png]] [[doc.pdf]]', 'B.forma': '![[cat.png]]' });
    w.files.set('cat.png', { size: 4, mtime: 9 });
    w.files.set('doc.pdf', { size: 5, mtime: 9 });
    w.remove('cat.png');
    w.remove('doc.pdf', false);
    await w.settle();
    assert.equal(w.told[0].message, 'cat.png and doc.pdf were deleted, but A and B still show them. 1 of them is not in this vault\'s .trash: restore from the computer\'s recycle bin, or on the device that deleted it.');
    w.told[0].button!.run();
    await w.settle();
    assert.deepEqual(w.restored, ['.trash/cat.png -> cat.png']);
  }
  // Gone for good: a warning without a button.
  {
    const w = world({ 'A.forma': '![[cat.png]]' });
    w.files.set('cat.png', { size: 4, mtime: 9 });
    w.remove('cat.png', false);
    await w.settle();
    assert.match(w.told[0].message, /^cat\.png was deleted, but A still shows it\. It is not in this vault's \.trash:/);
    assert.equal(w.told[0].button, null);
  }
  // Written again before the look (sync replaces a file), another file of that name, a note, a file nothing shows: silence.
  {
    const w = world({ 'A.forma': '![[cat.png]] [[Plan]]' });
    w.files.set('cat.png', { size: 4, mtime: 9 });
    w.remove('cat.png', false);
    w.files.set('cat.png', { size: 4, mtime: 10 });
    await w.settle();
    w.files.set('Plan.md', { size: 1, mtime: 1 });
    w.remove('Plan.md');
    w.files.set('dog.png', { size: 1, mtime: 1 });
    w.remove('dog.png');
    await w.settle();
    assert.deepEqual(w.told, []);
  }
  // Deleted while Forma was not running: opening the space offers it, once; the command asks again.
  {
    const w = world({ 'A.forma': '![[cat.png]] ![[gone.png]]', 'B.forma': 'no files' });
    w.files.set('.trash/cat.png', { size: 4, mtime: 9 });
    await w.putBack.opened('A.forma');
    assert.equal(w.told[0].message, 'cat.png, shown in A, is in the trash.');
    await w.putBack.opened('A.forma');
    assert.equal(w.told.length, 1, 'once');
    await w.putBack.opened('A.forma', true);
    assert.equal(w.told.length, 2);
    w.told[1].button!.run();
    await w.settle();
    assert.deepEqual(w.restored, ['.trash/cat.png -> Attachments/cat.png'], 'into the attachment folder');
    await w.putBack.opened('A.forma', true);
    assert.equal(w.told[w.told.length - 1].message, 'nothing in this vault\'s .trash can be taken for gone.png for certain. Look in .trash.');
    await w.putBack.opened('B.forma', true);
    assert.equal(w.told[w.told.length - 1].message, 'B has no missing attachment.');
    const before = w.told.length;
    await w.putBack.opened('B.forma');
    assert.equal(w.told.length, before, 'opening a space with nothing missing says nothing');
  }
  // Links with folders: a relative one goes where it says; one that is only the end of a path goes nowhere unsure.
  {
    const w = world({ 'Trips/A.forma': '![[../Pics/cat.png]]' });
    w.files.set('Pics/cat.png', { size: 4, mtime: 9 });
    w.files.set('Pics/other.png', { size: 1, mtime: 1 });
    w.remove('Pics/cat.png');
    await w.settle();
    assert.equal(w.told[0].message, 'cat.png was deleted, but A still shows it.');
    await w.putBack.opened('Trips/A.forma');
    w.told[1].button!.run();
    await w.settle();
    assert.deepEqual(w.restored, ['.trash/cat.png -> Pics/cat.png']);
    w.told[0].button!.run();
    await w.settle();
    assert.equal(w.told[w.told.length - 1].message, 'left alone, a file of that name is there already: cat.png.');
  }
  {
    const w = world({ 'A.forma': '![[Sub/cat.png]]' });
    w.files.set('.trash/cat.png', { size: 4, mtime: 9 });
    await w.putBack.opened('A.forma', true);
    assert.equal(w.told[0].button, null, 'no folder "Sub" is made up');
  }
  // A space that cannot be read yet is looked at again.
  {
    const spaces: Record<string, string> = { 'A.forma': 'unreadable' };
    const w = world(spaces);
    w.files.set('.trash/cat.png', { size: 4, mtime: 9 });
    await w.putBack.opened('A.forma');
    assert.deepEqual(w.told, []);
    spaces['A.forma'] = '![[cat.png]]';
    await w.putBack.opened('A.forma');
    assert.equal(w.told.length, 1);
  }
  // Obsidian's side: the trash is listed through folders, and a file is copied out, its folder made first.
  {
    const made: string[] = [];
    const have = new Set(['Pics/there.png']);
    const app = {
      vault: {
        adapter: {
          exists: async (p: string) => p === '.trash',
          list: async (p: string) => (p === '.trash' ? { files: ['.trash/a.png'], folders: ['.trash/f'] } : { files: ['.trash/f/b.png'], folders: [] }),
          readBinary: async (p: string) => { made.push(`read ${p}`); return new ArrayBuffer(1); },
        },
        getAbstractFileByPath: (p: string) => (have.has(p) ? {} : null),
        createFolder: async (p: string) => { made.push(`folder ${p}`); have.add(p); },
        createBinary: async (p: string) => { made.push(`file ${p}`); have.add(p); },
      },
    } as unknown as App;
    const host = obsidianPutBackHost(app, () => {});
    assert.deepEqual(await host.trashFiles(), ['.trash/a.png', '.trash/f/b.png']);
    await host.restore('.trash/a.png', 'x/y/a.png');
    assert.deepEqual(made, ['folder x', 'folder x/y', 'read .trash/a.png', 'file x/y/a.png']);
    made.length = 0;
    await host.restore('.trash/a.png', 'Pics/there.png');
    assert.deepEqual(made, [], 'a file that is there is not written over');
  }
  console.log('attach/putback ok');
}

void main();
