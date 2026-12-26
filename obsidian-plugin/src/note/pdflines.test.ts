import assert from 'node:assert/strict';
import { atPage, cardEmbed } from '../attach/pdfline';
import { noteTree } from './html';
import { pdfLines, withPdfLine } from './pdflines';
import { titleTree } from './titlehtml';
import type { HNode } from './htree';
import type { Pictures } from '../attach/shown';
import type { Embed } from './syntax/embed';

const page = (e: Embed): Embed => ({ ...e, width: 300, height: 424 });
const files = (lines: ReturnType<typeof pdfLines>): string[] => lines.map((l) => `${l.embed.target}@${l.row}`);

// A note: only a PDF on a line of its own is one; code and words among are not; other files are not.
const note = 'Title\n![[a.pdf]]\n- item\n\t![[b.pdf|300x424]] ^k3x9ab\n![[c.png]]\nsee ![[a.pdf]] there\n```\n![[a.pdf]]\n```\n![[a.pdf#page=4]]';
assert.deepEqual(files(pdfLines(note, 'note')), ['a.pdf@1', 'b.pdf@3', 'a.pdf#page=4@9']);
// A title: one among the words counts too, as it is drawn on a row of its own.
assert.deepEqual(files(pdfLines('see ![[a.pdf]] there\n![[b.pdf]]', 'title')), ['a.pdf@0', 'b.pdf@1']);

// The second a.pdf of the note is written again; the line's id, its indent and the rest of the text stay.
assert.equal(withPdfLine(note, 'note', 'a.pdf', 1, page), note.replace('![[a.pdf#page=4]]', '![[a.pdf#page=4|300x424]]'));
assert.equal(withPdfLine(note, 'note', 'b.pdf', 0, cardEmbed), note.replace('![[b.pdf|300x424]] ^k3x9ab', '![[b.pdf]] ^k3x9ab'));
assert.equal(withPdfLine(note, 'note', 'b.pdf', 0, (e) => ({ ...e, target: atPage(e.target, 7) })), note.replace('![[b.pdf|300x424]]', '![[b.pdf#page=7|300x424]]'));
assert.equal(withPdfLine('words ![[a.pdf]] after', 'title', 'a.pdf', 0, page), 'words ![[a.pdf|300x424]] after');
assert.equal(withPdfLine(note, 'note', 'a.pdf', 2, page), null, 'there is no third one');
assert.equal(withPdfLine(note, 'note', 'a.pdf', 0, (e) => e), null, 'nothing changes, nothing is written');

// Right under a table a bar would make the line a row of it: it is written escaped, and reads back.
const under = '| a | b |\n|---|---|\n| 1 | 2 |\n![[a.pdf]]';
const written = withPdfLine(under, 'note', 'a.pdf', 0, page)!;
assert.equal(written.split('\n')[3], '![[a.pdf\\|300x424]]');
assert.equal(pdfLines(written, 'note')[0].embed.width, 300);
assert.equal(withPdfLine(written, 'note', 'a.pdf', 0, cardEmbed), under);

// Drawn: a line with a page's size is a page only where pages are asked for; a card's line stays a card.
const pics: Pictures = { url: () => 'app://x', natural: () => null, info: () => ({ size: 5 }) };
const classes = (n: HNode): string[] => (typeof n === 'string' ? [] : [n.attrs?.class ?? '', ...n.kids.flatMap(classes)]);
const has = (n: HNode, cls: string): boolean => classes(n).some((c) => c.split(' ').includes(cls));
assert.ok(has(noteTree('![[a.pdf|300x424]]', pics, true), 'fn-pdf'));
assert.ok(!has(noteTree('![[a.pdf|300x424]]', pics), 'fn-pdf'), 'a board, a hover window, no PDF.js: the card');
assert.ok(!has(noteTree('![[a.pdf]]', pics, true), 'fn-pdf'), 'no size: the card');
assert.ok(!has(noteTree('![[a.mp3|300x424]]', pics, true), 'fn-pdf'), 'only a PDF has pages');
assert.ok(has(titleTree('![[a.pdf|300x424]]', undefined, 200, pics, true), 'fn-pdf'));
assert.ok(JSON.stringify(titleTree('![[a.pdf|300x424]]', undefined, 150, pics, true)).includes('width:150px;aspect-ratio:150/212'), 'no wider than the title');

console.log('PDF lines in texts: ok');
