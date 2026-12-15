# Search in the Forma space

Status: decided 2026-12-15 (owner, three answers). S1 (search core) merged (#54), S2 desktop box built; S3 phone, S4 all Forma files next. Planned by the "Plan a search function" thread.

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
| S3 | phone: toolbar button, full-page list, tap goes there | after S2 |
| S4 | switch "This space / All Forma files" through `FormaIndex` | after S3 |

## Deviations (small details, the conservative choice)

- S2 uses the shared picker box (a small window, like Move to…) instead of a panel that stays on the map: it works the same on a phone (S3 only adds the button) and opens the keyboard there. Typing in a title or note ends that edit first.
- A search hit inside a Kanban board or Sprint card goes to that Node through the same code as a link; nothing special for Sprint boxes.
- Shortcut is Ctrl+F (Cmd+F on Mac), which does nothing else in a Forma view.
- Chinese: case-insensitive "contains" only; no pinyin, no traditional/simplified, no full-width/half-width folding.
- The map moves only on Enter or a tap, not while arrowing through the list.
- A hit deep inside a long note box centres the note box and flashes all of it; the box does not scroll inside. The list shows the line that matched.
- Not searched in the first version: picture and file names, Daywheel, the records of Nodes folded into a note (`formaKeep`; the note's own text is searched).
