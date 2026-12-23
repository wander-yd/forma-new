// Guards the CI setup: the Playwright browser is cached and only downloaded on a cache miss, and check.yml keeps its shape:
// parallel jobs behind two gate jobs named `check` and `webkit` (the names the repository's ruleset requires), which fail when any job
// they wait for failed or was cancelled. Run: node smoke/ci-cache-check.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (f) => readFileSync(new URL(`../../.github/${f}`, import.meta.url), 'utf8');
let bad = 0;
const rules = (file, text, list) => {
  for (const [re, what] of list) if (!re.test(text)) { console.error(`${file}: missing - ${what}`); bad++; }
};
const lacks = (file, text, re, what) => { if (re.test(text)) { console.error(`${file}: must not - ${what}`); bad++; } };

// release.yml still sets the browser up itself
rules('release.yml', read('workflows/release.yml'), [
  [/actions\/cache@v4/, 'uses actions/cache@v4'],
  [/path:\s*~\/\.cache\/ms-playwright/, 'caches ~/.cache/ms-playwright'],
  [/key:.*playwright.*\$\{\{\s*steps\.pw\.outputs\.version\s*\}\}/, 'keys on the Playwright version'],
  [/cache-hit != 'true'\n\s*run: npx playwright install --with-deps chromium/, 'full install only on a cache miss'],
  [/cache-hit == 'true'\n\s*run: npx playwright install-deps chromium/, 'only system libs on a cache hit'],
]);

// release.yml tests again only when the check on the parent commit cannot stand in (ci-speed-2.md C2): the rule is smoke/release-reuse.mjs
rules('release.yml', read('workflows/release.yml'), [
  [/fetch-depth: 2/, 'fetches the parent commit'],
  [/id: reuse[\s\S]*node smoke\/release-reuse\.mjs/, 'asks smoke/release-reuse.mjs whether the parent\'s green check can stand in'],
  [/- if: steps\.reuse\.outputs\.full == 'true'\n\s*run: npx tsc --noEmit && npm test/, 'type check and unit tests run unless the check is reused'],
  [/- if: steps\.reuse\.outputs\.full == 'true'\n\s*run: npm run smoke\n/, 'smoke runs unless the check is reused'],
  [/- if: steps\.seen\.outputs\.done == 'false'\n\s*run: npm run build\n/, 'the build always runs for a release that is not out yet'],
]);
execFileSync(process.execPath, [fileURLToPath(new URL('./release-reuse.mjs', import.meta.url)), '--self-test'], { stdio: 'inherit' });

// check.yml's jobs set the browser up with one shared action
const action = read('actions/playwright/action.yml');
rules('actions/playwright/action.yml', action, [
  [/actions\/cache@v4/, 'uses actions/cache@v4'],
  [/path:\s*~\/\.cache\/ms-playwright/, 'caches ~/.cache/ms-playwright'],
  [/key:.*playwright.*\$\{\{\s*steps\.pw\.outputs\.version\s*\}\}/, 'keys on the Playwright version'],
  [/key:.*webkit.*\$\{\{ runner\.os \}\}/, 'keeps WebKit\'s cache apart from Chromium\'s'],
  [/for try in 1 2 3[\s\S]*timeout \d+ npx playwright install-deps \$\{\{ inputs\.browser \}\}/, 'system libraries with a time limit and retries'],
  [/grep -l 'packages\\\.microsoft\\\.com'[^\n]*xargs -r sudo rm -f/, 'takes the packages.microsoft.com apt source file off first (its 403 failed `apt-get update` and a whole job)'],
  // apt only when the browser cannot start without it: the runner image already has Chromium's libraries, and a slow mirror took 6 minutes of a job for extra fonts
  [/name: Browser \(cache miss\)[\s\S]*name: System libraries/, 'downloads the browser before the system libraries (the start test needs it)'],
  [/if timeout \d+ node -e "[^\n]*\$\{\{ inputs\.browser \}\}[^\n]*\.launch\(\)[^\n]*screenshot\(\)[^\n]*"; then\n[^\n]*\n\s*exit 0\n\s*fi[\s\S]*for try in 1 2 3/, 'skips apt when the browser already starts and draws a page'],
  [/pkill -x apt-get/, 'stops the apt-get a timed-out try leaves behind (it holds the dpkg lock)'],
  [/cache-hit != 'true'\n[^\n]*\n[^\n]*\n\s*working-directory: obsidian-plugin\n\s*run: timeout \d+ npx playwright install \$\{\{ inputs\.browser \}\}/, 'browser downloaded only on a cache miss, with a time limit'],
]);

const check = read('workflows/check.yml');
const playwrightVersion = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8')).packages['node_modules/playwright']?.version;
if (!playwrightVersion) { console.error('package-lock.json has no node_modules/playwright entry: the WebKit image tag cannot be checked'); process.exit(1); }
// split into the jobs: `  name:` at two spaces under `jobs:`
const jobsText = check.split(/^jobs:\n/m)[1] ?? '';
const jobs = {};
for (const m of jobsText.matchAll(/^  ([a-z][\w-]*):\n((?:(?:    .*)?\n)+)/gm)) jobs[m[1]] = m[2];
const need = (name) => { if (!jobs[name]) { console.error(`check.yml: missing job ${name}`); bad++; return ''; } return jobs[name]; };

// the gate `check` (the ruleset requires that name): it waits for every other Chromium job and fails on a failure or a cancel (a skipped job must stay allowed)
{
  const t = need('check');
  for (const w of ['static', 'smoke', 'timed']) if (!new RegExp(`needs:.*\\b${w}\\b`).test(t)) { console.error(`check.yml: gate check does not wait for ${w}`); bad++; }
  rules('check.yml (check)', t, [
    [/if: always\(\)/, 'runs even when a job before it failed (a gate that is skipped counts as passed)'],
    [/contains\(needs\.\*\.result, 'failure'\)/, 'fails when a job failed'],
    [/contains\(needs\.\*\.result, 'cancelled'\)/, 'fails when a job was cancelled'],
  ]);
  lacks('check.yml (check)', t, /result != 'success'|result == 'skipped'/, 'treat a skipped job as a failure (later steps skip jobs on purpose)');
}
// `webkit` (the other required name) is the work itself: it must wait for nothing and always run, since a skipped required job counts as passed
lacks('check.yml (webkit)', need('webkit'), /^    (needs|if):/m, 'wait for another job or be skippable (a skipped required job counts as passed)');
// every other job is waited for by the gate (a job nobody waits for could fail and still let a merge through)
{
  const waited = new Set([...(jobs.check ?? '').matchAll(/needs:\s*\[([^\]]*)\]/g)].flatMap((m) => m[1].split(',').map((x) => x.trim())));
  for (const name of Object.keys(jobs)) if (name !== 'check' && name !== 'webkit' && !waited.has(name)) { console.error(`check.yml: the gate does not wait for job ${name}`); bad++; }
}
// the work jobs: the browser through the shared action, a time limit short enough to notice a hang
for (const name of ['static', 'smoke', 'timed', 'webkit']) {
  const t = need(name);
  const limit = t.match(/timeout-minutes:\s*(\d+)/);
  if (!limit || +limit[1] > 10) { console.error(`check.yml: job ${name} needs timeout-minutes of 10 or less`); bad++; }
  // the steps' own limits must fit in the job's (else the job's runs out first and the failure names no step)
  const limits = [...t.matchAll(/timeout-minutes:\s*(\d+)/g)].map((m) => +m[1]);
  if (limits.slice(1).reduce((a, b) => a + b, 0) > limits[0]) { console.error(`check.yml: the steps of job ${name} may take ${limits.slice(1).join(' + ')} minutes, more than the job's ${limits[0]}`); bad++; }
  if (name === 'smoke' || name === 'timed') rules(`check.yml (${name})`, t, [[/uses: \.\/\.github\/actions\/playwright\n\s*with:\n\s*browser: chromium/, 'sets Chromium up with the shared action (Playwright\'s image costs 21 s to start, the action 13 s: ci-speed-2 B1)']]);
  // the WebKit job runs in Playwright's image (WebKit's ~250 system libraries took 25 to 180 s to install with apt): its tag must be the Playwright version we install
  if (name === 'webkit') {
    const image = t.match(/image:\s*mcr\.microsoft\.com\/playwright:v([\d.]+)-noble\b/);
    if (!image) { console.error(`check.yml: job ${name} must run in the mcr.microsoft.com/playwright:v<version>-noble image`); bad++; }
    else if (image[1] !== playwrightVersion) { console.error(`check.yml: job ${name} runs in the Playwright ${image[1]} image but the lock file has Playwright ${playwrightVersion}: the browser in the image would not match`); bad++; }
    rules(`check.yml (${name})`, t, [[/options:.*--ipc=host/, 'shares the host\'s memory (WebKit needs more than the default 64 MB of /dev/shm)']]);
    lacks(`check.yml (${name})`, t, /actions\/playwright/, 'install the browser itself (it is in the image)');
  }
}
rules('check.yml', check, [
  [/node smoke\/ci-slices\.mjs webkit\n/, 'runs the whole WebKit smoke run (which adds up its own parts)'],
  [/node smoke\/ci-slices\.mjs \$\{\{ matrix\.machine \}\}\/\d+/, 'runs each machine\'s slices'],
  [/total: \$\{\{ steps\.plan\.outputs\.total \}\}/, 'passes the part count on to the gate'],
  [/SMOKE_PERF: only/, 'runs the timed parts in a job of their own'],
  [/node smoke\/plan\.mjs --check/, 'proves the slices cover every part (smoke/plan.mjs --check)'],
  [/path: .*ran-chromium-\*\.json/, 'each machine hands on how many parts its slices ran'],
  [/SMOKE_RAN_FILE: .*ran-chromium-timed\.json/, 'the timed job writes how many parts it ran'],
  [/pattern: ran-chromium-\*/, 'the gate check adds up the Chromium slices and the timed parts'],
  [/\[ "\$got" = "\$\{\{ needs\.static\.outputs\.total \}\}" \]/, 'check fails when the parts run differ from the plan\'s count'],
  [/fail-fast: false/, 'lets every slice finish (one failure does not hide the others)'],
]);
lacks('check.yml', jobs.smoke ?? '', /SMOKE_PERF: only/, 'run the timed parts beside the slices (a busy CPU made a redraw look slow)');
// the checks that live in the script the jobs call
rules('smoke/ci-slices.mjs', readFileSync(new URL('./ci-slices.mjs', import.meta.url), 'utf8'), [
  [/SMOKE_EXPECT_TOTAL: String\(total\)/, 'tells every slice how many parts were counted'],
  [/got !== want\)[^\n]*good = false/, 'the WebKit run fails when the parts run differ from the count'],
  [/process\.exit\(good \? 0 : 1\)/, 'fails the job when a test or the count failed'],
]);
if (bad) process.exit(1);
console.log('ci config ok');
