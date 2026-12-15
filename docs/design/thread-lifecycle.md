# Thread lifecycle rules

**Status (2026-12-11): decided.** Still the standing rules for threads. Applies to Claude project threads; other tools can treat "thread" as "task".

> The repo file is the official version. The Claude artifact is a reading copy for Andrew.

**The rule:** a thread stays open while it has work in progress or is waiting on the owner (a PR to review, a decision, something to test). It is resolved once the result is delivered and nothing is left for it or for the owner.

## Start a new thread when

- The goal is different from any open thread (new feature, new bug, a research task).
- The model or effort should differ (see [model-and-effort.md](model-and-effort.md)), for example a Sonnet-high feature after an Opus-high design.
- The old thread is long or its context has gone stale. Fresh context beats a long drifting one.

Example: "Smart paste" and "Board view" are separate threads.

## Keep it open while

| State | Forma example |
|---|---|
| Work in progress | Building board view; fixing a failing test. |
| Waiting on the owner: review | PR open, not merged. |
| Waiting on the owner: decision | Decision card unanswered; plan posted, no "go" yet. |
| Waiting on the owner: testing | BRAT beta released in Obsidian; fixes may follow. |
| Deliverable still being reviewed | A doc or artifact the owner may want edited. |

## Resolve when

- The result is delivered and nothing is left for the thread or the owner: PR merged and released, answer given, doc approved.
- Answers to one-off questions and lookups resolve right after the reply.
- If unsure, leave it open.

## Reopen or start fresh

- Reopen for a bug or tweak in the same delivered work, for example a BRAT test finds a smart paste bug.
- Start a new thread if it is a new goal, or the old thread is huge and the fix is independent.

## Always

- Post a step-by-step plan, naming model and effort, and wait for the owner's go before any work.
- Irreversible steps (merge, release, production) need the owner's explicit go.
- Waiting on the owner? Say what you need first, in the reply.

## Why

They borrow from Scrum's [definition of done](https://www.atlassian.com/agile/project-management/definition-of-done), Kanban's limit on work in progress, and agent-session advice to keep [sessions short and focused](https://claude.com/blog/using-claude-code-session-management-and-1m-context) and start fresh when context degrades ([long-running agent harnesses](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents)).
