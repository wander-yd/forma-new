// What the app says about files that moved (moves/words.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import type { Done } from './mover';
import { askWords, doneWords, leftWords } from './words';

const file = (from: string, to: string) => ({ from, to, dir: false });
const done = (d: Partial<Done>): Done => ({ moved: [], left: [], links: 0, failed: [], unchanged: 0, ...d });

assert.equal(doneWords(done({})), '');
assert.equal(doneWords(done({ moved: [file('a/Trip.forma', 'Plans/2026/Trip.forma')] })), 'Moved Trip.forma to 2026');
assert.equal(doneWords(done({ moved: [file('a/x.md', 'x.md'), file('a/y.md', 'y.md'), { from: 'a/b', to: 'b', dir: true }], links: 1 })), 'Moved 2 files and 1 folder to the top folder · links changed in 1 file');
assert.equal(doneWords(done({ moved: [file('a/x.md', 'a/z.md')], links: 3 })), 'Renamed to z.md · links changed in 3 files');
assert.equal(doneWords(done({ moved: [file('b/x.md', 'a/x.md')] }), true), 'x.md is back');
assert.equal(doneWords(done({ moved: [file('b/x.md', 'a/x.md'), file('b/y.md', 'a/y.md')] }), true), '2 files are back');

assert.deepEqual(leftWords(done({ left: [{ path: 'a/x.md', why: 'another program has it' }], failed: ['b/y.md'], unchanged: 2 })), [
  'x.md stayed where it was: another program has it.', 'The links in y.md could not be changed.',
]);
assert.equal(leftWords(done({ unchanged: 2 }), true).length, 1, 'said when nobody was asked');
assert.deepEqual(leftWords(done({})), []);
assert.match(leftWords(done({ later: 'the drive is away' })).join(), /links could not be changed yet: the drive is away\./);

assert.equal(askWords({ links: 30, others: [], off: false }).length, 1);
assert.match(askWords({ links: 2, others: ['.obsidian/bookmarks.json'], off: true }).join(' '), /2 files.*moved.*is off here.*Obsidian's bookmarks name /);
assert.match(askWords({ links: 1, others: ['a/Board.canvas'], off: false }, true).join(' '), /1 file .*renamed.*Board\.canvas names /);
console.log('words: ok');
