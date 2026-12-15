// Safari before 16.4 (iPhone and iPad with an old iOS) cannot even parse a regex with a lookbehind: the whole plugin
// fails to load. No source file may use (?<= or (?<! in a regular expression.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
}
for (const f of [...walk('src'), 'main.ts']) {
  if (!f.endsWith('.ts') || f.endsWith('.test.ts')) continue;
  const lines = readFileSync(f, 'utf8').split('\n');
  lines.forEach((l, i) => assert.ok(!/\(\?<[=!]/.test(l), `${f}:${i + 1} uses a regex lookbehind (breaks iOS before 16.4): ${l.trim()}`));
}
