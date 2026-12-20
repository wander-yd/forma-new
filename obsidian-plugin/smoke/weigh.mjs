// Writes smoke/part-times.json: how many seconds each map smoke part takes, read from the logs of finished Check plugin runs.
// The slices are cut by these (smoke/map.mjs: each part goes to the slice with the least work so far), so the slices end together.
// The numbers do not need to be fresh: a part that is not listed counts as the median one, and a stale number only makes a slice a few seconds longer.
//   node smoke/weigh.mjs <run id> [<run id> ...]     (needs `gh` and a token that can read the repository's Actions logs)
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const repo = process.env.GITHUB_REPOSITORY || 'wander-yd/forma-new';
const gh = (path) => execFileSync('gh', ['api', path], { encoding: 'utf8', maxBuffer: 1 << 28 });
const runs = process.argv.slice(2);
if (!runs.length) { console.error('usage: node smoke/weigh.mjs <run id> [<run id> ...]'); process.exit(1); }
const seen = new Map(); // part name -> every time it took, in seconds
for (const run of runs) {
  const jobs = JSON.parse(gh(`repos/${repo}/actions/runs/${run}/jobs?per_page=100`)).jobs.filter((j) => /^smoke \(\d+\)$/.test(j.name));
  for (const job of jobs) {
    for (const m of gh(`repos/${repo}/actions/jobs/${job.id}/logs`).matchAll(/ {2}part (.+): ([\d.]+) s\r?$/gm)) {
      if (!seen.has(m[1])) seen.set(m[1], []);
      seen.get(m[1]).push(+m[2]);
    }
  }
}
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const times = Object.fromEntries([...seen].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, Math.round(median(v) * 10) / 10]));
writeFileSync(new URL('./part-times.json', import.meta.url), JSON.stringify(times, null, 1) + '\n');
console.log(`${seen.size} parts, ${runs.length} run(s), total ${Object.values(times).reduce((a, b) => a + b, 0).toFixed(0)} s`);
