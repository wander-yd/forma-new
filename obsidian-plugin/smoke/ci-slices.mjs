// What one CI machine runs (.github/workflows/check.yml): several smoke tests side by side, so a run needs few machines and several pushes fit
// in GitHub's limit of 20 jobs at once (ci-speed-2.md 12). The tests mostly wait, so two or three on one machine take about as long as one.
//   node smoke/ci-slices.mjs <machine>/<machines>   this machine's share of the Chromium map slices (the timed parts are not in them)
//   node smoke/ci-slices.mjs webkit                 the whole WebKit run: the Daywheel test and the map's phone parts, and that each part ran once
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { count, sliceCount, slicesOf } from './plan.mjs';

const dir = fileURLToPath(new URL('.', import.meta.url));
const ranDir = process.env.SMOKE_RAN_DIR || join(tmpdir(), 'ran'); // how many parts each slice ran: the gate (and the WebKit run) adds them up
mkdirSync(ranDir, { recursive: true });
const start = Date.now();
// Each line is printed as it comes, marked with whose it is: a test that hangs is killed with the job, and its log must already say how far it got.
const run = ([name, file, env]) => new Promise((done) => {
  const p = spawn(process.execPath, [dir + file], { env: { ...process.env, ...env } });
  for (const stream of [p.stdout, p.stderr]) createInterface({ input: stream }).on('line', (line) => console.log(`[${name}] ${line}`));
  p.on('close', (code) => {
    console.log(`===== ${name}: ${code === 0 ? 'ok' : 'FAILED'} after ${((Date.now() - start) / 1000).toFixed(0)} s =====`);
    done(code === 0);
  });
});

const webkit = process.argv[2] === 'webkit';
let jobs, files;
const slice = (i, n, total, browser) => {
  const file = join(ranDir, `ran-${browser}-${i}.json`);
  files.push(file);
  return [`map ${browser} slice ${i}/${n}`, 'map.mjs', { SHARD: `${i}/${n}`, SMOKE_RAN_FILE: file, SMOKE_EXPECT_TOTAL: String(total) }];
};
files = [];
if (webkit) {
  process.env.SMOKE_BROWSER = 'webkit';
  const { total } = count();
  const n = sliceCount.webkit;
  jobs = [['daywheel (WebKit)', 'smoke.mjs', {}], ...Array.from({ length: n }, (_, i) => slice(i + 1, n, total, 'webkit'))];
} else {
  const m = (process.argv[2] ?? '').match(/^(\d+)\/(\d+)$/);
  if (!m || +m[1] < 1 || +m[1] > +m[2]) throw new Error(`usage: ci-slices.mjs <machine>/<machines> | webkit, got ${process.argv[2]}`);
  process.env.SMOKE_PERF = 'skip';
  const { total, timed } = count({ SMOKE_PERF: 'skip' });
  const n = sliceCount.chromium(total - timed);
  jobs = slicesOf(+m[1], +m[2], n).map((i) => slice(i, n, total, 'chromium'));
}
let good = (await Promise.all(jobs.map(run))).every(Boolean);
if (webkit) { // all its slices are here, so the adding up is too
  const want = count({ SMOKE_BROWSER: 'webkit' }).ran;
  let got = 0;
  try { got = files.reduce((n, f) => n + JSON.parse(readFileSync(f, 'utf8')).ran, 0); } catch (e) { console.error(e.message); }
  console.log(`parts run: ${got}, planned: ${want}`);
  if (got !== want) { console.error(`::error::the WebKit slices ran ${got} parts between them, the plan counted ${want}`); good = false; }
}
process.exit(good ? 0 : 1);
