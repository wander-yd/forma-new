# Forma maintenance

Status: 2026-12-16. The Forma-specific half of the owner's maintenance kit. The generic half (flows for code review, refactor, performance, UI/UX and CI speed, the working rules, templates for a new repository, and an index of reusable parts) is in the owner's private kit repository, `maintenance/`. This folder holds only what is specific to Forma: its boundaries, its numbers and its review history.

| File | What |
|---|---|
| [boundaries.md](boundaries.md) | Which module may import what, and which test enforces each rule |
| [speed-budgets.md](speed-budgets.md) | App speed and CI time: measured numbers, budgets, targets, how to measure |
| [budgets.json](budgets.json) | Machine-read budgets: file-size ceilings, CI time, how often each review is due |
| [review-log.md](review-log.md) | Every periodic review so far (code, refactor, performance, UI/UX, CI) |
| [health.mjs](health.mjs) | `node maintenance/health.mjs` from the repo root: file sizes, CI time, reviews due |

## Health report

- Run it by hand: `node maintenance/health.mjs` (Node 18+; the CI line needs the GitHub CLI with a token, otherwise it is skipped). `--strict` exits 1 when a budget fails.
- It also runs every Monday and on demand as the **Maintenance health** workflow (`.github/workflows/health.yml`); the result is on the run's summary page. It never fails and never blocks a PR.
- When it says a review is **DUE**, the coordinator plans that review (flow from the generic kit, model and effort from the flow) at the next decision round. The review adds its row to `review-log.md` in its own docs-only PR.

## Rules for this folder

- Docs, budgets and the script only; no product code. PRs here merge themselves when CI is green, with no release and no version bump.
- Lower a file's ceiling when it shrinks. Raising one needs a line here saying why.
- When a UI/UX review or a CI measurement merges, add its row to `review-log.md` and move its numbers into `speed-budgets.md`.
