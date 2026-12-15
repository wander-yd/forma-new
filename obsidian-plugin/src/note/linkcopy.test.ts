// The link "Copy link" puts on the clipboard for a note box or a node (src/note/linkcopy.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from '../xmind';
import { linkTitle, linkTextFor } from './linkcopy';
import { NOTE_FLAG, setNoteText } from './model';

const note = (text: string): RawTopic => { const t: RawTopic = { id: 'n1', title: '' }; setNoteText(t, text); return t; };

// A note: its first line with something in it, without Markdown symbols.
assert.equal(linkTitle(note('Trip plan\nDay 1: arrive')), 'Trip plan');
assert.equal(linkTitle(note('# Trip **plan**\nmore')), 'Trip plan');
assert.equal(linkTitle(note('\n\n- first item\n- second')), 'first item');
assert.equal(linkTitle(note('| a | b |\n| - | - |\n| 1 | 2 |')), 'a');
assert.equal(linkTitle(note('![[pic.png]]\nholiday photo')), 'holiday photo', 'a picture line has no words: the next line with words');
assert.equal(linkTitle(note('![[pic.png]]')), 'Note');
// A node: its title.
assert.equal(linkTitle({ id: 'a', title: 'Budget' }), 'Budget');
assert.equal(linkTitle({ id: 'a', title: '' }), 'Note');
assert.equal(linkTitle({ id: 'a' }), 'Note');
assert.equal(linkTitle({ id: 'a', title: 'x'.repeat(100) }), `${'x'.repeat(59)}…`);
// The whole text.
assert.equal(linkTextFor('Trip.forma', { id: 'abc', title: 'Budget' }), '[[Trip.forma#^abc|Budget]]');
assert.equal(linkTextFor(null, { id: 'abc', title: 'Budget' }), '[[#^abc|Budget]]');
void NOTE_FLAG;
