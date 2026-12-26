// Finds every src/**/*.test.ts so a new test file runs without editing a list.
// Fails loudly if a test file would be skipped or the count drops.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = 'src';
// The web version (web/), Forma's own app (app/) and the share server (share-server/) have their own tests beside their files; they run with the rest.
const roots = [root, 'web', 'app', 'share-server'];

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).filter((e) => e.name !== 'node_modules').flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
}

export function testEntry() {
  const FLOOR = JSON.parse(readFileSync(new URL('./test-floor.json', import.meta.url), 'utf8')).files;
  const all = roots.flatMap(walk);
  const odd = all.filter((f) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(f) && !f.endsWith('.test.ts'));
  if (odd.length) throw new Error(`Test files must be named *.test.ts, these would be skipped: ${odd.join(', ')}`);
  const files = all.filter((f) => f.endsWith('.test.ts')).sort();
  if (files.length < FLOOR) {
    throw new Error(`Found ${files.length} test files, expected at least ${FLOOR}. A test file was removed or not picked up (lower test-floor.json only on purpose).`);
  }
  console.log(`Unit tests: ${files.length} files`);
  // (the bundle's folder is src/, so a file of web/ is reached as ../web/...)
  // First of all: every snapshot of a map is compared with the map's text in every test, and a difference fails the run (test-setup.ts).
  return ["import '../test-setup';", ...files.map((f) => `import './${relative(root, f).split('\\').join('/')}';`)].join('\n');
}
