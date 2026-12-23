#!/usr/bin/env node
// Maintenance health report for Forma: file sizes, CI time, which reviews are due. Budgets: maintenance/budgets.json.
// Copied from the owner's generic maintenance kit (templates/scripts/health.mjs). Local changes: `ci --issue` (the daily CI watch, ci-speed-2.md D2).
//
//   node maintenance/health.mjs [all|sizes|boundaries|ci|reviews] [--strict]
//   node maintenance/health.mjs ci --issue     also opens (or updates, or closes) one issue titled "CI is slower than its budget" (needs a token that can write issues)
//
// Report mode (default) always exits 0, so it can never block parallel work. --strict exits 1 when a budget fails.
// No dependencies: Node 18+, git, and optionally the GitHub CLI (`gh`) for the CI timing.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const budgets = JSON.parse(readFileSync(join(here, 'budgets.json'), 'utf8'));
const args = process.argv.slice(2);
const strict = args.includes('--strict');
const which = args.find((a) => !a.startsWith('--')) ?? 'all';

const out = [];
let failed = false;
const say = (line = '') => out.push(line);
const fail = (line) => { failed = true; say(`- ❌ ${line}`); };
const ok = (line) => say(`- ✅ ${line}`);
const note = (line) => say(`- ℹ️ ${line}`);
const run = (cmd, a) => execFileSync(cmd, a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

function walk(dir, exts, exclude) {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs).flatMap((name) => {
    const rel = posix.join(dir, name);
    if (name === 'node_modules' || name.startsWith('.')) return [];
    if (statSync(join(root, rel)).isDirectory()) return walk(rel, exts, exclude);
    if (!exts.some((e) => name.endsWith(e))) return [];
    if (exclude.some((x) => rel.includes(x))) return [];
    return [rel];
  });
}

/** File size ceilings: a ratchet. A file over its ceiling fails; a file well under it may have its ceiling lowered. */
function sizes() {
  const s = budgets.sizes;
  if (!s) return;
  say('## File sizes (lines)');
  const files = s.roots.flatMap((r) => walk(r, s.extensions, s.exclude ?? []));
  const lines = (f) => { const t = readFileSync(join(root, f), 'utf8'); return t.split('\n').length - (t.endsWith('\n') ? 1 : 0); };
  let over = 0;
  const rows = [];
  for (const f of files) {
    const n = lines(f);
    const max = s.ceilings?.[f] ?? s.defaultMaxLines;
    if (n > max) { over++; fail(`${f}: ${n} lines, budget ${max}${s.ceilings?.[f] ? ' (ceiling)' : ' (default)'}`); }
    else if (s.ceilings?.[f] && n < max - (s.ratchetSlack ?? 100)) rows.push(`${f}: ${n} lines, ceiling ${max} can be lowered`);
  }
  for (const f of Object.keys(s.ceilings ?? {})) if (!files.includes(f)) note(`${f} has a ceiling but no longer exists: remove it from budgets.json`);
  if (!over) ok(`${files.length} files within budget (default ${s.defaultMaxLines} lines)`);
  for (const r of rows) note(r);
  say();
}

/** Import rules: files under `from` may not import anything under `mayNotImport` (folders or package names). */
function boundaries() {
  const rules = budgets.boundaries;
  if (!rules?.length) return;
  say('## Module boundaries');
  const exts = budgets.sizes?.extensions ?? ['.ts', '.js', '.mjs'];
  const re = /^\s*(?:import|export)\s+(type\s+)?[^'"]*?from\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/gm;
  let bad = 0;
  for (const rule of rules) {
    const files = walk(rule.from, exts, rule.exclude ?? ['.test.']);
    for (const f of files) {
      const text = readFileSync(join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const m of text.matchAll(re)) {
        if (m[1] && rule.allowTypeOnly !== false) continue; // `import type` is erased at run time
        const spec = m[2] ?? m[3] ?? m[4] ?? m[5];
        const target = spec.startsWith('.') ? posix.normalize(posix.join(posix.dirname(f), spec)) : spec;
        const hit = rule.mayNotImport.find((x) => target === x || target.startsWith(`${x}/`));
        if (hit) { bad++; fail(`${f} imports ${spec} (rule: ${rule.from} may not import ${hit}${rule.why ? `; ${rule.why}` : ''})`); }
      }
    }
  }
  if (!bad) ok(`${rules.length} rules hold`);
  say();
}

function repoSlug() {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  try { return run('git', ['remote', 'get-url', 'origin']).replace(/\.git$/, '').split(/[/:]/).slice(-2).join('/'); } catch { return null; }
}

/** CI time: median of the last N green runs of one workflow on the main branch. Needs `gh` and a token. */
function ci() {
  const c = budgets.ci;
  if (!c) return;
  say('## CI time');
  const slug = repoSlug();
  let runs;
  try {
    const json = run('gh', ['api', `repos/${slug}/actions/runs?branch=${c.branch ?? 'main'}&status=success&per_page=60`]);
    runs = JSON.parse(json).workflow_runs.filter((r) => r.name === c.workflow).slice(0, c.runs ?? 10);
  } catch { note('skipped: the GitHub CLI or a token is not available here'); say(); return; }
  if (!runs.length) { note(`no green runs of "${c.workflow}" found`); say(); return; }
  const secs = runs.map((r) => (Date.parse(r.updated_at) - Date.parse(r.run_started_at)) / 1000).sort((a, b) => a - b);
  const median = secs[Math.floor(secs.length / 2)];
  const line = `median ${Math.round(median)} s over ${secs.length} runs (budget ${c.medianSecondsMax} s${c.targetSeconds ? `, target ${c.targetSeconds} s` : ''})`;
  if (median > c.medianSecondsMax) fail(`${line}: run the CI speed flow`); else ok(line);
  // the slowest jobs and the longest wait for a machine in the newest green run: where the time goes
  let table = '';
  try {
    const jobs = JSON.parse(run('gh', ['api', `repos/${slug}/actions/runs/${runs[0].id}/jobs?per_page=100`])).jobs;
    const took = (j) => (Date.parse(j.completed_at) - Date.parse(j.started_at)) / 1000;
    const slow = jobs.filter((j) => j.completed_at).sort((a, b) => took(b) - took(a)).slice(0, 3);
    const wait = Math.max(0, ...jobs.map((j) => (Date.parse(j.started_at) - Date.parse(j.created_at)) / 1000));
    table = `Slowest jobs in the newest green run (${runs[0].html_url}):\n\n| job | s |\n|---|---|\n${slow.map((j) => `| ${j.name} | ${Math.round(took(j))} |`).join('\n')}\n\nLongest wait for a machine: ${Math.round(wait)} s (a run uses at most 7 jobs at once; the free limit is 20, so waits that grow mean many pushes at once: see \`ci.smoke.machines\` in budgets.json).`;
    note(`slowest jobs: ${slow.map((j) => `${j.name} ${Math.round(took(j))} s`).join(', ')}; longest wait for a machine ${Math.round(wait)} s`);
  } catch { /* the median alone is still reported */ }
  if (args.includes('--issue')) watchIssue(slug, median > c.medianSecondsMax, `${line}\n\n${table}\n\nThe budget is \`ci\` in \`maintenance/budgets.json\`; the plan and the causes are in \`docs/design/ci-speed-2.md\`. This issue is kept by the daily CI watch (\`.github/workflows/health.yml\`) and closes itself when the median is back under the budget.`);
  say();
}

/** One open issue while CI is over its budget: opened, then updated each day, closed when the median is back under. REST only (`gh issue` needs GraphQL). */
function watchIssue(slug, over, body) {
  const title = 'CI is slower than its budget';
  try {
    const open = JSON.parse(run('gh', ['api', `repos/${slug}/issues?state=open&per_page=100`])).find((i) => !i.pull_request && i.title === title);
    const send = (method, path, fields) => run('gh', ['api', '-X', method, path, ...Object.entries(fields).flatMap(([k, v]) => ['-f', `${k}=${v}`])]);
    if (over && !open) { send('POST', `repos/${slug}/issues`, { title, body }); note('opened the issue'); }
    else if (over) { send('PATCH', `repos/${slug}/issues/${open.number}`, { body }); note(`updated issue #${open.number}`); }
    else if (open) { send('PATCH', `repos/${slug}/issues/${open.number}`, { state: 'closed' }); note(`closed issue #${open.number}: back under the budget`); }
  } catch (e) { fail(`the issue could not be written (${String(e.message).split('\n')[0]})`); } // (red on purpose: a daily watch that cannot speak is not watching)
}

/** Which periodic reviews are due, from the review log and the merges since. */
function reviews() {
  const r = budgets.review;
  if (!r) return;
  say('## Reviews due');
  const logPath = join(root, r.log ?? 'maintenance/review-log.md');
  const last = {};
  if (existsSync(logPath)) {
    // | date | kind | commit | ... : the newest row per kind wins; on the same date, the later row.
    for (const m of readFileSync(logPath, 'utf8').matchAll(/^\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*([a-z-]+)\s*\|\s*([^|]*?)\s*\|/gm)) {
      if (!last[m[2]] || last[m[2]].date <= m[1]) last[m[2]] = { date: m[1], commit: m[3] };
    }
  }
  const kinds = r.kinds ?? { code: {} };
  const today = new Date();
  for (const [kind, k] of Object.entries(kinds)) {
    const everyPRs = k.everyMergedPRs ?? r.everyMergedPRs ?? 20;
    const everyDays = k.everyDays ?? r.everyDays ?? 7;
    const entry = last[kind];
    if (!entry) { fail(`${kind}: no review in the log yet`); continue; }
    const since = entry.date;
    // Count merges after the review's commit when the log names one this history has; otherwise from the start of
    // its day (a few merges too many rather than too few, so a review is never late).
    const sha = /^[0-9a-f]{7,40}$/.test(entry.commit) ? entry.commit : null;
    let known = false;
    if (sha) { try { run('git', ['cat-file', '-e', `${sha}^{commit}`]); known = true; } catch { /* not in this history */ } }
    let merged = 0;
    try {
      const range = known ? ['log', '--first-parent', '--format=%s', `${sha}..HEAD`] : ['log', '--first-parent', `--since=${since}T00:00:00Z`, '--format=%s', 'HEAD'];
      merged = run('git', range).split('\n').filter((s) => /\(#\d+\)$|^Merge pull request #\d+/.test(s)).length;
    } catch { note(`${kind}: git history not available (use fetch-depth: 0 in CI)`); }
    const days = Math.floor((today - Date.parse(`${since}T00:00:00Z`)) / 86400000);
    const line = `${kind}: last ${since}${known ? ` (${sha})` : ''}, ${days} days and ${merged} merged PRs since (every ${everyDays} days or ${everyPRs} PRs)`;
    if (days >= everyDays || merged >= everyPRs) fail(`${line}: DUE`); else ok(line);
  }
  say();
}

say(`# Maintenance health (${new Date().toISOString().slice(0, 10)})`);
say();
if (which === 'all' || which === 'sizes') sizes();
if (which === 'all' || which === 'boundaries') boundaries();
if (which === 'all' || which === 'ci') ci();
if (which === 'all' || which === 'reviews') reviews();
const text = out.join('\n');
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
if (strict && failed) process.exit(1);
