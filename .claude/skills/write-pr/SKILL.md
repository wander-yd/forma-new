---
name: write-pr
description: Open a Forma pull request that follows the PR template and repo rules. Use when you finish a change and are about to open a PR.
---

1. Work from `obsidian-plugin/`. Run `npx tsc --noEmit`, `npm test` and `npm run build`; run the smoke parts that match your change with `PART=<words> npm run smoke`.
2. Bug fix: the test that failed first must be in the PR.
3. One concern per PR. Do not change the version for a docs-only or non-visible change.
4. Update only your own line in `docs/progress.md`, in the same PR. Do not rewrite the page.
5. Open the PR on your branch with the headings of `.github/pull_request_template.md` filled in. Keep private notes, local paths and email addresses out of the title, body and files: this repository is public.
6. Run `/code-review medium` on the PR and fix what it finds before asking for a merge.
7. Say in the body what is most likely to break and where to try it on desktop and on a phone in portrait.
