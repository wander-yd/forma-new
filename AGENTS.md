# Forma: guide for AI assistants

All instructions for AI assistants (Claude, Codex, Cursor and others) are in [CLAUDE.md](CLAUDE.md). Read it first. For every new feature, read [the architecture](docs/architecture.md) and [product decisions](docs/decisions.md) before the feature design. Follow the conflict rule in CLAUDE.md. Current work status is in [docs/progress.md](docs/progress.md), and design documents are in [docs/design/](docs/design/).

## Handing work over

- Before resuming, check the relevant entry in [progress](docs/progress.md), its linked design, recent commits, active branches and open PRs. Verify what merged and what shipped. Avoid duplicating work in another session.
- When finishing or pausing a task, update only its progress entry on the working branch in the same PR. Record the date, verified state, branch or PR, design link, next action and any pending decision or blocker. For paused work include the last check and what remains unverified. If work has no PR yet, keep the checkpoint on the task branch.
- Keep the feature design current. Record confirmed cross-feature decisions in [decisions](docs/decisions.md) and label proposals separately. Link to the source rather than copying whole plans. A handoff does not authorize a merge or release.
