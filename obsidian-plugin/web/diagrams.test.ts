// The drawer of the web version and the friend's page (web/diagrams.ts) is the package the plugin is tested with.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { DRAWER_FILE, DRAWER_STAMP } from './diagrams';

const version = (JSON.parse(readFileSync('node_modules/pele/package.json', 'utf8')) as { version: string }).version;
assert.equal(DRAWER_STAMP, `pele-${version}`, 'sizes kept on a device are per version of the drawer');
assert.ok(existsSync(DRAWER_FILE));
// The pages are built with that very file.
for (const build of ['web/build.mjs', 'web/share/build.mjs']) assert.ok(readFileSync(build, 'utf8').includes(`['${DRAWER_FILE}', 'diagrams.js']`), build);
