import assert from 'node:assert/strict';
import { reworded } from './reworded';

// The same card with other words, or another card: also in Chinese, with a number or a Latin word right in front of it.
for (const [was, now, same] of [
  ['Papers', 'Papers to read', true], ['Buy milk', 'Buy bread', false], ['- [ ] Milk', '- [x] milk', true], ['', 'Milk', false], ['Lab', 'Book', false],
  ['写论文初稿', '写论文终稿', true], ['3月写论文初稿', '3月写论文终稿', true], ['P1买牛奶', 'P1买酸奶', true], ['买牛奶P1', '写论文P2', false],
] as const) assert.equal(reworded(was, now), same, `${was} / ${now}`);

console.log('reworded ok');
