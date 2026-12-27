// What a book's card says (books/shelf.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import { DOT, makeBook, page } from './book.samples';
import { openBook } from './epub';
import type { OwnPlace } from './follow';
import { md5 } from './md5';
import type { Progress } from './progressfile';
import { BookShelf, type ShelfSource, lastRead } from './shelf';
import { PLACE_KEY, parseOwn } from './follow';
import { showsCover, showsPage, pageBox, COVER_WIDTH } from '../attach/pdfline';

const words = (n: number): string => page(`<h1>Chapter ${n}</h1>${'<p>The keeper of the clocks walked by the sea and counted the waves.</p>'.repeat(40)}`);
const bytes = makeBook({ files: { 'c1.xhtml': words(1), 'c2.xhtml': words(2), 'dot.png': DOT }, metadata: '<meta name="cover" content="dot.png"/>' });
const plain = makeBook({ files: { 'c1.xhtml': words(1) } });
const chapters = openBook(bytes, false).chapters, id = md5(bytes);
const DAY = 86400000, NOW = Date.parse('2026-12-26T12:00:00Z');
const phone = (spine: number, progression: number, percent: number, at: number): Progress => ({
  md5: id, title: '', author: null, percent, fraction: null, at, finished: false, href: `OPS/c${spine}.xhtml`, spine, progression, file: 'progress-phone.json', device: null,
});
const own = (spine: number, progression: number, at: number): OwnPlace => ({ href: `OPS/c${spine}.xhtml`, spine, progression, at });

// ---------------------------------------------------------------- which reading is said
assert.equal(lastRead(chapters, null, []), null, 'nobody has read it');
assert.deepEqual(lastRead(chapters, null, [phone(2, 0.5, 75, NOW)]), { percent: 75, chapter: 1, at: NOW }, 'the phone');
assert.equal(lastRead(chapters, own(1, 0.5, NOW), [phone(2, 0.5, 75, NOW - DAY)])!.chapter, 0, 'read later here');
assert.equal(lastRead(chapters, own(2, 0.5, NOW - DAY), [phone(1, 0.5, 25, NOW)])!.percent, 25, 'the last reading, not the furthest');
assert.equal(lastRead(chapters, own(2, 0.5, NOW - DAY), [phone(1, 0, 0, NOW)])!.chapter, 1, 'a first look on the phone does not count over a place read here');

assert.deepEqual([parseOwn(null, NOW), parseOwn('{', NOW), parseOwn('{"href":"a"}', NOW)], [null, null, null], 'a kept place that cannot be read');
assert.deepEqual([NOW, NOW + 1000, NOW + DAY].map((at) => parseOwn(JSON.stringify(own(1, 0.5, at)), NOW)?.at), [NOW, NOW + 1000, 0], 'kept while the clock was ahead: when is not known');
assert.equal(PLACE_KEY, 'forma-book:', 'what devices have kept places under since E2');

// ---------------------------------------------------------------- the line that says a cover shows
const line = (target: string, width?: number, height?: number) => ({ target, width, height });
assert.equal(showsCover(line('a.epub')), false);
assert.equal(showsCover(line('a.EPUB', 200, 287)), true);
assert.equal(showsCover(line('a.epub', 260, 64)), false, 'a card’s shape is a card');
assert.equal(showsCover(line('a.pdf', 200, 287)), false);
assert.equal(showsPage(line('a.epub', 200, 287)), false);
assert.deepEqual(pageBox({ w: 600, h: 861 }, COVER_WIDTH), { w: 200, h: 287 });

// ---------------------------------------------------------------- the shelf
const files = new Map([['a.epub', bytes], ['plain.epub', plain], ['bad.epub', new Uint8Array([1, 2, 3])]]);
let others: Progress[] = [], kept: OwnPlace | null = null, reads = 0, told = 0, revoked = 0, stamp = '1';
const source: ShelfSource = {
  phone: false,
  file: (path) => (files.has(path) ? { stamp, size: files.get(path)!.length } : null),
  read: async (path) => { reads++; return files.get(path)!; },
  readings: async (_path, m) => (m === id ? others : []),
  own: (m) => (m === id ? kept : null),
  url: () => 'blob:cover',
  revoke: () => { revoked++; },
  now: () => NOW,
};
const rest = (): Promise<void> => new Promise((done) => { setTimeout(done, 20); });

let done = false;
process.on('exit', () => { if (!done) { console.error('not ok - book shelf: a check never ended'); process.exitCode = 1; } });
void (async () => {
  { // read while the clock was wrong: how far is said, not when
    kept = own(2, 0.5, 0);
    const odd = new BookShelf(source);
    odd.look('a.epub');
    await odd.cover('a.epub');
    assert.ok(/^\d+%$/.test(odd.look('a.epub')!.badge), odd.look('a.epub')!.badge);
    odd.close();
    kept = null;
    reads = revoked = 0;
  }
  const shelf = new BookShelf(source);
  shelf.watch(() => { told++; });
  assert.equal(shelf.look('gone.epub'), null);
  assert.equal(shelf.look('a.epub'), null, 'not read yet');
  await rest();
  assert.ok(told > 0, 'and it says when it is');
  assert.deepEqual(shelf.look('a.epub'), { words: '', badge: '', cover: { url: 'blob:cover', size: { w: 1, h: 1 } } });
  others = [phone(2, 0.5, 75, NOW - DAY)];
  told = 0;
  shelf.refresh();
  await rest();
  assert.ok(told > 0, 'the phone read on');
  assert.equal(shelf.look('a.epub')!.words, '75% · Chapter 2 · yesterday');
  assert.equal(shelf.look('a.epub')!.badge, '75% · yesterday');
  kept = own(1, 0.5, NOW);
  told = 0;
  shelf.turned(id);
  assert.equal(told, 1, 'a page turned here is said at once');
  assert.match(shelf.look('a.epub')!.words, /^25% · Chapter 1 · just now$/);
  assert.equal(reads, 1, 'the book itself is read once');

  assert.deepEqual(await shelf.cover('a.epub'), { size: { w: 1, h: 1 } });
  assert.deepEqual(await shelf.cover('plain.epub'), { trouble: 'this book has no cover.' });
  assert.equal(shelf.noCover('plain.epub'), 'this book has no cover.');
  const bad = await shelf.cover('bad.epub');
  assert.ok('trouble' in bad && bad.trouble !== '' && !bad.trouble.startsWith('Forma:'), 'why it cannot be opened');
  stamp = '2';
  shelf.look('a.epub');
  await rest();
  assert.equal(reads, 4, 'a changed file is read again');
  // Asked to look again while a look is running: it looks once more when that one is done.
  let release = (): void => {};
  const held = new Promise<void>((r) => { release = r; }), late = [phone(2, 0.9, 95, NOW)];
  kept = null;
  const slow = source.readings;
  source.readings = async () => { const seen = others; await held; return seen; };
  shelf.refresh();
  others = late;
  source.readings = slow;
  shelf.refresh();
  release();
  await rest();
  assert.equal(shelf.look('a.epub')!.badge, '95% · just now', 'what arrived meanwhile is not missed');

  const heard: string[] = [];
  shelf.watch((paths) => { heard.push(...paths); });
  shelf.turned(id);
  assert.deepEqual(heard, ['a.epub'], 'a turned page names its book');

  // A Books folder on a drive that does not answer: the cards show at once, with what the others have, and lose nothing known.
  {
    let answer = (_: Progress[]): void => {}, dead = false;
    let near = [phone(1, 0.5, 25, NOW - DAY)];
    const far = [phone(2, 0.9, 95, NOW - 2 * 3600_000), ...near].map((p, i) => ({ ...p, file: `progress-${i}.json` }));
    const cards = new BookShelf({ ...source, readings: (_p, m, early) => { early(m === id ? near : []); if (dead) return Promise.reject(new Error('away')); return new Promise((r) => { if (m === id) answer = r; }); } });
    cards.look('a.epub');
    cards.look('plain.epub');
    assert.deepEqual(await cards.cover('a.epub'), { size: { w: 1, h: 1 } });
    await rest();
    assert.deepEqual([cards.look('a.epub')?.badge, cards.look('plain.epub')?.badge], ['25% · yesterday', '']);
    answer(far);
    await rest();
    assert.match(cards.look('a.epub')!.badge, /^95%/);
    near = [{ ...phone(1, 0.6, 30, NOW - 3600_000), file: 'progress-1.json' }];
    cards.refresh();
    await rest();
    assert.match(cards.look('a.epub')!.badge, /^30%/, 'what is newer in the vault is said while the drive is still asked');
    near = [];
    dead = true;
    cards.refresh();
    answer(far);
    await rest();
    assert.match(cards.look('a.epub')!.badge, /^95%/, 'it does not answer now: what it said stays');
    near = [{ ...phone(1, 0.7, 35, NOW), file: 'progress-1.json' }];
    cards.refresh();
    await rest();
    assert.match(cards.look('a.epub')!.badge, /^35%/, 'and what is newer in the vault is heard');
    cards.close();
  }

  const before = revoked;
  files.delete('a.epub');
  assert.equal(shelf.look('a.epub'), null);
  assert.equal(revoked, before + 1, 'a deleted book gives its cover back');
  shelf.close();
  done = true;
})().catch((e) => { console.error('not ok - book shelf\n', e); process.exitCode = 1; done = true; });
