# Search in the Forma space

Status: decided 2026-12-15 (owner, three answers). S1 (search core) merged (#54), S2 desktop box merged (#56), S3 phone button merged (#58); S4 all Forma files built. Planned by the "Plan a search function" thread.

## What and why

Find a Node or note box by its words and go there. Obsidian's own search cannot read inside `.forma` (a zip). The Ctrl+K link box only searches titles, to insert a link. Going there already exists: `Links.goTo(id)` (`space/links.ts`) selects, opens folded branches, centres, flashes, and Alt+← goes back.

## Decisions (owner, 2026-12-15)

1. First version searches the open Forma space only. A switch for all Forma files comes later (S4).
2. On a phone a search button always shows in the toolbar.
3. The result is a list and a jump. The map does not highlight every hit (S5 is not built).

## What is searched

Title of every Node, the first line of a note box, the note of a Node, a note box's whole text (table cells too), and the trail of titles above. Formatting symbols, hidden markers (`<!--bg:..-->`, `<!--w:..-->`) and link ids are not searched; a link's own words are. Every typed word must be found (any order, any place of the entry). Case does not matter; a word is found anywhere inside a text, so Chinese works. Order: title starts with it, a word of the title starts with it, inside the title, in the text, in the trail; same fit keeps the order the map is drawn in.

## Code

`src/search/entries.ts` (a file's note boxes and Nodes as entries, kept in step with `note/linkindex.ts` `placesIn`, test in `search.test.ts`) and `src/search/match.ts` (matching, ranking, the line to show, the marks; a calculation file). Tests: `src/search/search.test.ts`.

## PRs

| PR | What | State |
|---|---|---|
| S1 | search core (entries, matching, snippet) | merged (#54) |
| S2 | desktop box: Ctrl+F (Cmd+F, also while typing a title or a note) and the command "Search this space"; the list updates while typing, ↑ ↓ Enter goes there, Esc closes; `mapview/searchbox.ts` on the shared picker (`ui/picker.ts`, new `empty` text); smoke `smoke/search.mjs` | built |
| S3 | a search button always shown at the top right (`mapview/toolbar.ts`, command `search`), 44 px; the box is full width on a phone with rows of 44 px or more (`forma-search` in styles.css); smoke `search (phone)` | built |
| S4 | switch "This space / All Forma files" in the box (`FormaIndex.searchEntries` in `note/linkindex.ts` (the one index of the other Forma files, Q6) reads each other Forma file once per version; `searchAll` in `match.ts`; `LinkFiles.searchEntries`); a hit of another file names the file and opens it at the note like a link; smoke `search all Forma files` | built |

## Deviations (small details, the conservative choice)

- S4: the switch starts on "This space" every time Obsidian starts and remembers the last choice only while it runs. At most 50 hits of this file, then the best 30 of all other files. The entries of every Forma file stay in memory once read (the search text of the vault); a very large vault may need a limit later. Opening a hit of another file goes through the same link code as a click on a link (`[[path#^id]]`), so a file name with a `#` in it behaves as it does for links. While the other files are being read the old rows are dimmed and cannot be picked.
- S3: the phone list is the same box as the desktop one made full width (not a separate full page), and the button also shows on the desktop (a mouse user can find search without knowing Ctrl+F). One old phone smoke check tapped empty space at the top right and now taps lower: a finger near the new button presses it (browser touch adjustment).
- S2 uses the shared picker box (a small window, like Move to…) instead of a panel that stays on the map: it works the same on a phone (S3 only adds the button) and opens the keyboard there. Typing in a title or note ends that edit first.
- A search hit inside a Kanban board or Sprint card goes to that Node through the same code as a link; nothing special for Sprint boxes.
- Shortcut is Ctrl+F (Cmd+F on Mac), which does nothing else in a Forma view.
- Chinese: case-insensitive "contains" only; no pinyin, no traditional/simplified, no full-width/half-width folding.
- The map moves only on Enter or a tap, not while arrowing through the list.
- A hit deep inside a long note box centres the note box and flashes all of it; the box does not scroll inside. The list shows the line that matched.
- Not searched in the first version: picture and file names, Daywheel, the records of Nodes folded into a note (`formaKeep`; the note's own text is searched).

## Inside a Sprint box (2026-12-23)

Finding a card without leaving the Sprint. Built as two steps in one PR (S1: the box, S2: the Add cards column). Nothing is written to the file and the `.forma` format does not change.

Owner's choices (2026-12-23): typing **keeps only the matching cards in the box** (not a list and a jump); the **Add cards** column gets a typing box too. Linear, Trello and GitHub Projects filter a board in place in the same way.

- A magnifier in the box's title row opens a line under it. Typing filters the columns (or rows); Esc or ✕ brings every card back. A press elsewhere or Enter keeps the words. The words last while the tab shows the file.
- Every word must be found, any case, anywhere inside a text: title, the words above the card, its lane, its note, its tags, and the titles and tags of the tasks under it. `#tag`, `!1` and `-` are read as the search box reads them; `wip`, `done` and `backlog` also find the cards of that status.
- A card found only through a task under it shows the tasks that match, with the ones above them, although they are folded or done; meanwhile it has no fold button and its arrows wait. A task added to it then shows too.
- The counts over the columns follow what is shown; "N of M done" stays the whole Sprint. Folded rows with a match show while searching. A phone shows the matches in Done too.
- The words are typed in a real text box laid over the line, outside the drawing, so drawing the box again after each letter never cuts a word being composed (Chinese).

Code: `src/sprint/find.ts` (which cards stay; test `find.test.ts`), `src/ui/findfield.ts` (the text box), `mapview/sprintboxes.ts`, `cards/addcards.ts`; smoke parts `desktop sprint box find a card` and `phone sprint box find a card`.

## Quick switch (2026-12-23)

A box that goes to any space, Node or note box by part of its name. Command **Quick switch**, **Ctrl+Shift+O** (Cmd+Shift+O on a Mac; the user can change it in Obsidian's Hotkeys), and a ribbon icon (a phone's menu). It works from anywhere, a Markdown note too. Nothing typed: the places visited lately. No `.forma` change.

What it is beside the other three:

| | finds | looks in | from |
|---|---|---|---|
| Quick switch | spaces, Nodes, note boxes **by name** | all Forma files | anywhere |
| Search this space (Ctrl+F) | Nodes and note boxes by any words in them, with tag / priority / status filters | this space (a switch: all) | a space |
| The `[[` list and Ctrl+K | the same names, to **write a link** | all Forma files and notes | a text being typed |
| Obsidian's quick switcher (Ctrl+O) | files, Markdown notes too; nothing inside a `.forma` | the vault | anywhere |

It reuses the search entries of the shared index (`FormaIndex.searchEntries`, a file read once per version), the open space's entries as they are now, the shared picker box, and `Links.goTo` / a `#^id` open to get there.

**Rows.** A space: its name, "Space · folder". A Node or note box: its title, "file › Nodes above". Every typed word must be in the title, the Nodes above or the file's name, at least one in the title itself (so a file's name does not list every Node in it). Title start, then word start, then inside; the same fit: visited lately, then spaces, then Nodes (the open space's first). At most 50. The central Node that only repeats the file's name is left out.

**Places visited** (`search/recent.ts`): a space opened or brought to the front (Obsidian's `file-open`), a Node gone to (link, search, Quick switch, outline) and a branch gone into (the top bar, Ctrl+;). Kept on this device in the app's local storage (`forma-recent-places`, at most 50), never in a file; a rename in the vault moves them, a delete removes them. The box does not offer the space and Node it was opened from, so Enter on an empty box goes back to where you were before.

Code: `search/quick.ts` (what is listed; a calculation file, test `quick.test.ts`), `ui/quickswitch.ts` (the box), `obsidian/quickswitch.ts` (gathering and going), smoke parts `quick switch (desktop)` and `(phone)` in `smoke/search.mjs`.

Not done: Markdown notes and other files (Obsidian's Ctrl+O has them), Ctrl+Enter for a new tab, the web version (it has no commands).

