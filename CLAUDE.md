# Forma: guide for AI assistants

Forma is an Obsidian plugin (mind map, canvas and Daywheel day planner, plus OneNote-style notes). All live code is in `obsidian-plugin/` (TypeScript). The Flutter app (`lib/`, `android/`, `windows/`) is an old prototype: do not extend it. `docs/HANDOVER.md` and the XMind research notes (not published) are history notes for that prototype.

The owner (Andrew Low) writes in English and Chinese, tests on his own devices through BRAT (the plugin reads GitHub releases), and decides what gets built. Reply in the language he writes in.

## Before planning a new feature

Read [the overall architecture](docs/architecture.md) first, then [product decisions](docs/decisions.md) and the relevant [feature design](docs/design/). Check how the proposal fits the shared data model, independent views and mixed Forma space. Verify implementation details against current code.

If the feature design conflicts with the architecture or a recorded decision, identify both sources, explain the trade-off and wait for Andrew to decide before proceeding with the affected work.

## Rules, and why

1. **Plan first, wait for "go".** Before any work (thread, code, merge, release) post a short, specific, step-by-step plan that names the model and effort, then wait for him to say go. "Fix the bug first" is ordering, not a go. *Why: he wants to see each step before deciding to do it.* Exceptions the owner decided: work whose design is already decided and merged runs in order without a go per step (one line when it starts); refactor PRs and docs, CI or test-only PRs that change nothing visible merge themselves once CI is green and the review has no open findings.
2. **Bugs: failing test first.** Write a test that reproduces the bug and fails, then fix it. *Why: so the bug cannot come back.*
3. **Green CI before the merge card.** Type check, unit tests, smoke and build must pass. *Why: a merge triggers a release to his devices.*
4. **Code review before the merge card.** Run `/code-review` on the PR and fix what it finds.
5. **One concern per PR; small fixes batched.** Docs-only and non-visible PRs merge without a release or version bump.
6. **A PR thread only merges; releases are batched (owner, 2026-12-14).** After the owner's merge card the thread merges and does not bump the version. A separate release thread (skill `batch-release`) releases after 3 merged PRs, at most 1 hour after an unreleased merge, or when the owner says so. *Why: one release per batch, and no version collisions.*
   **Merging:** use `gh pr merge <n> --auto --squash` (never plain merge) once the merge card is approved, or straight away for PRs that merge themselves. GitHub waits for `check` and `webkit` and merges when green. If the PR is behind or conflicts, run `git fetch origin main && git merge origin/main`, push, and auto-merge continues. Do not poll.
7. **Only the release thread changes the version, and it re-reads `main` just before doing so** (reading `main` for the free version is not merging it in: rule 16). Parallel threads collide on versions (0.3.41 was used twice).
8. **Model and effort:** Sonnet medium for small fixes (default), Sonnet high for new features, Opus high for design, big refactors, or bugs that failed twice, Haiku medium for read-only or mechanical lookups. Details: [model guide](docs/design/model-and-effort.md).
9. **Do not use words the UI does not need.** The product says "Forma space" (not canvas or board). Keep the UI vocabulary small.
10. **Whoever merges a PR updates only their own line in `docs/progress.md`, in the same PR.** *Why: no separate thread, no extra CI or merge, and the page stays true.* Do not rewrite the whole page. It is the short "now" page; finished work moves to [docs/progress-history.md](docs/progress-history.md).
11. **Reference apps: study first ("REA").** The owner's term for reverse engineering anything: before copying how XMind, OneNote or similar behaves, find out how it really works (docs, sources, behaviour) and write findings in `docs/`. Look in [docs/research/README.md](docs/research/README.md) first (the index of every app already studied, by topic and by app) and add a line there when you finish. Do not commit decompiled sources, APKs or screenshots of other apps; write the findings in your own words. *Why: he wants the same feel, not a guess.*
12. **Smoke tests drive real input.** `smoke/map.mjs` uses a real mouse and CDP touch, so changes to gestures, selection or drag need a smoke check, not only unit tests. `PART=<words> npm run smoke` runs matching parts only.
13. **Every feature must work on desktop and on a phone in portrait (touch). Phone = capture + view, desktop = big reorganising.** Touch rules (long-press 300 ms / 8 px, 44 px touch areas, portrait only) apply to every feature. Anything visible to him goes out as a release he tests through BRAT.
14. **Do not mark a task done from memory.** Notes here and in design docs go stale. Check the repo, `git log` and the `docs/progress.md` first.
15. **The merge card names the likeliest thing to break and where to try it** (desktop and phone portrait). Fill the PR template (`.github/pull_request_template.md`); its "Where to try it" and "Release note" sections feed the card and the release.
16. **Do not merge `main` into a branch just to bring it up to date.** The repository does not require an up-to-date branch, and every such push reruns the whole check (about 26% of branch runs were these). Merge `main` in only when GitHub says the branch conflicts or the PR needs something that just landed. *Why: it costs every thread minutes and machine time; a clash that two green PRs cause together shows on `main`'s own check right after the merge, and is reverted fast.* ([ci-speed-2.md](docs/design/ci-speed-2.md) C1.)
17. **Put a check where it is cheapest.** A check that only calculates (no real mouse, touch or layout) is a unit test (`src/**/*.test.ts`, about 0.1 s, no browser); a smoke part is for real input and real layout. A new smoke part takes 3 s or less (`ci.smoke.partSecondsMax` in `maintenance/budgets.json`; slower ones are named in the job summary), and the same thing is not repeated at every zoom unless the zoom is what is tested. A new part is added without touching `smoke/part-times.json` (it counts as a median part); refresh the file now and then with `node smoke/weigh.mjs <run id>`. ([ci-speed-2.md](docs/design/ci-speed-2.md) D3.)

**Repo skills** (`.claude/skills/`): `write-pr`, `merge-pr`, `batch-release`. Read one only when you do that job.

**Old links:** PR numbers up to #166 and links to `wander-yd/forma` in the docs come from an earlier private repository and do not open for others. Treat them as history, not as something to follow.

## Commands

Run everything from `obsidian-plugin/`. Node 22.

| Task | Command |
|---|---|
| Install | `npm ci` |
| Type check | `npx tsc --noEmit` (alias `npm run typecheck`) |
| Lint | `npm run lint` (Obsidian plugin rules, config in `lint/`; it installs its own TypeScript 5 because the plugin's TypeScript 7 has no JS API) |
| Unit tests | `npm test` (esbuild bundle, then `node build/test.cjs`; tests are found automatically: any `src/**/*.test.ts`, no list to edit; `obsidian-plugin/test-floor.json` fails the build if the count drops) |
| Smoke (browser, Playwright, parallel) | `npm run smoke`. Serial: `npm run smoke:serial`. First time: `npx playwright install chromium` |
| Build | `npm run build` (produces `main.js`) |
| Health report | from the repo root: `node maintenance/health.mjs` (file sizes, CI time, which periodic review is due; report only, see [maintenance/](maintenance/README.md)) |

CI (`.github/workflows/check.yml`) runs type check, lint, `npm test`, the cache check and smoke on every push that touches `obsidian-plugin/`. Roughly 2 minutes.

**Release (done by the release thread, see rule 6):** change `version` in **both** `obsidian-plugin/manifest.json` and the root `manifest.json` (they must match, or the release job fails), and keep `obsidian-plugin/package.json` in step. When that lands on `main`, `.github/workflows/release.yml` runs smoke and build, then publishes a GitHub release named by the version. BRAT picks it up. Current version is in `obsidian-plugin/manifest.json`.

## Code map

`obsidian-plugin/src/`: `space/` (the shared map engine: viewport, gestures, typing, drawing, links, node drag; `space/objects/` registers the note box, in-place board and Sprint box), `cards/` (the one set of card drawing), `ui/` (shared touch helpers), `note/` (notes and Markdown; `note/syntax/` owns the `[[` and `<!--` grammar), `mapview/` (map modules that draw the space objects), `board/` (Kanban), `sprint/` (Sprint rules and box), `planner/` (Daywheel), `attach/` (attachments, early), `store/` (one document per map file, shared by every tab and window: `MapStore`, `MapStores`), `core/` and `obsidian/` (shared engine and Obsidian glue), plus flat modules for paste, drag, drop, selection and layout, each with a `*.test.ts` beside it. `src/boundaries.test.ts` fails when a layer reaches where it should not, and it finds the files that only calculate (no page, no Obsidian at run time) by itself and keeps them in `obsidian-plugin/calc-files.json` (a difference fails; regenerate on purpose with `UPDATE_CALC=1 npm test`). Files that only calculate stay out of drawing code. Smoke tests are in `smoke/` and drive a real browser with a fake Obsidian.

## Design documents and progress

The repo copies are the source of truth (Claude artifacts are reading copies for the owner and other tools cannot open them). Each file starts with a status line. Update the file and `docs/progress.md` when work changes status.

| Document | Status |
|---|---|
| [docs/progress.md](docs/progress.md) | Live, short: open work only. Start here. Finished work: [docs/progress-history.md](docs/progress-history.md). |
| [maintenance/](maintenance/README.md) | Live: module boundaries, speed budgets, review log, health report. Periodic reviews follow the owner's generic flows. |
| [docs/research/README.md](docs/research/README.md) | Live: index of reference apps studied (by topic and by app). Read before any REA, add a line after. |
| [docs/research/architecture-routes.md](docs/research/architecture-routes.md) | Research 2026-12-16: routes (plugin, web shell, Tauri, Capacitor, Electron), Markdown storage, own navigator, tab names, start-up speed, sync. Decided: plugin first plus a web version trial; tab names automatic plus rename by hand; a search copy so Obsidian's search and tags reach Forma (each needs its own plan and go); Notebook Navigator as it is for now, no fork and no own navigator yet; sync stays with Syncthing and the merge gets a save-id check so it no longer depends on it. All five choices made; nothing built yet. |
| [docs/research/language-and-gpui.md](docs/research/language-and-gpui.md) | Research 2026-12-16: switch language or framework (React, Rust + GPUI), GPUI components, AI porting of libraries, personal code library; measured timings for big maps. Decided: no switch of language or framework; fix the redraw instead (timing tests for big maps, then draw only the Nodes and lines on screen; each needs its own plan and go). No personal code library for now (a list of reusable parts is in section 7). |
| [docs/design/draw-visible.md](docs/design/draw-visible.md) | Design 2026-12-16 (V2 of the speed plan): draw only the Nodes and lines on screen (plus a margin), add more when the view moves, layout stays whole. Steps V3a (calculation) and V3b (drawing) built 2026-12-16: 2,000 Nodes at 100 % redraw in about 20 ms desktop, 80 ms phone sim (target met). Next: V4 only with its own plan and go. |
| [docs/design/big-map-open.md](docs/design/big-map-open.md) | Design 2026-12-16 (V4 of the speed plan): measured where big maps are still slow (re-measuring every title on every redraw; first open and zoomed-out views draw everything). Order V4a remember title sizes, V4b measure each word once, V4c simpler look when zoomed far out (owner chose A: grey bars only where words are unreadable). All three built 2026-12-16. |
| [docs/design/speed-review.md](docs/design/speed-review.md) | Review 2026-12-16 (docs only): the whole source read and measured for speed beyond V1-V4. After V3b one edit on a realistic 2,000-Node map is still slow because of title measuring (V4a), reading every note box for link counts on every redraw, and compressing the file before the frame; also undo memory, boards rebuilt on every redraw, other Forma files read after each open. Small steps Q0-Q9 with model and effort (section 5). Nothing built; each step needs its go. |
| [docs/design/incremental-redraw.md](docs/design/incremental-redraw.md) | Decided 2026-12-17 (owner go for I1-I6): keep unchanged elements on the page instead of rebuilding everything near the screen on every redraw, no layout when the file did not change, Sprint box key from what it reads, then maybe lay out only changed branches. I1 (the draw check: every incremental redraw equals a full one, unit fuzz + every smoke page), I2 (unchanged elements stay on the page; space objects say what they are drawn from with `keyOf`; section 13), I3 (moved Nodes only moved, section 14), I4 (a click, hover or arrow key draws the last layout again, `draw(onlySelection)`; section 15) and I5 built; I6 not built (measured under its bar). I7 (undo and save) is in [undo-save-shared.md](docs/design/undo-save-shared.md). |
| [docs/design/undo-save-shared.md](docs/design/undo-save-shared.md) | Decided 2026-12-17 (I7): undo and save without copying the whole map at every edit. Today one edit turns the whole map into text four times, parses it once, compresses it after the frame and again when idle. New way: one frozen snapshot that shares every unchanged part with the one before (`share`, `thaw`); an undo step and a save both point at it; files stay byte-identical. Owner go 2026-12-17. Steps I7a (module and comparison tests: built, `src/store/snapshot.ts`; section 14), I7b (undo and "did it change?" on snapshots, with a fuse that falls back to the old way: built, `src/store/livesnap.ts`, `MapStore.snapshot()`; idle packing of undo steps removed; section 15), I7c (the save is handed the snapshot and makes its text after the frame, `Saver.save(doc, sheets)`; when the fuse goes the map is saved again, and a file hidden or closed is compared first; section 16; merged #238). I7d not built (measured under its bar); I7e needs its own go. |
| [docs/design/grey-boards.md](docs/design/grey-boards.md) | Design 2026-12-16 (P1 + P2 of the speed review, section 10.5): keep note box, board and Sprint box sizes on the device (not in the file) so an open measures none of them; boards and Sprint boxes drawn as grey shapes when zoomed far out. Owner chose A (grey outline). G1 (PR 206), G2 (PR 207) and G3 (grey outlines, 2026-12-17) built; section 9 says what G3 does. |
| [docs/design/ui-ux-review.md](docs/design/ui-ux-review.md) | Review 2026-12-16 (docs only): menus, keys, bars, boards, Sprint box and phone screens checked in the source and in the smoke build; about 30 findings ranked by daily feel, 7 owner choices (section 3, three with mockups), small PRs in three lanes (section 5: U1-U6, W1-W5, K1-K4). Nothing built; each step needs its go. |
| [docs/design/web-shell.md](docs/design/web-shell.md) | Plan 2026-12-16 (W0), owner go given for the whole trial: a web version around the same map, opened in Chrome on a folder of `.forma` files, to measure phone open time against Obsidian. Plugin unchanged, no release. Steps W1-W3. |
| [docs/design/model-and-effort.md](docs/design/model-and-effort.md) | Decided |
| [docs/design/thread-lifecycle.md](docs/design/thread-lifecycle.md) | Decided |
| [docs/design/note-editor.md](docs/design/note-editor.md) | Decided, in progress (PR 4 done; next: PR 5 or 8) |
| [docs/design/attachments.md](docs/design/attachments.md) | Waiting on the owner's answers |
| [docs/design/free-attachments.md](docs/design/free-attachments.md) | Decided 2026-12-15: pictures and files straight on the Forma space (no note box), PRs F1-F5. F1 (free picture) in PR 165. Next: F2 and F4 after go. |
| [docs/design/file-sync.md](docs/design/file-sync.md) | Decided 2026-12-15: one document per file (tabs and pop-outs), compare disk before save, reload on outside change, merge when both devices changed (Syncthing). Rules FS1-FS16; PRs N4, N5, N5b. N4 (one shared document per file, `src/store/`), N5 (reload, compare before save) and N5b (merge, Syncthing conflict copies, read-only copies) built. |
| [docs/design/kanban.md](docs/design/kanban.md) | Desktop file Board shipped in 0.4.5 (#63); the whole-file Board tab was deleted 2026-12-15 (history only) |
| [Object-level Kanban](docs/design/kanban-per-object.md) | In-place design, acceptance criteria and PR sequence. Check progress for the active phase. |
| [docs/design/kanban-branch-to-card.md](docs/design/kanban-branch-to-card.md) | Decided 2026-12-15: a map Node branch rested on a board card becomes its subtasks (a Ref-marked Node stays Reference). Next: K1-K2 after go. |
| [docs/design/internal-links.md](docs/design/internal-links.md) | Decided 2026-12-14 (note editor PR 8). Next: PR 8a after go. |
| [docs/design/kanban-notebox-roundtrip.md](docs/design/kanban-notebox-roundtrip.md) | Decided 2026-12-14 (in-place Kanban PR 6). Check progress for the active step. |
| [docs/design/phone-experience.md](docs/design/phone-experience.md) | Partly outdated (notes part replaced by the note editor design) |
| [docs/design/phone-notes.md](docs/design/phone-notes.md) | Decided 2026-12-14: phone note page as a half sheet (read first, tap text to type), touch tools, boards as a list; notes first (P1-P5). P1 (note page, read only) done in PR 132; P2 (type in the page, note editor PR 5) merged in #139; P3 (touch tools) merged in #145; P4 (add pictures and files) merged in #154; P5 (quick capture editor) merged; P6 (board list on the phone) PR open. Next: P7. |
| [docs/design/sprint-view.md](docs/design/sprint-view.md) | Decided 2026-12-14 (10 answers). S1 (#95) and S2 (#102) merged, S3 (End Sprint, past Sprints) in progress. Next: S4 after go. Research: [docs/sprint-findings.md](docs/sprint-findings.md) |
| [docs/design/sprint-module.md](docs/design/sprint-module.md) | Decided 2026-12-14: Sprint as a box in the Forma space (one box per Sprint), the full-screen tab goes. M1 merged (#114); next M1b (rows by area), then M2. |
| [docs/design/sprint-lanes.md](docs/design/sprint-lanes.md) | Decided 2026-12-15: lanes in a Sprint box (card to lane changes only the box; lane to subtask moves the Node). SL1 (menu, rows) and SL2 (drags) built. |
| [docs/design/search.md](docs/design/search.md) | Decided 2026-12-15: find a Node or note box by its words and go there (Ctrl+F, phone toolbar button), this space first. S1-S4 built (core, Ctrl+F box, phone button, all Forma files); check progress for what is next. |
| [docs/design/tags.md](docs/design/tags.md) | Decided 2026-12-15: Tags on Nodes for filtering search (XMind `labels` field, automatic colours, chips on map and cards, AND filter, `@tag` in capture). Next: T1 after go. |
| [docs/design/typing-tags-priority.md](docs/design/typing-tags-priority.md) | Design 2026-12-15: hover keys for priority, status and tags (desktop) and typing `@tag` / `!1` in Node titles, note boxes and cards. Decided: `@` only, picked word leaves the text. Next: PRs I1-I3. |
| [docs/design/highlight-colours.md](docs/design/highlight-colours.md) | Decided 2026-12-15: coloured highlights (cell palette + No colour), a pasted highlight keeps its own colour (white too), format bar beside selected words (desktop) and above the keyboard (phone). Next: H1 after go. |
| [docs/design/top-toolbar.md](docs/design/top-toolbar.md) | Decided 2026-12-15: a fixed format toolbar at the top of the Forma space (desktop), like OneNote's Home ribbon, always shown, next to the bar beside selected words. Since 2026-12-16 it shows the selection's buttons (Sibling, Child, Edit, Status, Priority, Tags, Branch, More) while nothing is typed, and the format buttons while typing. |
| [docs/design/file-name-follows-root.md](docs/design/file-name-follows-root.md) | Design 2026-12-15: the `.forma` file name follows the central Node (rules FN1-FN17, PRs FN1-FN2). Decided: only files named `Untitled…` or like the central Node follow. Next: FN1. |
| [docs/design/page-space.md](docs/design/page-space.md) | Design 2026-12-18: page-style Forma space (title top left = file name both ways, date, no central Node; old maps unchanged). New space = page, command New mind map; Turn into page keeps the whole map on the page. Steps PG1-PG4b, each after go. PG1 built (PR open). |
| [docs/design/page-tree.md](docs/design/page-tree.md) | Design 2026-12-19: OneNote-style page list on the right of each Forma space (this folder's Forma files, subpages, order by hand); Notebook Navigator keeps the folders. Owner chose: subpages only marked in the file (`formaTree`), files do not move. Steps PT1-PT7, each after go. |
| [docs/design/map-levels.md](docs/design/map-levels.md) | Design 2026-12-18: navigating levels of a big map without keeping two copies of a Node (RA in Academic and an RA file). Options A go into a level in one file (builds on O1), B a door Node to another file, C a live mirror; REA of Workflowy, Logseq, Roam, Obsidian, Notion, XMind, MindManager, Heptabase. Owner chose B (door to a file); tasks behind a door count as master map (LV4). LV2 (door: `formaDoor`, ↘N mark, open in the same tab, path up, Alt+↑ / Alt+↓; section 10) and LV3 (Move to its own file / Bring back into this map, no undo step: undo belongs to one file; section 11) built; LV4 needs its own go. |
| [docs/design/master-behind-doors.md](docs/design/master-behind-doors.md) | Design 2026-12-19 (LV4): Sprint boxes, boards and quick capture read the files reached through doors from the master map ("joined" read-only sheet, never saved) and write each change to the file the Node lives in; cross-file drags refused; no `.forma` change. REA: Obsidian Tasks, Dataview, MindManager roll-up, Jira. Owner chose (section 6): a card change behind a door is taken back with Undo on the notice; Ctrl+Z never reaches into the other file. Steps LV4a-LV4e, each after go. |
| [docs/design/path-bar.md](docs/design/path-bar.md) | Decided 2026-12-18: owner chose one path bar and ↑ one level only; for every level (files reached by doors, central Node, Floating, Nodes inside), like File Explorer and VS Code: click a step to go there, a › dropdown lists what is inside (replaces the second tab row proposed in floating-nav.md), ↑ / Alt+↑ goes up one level and only leaves the file at its top; phone one 44 px row, tap the last step for a list, long-press ↑ for the way up. Steps PB1 (desktop, built 2026-12-18), PB2 (phone) after go. |
| [docs/design/top-bar-display.md](docs/design/top-bar-display.md) | Design 2026-12-20, docs only: the Level row (not "tabs") follows the level: it lists what is inside where you are, on one row with the path; the path starts in this file (Obsidian shows the file path); a Display panel on the right of the bar (Hide Done, filters by status, priority, tag; this tab only, never in the file). Owner decided the Level row (level 1 = the file's top-level things), the path (starts with ⌂, no ↑ button) the Hide Done rules, and filters hide like Hide Done (section 9). Decided, nothing built. Steps TB1, HD1-HD3, each after go. |
| [docs/design/note-preview.md](docs/design/note-preview.md) | Decided 2026-12-15: a page icon on Nodes that hold a note and a hover window with the whole note (desktop), tap on the phone; a click on the icon lets you type in the window. Next: NP1-NP4. |
| [docs/design/outline-view.md](docs/design/outline-view.md) | Decided 2026-12-16: very tall branches. Order O1 (show one branch, main-branch tabs, fold to level), O2 (outline side panel, look and jump), O6 (minimap); columns for one branch later. O1 built (PR open); next: O2 after go. |
| [docs/design/node-title-editing.md](docs/design/node-title-editing.md) | Decided 2026-12-16: option A, desktop Node titles use the note box editor (title mode); phone keeps the text box plus B, I, 🔗 buttons. Order A1 (table editor, from PR 88; merged), A2 (all titles; merged #172), A3 (links open, Add link…, phone buttons; PR open). |
| [docs/design/year-view.md](docs/design/year-view.md) | Decided, not started |
| [docs/design/planner-views.md](docs/design/planner-views.md) | Decided 2026-12-14: one date range per Node (`formaDate`), read by all future planner views; R8 keeps 3 hooks (K1-K3). No code yet; the rest is decided when built. |
| [docs/design/code-architecture.md](docs/design/code-architecture.md) | Decided 2026-12-14: small-step refactor. Current code map, target module layout, PR order R0-R10 (section 7). |
| [docs/design/archive/note-code-review.md](docs/design/archive/note-code-review.md) | Outdated, history only (refactor is done) |

The old OneNote note-box spec (written for 0.3.11) is outdated and was not copied here. `docs/HANDOVER.md` is older background.

## Words

The UI says **Node**; code and the `.forma` format say **topic** (XMind's word). Same thing. Word list and words to avoid: [docs/glossary.md](docs/glossary.md).

## Product decisions

Settled choices (one dated line each) are in [docs/decisions.md](docs/decisions.md). Do not reopen them unless the owner asks; add a line when he decides something new.

## Do not

- Do not skip, disable or delete a test to get green.
- Do not publish a release or bump the version for a docs-only change.
- Do not rewrite or force-push `main`.
- Do not start work the owner has not said go to, even if a design doc looks ready.
