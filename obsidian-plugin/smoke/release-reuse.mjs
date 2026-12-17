// Release workflow (.github/workflows/release.yml): can the release skip type check, unit tests and smoke because the check already passed
// on this exact code? Yes only when BOTH hold:
//   1. the commit changes nothing but the `"version"` line of the three version files, both manifests among them (a release bump), and
//   (a push of one commit: a manual run, or several commits pushed together, runs everything)
//   2. its parent commit has a finished "Check plugin" run on main (push) that succeeded (both gates, `check` and `webkit`).
// The parent has to be the exact commit (a run for "the latest green main" may be for other code: queued runs on main are dropped, ci-speed-2.md 2.5).
// Anything unclear (no run, still running, failed, cancelled, the call failed, another file changed) says false and the release runs everything as before.
//   node smoke/release-reuse.mjs            reads git and the GitHub API, prints `reuse=<true|false>` and the reason, and writes both to $GITHUB_OUTPUT
//   node smoke/release-reuse.mjs --self-test  checks the rule below on made-up diffs (run by smoke/ci-cache-check.mjs in the static job)
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const VERSION_FILES = ['obsidian-plugin/manifest.json', 'manifest.json', 'obsidian-plugin/package.json'];

/** `changed`: the file names the commit touches; `patch`: `git diff -U0` of them. A bump when both manifests changed and only version lines of the version files did. */
export function isVersionBump(changed, patch) {
  if (!changed.includes('manifest.json') || !changed.includes('obsidian-plugin/manifest.json') || changed.some((f) => !VERSION_FILES.includes(f))) return false; // both manifests move together (the release job needs them equal)
  const lines = patch.split('\n').filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---) /.test(l));
  return lines.length > 0 && lines.every((l) => /^[+-]\s*"version"\s*:\s*"[^"]*",?\s*$/.test(l));
}

/** The parent's runs (the `workflow_runs` of the API): one finished successful push run on main. */
export function parentIsGreen(runs) {
  return runs.some((r) => r.event === 'push' && r.head_branch === 'main' && r.status === 'completed' && r.conclusion === 'success');
}

function selfTest() {
  const bad = [];
  const expect = (cond, what) => { if (!cond) bad.push(what); };
  const bump = '--- a/manifest.json\n+++ b/manifest.json\n@@ -3 +3 @@\n-  "version": "0.4.74",\n+  "version": "0.4.75",\n';
  expect(isVersionBump(['manifest.json', 'obsidian-plugin/manifest.json'], bump + bump), 'a version bump of both manifests is a bump');
  expect(!isVersionBump([], ''), 'no change is not a bump');
  expect(!isVersionBump(['manifest.json', 'obsidian-plugin/src/space/gestures.ts'], bump), 'a source file next to the bump is not a bump');
  expect(!isVersionBump(['manifest.json'], bump), 'one manifest moving alone is not a bump (the release job needs both equal)');
  expect(!isVersionBump(['manifest.json', 'obsidian-plugin/manifest.json'], bump + '-  "minAppVersion": "1.0.0",\n+  "minAppVersion": "1.5.0",\n'), 'another line in a version file is not a bump');
  expect(!isVersionBump(['obsidian-plugin/package-lock.json'], bump), 'the lock file is not a version file (a dependency "version" line looks the same)');
  expect(!isVersionBump(['manifest.json'], '+  "version": "0.4.75",\n+  "version": "0.4.76",\n+  "name": "x",\n'), 'a new line that is not a version line is not a bump');
  const run = (o) => ({ event: 'push', head_branch: 'main', status: 'completed', conclusion: 'success', ...o });
  expect(parentIsGreen([run()]), 'a finished successful run on main counts');
  expect(!parentIsGreen([]), 'no run for the parent: not green');
  expect(!parentIsGreen([run({ conclusion: 'failure' })]), 'a failed run does not count');
  expect(!parentIsGreen([run({ conclusion: 'cancelled' })]), 'a cancelled run does not count');
  expect(!parentIsGreen([run({ status: 'in_progress', conclusion: null })]), 'a run still going does not count');
  expect(!parentIsGreen([run({ head_branch: 'claude/x' })]), 'a run on another branch does not count');
  expect(!parentIsGreen([run({ conclusion: 'failure' }), run({ conclusion: 'cancelled' })]), 'only failed or cancelled runs do not count');
  if (bad.length) { console.error(`release-reuse self-test failed:\n- ${bad.join('\n- ')}`); process.exit(1); }
  console.log('release-reuse self-test ok');
}

function main() {
  const top = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim(); // the file names are from the top of the repository, whichever folder the step runs in
  const sh = (cmd, a) => execFileSync(cmd, a, { cwd: top, encoding: 'utf8', maxBuffer: 1 << 26 });
  let reuse = false, why;
  try {
    const parent = sh('git', ['rev-parse', 'HEAD^']).trim();
    if (process.env.GITHUB_EVENT_NAME && process.env.GITHUB_EVENT_NAME !== 'push') throw new Error('not a push (a manual run tests everything)');
    if (process.env.BEFORE && process.env.BEFORE !== parent) throw new Error('the push holds more than this one commit');
    const changed = sh('git', ['diff', '--name-only', 'HEAD^', 'HEAD']).split('\n').filter(Boolean);
    if (!isVersionBump(changed, sh('git', ['diff', '-U0', 'HEAD^', 'HEAD', '--', ...VERSION_FILES]))) why = 'the commit changes more than the version lines';
    else {
      const slug = process.env.GITHUB_REPOSITORY;
      const runs = JSON.parse(sh('gh', ['api', `repos/${slug}/actions/workflows/check.yml/runs?head_sha=${parent}&per_page=30`])).workflow_runs;
      if (parentIsGreen(runs)) { reuse = true; why = `only the version changed and Check plugin passed on the parent ${parent.slice(0, 7)}`; } else why = `Check plugin has no finished green push run on the parent ${parent.slice(0, 7)}`;
    }
  } catch (e) { why = `could not tell (${String(e.message).split('\n')[0]})`; }
  console.log(`reuse=${reuse}: ${why}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `reuse=${reuse}\nwhy=${why}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { if (process.argv.includes('--self-test')) selfTest(); else main(); }
