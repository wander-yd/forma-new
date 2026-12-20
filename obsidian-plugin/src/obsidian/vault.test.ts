// Obsidian's side of the vault and the links (src/obsidian/vault.ts), with a stand-in for the app. Run with `npm test`.

import assert from 'node:assert/strict';
import { obsidianLinks, obsidianVault } from './vault';

class F {
  constructor(public path: string, public size = 3, public mtime = 7) {}
  get name(): string { return this.path.split('/').pop()!; }
  get extension(): string { return this.name.split('.').pop()!; }
  get basename(): string { return this.name.replace(/\.[^.]+$/, ''); }
  get stat(): { mtime: number; size: number } { return { mtime: this.mtime, size: this.size }; }
}

const calls: string[] = [];
const files = [new F('Trips/Japan.forma', 100, 5), new F('Pics/cat.png'), new F('Notes/Day 1.md')];
const handlers: Record<string, (f?: unknown) => void> = {};
const refs: unknown[] = [];
const opened: unknown[] = [];
const leafOpen = (tag: string) => ({ openFile: async (f: F, state?: unknown) => { opened.push([tag, f.path, state]); } });
const app = {
  vault: {
    getFiles: () => files,
    getFileByPath: (p: string) => files.find((f) => f.path === p) ?? null,
    getResourcePath: (f: F) => `app://${f.path}`,
    getAbstractFileByPath: (p: string) => files.find((f) => f.path === p) ?? null,
    on: (name: string, cb: (f?: unknown) => void) => { handlers[`v:${name}`] = cb; const r = { name }; refs.push(r); return r; },
    offref: (r: unknown) => { calls.push(`off:${(r as { name: string }).name}`); },
  },
  metadataCache: {
    getTags: () => ({ '#idea': 2, '#work/plan': 1 }),
    getFirstLinkpathDest: (link: string) => files.find((f) => f.path === link || f.basename === link) ?? null,
    getFileCache: (f: F) => (f.path === 'Notes/Day 1.md' ? { links: [{ link: 'Trips/Japan.forma#^abc123' }, { link: 'Other' }] } : null),
    fileToLinktext: (f: F, _from: string, omit?: boolean) => (omit && f.extension === 'md' ? f.basename : f.name),
    on: (name: string, cb: () => void) => { handlers[`m:${name}`] = cb; const r = { name: `m:${name}` }; refs.push(r); return r; },
    offref: (r: unknown) => { calls.push(`off:${(r as { name: string }).name}`); },
  },
  fileManager: { getAvailablePathForAttachment: async (n: string, from?: string) => `Attachments/${n}@${from}` },
  workspace: {
    openLinkText: (link: string, from: string, newLeaf?: boolean) => { opened.push(['text', link, from, newLeaf]); },
    getLeaf: (kind: string) => leafOpen(`new:${kind}`),
  },
};

(async () => {
  const vault = obsidianVault(app as never);
  // Files as plain data.
  assert.deepEqual(vault.list().map((f) => f.path), ['Trips/Japan.forma', 'Pics/cat.png', 'Notes/Day 1.md']);
  assert.deepEqual(vault.list(['md', 'png']).map((f) => f.path), ['Pics/cat.png', 'Notes/Day 1.md'], 'only these extensions');
  assert.deepEqual(vault.get('Trips/Japan.forma'), { path: 'Trips/Japan.forma', name: 'Japan.forma', basename: 'Japan', extension: 'forma', mtime: 5, size: 100 });
  assert.equal(vault.get('nope'), null);
  assert.equal(vault.url('Pics/cat.png'), 'app://Pics/cat.png');
  assert.equal(vault.url('nope'), null);
  assert.equal(await vault.attachmentPath('a.png', 'Trips/Japan.forma'), 'Attachments/a.png@Trips/Japan.forma');

  // Before Obsidian 1.5.7 there is no such call: the file goes next to the map, under a free name.
  {
    const old = obsidianVault({ ...app, fileManager: {} } as never);
    assert.equal(await old.attachmentPath('cat.png', 'Pics/Map.forma'), 'Pics/cat 1.png', 'cat.png is taken: a free name beside the map');
    assert.equal(await old.attachmentPath('dog.png', 'Pics/Map.forma'), 'Pics/dog.png');
    assert.equal(await old.attachmentPath('dog.png', 'Map.forma'), 'dog.png', 'a map at the top: no folder');
  }

  // Changes: create, delete, rename and the link index catching up; stopping takes every listener away.
  {
    const seen: string[] = [];
    const stop = vault.watch((e, f) => seen.push(`${e}:${f?.name ?? ''}`));
    handlers['v:create'](files[1]);
    handlers['v:delete'](files[1]);
    handlers['v:rename'](files[0]);
    handlers['v:modify'](files[0]);
    handlers['m:resolved']();
    assert.deepEqual(seen, ['create:cat.png', 'delete:cat.png', 'rename:Japan.forma', 'modify:Japan.forma', 'index:']);
    calls.length = 0;
    stop();
    assert.deepEqual(calls.sort(), ['off:create', 'off:delete', 'off:m:resolved', 'off:modify', 'off:rename']);
  }

  // Links.
  const links = obsidianLinks(app as never, () => leafOpen('here') as never);
  assert.equal(links.resolve('Japan', 'x.forma'), 'Trips/Japan.forma', 'a name means the file the app says');
  assert.equal(links.resolve('missing', 'x.forma'), null);
  assert.equal(links.textFor('Notes/Day 1.md', 'x.forma'), 'Day 1', 'a note: without .md');
  assert.equal(links.textFor('Pics/cat.png', 'x.forma'), 'cat.png');
  assert.equal(links.textFor('gone.md', 'x.forma'), 'gone', 'a file that is not there: its name');
  assert.deepEqual(links.placeLinks(), [{ path: 'Notes/Day 1.md', link: 'Trips/Japan.forma#^abc123' }], 'the notes\' links to a place, from the app\'s index');
  assert.deepEqual(links.tags(), ['#idea', '#work/plan'], 'the vault\'s tags, from the app\'s index');
  links.open({ path: 'Trips/Japan.forma', anchor: 'abc' });
  links.open({ path: 'Pics/cat.png' }, true);
  links.open({ path: 'gone.png' }, true);
  links.follow('Some Note', 'Trips/Japan.forma', true);
  assert.deepEqual(opened, [
    ['here', 'Trips/Japan.forma', { eState: { subpath: '#^abc' } }],
    ['new:tab', 'Pics/cat.png', undefined],
    ['text', 'Some Note', 'Trips/Japan.forma', true],
  ]);

  // An app with no workspace (a test page) opens nothing and does not fail.
  obsidianLinks({ ...app, workspace: undefined } as never, () => null).follow('x', 'y');
  console.log('obsidian vault ok');
})().catch((e) => { console.error(e); process.exit(1); });
