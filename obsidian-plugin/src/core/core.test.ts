// Forma Core stays independent (docs/architecture.md: core engine has no Obsidian API; §11 shared by modules).
// Fails if any file in src/core imports Obsidian or anything outside src/core. Run with `npm test`.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'src/core';
const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));
assert.ok(files.length > 0, 'src/core has no files (run from obsidian-plugin/)');
const allowed = (spec: string) => (spec.startsWith('./') && !spec.includes('..')) || spec.startsWith('node:');
for (const f of files) {
  const src = readFileSync(join(dir, f), 'utf8');
  for (const m of src.matchAll(/(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]/g)) {
    const spec = m[1] ?? m[2] ?? m[3];
    assert.ok(allowed(spec), `src/core/${f} imports "${spec}": core must not use Obsidian, the planner or the mind map`);
  }
  if (!f.endsWith('.test.ts')) assert.ok(!/from\s*['"]node:/.test(src), `src/core/${f}: only tests may use node:`);
}

console.log('core imports ok');
