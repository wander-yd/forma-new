// The phone's typing bar for a Node title in the text box (design node-title-editing.md, A3): B and I put ** and * around
// the picked words (again: take them off), 🔗 turns the picked words into a link. Run with `npm test`.

import assert from 'node:assert/strict';
import { holdsPicture, linkOfPicked, linkablePicked, linkedText, pickWholeForLink, toggleMark } from './titlemarks';
import { readInline } from './markdown';

/** [value] with the picked words marked as [ and ]: the edit's result written the same way. */
function run(marked: string, mark: 'bold' | 'italic'): string {
  const from = marked.indexOf('['), to = marked.indexOf(']') - 1;
  const value = marked.replace('[', '').replace(']', '');
  const e = toggleMark(value, from, to, mark);
  const out = value.slice(0, e.from) + e.insert + value.slice(e.to);
  return `${out.slice(0, e.selFrom)}[${out.slice(e.selFrom, e.selTo)}]${out.slice(e.selTo)}`;
}

// B puts ** around the picked words, and keeps them picked.
assert.equal(run('Buy [milk] now', 'bold'), 'Buy **[milk]** now');
assert.equal(run('[Buy milk]', 'italic'), '*[Buy milk]*');
// Again takes them off: the marks just outside the picked words, or the picked words with their marks.
assert.equal(run('Buy **[milk]** now', 'bold'), 'Buy [milk] now');
assert.equal(run('Buy [**milk**] now', 'bold'), 'Buy [milk] now');
assert.equal(run('*[x]*', 'italic'), '[x]');
assert.equal(run('[*x*]', 'italic'), '[x]');
// Bold and italic are told apart: I on bold words adds italic, B on italic words adds bold, and each comes off alone.
assert.equal(run('**[x]**', 'italic'), '***[x]***');
assert.equal(run('*[x]*', 'bold'), '***[x]***');
assert.equal(run('***[x]***', 'italic'), '**[x]**');
assert.equal(run('***[x]***', 'bold'), '*[x]*');
// Spaces at the edges of the picked words stay outside the marks (Markdown reads "** x **" as no bold).
assert.equal(run('a[ milk ]b', 'bold'), 'a **[milk]** b');
// Nothing picked: the marks go in with the caret between them, as Obsidian's Ctrl+B does.
assert.equal(run('ab[]cd', 'bold'), 'ab**[]**cd');
assert.equal(run('ab[ ]cd', 'italic'), 'ab *[]*cd');
// Several lines: each line gets its own marks (a mark does not reach over a line break); again takes them all off.
assert.equal(run('[one\ntwo]', 'bold'), '**[one**\n**two]**');
assert.equal(run('[**one**\n**two**]', 'bold'), '[one\ntwo]');
assert.equal(run('[one\n\n**two**]', 'bold'), '**[one**\n\n**two**]', 'a line already bold stays as it is while the others are made bold');

// Stars that belong to the words around the picked ones are theirs: only the picked words change (review of PR 177).
/** The title after the edit, as drawn: each piece's words and marks. */
const looks = (marked: string, mark: 'bold' | 'italic'): string => readInline(run(marked, mark).replace('[', '').replace(']', ''))
  .map((r) => `${r.text}${r.marks?.length ? `<${r.marks.join('+')}>` : ''}`).join('|');
assert.equal(looks('**a**[b]**c**', 'bold'), 'abc<bold>', 'B on plain words between bold ones makes them bold too (and nothing else changes)');
assert.equal(looks('**a**[**b**]**c**', 'bold'), 'a<bold>|b|c<bold>', 'B on bold words between bold ones takes only theirs off');
assert.equal(looks('*a*[b]*c*', 'italic'), 'abc<italic>', 'the same for I');
assert.equal(looks('x **a**[b]**c** y', 'italic'), 'x |a<bold>|b<italic>|c<bold>| y', 'I between bold words makes only the picked ones slanted');
// Picked words that are partly marked: B makes them all bold; again takes it off all of them.
assert.equal(looks('[**a** and **b**]', 'bold'), 'a and b<bold>', 'B on partly bold words makes them all bold (not the other way round)');
assert.equal(looks('[*a* x *b*]', 'italic'), 'a x b<italic>');
assert.equal(looks('[**a and b**]', 'bold'), 'a and b', 'B again takes it off');

// 🔗: the link box shows the picked words without their signs, and an address when they are one link already.
assert.deepEqual(linkOfPicked('Buy **milk**'), { text: 'Buy milk', href: '' });
assert.deepEqual(linkOfPicked('[docs](https://example.com/a)'), { text: 'docs', href: 'https://example.com/a' });
assert.deepEqual(linkOfPicked('[[#^b|B node]]'), { text: 'B node', href: linkOfPicked('[[#^b|B node]]').href });
assert.ok(linkOfPicked('[[#^b|B node]]').href !== '', 'a link to a note is a link too');
assert.deepEqual(linkOfPicked(''), { text: '', href: '' });

// What goes in: the picked words as the link's words, keeping their own marks when the words were not changed.
assert.equal(linkedText('Buy **milk**', 'Buy milk', 'https://x.org'), '[Buy **milk**](https://x.org)');
assert.equal(linkedText('Buy **milk**', 'Get eggs', 'https://x.org'), '[Get eggs](https://x.org)', 'other words take the place of the picked ones');
assert.equal(linkedText('', '', 'https://x.org'), '[https://x.org](https://x.org)', 'nothing picked and no words: the address is the words');
assert.equal(linkedText('[docs](https://a.org)', 'docs', ''), 'docs', 'no address takes the link off and keeps the words');
assert.equal(linkedText('a ] b', 'a ] b', 'https://x.org'), '[a \\] b](https://x.org)', 'a bracket in the words is escaped');
assert.equal(linkedText('Buy **milk**', '', 'https://x.org'), '[Buy **milk**](https://x.org)', 'the words emptied in the box: the picked words stay (as the note editor does)');
// Add link…: a title of one line of words is picked whole; two lines, nothing, or a picture in it: the link goes at the end.
assert.equal(pickWholeForLink('Plan **this**'), true);
assert.equal(pickWholeForLink('one\ntwo'), false);
assert.equal(pickWholeForLink('  '), false);
assert.equal(pickWholeForLink('![[p.png|20x20]] Plan'), false);
assert.equal(pickWholeForLink('See ![](https://a/p.png)'), false, 'a Markdown picture too');
assert.equal(holdsPicture('a ![x](p.png) b'), true);
assert.equal(holdsPicture('Wow! [docs](u)'), false, 'an ! before a space is no picture');
// 🔗 on picked words that cut through signs (half of **milk**): they cannot be made a link as they are; whole words can.
const pick = (marked: string) => { const v = marked.replace('[', '').replace(']', ''); return linkablePicked(v, marked.indexOf('['), marked.indexOf(']') - 1); };
assert.equal(pick('Buy [**mil]k** now'), false, 'half of a bold word: no');
assert.equal(pick('Buy [**milk**] now'), true);
assert.equal(pick('Buy **[milk]** now'), true, 'the words inside the signs: yes');
assert.equal(pick('[See [docs](u)] x'), true);
assert.equal(pick('See [[do]cs](u)'), false, 'part of a link: no');
assert.equal(pick('[a\nb]'), false, 'over a line break: no');
assert.equal(pick('a [] b'), true, 'nothing picked: the link goes in at the caret');
const wiki = linkOfPicked('[[#^b|B node]]').href;
assert.equal(linkedText('Go **there**', 'Go there', wiki), '[[#^b|Go there]]', 'a link to a note is written as [[…|words]], without marks');

console.log('titlemarks tests passed');
