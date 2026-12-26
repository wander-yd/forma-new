import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quoteLines } from './quote';

/** A run of words of the page, as a copy of a selection inside one element is. */
const text = (value: string): Node => ({ nodeType: 3, nodeValue: value }) as Node;

void test('lines selected inside one <pre> stay lines; the same words of a paragraph are one', () => {
  assert.deepEqual(quoteLines(text('line one\nline two'), true), ['line one', 'line two']);
  assert.deepEqual(quoteLines(text('line one\nline two')), ['line one line two']);
});
