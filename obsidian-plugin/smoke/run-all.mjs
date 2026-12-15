// Runs the smoke tests side by side (they mostly wait, so this is far faster than one after the other):
// the Daywheel test and the map test in MAP_SHARDS slices (SHARD=<i>/<n>, see map.mjs). The map test's waits run on a page clock, so a
// slice takes seconds; the slices share a few CPU cores in CI, so more of them stop helping.
// The timed parts (speed limits) and the web version's test run after the slices, alone.
// Each one's output is printed whole when it finishes. The exit code is non-zero if any failed, or if the slices did not run every part between them.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MAP_SHARDS = 4;
const dir = fileURLToPath(new URL('.', import.meta.url));
const jobs = [
  ['daywheel', 'smoke.mjs', {}],
  ...Array.from({ length: MAP_SHARDS }, (_, i) => [`map ${i + 1}/${MAP_SHARDS}`, 'map.mjs', { SHARD: `${i + 1}/${MAP_SHARDS}`, SMOKE_PERF: 'skip' }]),
];
// the parts that time the page run alone afterwards: beside the slices a busy CPU made a redraw look slow
const timedJob = ['map (timed parts)', 'map.mjs', { SMOKE_PERF: 'only' }];
// the web version's test (web/, docs/design/web-shell.md) has real waits and a reload, so it also runs alone, after the slices
const webJob = ['web', 'web.mjs', { DEBUG: 'pw:browser' }]; // TEMPORARY: browser log, to find why the browser closed in CI
const start = Date.now();
const run = ([name, file, env]) => new Promise((done) => {
  let out = '';
  const p = spawn(process.execPath, [dir + file], { env: { ...process.env, ...env } });
  p.stdout.on('data', (d) => (out += d));
  p.stderr.on('data', (d) => (out += d));
  p.on('close', (code) => {
    console.log(`\n===== ${name}: ${code === 0 ? 'ok' : 'FAILED'} after ${((Date.now() - start) / 1000).toFixed(0)} s =====\n${out.trimEnd()}`);
    done({ name, ok: code === 0, parts: out.match(/SMOKE_PARTS ran=(\d+) total=(\d+)/) });
  });
});
const results = await Promise.all(jobs.map(run));
results.push(await run(timedJob));
results.push(await run(webJob));
let good = results.every((r) => r.ok);

// every map part must have run in exactly one slice
const maps = results.filter((r) => r.name.startsWith('map')); // the slices and the timed parts
const totals = new Set(maps.map((r) => r.parts && r.parts[2]));
const ran = maps.reduce((n, r) => n + (r.parts ? +r.parts[1] : 0), 0);
if (!process.env.PART && (maps.some((r) => !r.parts) || totals.size !== 1 || ran !== +[...totals][0])) { // (PART=<words> runs fewer on purpose)
  console.error(`\nMap slices ran ${ran} of ${[...totals].join('/')} parts between them: a part was skipped or ran twice.`);
  good = false;
}
console.log(`\nSmoke: ${good ? 'all passed' : 'FAILED'} in ${((Date.now() - start) / 1000).toFixed(0)} s (${ran} map parts: ${MAP_SHARDS} slices, then the timed ones alone)`);
process.exit(good ? 0 : 1);
