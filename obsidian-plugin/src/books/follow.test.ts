// Which place a book opens at (books/follow.ts, docs/design/read-books.md §5). Run with `npm test`.
import assert from 'node:assert/strict';
import { type OwnPlace, ago, finishedThere, offerOf, onOpen, ownAt, ownPlace, samePlace, whileOpen } from './follow';
import type { Chapter } from './percent';
import type { Progress } from './progressfile';

const chapter = (n: number, linear = true): Chapter => ({ path: `OPS/c${n}.xhtml`, spine: n, linear, chars: 10000, heading: '' });
const chapters = [chapter(1), chapter(2), chapter(3), chapter(4)];
const HOUR = 3600000, T = Date.parse('2026-12-26T12:00:00Z');
const phone = (spine: number, progression: number, at: number, more: Partial<Progress> = {}): Progress => ({
  md5: 'a'.repeat(32), title: '', author: null, percent: Math.round((spine - 1 + progression) * 25), fraction: null, at, finished: false,
  href: `OPS/c${spine}.xhtml`, spine, progression, file: 'progress-phone.json', device: null, ...more,
});
const own = (spine: number, progression: number, at: number): OwnPlace => ({ href: `OPS/c${spine}.xhtml`, spine, progression, at });

// ---------------------------------------------------------------- opening
assert.deepEqual(onOpen(chapters, null, []), { place: { chapter: 0, at: 0 }, went: null, ask: null }, 'nothing is known: the start');
assert.deepEqual(onOpen(chapters, own(2, 0.5, T), []).place, { chapter: 1, at: 0.5 }, 'where this device was');

const went = onOpen(chapters, own(2, 0.5, T), [phone(3, 0.25, T + HOUR)]);
assert.deepEqual([went.place, went.went?.back, went.went?.offer.from, went.ask], [{ chapter: 2, at: 0.25 }, { chapter: 1, at: 0.5 }, 'the phone', null], 'read later on the phone: there, with the way back');
assert.deepEqual(onOpen(chapters, own(3, 0.5, T + HOUR), [phone(2, 0.1, T)]), { place: { chapter: 2, at: 0.5 }, went: null, ask: null }, 'read later here: stays');
assert.deepEqual(onOpen(chapters, own(3, 0.5, T), [phone(2, 0.1, T + HOUR)]).place, { chapter: 1, at: 0.1 }, 'the last reading counts, not the furthest one');
assert.deepEqual(onOpen(chapters, own(3, 0.5, T), [phone(3, 0.51, T + HOUR)]).went, null, 'the same place says nothing');
assert.deepEqual(onOpen(chapters, null, [phone(3, 0.25, T)]).went?.back, { chapter: 0, at: 0 }, 'never read here: the way back is the start');

const start = onOpen(chapters, own(2, 0.5, T), [phone(1, 0, T + HOUR)]);
assert.deepEqual([start.place, start.went, start.ask?.place], [{ chapter: 1, at: 0.5 }, null, { chapter: 0, at: 0 }], 'the very start of a book is only offered (a first open on the phone)');
assert.equal(onOpen(chapters, null, [phone(1, 0, T)]).ask, null, 'and not even that when this device is at the start too');
// (A book whose first file is not read in passing starts at the next one.)
assert.deepEqual(onOpen([chapter(1, false), chapter(2)], null, []).place, { chapter: 1, at: 0 });

// Only the newest of the others counts.
assert.deepEqual(onOpen(chapters, null, [phone(4, 0.5, T + HOUR), phone(2, 0, T)]).place, { chapter: 3, at: 0.5 });
// No chapter is named (a book made from a MOBI): by the percent.
assert.deepEqual(onOpen(chapters, null, [phone(3, 0, T, { href: null, spine: null, progression: null, percent: 60 })]).place.chapter, 2);

// ---------------------------------------------------------------- while it is open
const told = new Set<string>();
const offered = whileOpen(chapters, own(2, 0.5, T), { chapter: 1, at: 0.5 }, [phone(3, 0.25, T + HOUR)], told);
assert.deepEqual(offered?.place, { chapter: 2, at: 0.25 });
told.add(offered!.key);
assert.equal(whileOpen(chapters, own(2, 0.5, T), { chapter: 1, at: 0.5 }, [phone(3, 0.25, T + 2 * HOUR)], told), null, 'the same place is offered once (also by a phone whose clock is ahead)');
assert.ok(whileOpen(chapters, own(2, 0.5, T), { chapter: 1, at: 0.5 }, [phone(3, 0.75, T + 2 * HOUR)], told), 'a newer place is offered again');
assert.equal(whileOpen(chapters, own(2, 0.5, T + HOUR), { chapter: 1, at: 0.5 }, [phone(3, 0.25, T)], new Set()), null, 'older than the last page here: nothing');
assert.equal(whileOpen(chapters, null, { chapter: 2, at: 0.25 }, [phone(3, 0.25, T)], new Set()), null, 'already there: nothing');
const ended = [phone(4, 0.99, T, { finished: true })], there = { chapter: 3, at: 0.98 };
assert.deepEqual([finishedThere(chapters, null, there, ended), finishedThere(chapters, own(4, 0.98, T), there, ended), finishedThere(chapters, null, { chapter: 1, at: 0 }, ended), finishedThere(chapters, null, there, [phone(4, 0.99, T)]), finishedThere(chapters, null, { chapter: 1, at: 0.5 }, [phone(2, 0.5, T, { finished: true })])], [true, false, false, false, false], 'read to its end there, later, and here is the same page');
assert.deepEqual([[2, 0.5], [4, 0.3], [4, 0.97]].map(([c, at]) => offerOf(chapters, phone(c, at, T, { finished: true })).finished), [false, false, true], 'marked as read on the phone, but in the middle of it now');
assert.equal(offerOf(chapters, phone(4, 0.5, T, { finished: true, file: 'progress-forma-x.json' })).finished, true, 'another computer says so only on the last page, however much that page holds');
assert.equal(offerOf([...chapters, { ...chapter(5), chars: 300 }], phone(4, 0.99, T, { finished: true })).finished, true, 'a short page after the last chapter is not missed');
const comic = [{ ...chapter(1), chars: 0 }];
assert.deepEqual([samePlace(comic, { chapter: 0, at: 0 }, { chapter: 0, at: 0.95 }), samePlace(comic, { chapter: 0, at: 0.5 }, { chapter: 0, at: 0.51 })], [false, true], 'pictures only: a page is no other one, though there are no words between them');
assert.deepEqual([0.5, 0.96].map((at) => offerOf(comic, phone(1, at, T, { finished: true })).finished), [false, true]);

// ---------------------------------------------------------------- what is kept, and words
assert.deepEqual(ownPlace(chapters, ownAt(chapters, { chapter: 2, at: 0.3 }, T)), { chapter: 2, at: 0.3 }, 'the place kept here reads back');
assert.ok(samePlace(chapters, { chapter: 1, at: 0.5 }, { chapter: 1, at: 0.53 }) && !samePlace(chapters, { chapter: 1, at: 0.5 }, { chapter: 1, at: 0.6 }) && !samePlace(chapters, { chapter: 1, at: 1 }, { chapter: 2, at: 0 }));
assert.deepEqual([offerOf(chapters, phone(2, 0, T, { device: 'Pixel' })).from, offerOf(chapters, phone(2, 0, T, { file: 'progress-forma-1a2b.json' })).from], ['Pixel', 'another computer']);

const now = new Date(2026, 11, 26, 20, 0).getTime();
assert.deepEqual([0, 5 * 60000, 3 * HOUR, 22 * HOUR, 3 * 24 * HOUR, 60 * 24 * HOUR].map((d) => ago(now - d, now)), ['just now', '5 min ago', '3 h ago', 'yesterday', '3 days ago', '2026-10-27']);
