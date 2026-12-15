---
name: batch-release
description: Cut a Forma release from merged PRs. Use only when asked to release or when the batch rule says it is time.
---

1. Run it only as the release thread, which the coordinator or the owner starts (nothing runs a timer): after 3 merged PRs since the last release, at most 1 hour after an unreleased merge, or when the owner says to release.
2. Re-read `main`. Find the last released version under Releases and the free next number (parallel threads have collided on numbers before).
3. Set the same `version` in `obsidian-plugin/manifest.json` and the root `manifest.json`, and keep `obsidian-plugin/package.json` in step. If the two manifests differ, the release job fails.
4. Open a small PR with only those version changes, wait for green CI, merge it. `.github/workflows/release.yml` runs the tests and publishes a GitHub release named by the version; BRAT picks it up.
5. List the visible changes in the release notes from the PRs' "Release note" lines; where a PR has none, read its description and diff. Do not release for docs-only changes.
