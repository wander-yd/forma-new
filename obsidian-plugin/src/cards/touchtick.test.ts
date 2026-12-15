// A subtask's tick box has a 44 px touch area on a touch screen (rule 13), though its dot stays small. Run with `npm test`.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync('styles.css', 'utf8');
// The rule inside `@media (pointer: coarse) {`: indented, right after that line.
const at = css.indexOf('@media (pointer: coarse) {\n  .fk-line button.fk-tick');
assert.ok(at >= 0, 'a coarse-pointer rule for the tick');
const rule = /\.fk-line button\.fk-tick \{([^}]*)\}/.exec(css.slice(at))?.[1] ?? '';

assert.match(rule, /width: 44px/, 'the tick is 44 px wide for a finger');
assert.match(rule, /height: 44px/, 'and 44 px high');
// The extra size comes out of the margins, so the line is as high as with the 18 px box (-2 -2 and 18 high).
const margin = /margin: (-?\d+)px (-?\d+)px (-?\d+)px (-?\d+)px/.exec(rule)?.slice(1).map(Number) ?? [];
assert.equal(44 + margin[0] + margin[2], 18 - 2 - 2, 'the line does not grow');
assert.equal(44 + margin[1] + margin[3], 18 + 0 - 4, 'nor does the dot move sideways');
console.log('ok - the subtask tick has a 44 px touch area on a touch screen');
