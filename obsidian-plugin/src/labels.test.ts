// The "new file" command and folder menu read "New Forma space" (a page); "New mind map" is only the second command and
// folder item, from its one label (owner, 2026-12-18, docs/design/page-space.md). Run with `npm test`.

import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { NEW_MIND_MAP_LABEL, NEW_SPACE_LABEL } from './labels';

assert.equal(NEW_SPACE_LABEL, 'New Forma space');
assert.equal(NEW_MIND_MAP_LABEL, 'New mind map');
// No other source file labels something "New mind map" by hand (tests may say it) (run from obsidian-plugin/, like the rest of `npm test`).
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = `${dir}/${f}`;
  return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') && !p.endsWith('.test.ts') && !p.endsWith('/labels.ts') ? [p] : [];
});
for (const f of ['main.ts', ...files('src')]) assert.ok(!readFileSync(f, 'utf8').includes('New mind map'), `${f} still says "New mind map"`);
assert.ok(readFileSync('main.ts', 'utf8').includes('NEW_SPACE_LABEL'), 'main.ts uses the label');
assert.ok(readFileSync('main.ts', 'utf8').includes('NEW_MIND_MAP_LABEL'), 'main.ts offers New mind map from the label');
console.log('ok - new file label reads New Forma space');
