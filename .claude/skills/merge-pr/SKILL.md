---
name: merge-pr
description: Get a Forma PR to merge: CI, review, rebase, merge rules. Use when a PR is ready or while watching one.
---

1. CI must be green: type check, unit tests, smoke, build. Never skip, disable or delete a test to get there.
2. The code review (`/code-review medium`) has no open findings.
3. Bring `main` into the branch only when GitHub says the PR conflicts (CLAUDE.md rule 16: a merge just to update reruns the whole check). Parallel threads edit the same files (often `docs/progress.md`): when it conflicts, keep every other line of theirs and change only yours.
4. Who merges: a refactor that changes nothing visible, or a docs, CI or test-only PR, merges itself and reports in one line. Anything that changes what the owner sees or does needs his merge card first.
5. Merging does not release. Do not change `version` unless you are the release thread. If the PR must ship, say so in the Release note and leave it to the batch release.
6. Never rewrite or force-push `main`.
