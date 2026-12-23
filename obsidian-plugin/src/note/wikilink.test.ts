// Links written [[#^id|text]] (src/note/wikilink.ts). Run with `npm test` (imported by xmind.test.ts).

import assert from 'node:assert/strict';
import { WIKI, boxText, copyLinkText, fromBox, isLocalTo, parseWiki, singleWiki, stripOwnFile, wikiHref, wikiOf } from './wikilink';
import { plainTitle } from './words';

const ID = 'k3x9a7p2m5q8w1e4r6t0y2u3i4';

// A link's target travels in a run's href with a prefix that no real address has.
assert.equal(WIKI, 'wiki:');
assert.equal(wikiHref(`#^${ID}`), `wiki:#^${ID}`);
assert.equal(wikiOf(`wiki:#^${ID}`), `#^${ID}`);
assert.equal(wikiOf('https://a.b/wiki:x'), null);
assert.equal(wikiOf('Some note'), null);
assert.equal(wikiOf(undefined), null);

// The parts of a target: file, the id after #^, or a heading.
assert.deepEqual(parseWiki(`#^${ID}`), { file: '', id: ID, sub: '' });
assert.deepEqual(parseWiki(`Trip.forma#^${ID}`), { file: 'Trip.forma', id: ID, sub: '' });
assert.deepEqual(parseWiki('Daily note'), { file: 'Daily note', id: null, sub: '' });
assert.deepEqual(parseWiki('Daily note#Plans'), { file: 'Daily note', id: null, sub: 'Plans' });
assert.deepEqual(parseWiki('  Trip.forma  '), { file: 'Trip.forma', id: null, sub: '' });

// Is a target in the open file? No file name, or its full path. A bare name may be another file of that name
// (in another folder): only Obsidian can say, so it is not taken as this file here.
assert.ok(isLocalTo(parseWiki(`#^${ID}`), 'Plans/Trip.forma'));
assert.ok(isLocalTo(parseWiki(`Plans/Trip.forma#^${ID}`), 'Plans/Trip.forma'));
assert.ok(isLocalTo(parseWiki(`plans/trip.forma#^${ID}`), 'Plans/Trip.forma'));
assert.ok(!isLocalTo(parseWiki(`Trip.forma#^${ID}`), 'Plans/Trip.forma'));
assert.ok(!isLocalTo(parseWiki(`Other.forma#^${ID}`), 'Plans/Trip.forma'));
assert.ok(!isLocalTo(parseWiki('Daily note'), 'Plans/Trip.forma'));

// Copy link: the file's name, the id, and the title as the shown text.
assert.equal(copyLinkText('Plans/Trip.forma', ID, 'Day 1'), `[[Plans/Trip.forma#^${ID}|Day 1]]`);
assert.equal(copyLinkText(null, ID, 'Day 1'), `[[#^${ID}|Day 1]]`);
assert.equal(copyLinkText('Trip.forma', ID, '  a [b]\nc  '), `[[Trip.forma#^${ID}|a b c]]`, 'brackets and line breaks cannot be in the text');
assert.equal(copyLinkText('Trip.forma', ID, ''), `[[Trip.forma#^${ID}|Note]]`);
assert.equal(copyLinkText('Trip.forma', ID, 'x'.repeat(100)), `[[Trip.forma#^${ID}|${'x'.repeat(59)}…]]`);

// Pasted into the same file, the file's path goes: the link then survives a rename of the file.
assert.equal(stripOwnFile(`a [[Plans/Trip.forma#^${ID}|Day 1]] b`, 'Plans/Trip.forma'), `a [[#^${ID}|Day 1]] b`);
assert.equal(stripOwnFile(`[[Other.forma#^${ID}|x]]`, 'Plans/Trip.forma'), `[[Other.forma#^${ID}|x]]`);
assert.equal(stripOwnFile(`[[Plans/Trip.forma#^${ID}|x]] [[Plans/Trip.forma#^${ID}|y]]`, 'Plans/Trip.forma'), `[[#^${ID}|x]] [[#^${ID}|y]]`);
// A link made in a file of the same name in another folder is not turned into a link of this one.
assert.equal(stripOwnFile(`[[Trip.forma#^${ID}|x]]`, 'Plans/Trip.forma'), `[[Trip.forma#^${ID}|x]]`);
assert.equal(stripOwnFile(`[[Other/Trip.forma#^${ID}|x]]`, 'Plans/Trip.forma'), `[[Other/Trip.forma#^${ID}|x]]`);
assert.equal(stripOwnFile('plain text', 'Trip.forma'), 'plain text');

// The Ctrl+K box: [[target]] or [[target|text]] is a link to a note, anything else an address.
assert.equal(boxText(`wiki:#^${ID}`), `[[#^${ID}]]`);
assert.equal(boxText('https://a.b'), 'https://a.b');
assert.deepEqual(fromBox(`[[#^${ID}|Trip plan]]`), { href: `wiki:#^${ID}`, text: 'Trip plan' });
assert.deepEqual(fromBox(` [[Daily note]] `), { href: 'wiki:Daily note', text: null });
assert.deepEqual(fromBox(' https://a.b '), { href: 'https://a.b', text: null });
assert.deepEqual(fromBox('[[a]'), { href: '[[a]', text: null });
assert.equal(singleWiki(`[[#^${ID}|Trip plan]]`), `#^${ID}`);
assert.equal(singleWiki(`see [[#^${ID}|Trip plan]]`), null);

// A title read as words: links show their text, table-row markers go, the file is not touched (A6).
assert.equal(plainTitle(`Book [[#^${ID}|hotel]]`), 'Book hotel');
assert.equal(plainTitle('Plain title'), 'Plain title');
assert.equal(plainTitle('| <!--bg:yellow-->Day | Plan |'), 'Day | Plan');
assert.equal(plainTitle(`| Go to [[#^${ID}|Rome]] | <!--bg:green-->Fly |`), 'Go to Rome | Fly');
assert.equal(plainTitle('<!--bg:yellow-->Day'), 'Day');
assert.equal(plainTitle('[[Trip.forma#^abc]]'), 'abc');
