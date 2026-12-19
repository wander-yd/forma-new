// The extra space past a page's last item (src/space/pagepad.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { DEFAULT_PAD, NODE_WIDTH, holdPx, pagePad, parsePad, setPagePad } from './pagepad';

assert.equal(DEFAULT_PAD, 'medium');
assert.equal(parsePad('small'), 'small');
assert.equal(parsePad('large'), 'large');
assert.equal(parsePad('huge'), 'medium', 'a wrong value: the default');
assert.equal(parsePad(undefined), 'medium');
// What stays in view at the far end: the view less the empty space.
assert.equal(holdPx('large', 1200), 0, 'Large: a whole view of nothing, as before');
assert.equal(holdPx('medium', 1200), 900, 'Medium: a quarter of the view is empty');
assert.equal(holdPx('small', 1200), 1050, 'Small: an eighth');
assert.equal(holdPx('medium', 400), 400 - NODE_WIDTH, 'a narrow view: at least one Node width of nothing');
assert.equal(holdPx('medium', 200), 0, 'a view narrower than a Node: all of it is empty, never negative');
assert.equal(holdPx('small', 0), 0, 'no view: nothing');
assert.equal(pagePad(), 'medium');
setPagePad('small');
assert.equal(pagePad(), 'small');
setPagePad('medium');
console.log('page pad ok');
