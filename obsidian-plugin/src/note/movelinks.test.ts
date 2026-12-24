// Links in a note's words when the words move to another file (note/movelinks.ts, EM3). Run with `npm test`.
import assert from 'node:assert/strict';
import { type LinkRules, moveLinks } from './movelinks';

const files = ['Life.forma', 'Plans/Life.forma', 'Plans/Trip.md', 'Notes/Trip.md', 'Day.md', 'Plans/pics/cat 1.png', 'pics/dog.png', 'Plans/Note.md', 'Note.md'];
const dir = (p: string): string => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');
/** Obsidian's rule, near enough: the path, else the nearest file of that name (the same folder first). */
const rules: LinkRules = {
  resolve(name, from) {
    const want = [name, `${name}.md`];
    const exact = files.find((f) => want.includes(f));
    if (exact) return exact;
    const hits = files.filter((f) => want.some((w) => f.endsWith(`/${w}`)));
    return hits.find((f) => dir(f) === dir(from)) ?? hits[0] ?? null;
  },
  textFor(path) {
    const name = path.slice(path.lastIndexOf('/') + 1);
    const short = files.filter((f) => f === name || f.endsWith(`/${name}`)).length === 1 ? name : path;
    return short.replace(/\.md$/, '');
  },
};
const MAP = 'Plans/Life.forma', MD = 'Plans/Note.md';

// Into the .md beside the map: only a link to a place of the map changes; one to a line of the same text stays.
assert.equal(
  moveLinks('See [[#^01HZZZZZZZZZZZZZZZZZZZZZZZ|Hotels]], [[Trip]], [[#^abc123|below]] and ![[cat 1.png|300]]\nhere ^abc123', MAP, MD, MAP, rules),
  'See [[Plans/Life.forma#^01HZZZZZZZZZZZZZZZZZZZZZZZ|Hotels]], [[Trip]], [[#^abc123|below]] and ![[cat 1.png|300]]\nhere ^abc123',
);
// Back into the map: links to the map are its own again, whichever way they are written.
assert.equal(moveLinks('[[Plans/Life.forma#^x1y2z3|a]] [[Life.forma#^x1y2z3]] [[Plans/Life.forma]]', MD, MAP, MAP, { ...rules, resolve: (n, f) => (n === 'Life.forma' ? MAP : rules.resolve(n, f)) }), '[[#^x1y2z3|a]] [[#^x1y2z3]] [[Plans/Life.forma]]');
// From another folder: a name that would mean another file from the map is written so that it means the same one.
const far = 'Notes/Note.md', withFar: LinkRules = { ...rules, resolve: (n, f) => (n === 'Trip' ? `${dir(f)}Trip.md` : rules.resolve(n, f)) };
assert.equal(moveLinks('[[Trip|the trip]] [[Trip#Food]] [[Day]] ![[dog.png]]', far, MAP, MAP, withFar), '[[Notes/Trip|the trip]] [[Notes/Trip#Food]] [[Day]] ![[dog.png]]');
// Markdown links and pictures: ./ and ../ are written out, web addresses and places in the file stay.
assert.equal(
  moveLinks('![cat](./pics/cat%201.png) [t](../Notes/Trip.md#Food) [w](https://a.b/c) [h](#Food) ![](<../pics/dog.png>)', MD, 'Life.forma', 'Life.forma', rules),
  '![cat](Plans/pics/cat%201.png) [t](Notes/Trip.md#Food) [w](https://a.b/c) [h](#Food) ![](<pics/dog.png>)',
);
assert.equal(moveLinks('![cat](./pics/cat%201.png)', MD, MAP, MAP, rules), '![cat](./pics/cat%201.png)', 'the same folder: as it was');
// A # in the name of a file stays part of the name.
const hash: LinkRules = { resolve: (n) => (n.endsWith('shot #1.png') ? 'img/shot #1.png' : null), textFor: (p) => p };
assert.equal(moveLinks('![x](../img/shot%20%231.png) ![y](<../img/shot %231.png>)', 'Trips/Map.forma', 'Day.md', 'Trips/Map.forma', hash), '![x](img/shot%20%231.png) ![y](<img/shot %231.png>)');
console.log('movelinks.test.ts: ok');
