// The "new file" command and folder menu read "New Forma space" (not "New mind map"). Run with `npm test`.

import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { NEW_SPACE_LABEL } from './labels';

assert.equal(NEW_SPACE_LABEL, 'New Forma space');
// No source file still labels something "New mind map" (run from obsidian-plugin/, like the rest of `npm test`).
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = `${dir}/${f}`;
  return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') && !p.endsWith('labels.test.ts') ? [p] : [];
});
for (const f of ['main.ts', ...files('src')]) assert.ok(!readFileSync(f, 'utf8').includes('New mind map'), `${f} still says "New mind map"`);
assert.ok(readFileSync('main.ts', 'utf8').includes('NEW_SPACE_LABEL'), 'main.ts uses the label');
console.log('ok - new file label reads New Forma space');
