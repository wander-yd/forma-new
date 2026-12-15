// A box grows as soon as an Enter or a space is typed (it used to wait for the next letter).
import assert from 'node:assert/strict';
import { noteMeasurer } from './mapview/notebox';
import { typedNoteMeasure } from './typing';
import { trailingSpaceWidth, wrapLines, wrapWithTails } from './wrap';
import { noteText, setNoteText } from './note';
import { RawTopic } from './xmind';

const ctx = { font: '', measureText: (s: string) => ({ width: s.length * 8 }) } as unknown as CanvasRenderingContext2D;
const measureNote = noteMeasurer(ctx);

// A note: Enter at the end adds a line before any letter follows it.
const t: RawTopic = { id: 'n', title: '' };
setNoteText(t, 'hello\n');
const saved = noteText(t); // 'hello' : the trailing Enter is not stored
const before = measureNote('hello world, a longer line');
const after = typedNoteMeasure(measureNote, 'n', 'hello\n')(saved, undefined, 'n');
const beforeEnter = measureNote(saved);
assert.ok(after.h > beforeEnter.h, 'Enter grows the note at once');
assert.equal(after.lines.length, 2);
assert.equal(typedNoteMeasure(measureNote, 'n', 'hello\n')('hello', undefined, 'other').lines.length, 1, 'another note with the same text is measured as saved');

// A note: a trailing space widens it so the caret is inside.
const sp = typedNoteMeasure(measureNote, 'n', 'hello world, a longer line ')('hello world, a longer line', undefined, 'n');
assert.ok(sp.w > before.w, 'a space widens the note at once');

// A topic: the measuring adds the trailing space width.
const w = (s: string): number => s.length * 8;
assert.equal(trailingSpaceWidth('abc ', w), 8);
assert.equal(trailingSpaceWidth('abc\n', w), 0);
assert.equal(trailingSpaceWidth('a b', w), 0);
assert.equal(trailingSpaceWidth('a\nb  ', w), 16);
assert.deepEqual(wrapLines('abc\n', 300, w), ['abc', ''], 'a topic title keeps a trailing line break');
// Spaces at the end of any line count in that line's width, one width per wrapped line.
{
  const t = wrapWithTails('a  \n\nbc ', 300, w);
  assert.deepEqual(t.lines, ['a', '', 'bc']);
  assert.deepEqual(t.widths, [24, 0, 24], 'a space tail on the first line, none on an empty one');
  const long = wrapWithTails('word '.repeat(40), 100, w);
  assert.equal(long.widths.length, long.lines.length, 'a wrapped paragraph has one width per line');
  assert.equal(long.widths[long.widths.length - 1], w(long.lines[long.lines.length - 1]) + 8, 'only the last wrapped line gets the tail');
}
console.log('ok - typed Enter and space show at once');
