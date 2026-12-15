# Forma note code review

Dec 9, 2026 · @Andrew Low · read-only review, no code changed

**状态（12-11）：已过期，只作历史记录。** 重构（6 个 PR）已经做完，这里的计划不再代表代码现状。

> **以仓库里这份文件为准。** Claude artifact 只是给 Andrew 看的副本，其他 AI 工具打不开，也可能比这里旧。

## Summary

The bugs keep coming back because Forma throws away how a note was written when it becomes a map, then guesses it back. Converting a note to a map drops the list numbers, blank lines and indents; Back to note rebuilds the text from a rule of thumb. Each release since 0.3.6 tuned that rule, and each tune broke a neighbouring case: 0.3.17's "Back to note adds no numbers" is exactly what removed your numbers today.

The fix is to stop guessing. Keep the note's original text and each topic's own marker and spacing when it becomes a map, and print them back. Then test it with your real notes: note to map to note must give the same text, character for character. A second cause is that "what is a note" is decided in five places with five rules, which is why some notes have no Turn into mind map. One definition and one action list fixes that.

I reproduced all three of your bugs on the 0.3.19 code with a small script (section 2). No code was changed.

## What the recordings show, reproduced

I looked at stills taken once a second from your three clips (I can't play video), then ran the same steps on the 0.3.19 functions with a short script.

| Your report | Seen in the clip | Reproduced on 0.3.19 | Cause |
| --- | --- | --- | --- |
| Numbering disappears after Turn into mind map and back | Note with items 1. to 7. becomes a map; Back to note shows the 7 lines with no numbers | `"Title\n1. A\n2. B\n3. C"` comes back as `"Title\nA\nB\nC"` | Back to note prints a flat list of one-line topics as plain lines (0.3.17 rule), whatever the note had |
| No Turn into mind map on some notes | One-paragraph note ("And the workflow will be I braindump…"): menu has only Cut, Copy, Paste, Duplicate, Delete, Select, Copy as outline | Menu check returns false for a note with only a first line | `canTurnIntoMap` needs a second line; a wrapped one-paragraph note has none |
| No option to turn into a single topic | Same menu | Confirmed: no such action exists in the code | Never built |
| Spacing disappears on the way back | Three paragraphs with blank lines between; after Turn each paragraph into a topic and Back to note, all lines are packed together | `"A\nB\n\nC\n\nD"` comes back as `"A\nB\nC\nD"` | Blank lines are dropped when the map is built and never stored |
| (not reported) Indented lines get numbers they never had | Not in the clips | `"Title\n  indented\n\tTabbed"` comes back as `"Title\n1. indented\n\ta. Tabbed"` | Indents are read as a list, then printed as 1. / a. |
| (not reported) New map overlaps the notes next to it | Clip 1: the 7 children are drawn to the left, on top of other notes, labels overlapping | Not scripted (drawing) | Map layout does not avoid other floating notes |

A nested list (`1. A / a. A1 / 2. B`) does come back the same, which is why the existing tests pass.

## Root causes in the code

Five causes sit under the bugs; the first two explain nearly every note bug since 0.3.6.

1. **The conversion is lossy, then guessed back.** `textToTree` (outline.ts) keeps only each line's words. The marker (`1.`, `a.`, `-`), the numbering style, blank lines and indents are thrown away. `branchToNoteText` then invents a format: numbers if any child has children or a note, plain lines if not. That rule cannot know what the note looked like, so any tune of it trades one bug for another.
2. **"What is a note" has five different answers.** `isNoteBox` (floating, no children, flag or a note), `canTurnIntoMap` (has a second line, any topic), `noteHasStructure` (parses the text twice to decide a menu item), `pasteIntoNote` (no children, flag not checked) and the view's `noteLines` each decide it their own way. A note is stored as Xmind's title plus `notes.plain`, split at the first line break, plus a `formaNote` flag. So the first line is special: its list marker is stripped on paste, and a one-line note looks empty to the menu.
3. **Menu items are gated by guesses, not by what the note is.** The right-click and ⋮ menus call `canTurnIntoMap` and `noteHasStructure` inline in view.ts. There is no single list of actions per kind of item, so a missing action (single topic) or a hidden one (one-line note) is easy to miss and has no test.
4. **The tests check tree shape, not your text.** outline.test.ts checks that text printed by Forma parses back to the same tree. It never checks that a note you wrote comes back as you wrote it, and it has no real notes from you, OneNote or Word in it.
5. **view.ts is 1,908 lines in one class.** Drawing, pointer input, menus, paste, the paste chip, the note editor and undo all live there. Behaviour in it can only be tested by hand in Obsidian, so fixes land there without tests and break later.

The release log shows the pattern: 14 releases (0.3.6 to 0.3.19) touched notes and paste, including a flip and flip back (0.3.12 split pasted text into notes, 0.3.13 undid it).

## What other tools do

The tools that don't have this bug keep the text as written and treat anything derived from it as a view. Forma does the reverse.

| Source | What it does | What Forma takes from it |
| --- | --- | --- |
| [Excalidraw text element](https://plus.excalidraw.com/docs/api/scene-content-schema) | Stores `originalText` (what you typed) next to `text` (what is drawn after wrapping). A label in a shape is its own text element joined to the shape by `containerId` / `boundElements`. | Keep the note's own text as the source; wrapping, title and map are derived. |
| [JSON Canvas spec](https://jsoncanvas.org/spec/1.0/) (Obsidian Canvas) | A text node is one `text` string in Markdown plus x, y, width, height. No title/body split. Groups contain nodes by position, not by a list. | One string for a note, not title + note. A future .forma export can map a note straight to a canvas text node. |
| [Lossless syntax tree pattern](https://github.com/oils-for-unix/oils/wiki/Lossless-Syntax-Tree-Pattern) (Roslyn, Swift libSyntax, prettier, recast) | The tree keeps every space, marker and comment ("trivia"), so the source can be printed back exactly. Style-preserving tools only re-print the parts that changed. | Each topic built from a note keeps its marker, indent and blank lines before it. Back to note prints those; only new or moved topics get generated markers. |
| [Obsidian Enhancing Mindmap](https://community.obsidian.md/plugins/obsidian-enhancing-mindmap) and similar plugins | The Markdown file is what's stored; the mind map is a view of headings and bullets, and the page warns it supports "a limited markdown format". | Confirms the direction. It also shows the limit: free paragraphs and blank lines are not modelled, which is the part Forma must add. |
| [Round-trip property testing](https://cis.upenn.edu/~plclub/blog/2023-12-07-round-trip-properties) | Test `parse(print(x)) == x` over many generated inputs, with a printer that always prints. | The test plan in section 7, run over your real notes and generated ones. |

Reddit and Stack Overflow searches found no thread on this exact problem (note to mind map and back losing numbers or spacing), and the Obsidian forum thread on editing a note as a mind map only asks for the feature. The practical answers come from the projects above.

## Reusable ideas from your other repos

Both repos are plain JavaScript, so what carries over is the pattern, rewritten in TypeScript, not the files. I read psycollagekit-prototype (the repo named psycollagekit was not reachable; this is the one your account has) and mom-birthday.

| From | Pattern | Use in Forma |
| --- | --- | --- |
| psycollagekit `menu.js` | Menu items are data: `it(label, key, fn, {sep, disabled})`, built by one function per kind of thing (card, piece, note, paper). | `noteActions(topic)` returns the list for a note, map or topic. The menu just draws it, and a test can check "every note offers Turn into mind map". |
| psycollagekit `papers.js` / `notes.js` | One object with a `kind` (kit, extra, note), drawn by kind. What sits on a board is worked out from position (`paperAt`, `notesOn`), never stored. | One `kind` for floating items (note, map, topic) instead of flags plus guesses. |
| psycollagekit `arrange.js` | Grid, row and stack that stay inside the paper they are on. | Place a new map, or several pasted notes, so they don't land on top of other notes (the overlap in clip 1). |
| psycollagekit `state.js` + `input/pointer.js`, `input/keys.js` | Shared state in one module, input handlers in their own folder. | The split of view.ts (section 6). |
| mom-birthday `tests/golden.mjs` | Golden files recorded once; "a refactor must never need --update; only a deliberate change" does. | The rule for the refactor PRs: golden note fixtures may not change unless the PR says why. |
| mom-birthday `bus.js` | A 14-line event bus so modules react to each other without importing each other. | `selection-changed`, `doc-changed` between the split view modules and the paste chip. |
| mom-birthday `float-toolbar.js` | One floating bar: `show({anchor, items})`, above the anchor, flipped below when there's no room, items as data. | The OneNote paste options row (queue item 3) and later a note toolbar. Forma's `placeMenu` already does the placing. |
| mom-birthday `storyboard-migration.js` | A one-time data move with a schema key and a backup of the old data. | Moving notes to the new stored form, and .xmind to .forma, with the original kept. |

The timeline snapping in mom-birthday (`snapTo`) fits the Daywheel, not notes, so I left it for that thread.

## Proposed module layout

Notes get their own folder of pure functions with no Obsidian in them, so every rule can be tested; view.ts becomes thin glue. Files under `planner/` are not touched (the Daywheel thread owns them).

| Module | Holds | Comes from |
| --- | --- | --- |
| `src/note/model.ts` | The one definition of a note: `isNote`, `noteText` / `setNoteText`, the stored form below. Every other file asks this module. | `isNoteBox`, `noteText`, `setNoteText`, `NOTE_FLAG` in outline.ts; the view's `noteLines` check |
| `src/note/parse.ts` | Text to tree, keeping each topic's marker, indent and blank lines before it. | `textToTree`, `textToMap`, `scan` in outline.ts |
| `src/note/print.ts` | Tree to text: stored markers and spacing first, generated ones only for new or moved topics; renumbers a list after a reorder in its own style. | `treeToOutline`, `branchToNoteText` |
| `src/note/convert.ts` | Turn into mind map, each paragraph or line a topic, one topic, Back to note, Turn into note. Pure, on the sheet. | `turnIntoMap`, `turnIntoNote`, `canTurnInto*` in paste.ts |
| `src/note/actions.ts` | `noteActions(topic)`: the menu list for a note, a map, a topic, as data. | The inline checks in view.ts `addOutlineItems` |
| `src/paste/clip.ts` | Copy, cut, paste, duplicate of topics (the Xmind rules). | First half of paste.ts, unchanged |
| `src/paste/external.ts` | Text from other apps: paste modes, split into blocks, paste into a note. | Second half of paste.ts |
| `src/format/forma.ts`, `src/format/xmind.ts` | Read and write .forma; read .xmind (import). | xmind.ts |
| `src/view/` (index, render, input/pointer, input/keys, menus, paste-chip, note-editor, bus) | The Obsidian view split by job, talking over a small event bus. | view.ts (1,908 lines) |

**Stored form of a note.** Today a note is Xmind's `title` + `notes.plain` + `formaNote: true`. Proposed: `formaNote: { text: "<the whole note, as typed>" }`, with `title` kept filled from the first line so other readers still see something. When a note becomes a map, its topics carry `formaSrc: { marker: "1.", indent: "\t", gapBefore: 1 }` and the map's top topic keeps the original text plus a fingerprint of the tree. Back to note on an unedited map returns the original text exactly; on an edited map it prints from the stored markers and spacing.

## Round-trip test plan

The headline test: for every sample note and every conversion, note to map to note gives back the same text, character for character, numbering and spacing included.

**Samples** (`tests/notes/*.txt`, one note per file):

- Your three notes from the clips (the numbered 1. to 7. note, the three-paragraph milestone note, the one-line workflow note), typed out from the stills.
- Numbered, lettered and roman lists, nested and flat; bullets `-`, `*`, `•`; checkboxes.
- Paragraphs with one and two blank lines between; indented lines with no markers; tabs and spaces.
- OneNote and Word pastes (`o` and `§` bullets, no-break-space indents); Chinese text; headings `#` to `###`.
- Seeded random outlines (a small generator, no new library) for the round trip only.

| # | Property | Catches |
| --- | --- | --- |
| P1 | Turn into mind map, then Back to note, gives the same text. Also for each paragraph, each line and one topic. | Lost numbers, lost blank lines, invented numbers |
| P2 | Map to note to map gives the same titles and shape. | Parser and printer drifting apart |
| P3 | After an edit on the map (rename, add a child, move a topic up), Back to note keeps every untouched line as it was and renumbers only the changed list in its own style. | Edits wiping the format |
| P4 | Every note with text offers Turn into mind map, each paragraph, each line and one topic; every map offers Back to note; every topic offers Turn into note. | Missing menu items |
| P5 | Paste as plain text, then read the note, gives the clipboard text exactly. Paste into a selected note appends without changing the lines above. | Paste losing text |
| P6 | Saving and reopening a .forma file, and importing an .xmind file, keeps every note's text. | Format change losing data |

**Golden rule** (from mom-birthday): expected outputs are stored files. A refactor PR must pass without changing them; only a PR that means to change behaviour may update one, and says which and why. Tests run with the existing `npm test`, no new tools, and in CI as today.

## .forma file format, keeping .xmind import

Recommended: a .forma file is the same zip Forma writes today (`content.json` with the sheets) plus a small `forma.json` with a format version. That keeps the reader and writer almost unchanged and makes .xmind import nearly free.

- **New maps** (New mind map command, folder right-click) are created as `Untitled.forma`.
- **.xmind files still open** in Forma as now, so nothing in your vault breaks.
- **Convert to .forma**: a command and a menu item that writes `Name.forma` next to the .xmind and leaves the .xmind untouched as the backup (the mom-birthday migration idea). No file is ever renamed or deleted for you.
- **Version field**: `forma.json` holds `formatVersion: 1`, so later changes (like the note stored form) can migrate old files once, on open.
- **Xmind export** stays on the later list, as agreed on 12-09.

The plugin's internal names (`XmindView`, package name `xmind-trial`) get renamed in the same PR, so the code reads Forma throughout.

## PR sequence

Six small PRs, one thread each, in order. Each starts with a short plan and waits for your go; the thread that writes a PR also merges and releases it for BRAT. Your three bugs are fixed by PR 2 and PR 3, about two releases from now.

| # | PR | Fixes or adds | Model, effort | Release |
| --- | --- | --- | --- | --- |
| 1 | Round-trip tests and samples (section 7). Today's failures are listed as known, so CI stays green. | The safety net; no behaviour change | Sonnet 5.5, high | None (tests only) |
| 2 | Note core: move note code into `src/note/`, keep markers and spacing, one definition of a note | Numbers kept, blank lines kept, no invented numbers, Turn into mind map on one-line notes | Opus 5.5, high | 0.3.20 |
| 3 | Note actions as data: Turn into one topic, Turn into note, each line a topic; menus drawn from `noteActions` | Single-topic option; no missing items | Sonnet 5.5, high | 0.3.21 |
| 4 | .forma format, Convert to .forma, Forma names in code (section 8) | New file type | Sonnet 5.5, high | 0.3.22 |
| 5 | Split view.ts into `src/view/` with the event bus | Nothing visible; makes later work safe | Opus 5.5, high | 0.3.23 (check nothing broke) |
| 6 | New maps and pasted notes don't land on other notes | The overlap in clip 1 | Sonnet 5.5, medium | 0.3.24 |

After PR 5, the queued OneNote paste options row (chip, icon row, Set as Default Paste) builds on the floating-toolbar pattern from mom-birthday. None of these PRs touch `planner/`, so they can run while the Daywheel work continues.

**Needs your go:** start PR 1 on this plan. Two choices are built in as recommended unless you say otherwise: a note stored as one text (title still filled for other readers), and .forma as the same zip with a version file.
