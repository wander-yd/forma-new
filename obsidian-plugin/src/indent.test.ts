// Tab / Shift+Tab in a note or topic editor indent and outdent lines (they used to leave the box).
import assert from 'node:assert/strict';
import { indentLines } from './indent';

// A caret in a line: the whole line moves, the caret stays in the same word.
let r = indentLines('- eggs\n- milk', 9, 9, false);
assert.deepEqual(r, { value: '- eggs\n    - milk', start: 13, end: 13 });
r = indentLines(r.value, r.start, r.end, true);
assert.deepEqual(r, { value: '- eggs\n- milk', start: 9, end: 9 });

// A caret at the start of a line.
r = indentLines('a\nb', 2, 2, false);
assert.deepEqual(r, { value: 'a\n    b', start: 6, end: 6 });

// A selection over several lines indents each of them.
r = indentLines('a\nb\nc', 0, 3, false);
assert.equal(r.value, '    a\n    b\nc');
assert.deepEqual([r.start, r.end], [4, 11]);

// A selection ending right after a line break leaves the next line alone.
r = indentLines('a\nb', 0, 2, false);
assert.equal(r.value, '    a\nb');

// Outdent: up to four spaces, one tab, or nothing; the caret never goes before the line.
assert.equal(indentLines('  x', 3, 3, true).value, 'x');
assert.equal(indentLines('  x', 1, 1, true).start, 0);
assert.equal(indentLines('\tx', 2, 2, true).value, 'x');
assert.equal(indentLines('        x', 9, 9, true).value, '    x');
assert.deepEqual(indentLines('x', 1, 1, true), { value: 'x', start: 1, end: 1 });
// A blank first line: the caret's own line is the one that moves.
assert.deepEqual(indentLines('\nfoo', 0, 0, false), { value: '    \nfoo', start: 4, end: 4 });
assert.equal(indentLines('\nfoo', 1, 1, false).value, '\n    foo');
console.log('ok - indent and outdent lines');
