// viewsOf keeps only leaves whose view is really loaded: Obsidian leaves a placeholder (DeferredView) in a leaf until
// the tab is shown, and a cast would hand callers an object without their methods.
import assert from 'node:assert/strict';
import { viewsOf } from './leaves';

class Real { redraw(): string { return 'ok'; } }
const real = new Real();
const placeholder = { type: 'deferred' };
const out = viewsOf([{ view: real }, { view: placeholder }, { view: new Real() }], Real);
assert.equal(out.length, 2);
assert.equal(out[0], real);
assert.equal(out[0].redraw(), 'ok');
assert.deepEqual(viewsOf([], Real), []);
