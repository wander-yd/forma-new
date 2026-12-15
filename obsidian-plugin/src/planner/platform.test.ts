// The Daywheel screen stays free of Obsidian, so a standalone app can host it (platform.ts, app.ts).
// Fails if any planner file other than the plugin's settings tab imports Obsidian or the Obsidian adapters. Run with `npm test`.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'src/planner';
const PLUGIN_ONLY = new Set(['settings.ts']); // Obsidian's settings tab for the Daywheel
const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !PLUGIN_ONLY.has(f));
assert.ok(files.includes('app.ts'), 'src/planner/app.ts missing (run from obsidian-plugin/)');
for (const f of files) {
  const src = readFileSync(join(dir, f), 'utf8');
  for (const m of src.matchAll(/(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]/g)) {
    const spec = m[1] ?? m[2] ?? m[3];
    assert.ok(spec !== 'obsidian' && !spec.includes('/obsidian/'), `src/planner/${f} imports "${spec}": the Daywheel screen must not use Obsidian (put it in src/obsidian/daywheel.ts)`);
  }
}

console.log('daywheel imports ok');
