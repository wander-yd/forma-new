# Typing tags and priority, and quick keys on hover

Status: **signs swapped 2026-12-23 (owner): `#` makes a tag, `@` picks the branch in quick capture and is plain text elsewhere** (rules in [decisions.md](../decisions.md); where the sections below say `@` for a tag, read `#`). Decided 2026-12-15 (a picked word leaves the text; the sign then chosen was `@`). **I2 built** (typing `@tag` and `!1` in a Node's title). **I1 built** (hover keys, PR 141). **I3 built** (note box, card, Sprint subtask, phone note page, search box).

## What the owner asked

1. Type `@tag` and `!1` (priority) while writing a Node's title, a line of a note box or a card, and have it set the tag or priority, as Todoist's Quick Add does. Asked as "the hotkey for # @ !n still doesn't work in Node, note box, card".
2. (2026-12-15 19:00) Hover the mouse over a card, Node or note box, press a key, and it gets that status (and the same for priority).
3. Which formatting keys work today in Nodes, note boxes and cards.

## What works today (read from the code, 2026-12-15, main d15420b)

### Formatting keys

| Where | Editor | Keys that work | Typed shortcuts |
|---|---|---|---|
| Note box | Note editor (ProseMirror, `note/editor.ts`, keys in `note/pm/commands.ts`) | Ctrl+B bold, Ctrl+I italic, Ctrl+U underline, Ctrl+Alt+H highlight, Ctrl+/ numbered list, Ctrl+. bullets, Ctrl+Alt+1/2/3 heading, Ctrl+K link, Ctrl+Z / Ctrl+Y undo and redo, Tab / Shift+Tab indent, Shift+Enter line break | `**x**` `*x*` `==x==` `~~x~~` `` `x` `` become formatting; `# ` heading, `- ` `1. ` `a) ` lists, `[] ` to-do at a line's start |
| Kanban card, Sprint subtask (desktop) | The same note editor (`space/cardeditor.ts`), so the same keys | same | same |
| Node title | A plain text box (`space/editing.ts`) | **None.** Tab, Enter, Shift+Enter, Escape only | `**x**` and the others show as formatting **after** the text box closes (`note/titletext.ts`), not while typing |
| Quick capture | Its own text box (`obsidian/capturepanel.ts`) | Ctrl+Enter saves; a small format row | `#word` lists branches and picks one (a chip); `@tag` is decided (tags T4) but **not built** |

The note box keys are passed from Obsidian's keymap to the editor first (`mapscreen.ts`, `editorKeys`), and the smoke test `smoke/map.mjs` checks Ctrl+B and Ctrl+K in a note box. If one of them does nothing in a note box on the owner's machine, that is a bug (test first), not missing work: the thread needs which key and where.

Open PRs that add formatting: #89 (bar beside selected words: B I U, highlight colours, lists; H2) and #104 (Ctrl+1 to-do, as OneNote). Neither is merged yet. The top toolbar ([top-toolbar.md](top-toolbar.md)) is designed, not built.

### Tags, priority, status

- **Typing `@`, `#` or `!` in a Node, note box or card does nothing special anywhere today.** It is not in progress; this design is the first step.
- Tags (T1, T2 built): XMind's `labels` field, Tags… box (`mapview/tagbox.ts`, rows from `tagpick.ts`), chips on Nodes, note boxes and cards. A note box takes tags; a Sprint box, a free picture or file, an open board, a picture Node and a table Node do not (`takesTags`).
- Priority: XMind marker 1-3 (`board/priority.ts`), set from the right-click ▸ Priority. Not on the central Node or a note box (`takesPriority`).
- Status: Backlog / WIP / Done (`formaTask`), right-click ▸ Status, or drag to a board column. Not on a note box or a Reference Node (`takesStatus`).
- Keys on the map with a Node selected (`mapscreen.ts` `onKey`): Tab, Enter, Delete/Backspace, `/`, Space, F2, arrows, Escape, Alt+Left, and Ctrl with Z Y / A = - 0 F. **No plain letter or digit is used**, so they are free for quick keys.

## Blindspot pass

What could go wrong when typed symbols do things:

- **E-mails, handles and URLs.** `me@mail.com`, `@john` pasted from a chat, `https://x.com/@name`. Rule: a symbol only starts a tag when it is at the start of a line, after a space, or after a Chinese character; never after a letter, digit or `. _ - / :`. Pasted text never starts anything (only keys typed one by one do).
- **`#` is busy, but not as a heading.** Only `# ` with a space after it, at a line's start, is a heading; `#word` is never one, so a tag list after `#word` would not clash with headings. The real clashes: `C#`, `#1`, issue numbers (the start rule above already skips `C#`), Obsidian `#tags` in Markdown pasted in (pasting never opens the list, so they stay text), and quick capture, where `#` picks the branch. The search box uses `#` for a tag (decided). See owner choice 1.
- **Forma tags are not Obsidian tags, whichever symbol makes them.** A Forma tag is kept inside the `.forma` file (XMind's `labels`), which Obsidian cannot read, so it never shows in Obsidian's Tags view or `tag:` search; `@waiting` and `#waiting` would make the same Forma tag. Same spelling rules as Obsidian (tags.md), two separate lists.
- **`!` is busy in Chinese.** `好的！` ends sentences with a full-width `！` right after a Chinese character, and `Wow!` after letters. Rule: `!` only starts a priority after a space or at a line's start, **and** only when a digit 1, 2 or 3 follows (`!1`); a bare `!` never opens a list.
- **Chinese keyboards (IME).** They type `＠` `！` `１` (full width) and send keys while a word is still being composed. Accept both widths; read the text only when composing ends (`isComposing` false, `compositionend`), as the capture box does.
- **Undo.** A picked tag must undo with the text: the whole edit (words, tags, priority) is one undo step when the editor closes, as today. Inside the editor, Backspace right after a pick puts the typed `@word` back as text and drops the pick (Todoist: click the highlighted word to make it text again).
- **Escape.** A Node title's Escape throws away what was typed: the picks go too. A note box's and a card's Escape keep the text (today's rule): the picks are kept too.
- **Where it must not fire.** Inside code (`` `x` `` and code blocks), inside a link's text or address, inside a `[[` link being typed (it has its own list), in a table cell of a note box, and in a Node whose title is a table.
- **What can take what.** A note box takes tags but no priority: `!1` in a note box stays text and no list opens. A Sprint box, a picture or file Node, a table Node take neither.
- **A note box is one Node, its lines are not.** `@waiting` typed in line 5 of a note box tags the whole note box (its chips are at its foot). Tags on single lines inside a note are a later idea (tags.md). When the note box later becomes a map, the tag stays on the note box's Node.
- **Back to note and copy out.** The tag lives in `labels`, not in the words, so Back to note and Copy keep it through `formaKeep` and never write `@waiting` into the text (unless choice 2 is B).
- **Phone.** `@` and `!` are on the second keyboard page; Chinese keyboards give full-width ones (accepted). The list of tags sits above the keyboard, rows 44 px (the shared picker, as the phone search list). Long press and ⋮ ▸ Tags… / Priority / Status stay.
- **Hover keys fire by accident.** If the owner thinks a text box is open when it has closed, a typed `d` marks a card Done. Keep every change one undo step, show it at once (the badge changes), and only act with no Ctrl, Alt or Cmd held, so Obsidian's hotkeys are untouched. Keys are read by their place on the keyboard (`e.code`: `KeyD`, `Digit1`), so they work with a Chinese keyboard switched on and on any layout.
- **Hover is desktop only.** A phone has no hover; it keeps long press and ⋮.
- **Clash with planned keys.** Ctrl+1 is the to-do key inside a note (#104, OneNote's key), so priority is never Ctrl+1. Ctrl+Alt+1/2/3 are headings. Plain digits on the map are free.

## How other apps do it

| App | Typed in the text | Removed from the text? | Keys on a task | Sources |
|---|---|---|---|---|
| Todoist | `%label` (`@label` still works, said to retire by the end of 2026), `p1`-`p3`, `#project`, `/section` in Quick Add | Recognised words are highlighted; a click on a recognised date makes it text again | With a task focused: `1` `2` `3` `4` priority, `L` label, `E` complete | [Quick Add](https://www.todoist.com/help/articles/use-task-quick-add-in-todoist-va4Lhpzz), [keyboard shortcuts](https://todoist.com/Help/KeyboardShortcuts) |
| TickTick | `#tag`, `!` priority, `^list` | Delete or click the recognised part to cancel; smart date parsing can be turned off | – | [help](https://help.ticktick.com/articles/7055782422935240704), [syntax write-up](https://curtismchale.ca/2020/08/10/ticktick-quick-add-syntax) |
| Things 3 | No typed tags | – | Shift+Cmd+T edits tags of the selected to-do; Ctrl+a tag's own shortcut toggles it | [shortcuts](https://www.culturedcode.com/things/support/articles/2785159) |
| Obsidian Tasks | Typing on a task line offers priority emojis (⏫ 🔼 🔽) and dates; "pri" lists priorities | Kept as text (the emoji is the data) | – | [auto-suggest](https://publish.obsidian.md/tasks/Editing/Auto-Suggest) |
| Linear | – | – | `S` status, `P` priority, `L` label on the issue in focus; Ctrl+Alt+1-9 picks a status | [shortcuts list](https://www.pie-menu.com/shortcuts/linear), [changelog](https://linear.app/changelog/2020-05-26-setting-an-issue-s-status) |
| Trello | – | – | While **hovering** a card: `c` archive, `t` edit title, `n` new card below | [Trello shortcuts](https://support.atlassian.com/trello/docs/keyboard-shortcuts-in-trello/) |
| Workflowy | `#tag` / `@tag` anywhere | Kept as text | – | [tags](https://community.workflowy.com/t/tags-and-mentions/1674) |

What this says: apps for tasks (Todoist, TickTick) turn the typed word into the field and take it out of the title; outliners and Obsidian keep it as text. Hover-then-key is real (Trello), and one key per field (Linear `S` `P` `L`, Todoist `1`-`4`) is the common keyboard way. Nobody puts status in typed text; it is a key or a drag.

## Proposal

### 1. Quick keys on hover (desktop)

With the Forma space focused and no text being typed, a key acts on **the Node, card or note box under the mouse**. If that one is part of the selection, it acts on every selected one. With nothing under the mouse it acts on the selection. One undo step per key. No Ctrl, Alt or Cmd held.

| Key | Does | Notes |
|---|---|---|
| `1` `2` `3` | Priority 1, 2, 3 (the same key again removes it) | as Todoist |
| `0` | No priority | |
| `B` | Status Backlog | |
| `W` | Status WIP | |
| `D` | Status Done; `D` on a Done one sets Backlog | as Todoist's `E` toggles |
| `T` | Opens Tags… for it | the same tag box as the right-click |

- Not on what cannot take it: a note box takes `T` only; Reference takes no status; the central Node takes no priority. Nothing happens then (no message).
- Works on map Nodes, in-place board cards and subtasks, Sprint box cards (they are Nodes).
- A Node with children and a manual status: `B` `W` `D` set the manual status, as the Status menu does (Auto stays in the menu).
- The keys show in the right-click menus beside Status, Priority and Tags… (`Priority 1   1`), so they can be found.
- Phone: no hover. Long press / ⋮ ▸ Status, Priority, Tags… as today; the Sprint list's tick sets Done.

### 2. Typing `@tag` and `!1`

In a Node's title, a note box and a card (and Sprint subtasks):

- Typing `@` (or `＠`) at a word's start (rules above) opens a small list under the caret: the tags already used (this file first, then other Forma files, as Tags…), narrowed by the letters typed after `@`, and a last row "New tag: word". Enter, Tab, click or tap picks; Esc or a space closes it and `@word` stays plain text (the same rule as `#` in search).
- Typing `!1`, `!2` or `!3` (either width) after a space opens a one-row list "Priority 1"; Enter or Tab picks; a space leaves it as text. In a note box no list opens (no priority there).
- A pick takes the `@word` or `!1` out of the text (choice 2) and shows it at once as a chip in a small row under the text box (Node title) or under the editor (note box, card), with ✕ to drop it. Backspace right after a pick brings the typed text back.
- The picks are written when the editor closes, with the text, as one undo step. Enter in the Node title closes it as today, unless the list is open (then Enter picks).
- Status is not typed (no app does); it has the hover keys `B` `W` `D` and the menus.
- The search box takes `@` as well as `#` for a tag, so one habit works everywhere (small add to T3). Quick capture's `@tag` (T4) uses the same list code.

## Owner's answers (2026-12-15)

1. **`@` only.** `@` makes a tag wherever you type; `#` stays text in Nodes, note boxes and cards, and keeps picking the branch in quick capture (as Todoist: `#` project, `@` label). The search box keeps `#` for a tag and also takes `@`.
2. **The picked word leaves the text.** `买牛奶 @waiting` becomes `买牛奶` with a waiting chip.

## The choices as asked

1. **Which symbol makes a tag while typing?** A. `@` only, `#` stays text (recommended: `#` is the branch in quick capture, so `@` means tag in every place you type; `#1` and Obsidian habits stay plain text). B. Both `@` and `#` (the Obsidian habit works; `#` then means tag in Nodes, note boxes, cards and search, but branch in quick capture).

   Owner asked (2026-12-15 20:12): does `@tag` work like an Obsidian `#tag`? No: either symbol makes a Forma tag, which Obsidian cannot see. And `#text` is not a heading (only `# text` is): the design was corrected.
2. **After a pick, does `@waiting` leave the words?** A. It leaves; the tag shows as a chip (recommended: Todoist's way, titles stay clean, cards stay short). B. It stays in the words and is also a tag (Obsidian and Workflowy's way; the chip then repeats it).

The owner's own question "should I do hover keys?": yes, recommended; the key set above is a proposal and any letter can change.

## PRs (after the answers and go)

| PR | What | Model | Merge |
|---|---|---|---|
| I1 | Hover keys: `1` `2` `3` `0`, `B` `W` `D`, `T` on the Node, card or note box under the mouse (else the selection); keys shown in menus. Test first (key to action, what takes what), smoke with a real mouse over a map Node, a board card and a Sprint card | Sonnet 5.5 high | Auto (no new data) |
| I2 | `@` and `!` in a Node's title: token finder (pure, `src/tokens.ts`, both widths, the start rules, IME), the list under the text box, chip row, Backspace, one undo step. Smoke desktop and phone | Sonnet 5.5 high | Auto |
| I3 | The same in the note editor (note box, card, Sprint subtask) as a ProseMirror plugin sharing I2's finder and list; not in code, links, tables; the phone list above the keyboard; `@` in the search box | Sonnet 5.5 high | Auto |

I1 does not wait for the choices. I2 and I3 do.

## I2 as built (Node title)

- `src/tokens.ts` (pure): `findTrigger` and `takeOut`. `src/space/titletokens.ts`: the watcher on the title's text box, the picks, Backspace. `src/ui/inlinelist.ts`: the list that hangs at the caret. `space/editing.ts` starts it for a title that can take a tag or a priority (`takesTags`, `takesPriority`); `viewhost.setTitle(id, title, picked)` writes title, tags and priority as one undo step.
- A pick shows at once: `EditPreview.tags` and `.priority` make the map draw the chips and the priority mark while the title is still open.
- Tested: `src/tokens.test.ts`, the "typed tags" block in `src/space/editing.test.ts`, smoke parts `typed tags and priority (desktop)` and `(phone)` in `smoke/tags.mjs` (real keyboard, real touch).

## I3 as built (note box, card, phone page, search box)

- The finder and list are I2's. `src/tokenpick.ts` is the watcher, shared: it reads a `TokenField` (the text round the caret and how a word is taken out) and keeps the picks; `space/titletokens.ts` is the field for the Node title's text box, `note/pm/tokens.ts` the field for the note editor (`tokenLine`, `cutWord`, `typedBy`, `NoteTokens`). `NoteEditor` takes the surface as `host.tokens` and gives the keys to it first (`key()`), so Enter and Tab pick, Esc closes the list, Backspace takes a pick back.
- Typed by hand means a plain text change: not a paste (the editor's own paste is marked), a drop, a cut, an undo, an insert longer than 40 characters, or the editor's own pick. The line is the block the caret is in; nothing starts in a code block, a table cell, inside `code` or a link, or with something selected.
- Note box (`space/editing.ts startNoteEditor`): `can = {tag, no priority}`; the picks show at once as the chips at the note's foot (the map draws them from the edit preview); `typed()` passes them to `ViewHost.setNoteBody(id, text, picked)`; a note a double tap just made takes them too. Card and Sprint subtask (`space/cardeditor.ts`, `cardTokens`): both; the picks go on the card or the new Node in the same `change` as its text (`applyPicked`); a small chip row under the editor shows them. Phone page (`mapview/notepage.ts`, host `tokens(id)`): the same as a note box, list above the caret, a chip row under the text; ✓ writes text and tag as one step, going to another app writes them too.
- Search box: `@` and `＠` start a tag as `#` does (`search/chips.ts tokenOf`).
- Tested: `note/pm/tokens.test.ts`, `picked.test.ts`, `search/chips.test.ts`; smoke parts `typed tags in a note box (desktop)`, `typed tags in a card (desktop)`, `typed tags in the note page (phone)` (`smoke/tags.mjs`, `smoke/note-page.mjs`), a Sprint subtask in `smoke/sprint-box.mjs`, `@` in `smoke/search.mjs`.

## Deviations

- Note boxes: `@tag` tags the whole note box, not the line (a line is not a Node). Conservative: no new storage.
- Status by typing left out (no reference app does it); hover keys and menus cover it.
- Hover keys read `e.code`, not the letter, so a Chinese keyboard or a non-English layout still works; the letters are named for an English keyboard.
- I2: no ✕ on the pending chip yet (the design drew one). The pick is undone by Backspace right after it, or by Esc (drops the whole edit); a tag picked by mistake and typed on can still be taken off with Tags… after the title closes. Conservative: the chips are drawn by the map's SVG, which has no buttons.
- I2: the list's tags are narrowed with "contains", and the word typed is the last row ("New tag") unless it is already a tag, which then comes first; Enter picks the first row.
- I2: a Node that cannot take a priority (the central Node) opens no list for `!1`; one that cannot take tags (a table title, an open board) opens none for `@`. The words stay text.
- I2: the list hangs above the caret on a phone and under it on a desktop; where it would leave the view it goes to the other side or is moved in.
- I2: on a phone the soft keyboard's Enter inserts a line break as before, so a tag or priority is picked by a tap on its row there.
- I3: a card editor and the phone's page have no chips on the map while typing (the map shows the card after it closes); a row of chips under the editor says what was picked. Conservative: the card is drawn by the board, not by the map's SVG.
- I3: a card or subtask whose text is only picks (no words) is not saved, as before for a card with no words. A note box whose text would be empty after its picks keeps its words as typed (`@wait`), not the tag, so no note is lost.
- I3: quick capture's `@tag` is T4, not built here.
