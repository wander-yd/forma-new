# Review log

One row per periodic review or measurement of the whole of `main`. Put the `main` commit the review looked at (or its own merge commit) in the Commit column: merges are counted from it. Rows from the old private repository have commits this history lacks; for those the count starts at the start of their day. `node maintenance/health.mjs` reads the newest date per kind and says which review is due (every 20 merged PRs or 7 days for code; see `budgets.json` for the others). Kinds: `code`, `refactor`, `performance`, `ui-ux`, `ci`. Add a row in the same PR as the report.

| Date | Kind | Commit | Tier | Report | Findings / result |
|---|---|---|---|---|---|
| 2026-12-14 | ci | (PR 100) | T2 high | CI/smoke speed-up, notes in `obsidian-plugin/smoke/README.md` | CI median 3m41s to about 1m55s: fake page clock, 4 smoke slices, cancel-in-progress |
| 2026-12-14 | code | af750eb | T4 medium | owner's project files (not in the repo) | Review of PRs 72-106: 1 high (sized picture under a table), 1 drift, duplication; refactor plan R1-R7 |
| 2026-12-14 | refactor | f6312b5 | T3 high | [docs/design/code-architecture.md](../docs/design/code-architecture.md) | Code map and steps R0-R10, all merged on 2026-12-14 |
| 2026-12-14 | code | 74cb536 | T4 medium | owner's project files (not in the repo) | Post-refactor review: no regression; gesture endings, calc-layer boundary, test gaps (fixes F0-F7) |
| 2026-12-15 | code | f02566d | T4 | [docs/research/mature-apps-review.md](../docs/research/mature-apps-review.md) | Against mature plugins: outside file changes, same file in two tabs, lint; PRs N1-N9 |
| 2026-12-16 | performance | d269637 | T4 | [docs/design/speed-review.md](../docs/design/speed-review.md) | Whole-source speed review (Q0-Q9) and the Q8 re-measure (section 9) |
| 2026-12-16 | ui-ux | aa0d567 | T4 high | [docs/design/ui-ux-review.md](../docs/design/ui-ux-review.md) | 30 findings (smoke build only, no real phone), 7 owner choices, PR plan U1-U6, W1-W5, K1-K4 |
| 2026-12-19 | code | 6c6ad10 | T4 | [docs/research/2026-12-19-review.md](../docs/research/2026-12-19-review.md) | PRs #241-#266 and open LV3 #262: 9 findings. Cross-file moves have no rule (LV3 undo reconciles after the fact, 10 review rounds); merge can leave a moved Node in two files; automatic edits recorded as undo steps. Baseline green, duplication 0.17%. Plan X0-X6 |
| 2026-12-23 | code | 379acd1 | T4 medium | owner's project files (not in the repo) | After the nine refactor steps and EM2 (PRs #328-#393): no data loss found, baseline green, duplication 0.03%, `mapscreen.ts` 2,780 to 977 lines. EM2 is not reachable yet and is untested in real Obsidian and across two devices (a `.sync-conflict` copy of a shown `.md` is not merged); six files over their size budget; four low findings |
