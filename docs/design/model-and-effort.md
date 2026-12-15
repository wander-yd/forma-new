# Which model and effort for which work

**Status (2026-12-11): decided.** Approved 2026-12-09. One change since: merge and release is done by the same thread that wrote the PR, not a new Haiku thread.

Updated 12-14: added Fable 5.2 row (optional, Opus rows are the fallback).

> The repo file is the official version. The Claude artifact is a reading copy for Andrew.

Every plan names its model and effort, and the owner can override it before saying go.

| Work | Model | Effort | Examples |
|---|---|---|---|
| Lookups, renames, small text or style tweaks | Haiku 5.5 | medium | Find a setting, rename a label |
| Merge and BRAT release | Same thread that wrote the PR | as that thread | A new Haiku thread would re-read context and cost more |
| Small fixes | Sonnet 5.5 | medium | Paste bugs, menu placement |
| New features | Sonnet 5.5 | high | Note box, board view, sprint view |
| Design, refactors, stubborn bugs | Opus 5.5 | high | Year view design, format change |
| Coordinator | Sonnet 5.5 | medium | Routing and summaries; Opus medium for big planning |
| Hardest work: bug failed twice on Opus, very large refactor or architecture, review before an important release | Fable 5.2 (no Fable on Pro plan: use Opus 5.5 high) | high (review: medium) | Costs 2x Opus per token ($8/$40 vs $4/$20 per million). Not for mechanical steps |

## Rules

- Haiku only does read-only or mechanical work, never code logic.
- Sonnet 5.5 at medium is the default when nothing else fits.
- A bug that has failed twice moves up to Opus 5.5 at high.
- A bug that fails on Opus high may go to Fable 5.2 high.
- Fable 5.2 is only for the hardest work, never for lookups, merges or small fixes. Without Fable (Pro plan) the Opus 5.5 rows stay valid.
- Before any work, post a short step-by-step plan and wait for go.

## Why

Anthropic's guide says to use the default effort for most work, a bigger model for subtle bugs and architecture, and a smaller one for mechanical edits. Haiku 5.5 scores far below Sonnet on multi-step agentic coding (39% against 70.6% on Terminal-Bench).

Sources: [Anthropic model and effort guide](https://www.claude.com/blog/claude-model-and-effort-level-in-claude-code), [DevelopersDigest comparison](https://www.developersdigest.tech/blog/claude-opus-5-5-vs-sonnet-5-5-vs-haiku-5-5), [MindStudio on orchestrators](https://www.mindstudio.ai/blog/smart-orchestrator-cheaper-sub-agent-models-claude-code).
