// Guards the CI speed-up: both workflows must cache Playwright's browser and only
// download it on a cache miss. Run: node smoke/ci-cache-check.mjs
import { readFileSync } from 'node:fs';

let bad = 0;
for (const f of ['check.yml', 'release.yml']) {
  const t = readFileSync(new URL(`../../.github/workflows/${f}`, import.meta.url), 'utf8');
  const rules = [
    [/actions\/cache@v4/, 'uses actions/cache@v4'],
    [/path:\s*~\/\.cache\/ms-playwright/, 'caches ~/.cache/ms-playwright'],
    [/key:.*playwright.*\$\{\{\s*steps\.pw\.outputs\.version\s*\}\}/, 'keys on the Playwright version'],
    [/cache-hit != 'true'\n\s*run: npx playwright install --with-deps chromium/, 'full install only on a cache miss'],
    [/cache-hit == 'true'\n\s*run: npx playwright install-deps chromium/, 'only system libs on a cache hit'],
  ];
  for (const [re, what] of rules) if (!re.test(t)) { console.error(`${f}: missing - ${what}`); bad++; }
}
// the WebKit job in check.yml caches its own browser the same way
{
  const t = readFileSync(new URL('../../.github/workflows/check.yml', import.meta.url), 'utf8');
  const rules = [
    [/key:\s*playwright-webkit-.*\$\{\{\s*steps\.pw\.outputs\.version\s*\}\}/, 'keys the WebKit cache on the Playwright version'],
    [/cache-hit != 'true'\n\s*run: npx playwright install --with-deps webkit/, 'full WebKit install only on a cache miss'],
    [/cache-hit == 'true'\n\s*run: npx playwright install-deps webkit/, 'only WebKit system libs on a cache hit'],
    [/SMOKE_BROWSER: webkit/, 'runs the smoke tests with SMOKE_BROWSER=webkit'],
  ];
  for (const [re, what] of rules) if (!re.test(t)) { console.error(`check.yml: missing - ${what}`); bad++; }
}
if (bad) process.exit(1);
console.log('ci cache config ok');
