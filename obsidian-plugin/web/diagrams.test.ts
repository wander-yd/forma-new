// The drawer of the web version and the friend's page (web/diagrams.ts) is the package the plugin is tested with.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { DRAWER_FILE, DRAWER_STAMP, scriptDiagrams } from './diagrams';

const version = (JSON.parse(readFileSync('node_modules/pele/package.json', 'utf8')) as { version: string }).version;
assert.equal(DRAWER_STAMP, `pele-${version}`, 'sizes kept on a device are per version of the drawer');
assert.ok(existsSync(DRAWER_FILE));
// The pages are built with that very file.
for (const build of ['web/build.mjs', 'web/share/build.mjs']) assert.ok(readFileSync(build, 'utf8').includes(`['${DRAWER_FILE}', 'diagrams.js']`), build);

// A drawer that did not come (a phone without signal) is asked for again, until it does.
void (async () => {
  let asked = 0;
  const win = { pele: undefined as unknown, setTimeout: (f: () => void) => { queueMicrotask(f); return 0; } };
  const doc = {
    defaultView: win,
    createElement: () => ({ src: '', onload: () => {}, onerror: () => {}, remove: () => {} }),
    head: { appendChild: (s: { onload(): void; onerror(): void }) => queueMicrotask(() => { if (++asked < 3) s.onerror(); else { win.pele = { render: () => ({ svg: '<svg/>' }) }; s.onload(); } }) },
  };
  const engine = await scriptDiagrams('diagrams.js', doc as unknown as Document)();
  assert.deepEqual([asked, engine !== 'old' && engine.stamp], [3, DRAWER_STAMP]);
})();
