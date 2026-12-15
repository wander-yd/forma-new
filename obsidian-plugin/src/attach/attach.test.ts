// Attachments: embed lines, file kinds, file names, saving and the size check (src/attach/). Run with `npm test`
// (imported by xmind.test.ts). Nothing here needs Obsidian: the vault is a fake.

import assert from 'node:assert/strict';
import { baseName, fileKind } from './embed';
import { parseEmbedLine, writeEmbedLine } from '../note/syntax/embed';
import { pastedName, uniqueName } from './names';
import { ASK_ABOVE, AttachHost, cleanName, formatSize, needsConfirm, saveAttachment } from './store';

// 1. Embed lines: ![[file]], ![[file|300]], ![[file|300x200]], ![[file|alias]], ![[file#page=3]].
assert.deepEqual(parseEmbedLine('![[cat.png]]'), { target: 'cat.png' });
assert.deepEqual(parseEmbedLine('![[cat.png|300]]'), { target: 'cat.png', width: 300 });
assert.deepEqual(parseEmbedLine('![[cat.png|300x200]]'), { target: 'cat.png', width: 300, height: 200 });
assert.deepEqual(parseEmbedLine('![[cat.png|my cat]]'), { target: 'cat.png', alias: 'my cat' });
assert.deepEqual(parseEmbedLine('![[cat.png|my cat|300x200]]'), { target: 'cat.png', alias: 'my cat', width: 300, height: 200 });
assert.deepEqual(parseEmbedLine('![[Files/a b.pdf#page=3]]'), { target: 'Files/a b.pdf#page=3' });
assert.deepEqual(parseEmbedLine('![[cat.png]]  '), { target: 'cat.png' }, 'trailing space is fine');

// What is not one: other text on the line, a link without "!", an empty or open one, a nested one.
for (const s of ['see ![[cat.png]]', '![[cat.png]] and more', '[[cat.png]]', '![[]]', '![[cat.png', '![[a]] ![[b]]', '![[a|]]x', '', '![](x.png)']) {
  assert.equal(parseEmbedLine(s), null, `not an embed: ${JSON.stringify(s)}`);
}

// Written back: the same shapes. A size is "W", or "WxH" when both are known.
for (const s of ['![[cat.png]]', '![[cat.png|300]]', '![[cat.png|300x200]]', '![[cat.png|my cat]]', '![[cat.png|my cat|300x200]]', '![[a/b c.pdf#page=3]]']) {
  assert.equal(writeEmbedLine(parseEmbedLine(s)!), s, `round trip: ${s}`);
}
assert.equal(writeEmbedLine({ target: 'x.png', height: 20 }), '![[x.png]]', 'a height without a width is not kept');

// 2. File kinds, by extension (Obsidian's list), any case.
const kinds: [string, string][] = [
  ['a.png', 'image'], ['a.JPG', 'image'], ['a.jpeg', 'image'], ['a.gif', 'image'], ['a.webp', 'image'], ['a.svg', 'image'],
  ['a.avif', 'image'], ['a.bmp', 'image'], ['a.mp4', 'video'], ['a.MOV', 'video'], ['a.webm', 'video'], ['a.mkv', 'video'],
  ['a.ogv', 'video'], ['a.mp3', 'audio'], ['a.m4a', 'audio'], ['a.wav', 'audio'], ['a.flac', 'audio'], ['a.ogg', 'audio'],
  ['a.3gp', 'audio'], ['a.pdf', 'pdf'], ['a.docx', 'file'], ['a.zip', 'file'], ['noextension', 'file'], ['a.png#x', 'image'],
  ['dir.d/a', 'file'], ['.png', 'file'],
];
for (const [name, kind] of kinds) assert.equal(fileKind(name), kind, name);
assert.equal(fileKind('a.md'), 'note', 'a note is its own kind (an embedded note, later)');

assert.equal(baseName('Files/sub/cat.png'), 'cat.png');
assert.equal(baseName('cat.png#page=2'), 'cat.png');
assert.equal(baseName('cat.png'), 'cat.png');

// 3. Names. A pasted picture is named like Obsidian does; a taken name gets a number.
const d = new Date(2026, 11, 11, 17, 35, 7); // local time: 11 Dec 2026, 17:35:07
assert.equal(pastedName(d, 'png'), 'Pasted image 20261211173507.png');
assert.equal(pastedName(d, '.JPG'), 'Pasted image 20261211173507.jpg', 'a dot and capitals in the extension are tidied');
assert.equal(pastedName(new Date(2026, 0, 2, 3, 4, 5), 'png'), 'Pasted image 20260102030405.png', 'two digits everywhere');

assert.equal(uniqueName('cat.png', () => false), 'cat.png');
assert.equal(uniqueName('cat.png', (n) => n === 'cat.png'), 'cat 1.png');
assert.equal(uniqueName('cat.png', (n) => ['cat.png', 'cat 1.png', 'cat 2.png'].includes(n)), 'cat 3.png');
assert.equal(uniqueName('archive.tar.gz', (n) => n === 'archive.tar.gz'), 'archive.tar 1.gz');
assert.equal(uniqueName('README', (n) => n === 'README'), 'README 1');

// 4. The size check: above 50 MB Forma asks first (exactly 50 MB does not).
assert.equal(ASK_ABOVE, 50 * 1024 * 1024);
assert.equal(needsConfirm(ASK_ABOVE), false);
assert.equal(needsConfirm(ASK_ABOVE + 1), true);
assert.equal(needsConfirm(0), false);
assert.equal(formatSize(900), '900 B');
assert.equal(formatSize(1536), '1.5 KB');
assert.equal(formatSize(350 * 1024 * 1024), '350 MB');
assert.equal(formatSize(1.2 * 1024 * 1024 * 1024), '1.2 GB');
assert.equal(formatSize(1048570), '1 MB', 'rounded up into the next unit, not "1024 KB"');
assert.equal(formatSize(12.4), '12 B');

// Names: nothing that breaks a path or link, never empty, not huge, the extension kept.
assert.equal(cleanName('cat.png'), 'cat.png');
assert.equal(cleanName('a/b:c*?.png'), 'a-b-c--.png');
assert.equal(cleanName('  .hidden. '), 'hidden');
assert.equal(cleanName('...'), 'attachment');
assert.equal(cleanName(''), 'attachment');
assert.equal(cleanName('a#b^c[d].png'), 'a-b-c-d-.png', 'characters that break ![[links]]');
{
  const long = cleanName(`${'x'.repeat(300)}.png`);
  assert.equal(long.length, 200);
  assert.ok(long.endsWith('.png'));
}

// An alias that looks like a size, or a size of 0, would not read back as typed: left out.
assert.equal(writeEmbedLine({ target: 'p.jpg', alias: '2024' }), '![[p.jpg]]');
assert.equal(writeEmbedLine({ target: 'p.jpg', width: 0 }), '![[p.jpg]]');
assert.equal(writeEmbedLine({ target: 'p.jpg', width: 90, height: 0 }), '![[p.jpg|90]]');

(async () => {
  // 5. Saving: the host picks the path (Obsidian: the attachment folder setting); the bytes are written once and
  // the line to put in the note is returned. A save that fails writes nothing and says so.
  {
    const written = new Map<string, Uint8Array>();
    const host: AttachHost = {
      available: async (name, source) => `Attachments/${source.replace(/\.forma$/, '')}/${name}`,
      find: () => null,
    };
    const files = {
      writeBytes: async (p: string, b: Uint8Array) => { written.set(p, b); },
    };
    const bytes = new Uint8Array([1, 2, 3]);
    const saved = await saveAttachment({ host, files }, 'cat.png', bytes, 'Maps/Trip.forma');
    assert.equal(saved.path, 'Attachments/Maps/Trip/cat.png');
    assert.equal(saved.line, '![[cat.png]]', 'the line names the file; Obsidian finds it by name');
    assert.deepEqual([...written.get(saved.path)!], [1, 2, 3]);
    assert.equal(written.size, 1);

    const clash: AttachHost = { available: async () => 'Attachments/cat 1.png', find: () => null };
    const second = await saveAttachment({ host: clash, files }, 'cat.png', bytes, 'Maps/Trip.forma');
    assert.equal(second.line, '![[cat 1.png]]', 'a name that was taken gives its new name');

    const bad = { writeBytes: async () => { throw new Error('disk full'); } };
    await assert.rejects(saveAttachment({ host, files: bad }, 'cat.png', bytes, 'Maps/Trip.forma'), /disk full/);
  }

  // Two files saved together never share a path: the second is asked for its path only after the first is written.
  {
    const names = new Set<string>();
    const host: AttachHost = {
      available: async (n) => { await new Promise((r) => setTimeout(r, 1)); return uniqueName(n, (x) => names.has(x)); },
      find: () => null,
    };
    const files = { writeBytes: async (p: string) => { names.add(p); } };
    const [a, b, c] = await Promise.all(['cat.png', 'cat.png', 'cat.png'].map((n) => saveAttachment({ host, files }, n, new Uint8Array(1), 'x.forma')));
    assert.deepEqual([a.path, b.path, c.path], ['cat.png', 'cat 1.png', 'cat 2.png']);
  }

  // A save that fails does not stop the ones after it.
  {
    const host: AttachHost = { available: async (n) => n, find: () => null };
    const first = saveAttachment({ host, files: { writeBytes: async () => { throw new Error('nope'); } } }, 'a.png', new Uint8Array(1), 'x.forma');
    const second = saveAttachment({ host, files: { writeBytes: async () => {} } }, 'b.png', new Uint8Array(1), 'x.forma');
    await assert.rejects(first, /nope/);
    assert.equal((await second).line, '![[b.png]]');
  }

  // Two files of one name in the vault: the link is the path, so it means this one.
  {
    const host: AttachHost = { available: async () => 'Trip/cat.png', find: () => 'Old/cat.png' };
    const saved = await saveAttachment({ host, files: { writeBytes: async () => {} } }, 'cat.png', new Uint8Array(1), 'Trip.forma');
    assert.equal(saved.line, '![[Trip/cat.png]]');
    const same: AttachHost = { available: async () => 'Trip/cat.png', find: () => 'Trip/cat.png' };
    const again = await saveAttachment({ host: same, files: { writeBytes: async () => {} } }, 'cat.png', new Uint8Array(1), 'Trip.forma');
    assert.equal(again.line, '![[cat.png]]', 'the name alone is enough when it finds this file');
  }

  // A name Obsidian would not accept in a path is cleaned before it asks for one.
  {
    const asked: string[] = [];
    const host: AttachHost = { available: async (n) => { asked.push(n); return n; }, find: () => null };
    const files = { writeBytes: async () => {} };
    await saveAttachment({ host, files }, 'a/b:c*?.png', new Uint8Array(1), 'x.forma');
    assert.equal(asked[0], 'a-b-c--.png');
  }

  console.log('attach ok');
})().catch((e) => { console.error(e); process.exit(1); });
