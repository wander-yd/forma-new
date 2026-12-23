// Sizes the map smoke test's slices for CI (.github/workflows/check.yml, smoke/ci-slices.mjs): counts the parts (SMOKE_COUNT=1 in map.mjs, no browser,
// under a second). A slice holds at most partsPerShard parts; the slices are shared out over `machines` machines, which run theirs side by side.
// Sizes come from maintenance/budgets.json ("ci.smoke").
//   node smoke/plan.mjs          prints the plan as JSON and, in CI, writes `total` to $GITHUB_OUTPUT (the gate `check` compares it with the parts run)
//   node smoke/plan.mjs --check  proves the slices cover every part exactly once, and each slice is on one machine (run by the static job)
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const budget = JSON.parse(readFileSync(new URL('../../maintenance/budgets.json', import.meta.url), 'utf8')).ci.smoke;

/** How many slices `parts` parts make (the timed ones are not in it: they have their own job). Never fewer than the machines, so none stands idle. */
export const shardCount = (parts, perShard = budget.partsPerShard, machines = budget.machines) => Math.max(machines, Math.ceil(parts / perShard));
export const sliceCount = { chromium: shardCount, webkit: budget.webkitShards };
/** The slices (from 1) that machine `m` of `machines` runs, of `n`. */
export const slicesOf = (m, machines, n) => Array.from({ length: n }, (_, i) => i + 1).filter((i) => (i - 1) % machines === m - 1);

/** What map.mjs says about itself with SMOKE_COUNT=1 and the given SHARD / SMOKE_PERF / SMOKE_BROWSER. */
export function count(env = {}) {
  const out = execFileSync(process.execPath, [dir + 'map.mjs'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, SMOKE_COUNT: '1', SHARD: '', SMOKE_PERF: '', SMOKE_BROWSER: '', PART: '', SMOKE_EXPECT_TOTAL: '', ...env }, encoding: 'utf8' });
  const m = out.match(/SMOKE_COUNT total=(\d+) timed=(\d+) ran=(\d+) work=([\d.]+) unlisted=(\d+)/);
  if (!m) throw new Error(`map.mjs did not say how many parts there are:\n${out}`);
  return { total: +m[1], timed: +m[2], ran: +m[3], work: +m[4], unlisted: +m[5] };
}

/** The slices of one browser: every part runs in exactly one of them (and the timed ones in none, when `perf` is 'skip'). Throws if not. */
export function checkCover(n, env) {
  const all = count(env);
  let sum = 0;
  for (let i = 1; i <= n; i++) {
    const c = count({ ...env, SHARD: `${i}/${n}` });
    if (c.total !== all.total) throw new Error(`slice ${i}/${n} counted ${c.total} parts, the whole run ${all.total}`);
    sum += c.ran;
  }
  const want = env.SMOKE_PERF === 'skip' ? all.total - all.timed : all.ran;
  if (sum !== want) throw new Error(`${n} slices ran ${sum} parts between them, expected ${want} (a part skipped or run twice)`);
  return sum;
}

function check() {
  const bad = [];
  const expect = (cond, what) => { if (!cond) bad.push(what); };
  expect(shardCount(0, 46, 4) === 4, 'every machine has a slice');
  expect(shardCount(184, 46, 4) === 4 && shardCount(185, 46, 4) === 5, 'a slice holds partsPerShard parts, the next part starts another');
  for (const k of [4, 8, 9, 14]) {
    const all = Array.from({ length: budget.machines }, (_, i) => slicesOf(i + 1, budget.machines, k)).flat().sort((a, b) => a - b);
    expect(all.join() === Array.from({ length: k }, (_, i) => i + 1).join(), `${k} slices over ${budget.machines} machines: ${all.join()} (one is missing or on two)`);
  }
  // the machines check.yml starts are the ones the slices are shared out over (a machine short would leave its slices unrun)
  const yml = readFileSync(new URL('../../.github/workflows/check.yml', import.meta.url), 'utf8');
  const want = JSON.stringify(Array.from({ length: budget.machines }, (_, i) => i + 1)).replace(/,/g, ', ');
  expect(yml.includes(`machine: ${want}`) && yml.includes(`node smoke/ci-slices.mjs \${{ matrix.machine }}/${budget.machines}`), `check.yml must run machines ${want} of ${budget.machines} (ci.smoke.machines in budgets.json)`);
  const { total, timed, unlisted } = count();
  if (unlisted > total * 0.15) console.log(`::warning::${unlisted} of ${total} smoke parts are not in smoke/part-times.json (they count as the median part): the slices may end apart; refresh it with node smoke/weigh.mjs <run id>`);
  const n = shardCount(total - timed);
  // more than 3 slices side by side on a 4-core machine slow each other down
  if (n > budget.machines * 3) console.log(`::warning::${n} slices on ${budget.machines} machines: raise ci.smoke.machines in maintenance/budgets.json (and the matrix in check.yml)`);
  try {
    count({ SMOKE_EXPECT_TOTAL: String(total) });
    let noticed = false;
    try { count({ SMOKE_EXPECT_TOTAL: String(total + 1) }); } catch { noticed = true; }
    expect(noticed, 'a run told a different part count than it has does not fail');
    for (const k of new Set([1, n, n + 1])) checkCover(k, { SMOKE_PERF: 'skip' });
    // the slices hold about the same amount of work (by smoke/part-times.json): one with more would be the one the whole run waits for
    if (n > 1) {
      const work = Array.from({ length: n }, (_, i) => count({ SMOKE_PERF: 'skip', SHARD: `${i + 1}/${n}` }).work);
      expect(Math.max(...work) <= Math.min(...work) * 1.15, `the ${n} slices hold ${work.map((w) => w.toFixed(0)).join(', ')} s of work: the heaviest should be within 15% of the lightest`);
    }
    checkCover(budget.webkitShards, { SMOKE_BROWSER: 'webkit' });
    // the WebKit slices hold equal numbers of phone parts (a slice with few would fail the floor of phone parts that must pass)
    const sizes = Array.from({ length: budget.webkitShards }, (_, i) => count({ SMOKE_BROWSER: 'webkit', SHARD: `${i + 1}/${budget.webkitShards}` }).ran);
    expect(Math.max(...sizes) - Math.min(...sizes) <= 1, `the WebKit slices hold ${sizes.join(', ')} parts: they should differ by at most 1`);
    expect(count({ SMOKE_BROWSER: 'webkit' }).ran >= 6 * budget.webkitShards, 'the WebKit run has fewer phone parts than its floor needs');
    const only = count({ SMOKE_PERF: 'only' });
    expect(only.ran === timed, `the timed run would run ${only.ran} parts, the plan counted ${timed}`);
  } catch (e) { bad.push(e.message); }
  if (bad.length) { console.error(`smoke plan check failed:\n- ${bad.join('\n- ')}`); process.exit(1); }
  console.log(`smoke plan ok: ${total} parts (${timed} timed), ${n} slices on ${budget.machines} machines, ${budget.webkitShards} WebKit slices`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) check();
  else {
    const { total, timed } = count();
    const slices = shardCount(total - timed);
    console.log(JSON.stringify({ total, timed, slices, machines: budget.machines, webkitShards: budget.webkitShards }));
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `total=${total}\n`);
  }
}
