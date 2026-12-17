# Speed budgets

Status: 2026-12-16. Numbers from [docs/design/speed-review.md](../docs/design/speed-review.md) section 9 (the Q8 re-measure). Timing in CI is too noisy to fail a build, so these are checked **by hand** with the method below, after any change to layout, drawing, saving or undo, and in each periodic performance review. CI time is the exception: `node maintenance/health.mjs ci` checks it.

## App (mixed test map: about 2,000 Nodes with mixed Chinese and English titles, notes on a tenth of them, 50 note boxes)

From the first input event to the painted frame, median of 12 runs minus 2 warm-ups, at 100 % zoom. Desktop / phone simulation (411 x 917, CPU slowed 4x). Compare only before and after on the same machine.

| Action | Measured 2026-12-16 | Budget (look into it above) | Target |
|---|---|---|---|
| Click or tap to select another Node | 15 / about 60 ms | 30 / 100 ms | 16 / 50 ms |
| A key typed in a Node title | 16 / 55 ms | 30 / 100 ms | 16 / 50 ms |
| Fold or unfold a branch | 25-29 / 108-120 ms | 50 / 160 ms | 50 / 100 ms |
| Undo one step | 27-30 / 97-111 ms | 50 / 160 ms | 50 / 100 ms |
| Text widths read in a redraw after one edit | under 20 | 20 (fails the smoke part) | only the changed Node |
| JS heap after 100 edits | +1 to 3 MB | +10 MB | |

**Real phone:** the owner's **Debug: copy speed report** command gives the real numbers. If a select on the real phone takes over about 100 ms, plan the "select without re-layout" step (speed-review.md section 9).

**How to measure:** the speed parts of the smoke tests print their numbers (`PART=speed npm run smoke`); the input-to-paint bench is described in speed-review.md sections 1 and 9 (real mouse, touch and keyboard through Playwright, CDP CPU profiler for the parts, heap after a forced GC). Never compare numbers from two different machines.

## CI

| | Now | Budget | Target |
|---|---|---|---|
| "Check plugin" on `main`, median of the last 10 green runs | about 135-145 s (2026-12-17, after ci-speed-2 PR-1 and PR-2; was 200-230 s on 2026-12-16) | 200 s (ci-speed-2 PR-3; was 240 s) | 120 s (what PR 100 reached on 2026-12-14) |

The CI speed rules are in the owner's generic kit (flow "ci-speed"). Why CI slowed down (median to green 102 s on 2026-12-15 to 211 s, p90 274 s, over 679 runs) and the fix plan are in `docs/design/ci-speed-2.md` (PR 198); PR-1 (parallel jobs) and PR-2 (WebKit image, slices cut by part time) brought the median to about 135-145 s, PR-3 added the 200 s budget, a per-part limit (3 s, warned over 6 s), the release without a retest and a daily watch issue (`node maintenance/health.mjs ci --issue`). Its budget step should use the `ci` key of `budgets.json` rather than a second budget file, and its daily watch can reuse `health.mjs ci`.
