// Plans the map smoke test's slices for CI (.github/workflows/check.yml): counts the parts (SMOKE_COUNT=1 in map.mjs, no browser, under a second)
// and sizes the matrix, so a part added tomorrow becomes one more machine at a size limit instead of a slower run.
// Sizes come from maintenance/budgets.json ("ci.smoke"): partsPerShard parts a machine runs, at most maxShards machines.
//   node smoke/plan.mjs          prints the plan as JSON and, in CI, writes `total`, `shards` (the matrix) and `webkit` to $GITHUB_OUTPUT
//   node smoke/plan.mjs --check  proves the slices cover every part exactly once, for every slice count the plan can pick (run by the static job)
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const budget = JSON.parse(readFileSync(new URL('../../maintenance/budgets.json', import.meta.url), 'utf8')).ci.smoke;

/** How many machines run `parts` parts (the timed ones are not in it: they have their own job). */
export const shardCount = (parts, perShard = budget.partsPerShard, max = budget.maxShards) => Math.min(max, Math.max(1, Math.ceil(parts / perShard)));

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
  expect(shardCount(0) === 1, 'no parts still needs one slice');
  expect(shardCount(46) === 1 && shardCount(47) === 2, 'a slice holds partsPerShard parts, the next part starts another');
  expect(shardCount(10_000) === budget.maxShards, 'the slice count stops at maxShards');
  const { total, timed, unlisted } = count();
  if (unlisted > total * 0.15) console.log(`::warning::${unlisted} of ${total} smoke parts are not in smoke/part-times.json (they count as the median part): the slices may end apart; refresh it with node smoke/weigh.mjs <run id>`);
  const n = shardCount(total - timed);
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
  console.log(`smoke plan ok: ${total} parts (${timed} timed), ${n} slices, ${budget.webkitShards} WebKit slices`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) check();
  else {
    const { total, timed } = count();
    const n = shardCount(total - timed);
    const webkitRan = count({ SMOKE_BROWSER: 'webkit' }).ran;
    const plan = { total, timed, webkitRan, shards: Array.from({ length: n }, (_, i) => i + 1), shardCount: n, webkit: Array.from({ length: budget.webkitShards }, (_, i) => i + 1), webkitShards: budget.webkitShards };
    console.log(JSON.stringify(plan));
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(process.env.GITHUB_OUTPUT, `total=${total}\nwebkit_ran=${webkitRan}\nshards=${JSON.stringify(plan.shards)}\nshard_count=${n}\nwebkit=${JSON.stringify(plan.webkit)}\nwebkit_count=${budget.webkitShards}\n`);
    }
  }
}
