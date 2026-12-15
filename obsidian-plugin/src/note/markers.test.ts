// Indent width of a note line: Word and OneNote copy indents as no-break spaces (U+00A0), which count as one column.
import assert from 'node:assert/strict';
import { indentOf } from './markers';

assert.equal(indentOf('  x'), 2);
assert.equal(indentOf('\tx'), 4);
assert.equal(indentOf('　x'), 2);
assert.equal(indentOf('  x'), 2, 'two no-break spaces are an indent of 2');
assert.equal(indentOf('  \tx'), 6);
assert.equal(indentOf('x '), 0);
