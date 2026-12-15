// A bar after a backslash is part of a cell; other bars split cells (no lookbehind: it breaks iOS before 16.4).
import assert from 'node:assert/strict';
import { rowCells } from './table';

assert.deepEqual(rowCells('| a | b |'), [' a ', ' b ']);
assert.equal(rowCells('| a \\| b | c |').length, 2);
assert.equal(rowCells('| [[#^id|text]] | c |').length, 2);
