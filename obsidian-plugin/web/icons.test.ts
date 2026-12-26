// The web version has every icon the map asks for (web/icons.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { ICON_PATHS } from './icons-data';

const sources = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = `${dir}/${f}`;
  if (statSync(p).isDirectory()) return sources(p);
  return f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.endsWith('.samples.ts') ? [p] : [];
});

// Every icon written as `icon: 'name'`, `setIcon(el, 'name')`, `button('name', ...)` or a menu item's icon (`item('Cut', 'scissors', ...)`) in the sources. An icon the
// page does not have draws nothing, so a menu line would show no picture: add it to web/icons-data.ts (Lucide, ISC licence).
const asked = new Map<string, string>();
for (const f of sources('src')) {
  const text = readFileSync(f, 'utf8');
  for (const m of text.matchAll(/\bicon\s*[:=]\s*(?:[^'"\n;]*\?\s*)?'([a-z][a-z0-9-]*)'(?:\s*:\s*'([a-z][a-z0-9-]*)')?|\b(?:setIcon|icon)\(\s*[A-Za-z_.]+\s*,\s*'([a-z][a-z0-9-]*)'|\bitem\(\s*(?:'[^']*'|`[^`]*`|[^,'`]*\?\s*'[^']*'\s*:\s*'[^']*')\s*,\s*'([a-z][a-z0-9-]*)'/g)) {
    for (const name of [m[1], m[2], m[3], m[4]]) if (name) asked.set(name, f);
  }
}
assert.ok(asked.size > 40, `the icon names were found (${asked.size})`);
// the planner icons (the Daywheel is not in the web version) and names that are not icons
const NOT_HERE = new Set(['clock', 'moon', 'sun', 'delete', 'rows', 'lucide', 'none']);
const missing = [...asked].filter(([n]) => !(n in ICON_PATHS) && !NOT_HERE.has(n)).map(([n, f]) => `${n} (${f})`);
assert.deepEqual(missing, [], `icons the sources use that web/icons-data.ts does not have: ${missing.join(', ')}`);
for (const [name, inner] of Object.entries(ICON_PATHS)) assert.ok(/^<(path|circle|rect|line|polyline|polygon|ellipse)\b/.test(inner), `${name} is SVG shapes`);

console.log('web icons ok');
