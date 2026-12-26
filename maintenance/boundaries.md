# Module boundaries: what is enforced, where

Status: 2026-12-16, checked against `main` at 07b28bb. The rules live in tests, so `npm test` fails when one breaks. This page only says where each rule is, so a new thread or another AI finds them without reading every test. When a rule changes, change the test first, then this page.

## Import rules (`obsidian-plugin/src/boundaries.test.ts`)

| Layer (under `src/`) | May not import | Why |
|---|---|---|
| `core/` | any screen or feature folder, `obsidian` | the shared engine runs with no page and no host |
| `space/` | `view.ts`, `mapscreen.ts`, `cards/`, board/Sprint tab views, `planner/`, `mapview/`; `obsidian` only as a type | the map engine knows no object kind and no host |
| `cards/` | screens, `mapview/`, `space/`, `ui/`, `planner/`, `obsidian` | one set of card drawing for boards and Sprint boxes |
| `ui/` | screens, `mapview/`, `space/`, `cards/`, `board/`, `sprint/`, `planner/`, `obsidian` | shared touch and dialog helpers, usable by any shell |
| `vault/` | screens, `mapview/`, `space/`, `cards/`, `ui/`, `board/`, `sprint/`, `planner/`, `obsidian` | file logic without the host |
| `mapscreen.ts` | `view.ts`, `obsidian` | the map screen is shared by the plugin and the web version |
| `screen/` | `view.ts`, `mapscreen.ts`, `obsidian`, another file of `screen/` (except `parts.ts` and `shell.ts`, types only) | one job of the map screen per file; `mapscreen.ts` makes each part and hands it only what it names (`ScreenParts`) |
| `note/syntax/` | anything but itself, `note/fill`, `note/tablesize` | one grammar for `[[`, `![[` and `<!--` markers |
| all of `src/` | test files, `smoke/` | the bundle must not carry them |
| `web/` | `obsidian` at run time, the whitelisted Obsidian files, tests, `smoke/`; nothing in `src/` imports `web/` | second shell, docs/design/web-shell.md |

**Calculation files** (no page, no Obsidian at run time, import only each other or `core/`): computed by the test and kept in `obsidian-plugin/calc-files.json`. A file that starts touching the page drops out and the test fails. Regenerate on purpose with `UPDATE_CALC=1 npm test`. Board calculations never import Sprint.

**Obsidian whitelist:** the files that import `obsidian` at run time. The list may only shrink.

## Rules owned by other tests

| Rule | Test |
|---|---|
| Map view modules do not import each other | `src/mapview/mapview.test.ts` |
| Only the viewport writes pan and zoom (`tx`, `ty`, `scale`) | `src/space/viewport.test.ts` |
| No `[[` or `<!--` regex outside `note/syntax/` | `src/note/syntax/syntax.test.ts` |
| Only the gestures (and the pen while drawing, `space/inkpen.ts`) pan and pinch; what gestures may not use | `src/space/gestures.test.ts` |
| What drawing may not do; what the view may not draw | `src/space/render.test.ts` |
| Space object kinds registered once; no kind named in drawing or gestures | `src/space/objects/objects.test.ts` |
| Card marks stay inside `cards/` | `src/cards/cards.test.ts` |
| The UI never says "topic" | `src/wording.test.ts` |
| The missing look, reading a picture's own size and the words of a file card only in `src/attach/` | `src/boundaries.test.ts` |
| PDF.js is called only in `src/attach/pdfpages.ts` | `src/boundaries.test.ts` |
| Each part of saving a map (`store/savedfile.ts`, `docsaver.ts`, `filetitle.ts`, `incoming.ts`) sees `FileSaver` and the other parts only through `store/saverparts.ts`; an open map is written in `savedfile.ts` only | `src/boundaries.test.ts` |
| Days (YYYY-MM-DD) are counted in `src/core/days.ts` only | `src/boundaries.test.ts` |
| Obsidian platform traps (pop-out windows, iOS regex, floating promises) | `npm run lint` (`obsidian-plugin/lint/eslint.config.mjs`) |
| Test count never drops | `obsidian-plugin/test-floor.json` |

## Working rules that are not tests

- **One thread at a time** on `mapscreen.ts`, `view.ts` and `viewhost.ts` when a step moves code in them (refactor steps, the one-document-per-file store). Say so in the plan and in `docs/progress.md`; other threads wait.
- **File sizes:** report only, `node maintenance/health.mjs sizes` against `budgets.json`. A file over its ceiling is a reason to look at it in the next code review, not to split it by line count.

## Known gaps (from reviews; check before relying on them)

- `board/` and `note/` mix calculation and page files in one folder; the calc list covers them, the folder rules do not.
- Phone paths have fewer smoke parts than desktop paths.
