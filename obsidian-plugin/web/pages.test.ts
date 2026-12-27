// The workflow that publishes the web version (.github/workflows/pages.yml). Run with `npm test`.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workflow = readFileSync('../.github/workflows/pages.yml', 'utf8');
const pick = workflow.split('\n').find((l) => l.includes('gh run list --workflow app.yml')) ?? '';

// The trial's installer is the one of main's newest successful build. GitHub's own search by status can leave a run out
// for hours (seen 2026-12-26: every publish then carried the build before), so the runs are listed and judged here.
assert.ok(pick.includes('--branch main'), 'the builds of main');
assert.ok(!pick.includes('--status'), 'not asked for by status');
assert.ok(pick.includes('select(.conclusion == "success")'), 'and only a successful one is taken');

console.log('ok - the published installer is main\u2019s newest successful build');
