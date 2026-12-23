# Daywheel phone keyboard checks

Keyboard and scroll bugs in the activity panel only show with a real screen layout, so the unit tests
(fakedom, no layout) can't see them. Two checks cover that.

## 1. Smoke test (automatic)

`npm run smoke` opens `harness.ts` in Chromium at the bug-report phone's size (411×917) with a fake keyboard
(40% of the screen) and fake Capacitor keyboard events. For every kind of text field in the panel (Today,
hour rows, Quarter rows, Next Day, and any new field made with `ActivityPanel.textField`), and for each way
Obsidian may shrink its box (before, after, or in steps around "keyboard did show"), it opens the keyboard
and checks the field is fully visible above it. It also taps other fields while the keyboard is up, and
checks Back lets the field go.

The same run then opens `app.ts`: the whole Daywheel screen (`src/planner/app.ts`) in a plain web page, with
in-memory files and no Obsidian. It checks the clock and panel are drawn, typing in Today saves the day file,
Next day changes the date, coming back on screen re-reads a file that changed, a day file changed elsewhere
(today's and yesterday's) is never overwritten and a message says so, and closing stops listening
(`SMOKE_APP_SHOT=<file.png>` saves a screenshot of it).

Its waits (and the map test's) run on a Playwright page clock that is moved ahead instead of slept through, so the whole
smoke run takes about half a minute: `await page.waitForTimeout(450)` moves the page clock 450 ms ahead (firing every timer due in that time, in order), so the plugin's own
double-click window, tap guard and reveal delay behave the same. `SMOKE_REAL_TIME=1` sleeps for real (when debugging a timing bug).
`run-all.mjs` (`npm run smoke`, and the release workflow) runs the map test in 4 slices at once (`SHARD=<i>/4`: every 4th part); it fails if the slices together did not run every part.
CI does not use `run-all.mjs`: `.github/workflows/check.yml` runs the slices on a few machines, each running its own side by side (see section 6).
The parts that time the page ("speed", "performance") run alone after the slices (`SMOKE_PERF=skip` / `only`). Each part prints how long it took.

It runs on every push (`.github/workflows/check.yml`), and the release workflow publishes nothing if it
fails. To run it locally: `npm ci`, `npx playwright install chromium` once, then `npm run smoke`
(`PLAYWRIGHT_CHROMIUM=<path>` to use a Chromium that is already installed; `SMOKE_SHOT=<file.png>` saves a screenshot).

## 2. Phone checklist (about 30 seconds, after each panel update)

Open the Daywheel with the keyboard down each time:

1. Tap **Today**: the keyboard opens and Today stays visible.
2. Tap an **hour row** near the bottom of the list: it scrolls up above the keyboard.
3. Tap a **Quarter row** (🔆 Q…): it stays visible above the keyboard.
4. Scroll to the end and tap **Next Day**: it stays visible above the keyboard.
5. Press **Back**: the keyboard closes, no gap is left under the list, and the bottom bar is back.

## 3. Map view smoke test (automatic)

`npm run smoke` also runs `map.mjs`: the real map view (`src/view.ts`) in Chromium, with `fake-obsidian.ts` in place
of Obsidian (menus are recorded instead of drawn, files and the clipboard are kept in memory). With real mouse and
touch input it checks, on a desktop and on a phone: what the right-click menu, the dark selection menu and the ⋮
menu offer for each kind of topic (central, main, sub, note, empty space), that their items work, and what copy,
cut, paste, duplicate, delete, undo and redo do, including text from another app (a note on empty space, child
topics under a topic, added into a selected note), Paste as separate notes, the paste options chip (re-paste
another way as one undo step, Set as default paste). Right-clicks are fired in Windows' order (button up, then the
menu). It also checks box selection: a mouse left-drag on empty space (live, touching is enough, Ctrl adds, the
map scrolls at the edge), a right-drag that pans, and on the phone a 300 ms hold then drag (a quicker move pans),
the multi-select bar that opens at the second selected topic and stays until Done, and that its buttons and
Back to note act on every selected topic.

It also checks the new note made by double-clicking (desktop) or double-tapping (phone) empty space: it opens empty with the caret in it
at the spot, typing keeps it, one undo removes it, an empty one leaves nothing behind, and a double-click on a topic or a note still edits that one.

## 4. Phone parts on WebKit (automatic, CI only)

`.github/workflows/check.yml` has jobs `webkit-daywheel` and `webkit-map` (3 slices), behind a gate job named `webkit`, that run `smoke.mjs` and the phone parts of `map.mjs` on Playwright's WebKit
(`SMOKE_BROWSER=webkit`, see `smoke/engine.mjs`). WebKit is the engine under Safari and every browser on an iPhone, and it draws and handles
touch differently from Chromium. It is not an iPhone: it does not replace a check on the real device.
WebKit has no Chrome DevTools protocol, so a part that sends touch with `Input.dispatchTouchEvent` skips itself there (it still runs on Chromium);
the run fails if fewer than 6 phone parts passed. `WEBKIT_KNOWN` in `smoke/engine.mjs` lists the parts that fail on WebKit today and why (they still run, a failure is printed as known, and a pass fails the job until the part is taken off the list). Run it locally with `npx playwright install webkit`, then `SMOKE_BROWSER=webkit node smoke/map.mjs`
(`PART=<words>` picks parts). A separate unit test, `src/note/css.test.ts`, guards that no style inside a note's foreignObject uses position,
transform or opacity (WebKit draws such HTML in the wrong place, bug 23113).

## 5. Web version smoke test (automatic)

`smoke/web.mjs` opens the web version (`web/shell.ts`, docs/design/web-shell.md) in Chromium over the browser's own private folder (OPFS: the
same folder handle API as a folder a person picks; Playwright cannot use the system's folder picker). It serves the page from `http://localhost`
(OPFS needs a secure context). Real mouse and touch input: open a folder, open a space, type a Node and have it saved, the right-click menu with a sub menu,
a reload that brings the same space back, a Syncthing conflict copy merged and removed, a file changed elsewhere read in, a half-written file refused and
the last good version restored, a link into a folder not looked at yet, an edit and its undo leaving the same saved content, and a phone-sized page
(list over the map, 44 px touch areas, the menu by tap). `smoke/web.ts` is the page side (in CI the shell's memory of the folder is a stand-in, because Playwright's headless Chromium there ends its whole process when a page reads a stored folder handle back from IndexedDB; run locally, the real IndexedDB path is used); `SMOKE_SHOT=<file.png>` saves a screenshot of the phone page.
`npm run smoke` runs it beside the other smoke tests.

## 6. How CI runs it (parallel jobs)

`.github/workflows/check.yml` runs these jobs at once (design and numbers: `docs/design/ci-speed-2.md`):

| Job | What it runs |
|---|---|
| `static` | type check, lint and unit tests side by side, build, web build, `ci-cache-check.mjs`, `plan.mjs --check`; counts the map parts for the gate |
| `smoke (i)` | `node smoke/ci-slices.mjs i/4`: this machine's slices of the map test, side by side. The slices are `ceil(parts without the timed ones / partsPerShard)`, shared out over `ci.smoke.machines` machines (`maintenance/budgets.json`) |
| `timed` | alone on a machine, one after another: the timed parts (`SMOKE_PERF=only`), the Daywheel test, the web version's test |
| `webkit` | `node smoke/ci-slices.mjs webkit`: the Daywheel test and the map's phone parts on WebKit (`ci.smoke.webkitShards` slices), side by side, and a check that each part ran once |
| `check` | the gate with the name the repository's ruleset requires: it waits for `static`, `smoke` and `timed` and fails when one failed or was cancelled (a skipped job does not fail it). `webkit` is the other required name and waits for nothing |

A run takes at most 7 machines at once. GitHub gives 20 at once, so about three pushes run side by side without waiting; when it took 17, the second push already waited. A new part adds little until a slice is full (`partsPerShard`): then there is one more slice on one of the same machines (`plan.mjs --check` warns past 3 a machine: then add a machine). The Chromium slices are cut by how long each part takes (`smoke/part-times.json`, written by `node smoke/weigh.mjs <run id>...` from the logs of finished runs): each part goes to the slice with the least work so far, every slice makes the same choices, so each part runs in exactly one and the slices end together (cut by place they differed by 40 s). A part that is not in the file counts as the median one; a stale number only makes a slice a few seconds longer. The WebKit slices still hold every `n`-th phone part by place;
`SMOKE_EXPECT_TOTAL` fails a slice whose own count differs from the plan's, and `plan.mjs --check` (in `static`) proves the slices cover every part for the sizes the plan can pick. The shared browser set-up is `.github/actions/playwright`
(cache, system libraries with a time limit and retries, browser download only on a cache miss) for the Chromium jobs; the WebKit job runs in Playwright's own image (`mcr.microsoft.com/playwright:v<version>-noble`, the version must equal `package-lock.json`'s: the check says so) where WebKit and its libraries are already installed. `ci-cache-check.mjs` fails when the gate loses its name or a job it waits for, or a job loses its time limit.
Add a job to `check.yml` only with a line in the gate's `needs:` (the check says so). Parts that time the page go in the timed job automatically (their name has `speed` or `performance`).
